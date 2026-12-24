import { z } from "zod";
import { passwordSchema } from "@ticket/shared";

const seedEnvSchema = z.object({
  SEED_ADMIN_EMAIL: z.email(),
  SEED_ADMIN_PASSWORD: passwordSchema,
  SEED_ADMIN_NAME: z.string().trim().min(1).max(120).default("Admin"),
});

const parsed = seedEnvSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid seed environment variables:");
  console.error(z.treeifyError(parsed.error));
  process.exit(1);
}

export const seedEnv = parsed.data;
