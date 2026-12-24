import { spawnSync } from "node:child_process";
import path from "node:path";
import { config as loadDotenv } from "dotenv";
import { Client } from "pg";

const serverRoot = path.resolve(import.meta.dir, "../..");
const envFile = path.join(serverRoot, ".env.test");

const LOCAL_DATABASE_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "::1",
  "[::1]",
]);

const loaded = loadDotenv({
  path: envFile,
  override: true,
  quiet: true,
});

if (loaded.error) {
  throw new Error(
    `Could not load ${envFile}. Copy apps/server/.env.test.example to ` +
      "apps/server/.env.test and fill in the test-only values.",
  );
}

function readTestDatabaseConfig(): {
  databaseUrl: string;
  databaseName: string;
  host: string;
  port: string;
} {
  if (!process.versions.bun) {
    throw new Error("The test database reset script must be run with Bun");
  }

  if (process.env.NODE_ENV !== "test") {
    throw new Error("NODE_ENV must be \"test\" before resetting the test database");
  }

  if (process.env.DATABASE_DRIVER !== "postgres") {
    throw new Error("The test database reset requires DATABASE_DRIVER=postgres");
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(`DATABASE_URL is missing from ${envFile}`);
  }

  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error(`DATABASE_URL in ${envFile} is not a valid URL`);
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error(`DATABASE_URL in ${envFile} must use the postgres protocol`);
  }

  if (!LOCAL_DATABASE_HOSTS.has(url.hostname)) {
    throw new Error(
      "Refusing to reset a test database that is not on localhost",
    );
  }

  const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!/^[A-Za-z0-9_]+_test$/.test(databaseName)) {
    throw new Error(
      `Refusing to reset database "${databaseName}": the name must end in _test`,
    );
  }

  return {
    databaseUrl,
    databaseName,
    host: url.hostname,
    port: url.port || "5432",
  };
}

async function ensureTestDatabase(
  databaseUrl: string,
  databaseName: string,
  host: string,
  port: string,
): Promise<void> {
  const maintenanceUrl = new URL(databaseUrl);
  maintenanceUrl.pathname = "/postgres";

  const maintenance = new Client({ connectionString: maintenanceUrl.toString() });
  await maintenance.connect();
  try {
    const existing = await maintenance.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [databaseName],
    );

    if (existing.rowCount === 0) {
      await maintenance.query(`CREATE DATABASE "${databaseName}"`);
      console.log(
        `[test-db] Created database ${databaseName} on ${host}:${port}`,
      );
    }
  } finally {
    await maintenance.end();
  }

  const testClient = new Client({ connectionString: databaseUrl });
  await testClient.connect();
  try {
    await testClient.query("DROP SCHEMA IF EXISTS drizzle CASCADE");
    await testClient.query("DROP SCHEMA IF EXISTS public CASCADE");
    await testClient.query("CREATE SCHEMA public");
  } finally {
    await testClient.end();
  }

  console.log(
    `[test-db] Reset schemas in ${databaseName} on ${host}:${port}`,
  );
}

function runServerScript(relativePath: string): void {
  const result = spawnSync(
    process.execPath,
    [path.join(serverRoot, relativePath)],
    {
      cwd: serverRoot,
      env: process.env,
      stdio: "inherit",
    },
  );

  if (result.error) {
    throw result.error;
  }

  if (result.status !== 0) {
    throw new Error(
      `${relativePath} exited with code ${result.status ?? "unknown"}`,
    );
  }
}

async function main(): Promise<void> {
  const { databaseUrl, databaseName, host, port } = readTestDatabaseConfig();

  await ensureTestDatabase(databaseUrl, databaseName, host, port);

  console.log("[test-db] Applying migrations...");
  runServerScript("src/scripts/migrate.ts");

  console.log("[test-db] Seeding admin and sample tickets...");
  runServerScript("src/scripts/seed.ts");

  console.log(`[test-db] ${databaseName} is reset, migrated, and seeded.`);
}

try {
  await main();
} catch (error) {
  console.error(
    `[test-db] Failed: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = 1;
}
