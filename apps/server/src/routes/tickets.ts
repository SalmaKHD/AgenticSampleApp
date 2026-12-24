import { Router } from "express";
import { and, asc, desc, eq, type SQL } from "drizzle-orm";
import { z } from "zod";
import {
  canTransition,
  createMessageSchema,
  createTicketSchema,
  ticketCategorySchema,
  ticketStatusSchema,
  updateTicketSchema,
  USER_ROLE,
} from "@ticket/shared";
import { db } from "../db";
import { ticketAuditLog, ticketMessages, tickets } from "../db/tickets";
import { requireAuth, requireRole } from "../middleware/auth";
import { rateLimit } from "../middleware/rate-limit";
import { findAssignableUserById } from "../services/users";

export const ticketsRouter = Router();

const publicIntakeLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  message: "Too many tickets submitted. Please try again later.",
});

const listQuerySchema = z.object({
  status: ticketStatusSchema.optional(),
  category: ticketCategorySchema.optional(),
  assignedToUserId: z.uuid().optional(),
});

const idSchema = z.uuid();

ticketsRouter.post("/", publicIntakeLimiter, async (req, res) => {
  const parsed = createTicketSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input", details: parsed.error.issues });
    return;
  }

  const [ticket] = await db
    .insert(tickets)
    .values(parsed.data)
    .returning();

  if (!ticket) {
    res.status(500).json({ error: "Could not create ticket" });
    return;
  }

  await db.insert(ticketMessages).values({
    ticketId: ticket.id,
    direction: "inbound",
    body: parsed.data.body,
    authorName: parsed.data.customerName,
  });

  res.status(201).json(ticket);
});

ticketsRouter.get("/", requireAuth, requireRole(USER_ROLE.ADMIN, USER_ROLE.AGENT), async (req, res) => {
  const parsed = listQuerySchema.safeParse(req.query);

  if (!parsed.success) {
    res.status(400).json({ error: "Invalid filters", details: parsed.error.issues });
    return;
  }

  const conditions: SQL[] = [];
  if (parsed.data.status) {
    conditions.push(eq(tickets.status, parsed.data.status));
  }
  if (parsed.data.category) {
    conditions.push(eq(tickets.category, parsed.data.category));
  }
  if (parsed.data.assignedToUserId) {
    conditions.push(eq(tickets.assignedToUserId, parsed.data.assignedToUserId));
  }

  const rows = await db
    .select()
    .from(tickets)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(tickets.createdAt));

  res.json(rows);
});

ticketsRouter.get("/:id", requireAuth, requireRole(USER_ROLE.ADMIN, USER_ROLE.AGENT), async (req, res) => {
  const parsedId = idSchema.safeParse(req.params.id);

  if (!parsedId.success) {
    res.status(404).json({ error: "Ticket not found" });
    return;
  }

  const [ticket] = await db
    .select()
    .from(tickets)
    .where(eq(tickets.id, parsedId.data))
    .limit(1);

  if (!ticket) {
    res.status(404).json({ error: "Ticket not found" });
    return;
  }

  const messages = await db
    .select()
    .from(ticketMessages)
    .where(eq(ticketMessages.ticketId, ticket.id))
    .orderBy(asc(ticketMessages.createdAt));

  const auditLog = await db
    .select()
    .from(ticketAuditLog)
    .where(eq(ticketAuditLog.ticketId, ticket.id))
    .orderBy(asc(ticketAuditLog.createdAt));

  res.json({ ...ticket, messages, auditLog });
});

ticketsRouter.patch("/:id", requireAuth, requireRole(USER_ROLE.ADMIN, USER_ROLE.AGENT), async (req, res) => {
  const parsedId = idSchema.safeParse(req.params.id);
  const parsed = updateTicketSchema.safeParse(req.body);

  if (!parsedId.success) {
    res.status(404).json({ error: "Ticket not found" });
    return;
  }

  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input", details: parsed.error.issues });
    return;
  }

  const [existing] = await db
    .select()
    .from(tickets)
    .where(eq(tickets.id, parsedId.data))
    .limit(1);

  if (!existing) {
    res.status(404).json({ error: "Ticket not found" });
    return;
  }

  const { status, ...rest } = parsed.data;

  if (status && !canTransition(existing.status, status)) {
    res.status(409).json({
      error: `Cannot change status from ${existing.status} to ${status}`,
    });
    return;
  }

  if (rest.assignedToUserId) {
    const assignee = await findAssignableUserById(rest.assignedToUserId);
    if (!assignee) {
      res.status(400).json({ error: "Assignee not found" });
      return;
    }
  }

  const session = res.locals.session as {
    user: { id: string; name: string };
  };

  const now = new Date();
  const changes: Array<{
    field: string;
    oldValue: string | null;
    newValue: string | null;
  }> = [];

  if (status !== undefined && status !== existing.status) {
    changes.push({ field: "status", oldValue: existing.status, newValue: status });
  }

  if (rest.category !== undefined && rest.category !== existing.category) {
    changes.push({
      field: "category",
      oldValue: existing.category,
      newValue: rest.category,
    });
  }

  if (
    rest.assignedToUserId !== undefined &&
    rest.assignedToUserId !== existing.assignedToUserId
  ) {
    changes.push({
      field: "assignedToUserId",
      oldValue: existing.assignedToUserId,
      newValue: rest.assignedToUserId,
    });
  }

  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(tickets)
      .set({
        ...rest,
        ...(status ? { status } : {}),
        updatedAt: now,
      })
      .where(eq(tickets.id, existing.id))
      .returning();

    if (row && changes.length > 0) {
      await tx.insert(ticketAuditLog).values(
        changes.map((change) => ({
          ticketId: existing.id,
          actorUserId: session.user.id,
          actorName: session.user.name,
          field: change.field,
          oldValue: change.oldValue,
          newValue: change.newValue,
          createdAt: now,
        })),
      );
    }

    return row;
  });

  res.json(updated);
});

ticketsRouter.post("/:id/messages", requireAuth, requireRole(USER_ROLE.ADMIN, USER_ROLE.AGENT), async (req, res) => {
  const parsedId = idSchema.safeParse(req.params.id);
  const parsed = createMessageSchema.safeParse(req.body);

  if (!parsedId.success) {
    res.status(404).json({ error: "Ticket not found" });
    return;
  }

  if (!parsed.success) {
    res.status(400).json({ error: "Invalid input", details: parsed.error.issues });
    return;
  }

  const [ticket] = await db
    .select({ id: tickets.id })
    .from(tickets)
    .where(eq(tickets.id, parsedId.data))
    .limit(1);

  if (!ticket) {
    res.status(404).json({ error: "Ticket not found" });
    return;
  }

  const session = res.locals.session as {
    user: { id: string; name: string };
  };

  const [message] = await db
    .insert(ticketMessages)
    .values({
      ticketId: ticket.id,
      direction: "outbound",
      body: parsed.data.body,
      authorUserId: session.user.id,
      authorName: session.user.name,
    })
    .returning();

  await db
    .update(tickets)
    .set({ updatedAt: new Date() })
    .where(eq(tickets.id, ticket.id));

  res.status(201).json(message);
});
