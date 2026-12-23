import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_DRIVER: z.enum(["postgres", "pglite"]).default("postgres"),
  DATABASE_URL: z.string().min(1),
  PGLITE_DATA_DIR: z.string().default("./.pglite"),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.url().default("http://localhost:4000"),
  TRUSTED_ORIGINS: z.string().default("http://localhost:5173"),
  SEED_ADMIN_EMAIL: z.email().default("admin@example.com"),
  SEED_ADMIN_PASSWORD: z.string().min(8).default("admin12345"),
  SEED_ADMIN_NAME: z.string().min(1).default("Admin"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment variables:");
  console.error(z.treeifyError(parsed.error));
  process.exit(1);
}

export const env = {
  ...parsed.data,
  trustedOrigins: parsed.data.TRUSTED_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
};
