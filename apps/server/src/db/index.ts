import { PGlite } from "@electric-sql/pglite";
import {
  drizzle as drizzlePg,
  type NodePgDatabase,
} from "drizzle-orm/node-postgres";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { Pool } from "pg";
import { env } from "../env";
import * as schema from "./schema";

/**
 * The query surface is identical for both drivers for everything this app uses,
 * so code is typed against the node-postgres database and PGlite is cast to it.
 * PGlite (embedded Postgres) is a dev fallback when Docker is unavailable.
 */
export type Database = NodePgDatabase<typeof schema>;

export const pool =
  env.DATABASE_DRIVER === "postgres"
    ? new Pool({ connectionString: env.DATABASE_URL })
    : null;

export const pglite =
  env.DATABASE_DRIVER === "pglite" ? new PGlite(env.PGLITE_DATA_DIR) : null;

export const db: Database = (
  pool
    ? drizzlePg(pool, { schema })
    : drizzlePglite(pglite as PGlite, { schema })
) as unknown as Database;

export async function closeDb() {
  await pool?.end();
  await pglite?.close();
}
