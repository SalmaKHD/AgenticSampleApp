import { and, eq } from "drizzle-orm";
import { USER_ROLE } from "@ticket/shared";
import { hashPassword } from "better-auth/crypto";
import { closeDb, db } from "../db";
import { account, session, user } from "../db/auth-schema";
import { seedEnv } from "../seed-env";

export async function seedAdmin() {
  const email = seedEnv.SEED_ADMIN_EMAIL.trim().toLowerCase();
  const now = new Date();
  const passwordHash = await hashPassword(seedEnv.SEED_ADMIN_PASSWORD);

  const [existing] = await db
    .select()
    .from(user)
    .where(eq(user.email, email))
    .limit(1);

  if (existing) {
    if (existing.role !== USER_ROLE.ADMIN) {
      throw new Error(
        `Refusing to promote existing account ${email} (current role: ${existing.role}) to admin. ` +
          "Resolve the account manually or choose a different SEED_ADMIN_EMAIL.",
      );
    }

    await db.transaction(async (tx) => {
      await tx
        .update(user)
        .set({
          name: seedEnv.SEED_ADMIN_NAME,
          emailVerified: true,
          role: USER_ROLE.ADMIN,
          mustChangePassword: false,
          updatedAt: now,
        })
        .where(eq(user.id, existing.id));

      const [credential] = await tx
        .select()
        .from(account)
        .where(
          and(
            eq(account.userId, existing.id),
            eq(account.providerId, "credential"),
          ),
        )
        .limit(1);

      if (credential) {
        await tx
          .update(account)
          .set({ password: passwordHash, updatedAt: now })
          .where(eq(account.id, credential.id));
      } else {
        await tx.insert(account).values({
          id: crypto.randomUUID(),
          accountId: existing.id,
          providerId: "credential",
          userId: existing.id,
          password: passwordHash,
          createdAt: now,
          updatedAt: now,
        });
      }

      // Rotating a seeded admin credential invalidates all existing sessions.
      await tx.delete(session).where(eq(session.userId, existing.id));
    });

    console.log(`Ensured admin ${email}`);
    return existing.id;
  }

  const id = crypto.randomUUID();

  await db.transaction(async (tx) => {
    await tx.insert(user).values({
      id,
      name: seedEnv.SEED_ADMIN_NAME,
      email,
      emailVerified: true,
      role: USER_ROLE.ADMIN,
      mustChangePassword: false,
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

  console.log(`Created admin ${email}`);
  return id;
}

if (import.meta.main) {
  try {
    await seedAdmin();
  } finally {
    await closeDb();
  }
}
