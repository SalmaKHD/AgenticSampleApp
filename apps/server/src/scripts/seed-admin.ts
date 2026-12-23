import { and, eq } from "drizzle-orm";
import { USER_ROLE } from "@ticket/shared";
import { hashPassword } from "better-auth/crypto";
import { closeDb, db } from "../db";
import { account, user } from "../db/auth-schema";
import { env } from "../env";

export async function seedAdmin() {
  const email = env.SEED_ADMIN_EMAIL.trim().toLowerCase();
  const now = new Date();
  const passwordHash = await hashPassword(env.SEED_ADMIN_PASSWORD);

  const [existing] = await db
    .select()
    .from(user)
    .where(eq(user.email, email))
    .limit(1);

  if (existing) {
    await db.transaction(async (tx) => {
      await tx
        .update(user)
        .set({
          name: env.SEED_ADMIN_NAME,
          emailVerified: true,
          role: USER_ROLE.ADMIN,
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
    });

    console.log(`Ensured admin ${email}`);
    return existing.id;
  }

  const id = crypto.randomUUID();

  await db.transaction(async (tx) => {
    await tx.insert(user).values({
      id,
      name: env.SEED_ADMIN_NAME,
      email,
      emailVerified: true,
      role: USER_ROLE.ADMIN,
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
