import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadDotenv } from "dotenv";

export const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

export const TEST_ENV_FILE = path.join(
  REPO_ROOT,
  "apps",
  "server",
  ".env.test",
);

export const E2E_API_PORT = 4100;
export const E2E_WEB_PORT = 5273;
export const E2E_API_URL = `http://localhost:${E2E_API_PORT}`;
export const E2E_WEB_URL = `http://localhost:${E2E_WEB_PORT}`;

const LOCAL_DATABASE_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "::1",
  "[::1]",
]);

const REQUIRED_KEYS = [
  "DATABASE_URL",
  "BETTER_AUTH_SECRET",
  "SEED_ADMIN_EMAIL",
  "SEED_ADMIN_PASSWORD",
] as const;

export function stringEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  return Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

export function resolveBunExecutable(): string {
  if (process.env.BUN_BIN) return process.env.BUN_BIN;
  if ("bun" in process.versions) return process.execPath;

  const execPath = process.env.npm_execpath;
  if (execPath && /^bun(\.exe)?$/i.test(path.basename(execPath))) {
    return execPath;
  }

  return "bun";
}

export function quoteShellArgument(value: string): string {
  return `"${value}"`;
}

export function assertTestDatabaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("DATABASE_URL in apps/server/.env.test is not a valid URL");
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error(
      "DATABASE_URL in apps/server/.env.test must use the postgres protocol",
    );
  }

  if (!LOCAL_DATABASE_HOSTS.has(url.hostname)) {
    throw new Error(
      "DATABASE_URL in apps/server/.env.test must point to localhost",
    );
  }

  const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!/^[A-Za-z0-9_]+_test$/.test(databaseName)) {
    throw new Error(
      "DATABASE_URL in apps/server/.env.test must target a database whose name ends in _test",
    );
  }

  return databaseName;
}

function loadE2eEnv(): Record<string, string> {
  const result = loadDotenv({
    path: TEST_ENV_FILE,
    override: true,
    processEnv: {},
    quiet: true,
  });

  if (result.error) {
    throw new Error(
      `Could not load ${TEST_ENV_FILE}. Copy apps/server/.env.test.example to ` +
        "apps/server/.env.test and fill in the test-only values.",
    );
  }

  const parsed = result.parsed ?? {};
  for (const key of REQUIRED_KEYS) {
    if (!parsed[key]?.trim()) {
      throw new Error(`${TEST_ENV_FILE} is missing ${key}`);
    }
  }

  if ((parsed.BETTER_AUTH_SECRET?.length ?? 0) < 32) {
    throw new Error(
      "BETTER_AUTH_SECRET in apps/server/.env.test must be at least 32 characters",
    );
  }

  assertTestDatabaseUrl(parsed.DATABASE_URL ?? "");

  return {
    ...parsed,
    NODE_ENV: "test",
    PORT: String(E2E_API_PORT),
    DATABASE_DRIVER: "postgres",
    BETTER_AUTH_URL: E2E_API_URL,
    TRUSTED_ORIGINS: E2E_WEB_URL,
  };
}

export const testEnv = loadE2eEnv();

export const testAdmin = {
  email: testEnv.SEED_ADMIN_EMAIL!,
  password: testEnv.SEED_ADMIN_PASSWORD!,
  name: testEnv.SEED_ADMIN_NAME ?? "E2E Admin",
};
