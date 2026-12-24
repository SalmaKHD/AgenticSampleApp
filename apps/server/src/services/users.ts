import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { USER_ROLE, USER_ROLE_VALUES } from "@ticket/shared";
import { hashPassword } from "better-auth/crypto";
import { db } from "../db";
import { account, user } from "../db/auth-schema";

export interface CreateAgentInput {
  name: string;
  email: string;
  password: string;
}

export class DuplicateEmailError extends Error {
  constructor() {
    super("An account with this email already exists");
    this.name = "DuplicateEmailError";
  }
}

export async function listAgents() {
  return db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    })
    .from(user)
    .where(eq(user.role, USER_ROLE.AGENT))
    .orderBy(user.name);
}

export async function listAssignees() {
  return db
    .select({
      id: user.id,
      name: user.name,
      role: user.role,
    })
    .from(user)
    .where(
      and(
        inArray(user.role, [...USER_ROLE_VALUES]),
        or(eq(user.banned, false), isNull(user.banned)),
      ),
    )
    .orderBy(user.name);
}

export async function findAssignableUserById(id: string) {
  const [found] = await db
    .select({ id: user.id })
    .from(user)
    .where(
      and(
        eq(user.id, id),
        inArray(user.role, [...USER_ROLE_VALUES]),
        or(eq(user.banned, false), isNull(user.banned)),
      ),
    )
    .limit(1);

  return found ?? null;
}

export async function createAgent(input: CreateAgentInput) {
  const existing = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, input.email.toLowerCase()))
    .limit(1);

  if (existing.length > 0) {
    throw new DuplicateEmailError();
  }

  const id = crypto.randomUUID();
  const now = new Date();
  const passwordHash = await hashPassword(input.password);

  await db.transaction(async (tx) => {
    await tx.insert(user).values({
      id,
      name: input.name,
      email: input.email.toLowerCase(),
      emailVerified: true,
      role: USER_ROLE.AGENT,
      mustChangePassword: true,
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

  return {
    id,
    name: input.name,
    email: input.email.toLowerCase(),
    role: USER_ROLE.AGENT,
  };
}

export async function findUserById(id: string) {
  const [found] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    })
    .from(user)
    .where(and(eq(user.id, id)))
    .limit(1);

  return found ?? null;
}
