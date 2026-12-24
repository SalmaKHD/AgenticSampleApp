import { relations } from "drizzle-orm";
import {
  bigint,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export const ticketStatusEnum = pgEnum("ticket_status", [
  "open",
  "resolved",
  "closed",
]);

export const ticketCategoryEnum = pgEnum("ticket_category", [
  "general",
  "technical",
  "refund",
]);

export const messageDirectionEnum = pgEnum("message_direction", [
  "inbound",
  "outbound",
]);

export const tickets = pgTable(
  "tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    customerName: text("customer_name").notNull(),
    customerEmail: text("customer_email").notNull(),
    status: ticketStatusEnum("status").notNull().default("open"),
    category: ticketCategoryEnum("category"),
    assignedToUserId: text("assigned_to_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("tickets_status_idx").on(table.status),
    index("tickets_category_idx").on(table.category),
    index("tickets_assigned_to_idx").on(table.assignedToUserId),
  ],
);

export const ticketMessages = pgTable(
  "ticket_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    direction: messageDirectionEnum("direction").notNull(),
    body: text("body").notNull(),
    authorUserId: text("author_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    authorName: text("author_name"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("ticket_messages_ticket_id_idx").on(table.ticketId)],
);

export const ticketAuditLog = pgTable(
  "ticket_audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ticketId: uuid("ticket_id")
      .notNull()
      .references(() => tickets.id, { onDelete: "cascade" }),
    actorUserId: text("actor_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    actorName: text("actor_name").notNull(),
    field: text("field").notNull(),
    oldValue: text("old_value"),
    newValue: text("new_value"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("ticket_audit_log_ticket_id_idx").on(table.ticketId)],
);

export const ticketRateLimit = pgTable("ticket_rate_limit", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

export const ticketsRelations = relations(tickets, ({ one, many }) => ({
  assignedTo: one(user, {
    fields: [tickets.assignedToUserId],
    references: [user.id],
  }),
  messages: many(ticketMessages),
  auditLog: many(ticketAuditLog),
}));

export const ticketAuditLogRelations = relations(ticketAuditLog, ({ one }) => ({
  ticket: one(tickets, {
    fields: [ticketAuditLog.ticketId],
    references: [tickets.id],
  }),
  actor: one(user, {
    fields: [ticketAuditLog.actorUserId],
    references: [user.id],
  }),
}));

export const ticketMessagesRelations = relations(ticketMessages, ({ one }) => ({
  ticket: one(tickets, {
    fields: [ticketMessages.ticketId],
    references: [tickets.id],
  }),
  author: one(user, {
    fields: [ticketMessages.authorUserId],
    references: [user.id],
  }),
}));
