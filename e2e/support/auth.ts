import crypto from "node:crypto";
import {
  expect,
  request as playwrightRequest,
  type APIRequestContext,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { E2E_API_URL, E2E_WEB_URL, testAdmin } from "./test-env";

export const TRUSTED_ORIGIN = E2E_WEB_URL;
export const WEB_HOME_URL = `${E2E_WEB_URL}/`;
export const WEB_LOGIN_URL = `${E2E_WEB_URL}/login`;
export const WEB_CHANGE_PASSWORD_URL = `${E2E_WEB_URL}/change-password`;

export function apiUrl(pathname: string): string {
  return `${E2E_API_URL}${pathname}`;
}

export function jsonHeaders(origin?: string): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (origin !== undefined) {
    headers.Origin = origin;
  }
  return headers;
}

export function trustedJsonHeaders(): Record<string, string> {
  return jsonHeaders(TRUSTED_ORIGIN);
}

export function uniqueToken(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(4).toString("hex")}`;
}

export function uniqueEmail(prefix = "agent"): string {
  return `${uniqueToken(prefix)}@example.test`;
}

export function uniqueName(prefix = "E2E Agent"): string {
  return `${prefix} ${Date.now().toString(36)}-${crypto.randomBytes(3).toString("hex")}`;
}

/**
 * Generates a strong password that satisfies passwordSchema:
 * 12-128 chars, at least 3 character classes, and no common weak patterns.
 */
export function uniquePassword(prefix = "Tp"): string {
  const token = crypto.randomBytes(6).toString("hex");
  return `${prefix}!${token}A9`;
}

export async function createApiContext(
  extraHTTPHeaders?: Record<string, string>,
): Promise<APIRequestContext> {
  return playwrightRequest.newContext({
    baseURL: E2E_API_URL,
    extraHTTPHeaders,
  });
}

export async function createApiContextFromCookies(
  cookies: Awaited<ReturnType<BrowserContext["cookies"]>>,
): Promise<APIRequestContext> {
  return playwrightRequest.newContext({
    baseURL: E2E_API_URL,
    storageState: { cookies, origins: [] },
  });
}

export function postSignInViaApi(
  ctx: APIRequestContext,
  email: string,
  password: string,
  origin: string | undefined = TRUSTED_ORIGIN,
) {
  return ctx.post("/api/auth/sign-in/email", {
    headers: jsonHeaders(origin),
    data: { email, password },
  });
}

export async function signInViaApi(
  ctx: APIRequestContext,
  email: string,
  password: string,
): Promise<void> {
  const response = await postSignInViaApi(ctx, email, password);
  expect(
    response.ok(),
    `Expected API sign-in to succeed, received ${response.status()}`,
  ).toBe(true);
}

export async function signOutViaApi(ctx: APIRequestContext): Promise<void> {
  const response = await ctx.post("/api/auth/sign-out", {
    headers: trustedJsonHeaders(),
    data: {},
  });
  expect(
    response.ok(),
    `Expected API sign-out to succeed, received ${response.status()}`,
  ).toBe(true);
}

export async function withAdminApi<T>(
  callback: (ctx: APIRequestContext) => Promise<T>,
): Promise<T> {
  const ctx = await createApiContext();
  try {
    await signInViaApi(ctx, testAdmin.email, testAdmin.password);
    return await callback(ctx);
  } finally {
    await signOutViaApi(ctx).catch(() => undefined);
    await ctx.dispose();
  }
}

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: string;
  mustChangePassword?: boolean;
}

export interface SessionData {
  user: SessionUser;
  session: Record<string, unknown>;
}

export async function getSession(
  ctx: APIRequestContext,
): Promise<SessionData | null> {
  const response = await ctx.get("/api/auth/get-session");
  expect(response.status()).toBe(200);
  return (await response.json()) as SessionData | null;
}

export async function getSessionViaPage(page: Page): Promise<SessionData | null> {
  const response = await page.request.get(apiUrl("/api/auth/get-session"));
  expect(response.status()).toBe(200);
  return (await response.json()) as SessionData | null;
}

export interface CreatedAgent {
  id: string;
  name: string;
  email: string;
  role: string;
}

export async function createAgentViaApi(
  adminCtx: APIRequestContext,
  input: { name: string; email: string; password: string },
): Promise<CreatedAgent> {
  const response = await adminCtx.post("/api/agents", {
    headers: trustedJsonHeaders(),
    data: input,
  });
  expect(
    response.status(),
    "Creating an agent via the admin API should return 201",
  ).toBe(201);
  return (await response.json()) as CreatedAgent;
}

export interface ProvisionedAgent extends CreatedAgent {
  /** The password that currently signs the agent in. */
  password: string;
  /** The initial temporary password assigned at creation. */
  temporaryPassword: string;
}

/**
 * Creates a uniquely named/emailed agent through the admin API.
 * By default the agent completes the forced first-login password change so it
 * is ready for normal sign-in tests; pass `ready: false` to keep the temporary
 * password and the mustChangePassword flag for forced-change flows.
 */
export async function provisionAgent(
  options: { name?: string; ready?: boolean } = {},
): Promise<ProvisionedAgent> {
  const email = uniqueEmail();
  const name = options.name ?? uniqueName();
  const temporaryPassword = uniquePassword("Temp");
  const finalPassword = uniquePassword("Ready");
  const ready = options.ready ?? true;

  const created = await withAdminApi((adminCtx) =>
    createAgentViaApi(adminCtx, {
      name,
      email,
      password: temporaryPassword,
    }),
  );

  if (!ready) {
    return {
      ...created,
      password: temporaryPassword,
      temporaryPassword,
    };
  }

  const agentCtx = await createApiContext();
  try {
    await signInViaApi(agentCtx, email, temporaryPassword);
    const response = await agentCtx.post("/api/auth/change-password", {
      headers: trustedJsonHeaders(),
      data: {
        currentPassword: temporaryPassword,
        newPassword: finalPassword,
        revokeOtherSessions: true,
      },
    });
    expect(
      response.status(),
      "Provisioned agent should be able to replace its temporary password",
    ).toBe(200);
  } finally {
    await signOutViaApi(agentCtx).catch(() => undefined);
    await agentCtx.dispose();
  }

  return { ...created, password: finalPassword, temporaryPassword };
}

export async function fillLoginForm(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
}

export async function gotoLogin(page: Page): Promise<void> {
  await page.goto("/login");
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
}

export async function signInViaUi(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await gotoLogin(page);
  await fillLoginForm(page, email, password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function expectDashboard(page: Page): Promise<void> {
  await expect(page).toHaveURL(WEB_HOME_URL);
  await expect(
    page.getByRole("heading", { name: "Tickets", exact: true }),
  ).toBeVisible();
}

export async function expectChangePasswordPage(page: Page): Promise<void> {
  await expect(page).toHaveURL(WEB_CHANGE_PASSWORD_URL);
  await expect(
    page.getByLabel("Current password", { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel("New password", { exact: true })).toBeVisible();
  await expect(
    page.getByLabel("Confirm new password", { exact: true }),
  ).toBeVisible();
}

export async function fillChangePasswordForm(
  page: Page,
  values: { current: string; next: string; confirm?: string },
): Promise<void> {
  await page
    .getByLabel("Current password", { exact: true })
    .fill(values.current);
  await page.getByLabel("New password", { exact: true }).fill(values.next);
  await page
    .getByLabel("Confirm new password", { exact: true })
    .fill(values.confirm ?? values.next);
}

export async function submitChangePassword(
  page: Page,
  values: { current: string; next: string; confirm?: string },
): Promise<void> {
  await fillChangePasswordForm(page, values);
  await page.getByRole("button", { name: "Update password" }).click();
}

export async function signOutViaUi(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(WEB_LOGIN_URL);
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
}
