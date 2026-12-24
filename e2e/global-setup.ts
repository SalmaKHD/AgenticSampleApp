import { spawnSync } from "node:child_process";
import path from "node:path";
import {
  REPO_ROOT,
  resolveBunExecutable,
  stringEnv,
  testEnv,
} from "./support/test-env";

export default async function globalSetup(): Promise<void> {
  const serverRoot = path.join(REPO_ROOT, "apps", "server");
  const resetScript = path.join(
    serverRoot,
    "src",
    "scripts",
    "reset-test-db.ts",
  );
  const bunExecutable = resolveBunExecutable();

  const result = spawnSync(bunExecutable, [resetScript], {
    cwd: serverRoot,
    env: { ...stringEnv(process.env), ...testEnv },
    stdio: "inherit",
  });

  if (result.error) {
    throw new Error(
      `Failed to start the test database reset with "${bunExecutable}": ${result.error.message}. ` +
        "Ensure Bun is on PATH or set BUN_BIN to the Bun executable.",
    );
  }

  if (result.status !== 0) {
    throw new Error(
      `Test database reset failed (exit code ${result.status ?? "unknown"}).`,
    );
  }
}
