import { expect, test } from "@playwright/test";
import {
  createAgentViaApi,
  createApiContext,
  expectChangePasswordPage,
  expectDashboard,
  getSession,
  provisionAgent,
  signInViaApi,
  signInViaUi,
  signOutViaUi,
  trustedJsonHeaders,
  uniqueEmail,
  uniqueName,
  uniquePassword,
  WEB_HOME_URL,
  withAdminApi,
} from "../support/auth";
import { E2E_WEB_URL, testAdmin } from "../support/test-env";

test.describe("role-based access control", () => {
  test("agents cannot reach admin pages and do not see admin navigation", async ({
    page,
  }) => {
    const agent = await provisionAgent();

    await signInViaUi(page, agent.email, agent.password);
    await expectDashboard(page);

    const nav = page.getByRole("navigation");
    await expect(
      nav.getByRole("link", { name: "Agents", exact: true }),
    ).toHaveCount(0);
    await expect(
      nav.getByRole("link", { name: "Users", exact: true }),
    ).toHaveCount(0);

    await page.goto("/agents");
    await expect(page).toHaveURL(WEB_HOME_URL);
    await expect(
      page.getByRole("heading", { name: "Tickets", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Agents", exact: true }),
    ).toHaveCount(0);

    await page.goto("/users");
    await expect(page).toHaveURL(WEB_HOME_URL);
    await expect(
      page.getByRole("heading", { name: "Tickets", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Users", exact: true }),
    ).toHaveCount(0);
  });

  test("admins can navigate to and reload admin-only pages", async ({ page }) => {
    await signInViaUi(page, testAdmin.email, testAdmin.password);
    await expectDashboard(page);

    const nav = page.getByRole("navigation");

    await nav.getByRole("link", { name: "Agents", exact: true }).click();
    await expect(page).toHaveURL(`${E2E_WEB_URL}/agents`);
    await expect(
      page.getByRole("heading", { name: "Agents", exact: true }),
    ).toBeVisible();

    await nav.getByRole("link", { name: "Users", exact: true }).click();
    await expect(page).toHaveURL(`${E2E_WEB_URL}/users`);
    await expect(
      page.getByRole("heading", { name: "Users", exact: true }),
    ).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(`${E2E_WEB_URL}/users`);
    await expect(
      page.getByRole("heading", { name: "Users", exact: true }),
    ).toBeVisible();
  });

  test("agent sessions are limited to non-admin API routes", async () => {
    const agent = await provisionAgent();
    const ctx = await createApiContext();
    try {
      await signInViaApi(ctx, agent.email, agent.password);

      const session = await getSession(ctx);
      expect(session?.user.role).toBe("agent");
      expect(session?.user.mustChangePassword).toBe(false);

      const ticketsResponse = await ctx.get("/api/tickets");
      expect(ticketsResponse.status()).toBe(200);
      const tickets = (await ticketsResponse.json()) as unknown[];
      expect(Array.isArray(tickets)).toBe(true);

      const usersResponse = await ctx.get("/api/users");
      expect(usersResponse.status()).toBe(200);
      const users = (await usersResponse.json()) as Array<Record<string, unknown>>;
      expect(Array.isArray(users)).toBe(true);
      for (const user of users) {
        expect(Object.keys(user).sort()).toEqual(["id", "name", "role"]);
      }
      const self = users.find((user) => user.id === agent.id);
      expect(self).toEqual({ id: agent.id, name: agent.name, role: "agent" });

      const agentsResponse = await ctx.get("/api/agents");
      expect(agentsResponse.status()).toBe(403);
      expect(await agentsResponse.json()).toEqual({ error: "Forbidden" });

      const createResponse = await ctx.post("/api/agents", {
        headers: trustedJsonHeaders(),
        data: {
          name: uniqueName("Blocked Agent"),
          email: uniqueEmail("blocked"),
          password: uniquePassword("Blocked"),
        },
      });
      expect(createResponse.status()).toBe(403);
      expect(await createResponse.json()).toEqual({ error: "Forbidden" });
    } finally {
      await ctx.dispose();
    }
  });

  test("admin APIs list agents and return only minimal assignee data", async () => {
    const agent = await provisionAgent();

    await withAdminApi(async (adminCtx) => {
      const agentsResponse = await adminCtx.get("/api/agents");
      expect(agentsResponse.status()).toBe(200);
      const agents = (await agentsResponse.json()) as Array<
        Record<string, unknown>
      >;
      expect(agents.length).toBeGreaterThan(0);
      expect(agents.every((item) => item.role === "agent")).toBe(true);
      expect(agents.some((item) => item.email === testAdmin.email)).toBe(false);
      expect(agents.find((item) => item.id === agent.id)).toEqual({
        id: agent.id,
        name: agent.name,
        email: agent.email,
        role: "agent",
      });

      const usersResponse = await adminCtx.get("/api/users");
      expect(usersResponse.status()).toBe(200);
      const users = (await usersResponse.json()) as Array<
        Record<string, unknown>
      >;
      for (const user of users) {
        expect(Object.keys(user).sort()).toEqual(["id", "name", "role"]);
      }
      expect(users.some((user) => user.id === agent.id)).toBe(true);
      expect(users.some((user) => user.name === testAdmin.name)).toBe(true);
    });
  });

  test("unauthenticated API requests are rejected", async () => {
    const ctx = await createApiContext();
    try {
      const sessionResponse = await ctx.get("/api/auth/get-session");
      expect(sessionResponse.status()).toBe(200);
      expect(await sessionResponse.json()).toBeNull();

      const ticketId = "123e4567-e89b-12d3-a456-426614174000";
      const responses = await Promise.all([
        ctx.get("/api/tickets"),
        ctx.get(`/api/tickets/${ticketId}`),
        ctx.get("/api/users"),
        ctx.get("/api/agents"),
        ctx.post("/api/agents", {
          headers: trustedJsonHeaders(),
          data: {
            name: "No Session",
            email: uniqueEmail("no-session"),
            password: uniquePassword("NoSession"),
          },
        }),
        ctx.patch(`/api/tickets/${ticketId}`, {
          headers: trustedJsonHeaders(),
          data: { status: "closed" },
        }),
        ctx.post(`/api/tickets/${ticketId}/messages`, {
          headers: trustedJsonHeaders(),
          data: { body: "hello" },
        }),
      ]);

      for (const response of responses) {
        expect(response.status()).toBe(401);
        expect(await response.json()).toEqual({ error: "Unauthorized" });
      }

      const changePasswordResponse = await ctx.post("/api/auth/change-password", {
        headers: trustedJsonHeaders(),
        data: {
          currentPassword: "wrong-current-password",
          newPassword: uniquePassword("Next"),
        },
      });
      expect(changePasswordResponse.ok()).toBe(false);
      expect(await getSession(ctx)).toBeNull();
    } finally {
      await ctx.dispose();
    }
  });

  test("admin can create an agent through the Agents page and the new account must rotate its password", async ({
    page,
  }) => {
    const agentName = uniqueName("UI Agent");
    const email = uniqueEmail("ui-agent");
    const temporaryPassword = uniquePassword("UiTemp");

    await signInViaUi(page, testAdmin.email, testAdmin.password);
    await expectDashboard(page);
    await page
      .getByRole("navigation")
      .getByRole("link", { name: "Agents", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Agents", exact: true }),
    ).toBeVisible();

    await page.getByLabel("Name", { exact: true }).fill(agentName);
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page
      .getByLabel("Temporary password", { exact: true })
      .fill(temporaryPassword);
    await page.getByRole("button", { name: "Create agent" }).click();

    const row = page.getByRole("row").filter({ hasText: email });
    await expect(row).toBeVisible();
    await expect(row).toContainText(agentName);
    await expect(row).toContainText("agent");

    await expect(page.getByLabel("Name", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Email", { exact: true })).toHaveValue("");
    await expect(
      page.getByLabel("Temporary password", { exact: true }),
    ).toHaveValue("");

    await signOutViaUi(page);
    await signInViaUi(page, email, temporaryPassword);
    await expectChangePasswordPage(page);
    await expect(
      page.getByText(/Your account uses a temporary password/),
    ).toBeVisible();
  });

  test("Agents page surfaces duplicate email and password policy errors", async ({
    page,
  }) => {
    const existingAgent = await provisionAgent();

    await signInViaUi(page, testAdmin.email, testAdmin.password);
    await expectDashboard(page);
    await page
      .getByRole("navigation")
      .getByRole("link", { name: "Agents", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Agents", exact: true }),
    ).toBeVisible();

    await page.getByLabel("Name", { exact: true }).fill(uniqueName("Duplicate"));
    await page.getByLabel("Email", { exact: true }).fill(existingAgent.email);
    await page
      .getByLabel("Temporary password", { exact: true })
      .fill(uniquePassword("Duplicate"));
    await page.getByRole("button", { name: "Create agent" }).click();
    await expect(
      page.getByText("An account with this email already exists", {
        exact: true,
      }),
    ).toBeVisible();

    const weakEmail = uniqueEmail("weak-ui-agent");
    await page.getByLabel("Name", { exact: true }).fill(uniqueName("Weak"));
    await page.getByLabel("Email", { exact: true }).fill(weakEmail);
    await page
      .getByLabel("Temporary password", { exact: true })
      .fill("alllowercaseonly");
    await page.getByRole("button", { name: "Create agent" }).click();
    await expect(page.getByText("Invalid input", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("row").filter({ hasText: weakEmail }),
    ).toHaveCount(0);
  });

  test("agent creation API validates input and rejects duplicate emails", async () => {
    await withAdminApi(async (adminCtx) => {
      const mixedEmail = uniqueEmail("MixedCase");
      const validPassword = uniquePassword("Create");
      const created = await createAgentViaApi(adminCtx, {
        name: uniqueName("API Agent"),
        email: mixedEmail,
        password: validPassword,
      });
      expect(created.role).toBe("agent");
      expect(created.email).toBe(mixedEmail.toLowerCase());

      const duplicateResponse = await adminCtx.post("/api/agents", {
        headers: trustedJsonHeaders(),
        data: {
          name: uniqueName("Duplicate Agent"),
          email: mixedEmail,
          password: uniquePassword("Duplicate"),
        },
      });
      expect(duplicateResponse.status()).toBe(409);
      expect(await duplicateResponse.json()).toEqual({
        error: "An account with this email already exists",
      });

      const caseVariantDuplicate = await adminCtx.post("/api/agents", {
        headers: trustedJsonHeaders(),
        data: {
          name: uniqueName("Case Duplicate"),
          email: mixedEmail.toUpperCase(),
          password: uniquePassword("Duplicate"),
        },
      });
      expect(caseVariantDuplicate.status()).toBe(409);

      const invalidCases: Array<{
        label: string;
        field: string;
        message?: string;
        trackedEmail: string | null;
        data: Record<string, unknown>;
      }> = [];
      const addCase = (
        label: string,
        field: string,
        message: string | undefined,
        trackedEmail: string | null,
        email: string,
        password: string,
        name = "Invalid",
      ) => {
        invalidCases.push({
          label,
          field,
          message,
          trackedEmail,
          data: { name, email, password },
        });
      };

      const shortEmail = uniqueEmail("invalid-short");
      addCase(
        "short password",
        "password",
        "at least 12 characters",
        shortEmail,
        shortEmail,
        "short",
      );
      const longEmail = uniqueEmail("invalid-long");
      addCase(
        "long password",
        "password",
        "at most 128 characters",
        longEmail,
        longEmail,
        `${uniquePassword("Long")}${"x".repeat(140)}`,
      );
      const classesEmail = uniqueEmail("invalid-classes");
      addCase(
        "too few character classes",
        "password",
        "at least 3 of",
        classesEmail,
        classesEmail,
        "alllowercaseonly",
      );
      const bannedEmail = uniqueEmail("invalid-banned");
      addCase(
        "banned pattern",
        "password",
        "less common password",
        bannedEmail,
        bannedEmail,
        "MyPassword!2345",
      );
      addCase(
        "invalid email",
        "email",
        undefined,
        null,
        "not-an-email",
        uniquePassword("Invalid"),
      );
      const missingNameEmail = uniqueEmail("invalid-name");
      addCase(
        "missing name",
        "name",
        undefined,
        missingNameEmail,
        missingNameEmail,
        uniquePassword("Invalid"),
        "",
      );

      for (const testCase of invalidCases) {
        const response = await adminCtx.post("/api/agents", {
          headers: trustedJsonHeaders(),
          data: testCase.data,
        });
        expect(
          response.status(),
          `Invalid case "${testCase.label}" should return 400`,
        ).toBe(400);
        const body = (await response.json()) as {
          error: string;
          details: Array<{ path?: Array<string | number>; message?: string }>;
        };
        expect(body.error).toBe("Invalid input");
        const matchingIssue = body.details.some(
          (issue) =>
            issue.path?.includes(testCase.field) &&
            (!testCase.message ||
              (issue.message ?? "").includes(testCase.message)),
        );
        expect(
          matchingIssue,
          `Invalid case "${testCase.label}" should report a ${testCase.field} issue`,
        ).toBe(true);
      }

      const agentsResponse = await adminCtx.get("/api/agents");
      const agents = (await agentsResponse.json()) as Array<{
        email: string;
      }>;
      const emails = new Set(agents.map((item) => item.email));
      expect(emails.has(mixedEmail.toLowerCase())).toBe(true);
      expect(emails.has("not-an-email")).toBe(false);
      for (const testCase of invalidCases) {
        if (testCase.trackedEmail) {
          expect(emails.has(testCase.trackedEmail)).toBe(false);
        }
      }
    });
  });
});
