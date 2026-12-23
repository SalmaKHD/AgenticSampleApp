import { eq, sql } from "drizzle-orm";
import { hashPassword } from "better-auth/crypto";
import { closeDb, db } from "../db";
import { account, user } from "../db/auth-schema";
import { ticketMessages, tickets } from "../db/tickets";
import { env } from "../env";

async function seedAdmin() {
  const [existing] = await db
    .select()
    .from(user)
    .where(eq(user.email, env.SEED_ADMIN_EMAIL))
    .limit(1);

  if (existing) {
    if (existing.role !== "admin") {
      await db
        .update(user)
        .set({ role: "admin" })
        .where(eq(user.id, existing.id));
      console.log(`Promoted existing user ${existing.email} to admin`);
    } else {
      console.log(`Admin ${existing.email} already exists`);
    }
    return existing.id;
  }

  const id = crypto.randomUUID();
  const now = new Date();
  const passwordHash = await hashPassword(env.SEED_ADMIN_PASSWORD);

  await db.transaction(async (tx) => {
    await tx.insert(user).values({
      id,
      name: env.SEED_ADMIN_NAME,
      email: env.SEED_ADMIN_EMAIL,
      emailVerified: true,
      role: "admin",
      createdAt: now,
      updatedAt: now,
    });

    await tx.insert(account).values({
      id: crypto.randomUUID(),
      accountId: id,
      providerId: "credential",
      userId: id,
      password: passwordHash,
      createdAt: now,
      updatedAt: now,
    });
  });

  console.log(`Created admin ${env.SEED_ADMIN_EMAIL}`);
  return id;
}

async function seedSampleTickets(adminId: string) {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(tickets);

  if ((row?.count ?? 0) > 0) {
    console.log("Tickets already exist, skipping sample tickets");
    return;
  }

  const samples = [
    {
      subject: "Can't log in after password reset",
      body: "Hi, I reset my password twice but the login page still says my credentials are invalid. Can you help?",
      customerName: "Maya Chen",
      customerEmail: "maya.chen@example.com",
      status: "open" as const,
      category: "technical" as const,
      assignedToUserId: null,
      reply:
        "Hi Maya, thanks for reaching out. Could you try clearing your browser cache and signing in again? If it still fails, we'll take a closer look.",
    },
    {
      subject: "Duplicate charge on my last invoice",
      body: "I was charged twice for the same month. I'd like a refund for the duplicate charge, please.",
      customerName: "Daniel Okafor",
      customerEmail: "daniel.okafor@example.com",
      status: "resolved" as const,
      category: "refund" as const,
      assignedToUserId: adminId,
      reply:
        "Hi Daniel, you're right — I can see the duplicate charge. I've submitted the refund and it should appear within 5 business days. Sorry for the trouble!",
    },
    {
      subject: "Do you offer annual billing?",
      body: "We're evaluating your product for our team. Is there an annual plan with a discount?",
      customerName: "Priya Nair",
      customerEmail: "priya.nair@example.com",
      status: "closed" as const,
      category: "general" as const,
      assignedToUserId: adminId,
      reply:
        "Hi Priya, yes — annual billing saves 20% compared to monthly. Happy to walk you through the plans if that helps.",
    },
  ];

  for (const sample of samples) {
    const [ticket] = await db
      .insert(tickets)
      .values({
        subject: sample.subject,
        body: sample.body,
        customerName: sample.customerName,
        customerEmail: sample.customerEmail,
        status: sample.status,
        category: sample.category,
        assignedToUserId: sample.assignedToUserId,
      })
      .returning();

    if (!ticket) continue;

    await db.insert(ticketMessages).values([
      {
        ticketId: ticket.id,
        direction: "inbound",
        body: sample.body,
        authorName: sample.customerName,
      },
      {
        ticketId: ticket.id,
        direction: "outbound",
        body: sample.reply,
        authorUserId: adminId,
        authorName: env.SEED_ADMIN_NAME,
      },
    ]);
  }

  console.log(`Seeded ${samples.length} sample tickets`);
}

const adminId = await seedAdmin();
await seedSampleTickets(adminId);
await closeDb();
