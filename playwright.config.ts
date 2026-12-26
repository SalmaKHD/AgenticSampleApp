import path from "node:path";
import { defineConfig, devices } from "@playwright/test";
import {
  E2E_API_URL,
  E2E_WEB_PORT,
  E2E_WEB_URL,
  quoteShellArgument,
  REPO_ROOT,
  resolveBunExecutable,
  stringEnv,
  testEnv,
} from "./e2e/support/test-env";

const bunExecutable = quoteShellArgument(resolveBunExecutable());

const serverEnv: Record<string, string> = {
  ...stringEnv(process.env),
  ...testEnv,
};

const clientEnv: Record<string, string> = {
  ...stringEnv(process.env),
  VITE_API_PROXY_TARGET: E2E_API_URL,
  VITE_API_URL: "",
};
for (const key of [
  "DATABASE_URL",
  "BETTER_AUTH_SECRET",
  "SEED_ADMIN_EMAIL",
  "SEED_ADMIN_PASSWORD",
  "SEED_ADMIN_NAME",
]) {
  delete clientEnv[key];
}

export default defineConfig({
  testDir: "./e2e",
  testMatch: /.*\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: [
    ["list"],
    ["html", { outputFolder: "./e2e/playwright-report", open: "never" }],
  ],
  outputDir: "./e2e/test-results",
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: E2E_WEB_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: [
    {
      name: "API",
      command: `${bunExecutable} src/index.ts`,
      cwd: path.join(REPO_ROOT, "apps", "server"),
      env: serverEnv,
      url: `${E2E_API_URL}/api/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: "pipe",
      stderr: "pipe",
    },
    {
      name: "Client",
      command: `${bunExecutable} run dev -- --port ${E2E_WEB_PORT} --strictPort --bypass-lock`,
      cwd: path.join(REPO_ROOT, "apps", "client"),
      env: clientEnv,
      url: E2E_WEB_URL,
      reuseExistingServer: false,
      timeout: 120_000,
      stdout: "pipe",
      stderr: "pipe",
    },
  ],
});
