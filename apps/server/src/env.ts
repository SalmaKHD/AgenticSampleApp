import { isIP } from "node:net";
import { z } from "zod";

const KNOWN_WEAK_SECRETS = new Set([
  "change-me-please",
  "password123",
  "replace-with-a-long-random-secret",
]);

const PLACEHOLDER_PATTERN =
  /(replace[-_ ]?with|change[-_ ]?me|changeme|your[-_ ]?secret|example[-_ ]?secret)/i;

function isPlaceholderOrWeakSecret(value: string): boolean {
  const normalized = value.trim().toLowerCase();
  if (KNOWN_WEAK_SECRETS.has(normalized)) return true;
  if (PLACEHOLDER_PATTERN.test(value)) return true;
  return new Set(value).size < 8;
}

function parseOrigins(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function parseTrustedProxies(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function isValidProxyEntry(entry: string): boolean {
  const [address, prefix, extra] = entry.split("/");
  if (extra !== undefined || !address) return false;
  const family = isIP(address);
  if (family === 0) return false;
  if (prefix === undefined) return true;
  if (!/^\d+$/.test(prefix)) return false;
  const bits = Number(prefix);
  return bits >= 0 && bits <= (family === 4 ? 32 : 128);
}

const baseEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_DRIVER: z.enum(["postgres", "pglite"]).default("postgres"),
  DATABASE_URL: z.string().min(1),
  PGLITE_DATA_DIR: z.string().default("./.pglite"),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32, "BETTER_AUTH_SECRET must be at least 32 characters")
    .refine(
      (value) => !isPlaceholderOrWeakSecret(value),
      "BETTER_AUTH_SECRET must be a strong random value, not a placeholder",
    ),
  BETTER_AUTH_URL: z.url().default("http://localhost:4000"),
  TRUSTED_ORIGINS: z.string().optional(),
  TRUSTED_PROXIES: z.string().optional(),
});

const envSchema = baseEnvSchema.superRefine((data, ctx) => {
  for (const entry of parseTrustedProxies(data.TRUSTED_PROXIES)) {
    if (!isValidProxyEntry(entry)) {
      ctx.addIssue({
        code: "custom",
        path: ["TRUSTED_PROXIES"],
        message: `Invalid TRUSTED_PROXIES entry "${entry}": expected an IP address or CIDR range`,
      });
    }
  }

  if (data.NODE_ENV !== "production") return;

  if (!data.BETTER_AUTH_URL.startsWith("https://")) {
    ctx.addIssue({
      code: "custom",
      path: ["BETTER_AUTH_URL"],
      message: "BETTER_AUTH_URL must use https:// in production",
    });
  }

  const origins = parseOrigins(data.TRUSTED_ORIGINS);

  if (origins.length === 0) {
    ctx.addIssue({
      code: "custom",
      path: ["TRUSTED_ORIGINS"],
      message: "TRUSTED_ORIGINS must be explicitly set in production",
    });
    return;
  }

  for (const origin of origins) {
    if (
      !origin.startsWith("https://") ||
      /\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(origin)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["TRUSTED_ORIGINS"],
        message: `Trusted origin "${origin}" must be an https origin and cannot be localhost in production`,
      });
    }
  }
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment variables:");
  console.error(z.treeifyError(parsed.error));
  process.exit(1);
}

export const env = {
  ...parsed.data,
  trustedOrigins:
    parsed.data.NODE_ENV === "production"
      ? parseOrigins(parsed.data.TRUSTED_ORIGINS)
      : parseOrigins(parsed.data.TRUSTED_ORIGINS ?? "http://localhost:5173"),
  trustedProxies: parseTrustedProxies(parsed.data.TRUSTED_PROXIES),
};
