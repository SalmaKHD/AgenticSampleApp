import { expect, test } from "@playwright/test";
import {
  createApiContext,
  createApiContextFromCookies,
  expectDashboard,
  getSession,
  provisionAgent,
  signInViaUi,
  signOutViaUi,
  WEB_LOGIN_URL,
} from "../support/auth";
import { E2E_WEB_URL, testAdmin } from "../support/test-env";

test.describe("authentication session lifecycle", () => {
  test("admin signs in, sees role-appropriate navigation, and session persists across reload", async ({
    page,
    context,
  }) => {
    await signInViaUi(page, testAdmin.email, testAdmin.password);
    await expectDashboard(page);

    const banner = page.getByRole("banner");
    await expect(banner.getByText(testAdmin.name, { exact: true })).toBeVisible();
    await expect(banner.getByText("admin", { exact: true })).toBeVisible();

    const nav = page.getByRole("navigation");
    await expect(
      nav.getByRole("link", { name: "Tickets", exact: true }),
    ).toBeVisible();
    await expect(
      nav.getByRole("link", { name: "New ticket", exact: true }),
    ).toBeVisible();
    await expect(
      nav.getByRole("link", { name: "Change password", exact: true }),
    ).toBeVisible();
    await expect(
      nav.getByRole("link", { name: "Agents", exact: true }),
    ).toBeVisible();
    await expect(
      nav.getByRole("link", { name: "Users", exact: true }),
    ).toBeVisible();

    // The dashboard's authenticated ticket query should load seeded data.
    await expect(
      page.getByRole("link", { name: "Can't log in after password reset" }),
    ).toBeVisible();

    const cookies = await context.cookies();
    const sessionCookie = cookies.find((cookie) =>
      cookie.name.includes("session_token"),
    );
    expect(sessionCookie, "a session cookie should be issued on sign-in").toBeDefined();
    expect(sessionCookie?.httpOnly).toBe(true);
    expect(sessionCookie?.sameSite).toBe("Lax");
    expect(sessionCookie?.secure).toBe(false);
    expect((sessionCookie?.value.length ?? 0) > 0).toBe(true);

    const documentCookie = await page.evaluate(() => document.cookie);
    expect(documentCookie).not.toContain("session_token");

    await page.reload();
    await expectDashboard(page);
    await expect(
      page.getByRole("banner").getByText(testAdmin.name, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Can't log in after password reset" }),
    ).toBeVisible();
  });

  test("signing out invalidates the session on the server and blocks protected routes", async ({
    page,
    context,
  }) => {
    await signInViaUi(page, testAdmin.email, testAdmin.password);
    await expectDashboard(page);

    const cookies = await context.cookies();
    const detached = await createApiContextFromCookies(cookies);
    try {
      const sessionBefore = await getSession(detached);
      expect(sessionBefore?.user.email).toBe(testAdmin.email);
      expect((await detached.get("/api/tickets")).status()).toBe(200);

      await signOutViaUi(page);
      await expect(page).toHaveURL(WEB_LOGIN_URL);

      const sessionAfter = await getSession(detached);
      expect(sessionAfter).toBeNull();
      expect((await detached.get("/api/tickets")).status()).toBe(401);
      expect((await detached.get("/api/agents")).status()).toBe(401);

      const remainingCookies = await context.cookies();
      expect(
        remainingCookies.some(
          (cookie) =>
            cookie.name.includes("session_token") && cookie.value.length > 0,
        ),
      ).toBe(false);

      await page.goto("/");
      await expect(page).toHaveURL(WEB_LOGIN_URL);
      await page.goto("/agents");
      await expect(page).toHaveURL(WEB_LOGIN_URL);
    } finally {
      await detached.dispose();
    }
  });

  test("tampered or unknown session tokens are treated as unauthenticated", async ({
    page,
    context,
  }) => {
    const api = await createApiContext({
      Cookie: "better-auth.session_token=tampered.signature",
    });
    try {
      expect(await getSession(api)).toBeNull();
      const ticketsResponse = await api.get("/api/tickets");
      expect(ticketsResponse.status()).toBe(401);
      expect(await ticketsResponse.json()).toEqual({ error: "Unauthorized" });
    } finally {
      await api.dispose();
    }

    await context.addCookies([
      {
        name: "better-auth.session_token",
        value: "tampered.signature",
        url: E2E_WEB_URL,
      },
    ]);

    await page.goto("/");
    await expect(page).toHaveURL(WEB_LOGIN_URL);
    await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  });

  test("agent can sign in, sees agent navigation, and can sign out", async ({
    page,
  }) => {
    const agent = await provisionAgent();

    await signInViaUi(page, agent.email, agent.password);
    await expectDashboard(page);

    const banner = page.getByRole("banner");
    await expect(banner.getByText(agent.name, { exact: true })).toBeVisible();
    await expect(banner.getByText("agent", { exact: true })).toBeVisible();

    const nav = page.getByRole("navigation");
    await expect(
      nav.getByRole("link", { name: "Tickets", exact: true }),
    ).toBeVisible();
    await expect(
      nav.getByRole("link", { name: "New ticket", exact: true }),
    ).toBeVisible();
    await expect(
      nav.getByRole("link", { name: "Change password", exact: true }),
    ).toBeVisible();
    await expect(
      nav.getByRole("link", { name: "Agents", exact: true }),
    ).toHaveCount(0);
    await expect(
      nav.getByRole("link", { name: "Users", exact: true }),
    ).toHaveCount(0);

    await expect(
      page.getByRole("link", { name: "Can't log in after password reset" }),
    ).toBeVisible();

    await page.reload();
    await expectDashboard(page);
    await expect(
      page.getByRole("banner").getByText(agent.name, { exact: true }),
    ).toBeVisible();

    await signOutViaUi(page);
    await page.goto("/");
    await expect(page).toHaveURL(WEB_LOGIN_URL);
  });
});
