import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { closeDb, db, pglite } from "../db";

const migrationsDir = path.resolve(import.meta.dir, "../../drizzle");

if (pglite) {
  await pglite.exec(`
    CREATE TABLE IF NOT EXISTS _app_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    );
  `);

  const applied = await pglite.query<{ name: string }>(
    "SELECT name FROM _app_migrations",
  );
  const appliedNames = new Set(applied.rows.map((row) => row.name));

  const files = (await readdir(migrationsDir))
    .filter((file) => file.endsWith(".sql"))
    .sort();

  for (const file of files) {
    if (appliedNames.has(file)) {
      console.log(`Skipping ${file} (already applied)`);
      continue;
    }

    const sqlText = await readFile(path.join(migrationsDir, file), "utf8");
    await pglite.exec(sqlText);
    await pglite.query("INSERT INTO _app_migrations (name) VALUES ($1)", [file]);
    console.log(`Applied ${file}`);
  }
} else {
  const { migrate } = await import("drizzle-orm/node-postgres/migrator");
  await migrate(db, { migrationsFolder: migrationsDir });
  console.log("Applied migrations");
}

await closeDb();
