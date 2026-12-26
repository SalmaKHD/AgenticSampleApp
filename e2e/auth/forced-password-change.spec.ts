import { expect, test } from "@playwright/test";
import {
  apiUrl,
  createApiContext,
  createApiContextFromCookies,
  expectChangePasswordPage,
  expectDashboard,
  fillChangePasswordForm,
  fillLoginForm,
  getSession,
  getSessionViaPage,
  gotoLogin,
  postSignInViaApi,
  provisionAgent,
  signInViaApi,
  signInViaUi,
  signOutViaUi,
  submitChangePassword,
  trustedJsonHeaders,
  uniqueEmail,
  uniqueName,
  uniquePassword,
  WEB_HOME_URL,
  WEB_LOGIN_URL,
  withAdminApi,
} from "../support/auth";

test.describe("forced first-login password change", () => {
  test("admin-created agents are redirected to change password and blocked from app APIs", async ({
    page,
    context,
  }) => {
    const agent = await provisionAgent({ ready: false });

    await signInViaUi(page, agent.email, agent.temporaryPassword);
    await expectChangePasswordPage(page);

    await expect(
      page.getByText(/Your account uses a temporary password/),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to tickets" })).toHaveCount(
      0,
    );

    await page.goto("/");
    await expectChangePasswordPage(page);
    await page.goto("/agents");
    await expectChangePasswordPage(page);

    const api = await createApiContextFromCookies(await context.cookies());
    try {
      const session = await getSession(api);
      expect(session?.user.email).toBe(agent.email);
      expect(session?.user.mustChangePassword).toBe(true);

      const ticketId = "123e4567-e89b-12d3-a456-426614174000";
      const blockedRequests = await Promise.all([
        api.get("/api/tickets"),
        api.get(`/api/tickets/${ticketId}`),
        api.get("/api/users"),
        api.get("/api/agents"),
        api.post("/api/agents", {
          headers: trustedJsonHeaders(),
          data: {
            name: uniqueName("Blocked"),
            email: uniqueEmail("blocked"),
            password: uniquePassword("Blocked"),
          },
        }),
        api.patch(`/api/tickets/${ticketId}`, {
          headers: trustedJsonHeaders(),
          data: { status: "closed" },
        }),
        api.post(`/api/tickets/${ticketId}/messages`, {
          headers: trustedJsonHeaders(),
          data: { body: "hello" },
        }),
      ]);

      for (const response of blockedRequests) {
        expect(response.status()).toBe(403);
        expect(await response.json()).toEqual({
          error: "Password change required",
          code: "PASSWORD_CHANGE_REQUIRED",
        });
      }
    } finally {
      await api.dispose();
    }
  });

  test("the forced change form enforces password policy, confirmation, and reuse rules", async ({
    page,
    context,
  }) => {
    const agent = await provisionAgent({ ready: false });

    await signInViaUi(page, agent.email, agent.temporaryPassword);
    await expectChangePasswordPage(page);

    // Empty form validation.
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(
      page.getByText("Current password is required", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Password must be at least 12 characters", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByText("Confirm your new password", { exact: true }),
    ).toBeVisible();

    // Too short.
    await submitChangePassword(page, {
      current: agent.temporaryPassword,
      next: "short",
    });
    await expect(
      page.getByText("Password must be at least 12 characters", {
        exact: true,
      }),
    ).toBeVisible();

    // Only one character class.
    await submitChangePassword(page, {
      current: agent.temporaryPassword,
      next: "alllowercaseonly",
    });
    await expect(
      page.getByText(
        "Password must include at least 3 of: lowercase, uppercase, numbers, symbols",
        { exact: true },
      ),
    ).toBeVisible();

    // Banned common pattern.
    await submitChangePassword(page, {
      current: agent.temporaryPassword,
      next: "MyPassword!2345",
    });
    await expect(
      page.getByText("Choose a less common password", { exact: true }),
    ).toBeVisible();

    // Too long.
    await submitChangePassword(page, {
      current: agent.temporaryPassword,
      next: `Aa1!${"x".repeat(125)}`,
    });
    await expect(
      page.getByText("Password must be at most 128 characters", {
        exact: true,
      }),
    ).toBeVisible();

    // Confirmation mismatch.
    await fillChangePasswordForm(page, {
      current: agent.temporaryPassword,
      next: uniquePassword("Next"),
      confirm: uniquePassword("Other"),
    });
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(
      page.getByText("Passwords do not match", { exact: true }),
    ).toBeVisible();

    // Reusing the current password is rejected by the server.
    await submitChangePassword(page, {
      current: agent.temporaryPassword,
      next: agent.temporaryPassword,
    });
    await expect(
      page.getByText("New password must be different from the current password", {
        exact: true,
      }),
    ).toBeVisible();

    const api = await createApiContextFromCookies(await context.cookies());
    try {
      expect((await getSessionViaPage(page))?.user.mustChangePassword).toBe(true);
      expect((await getSession(api))?.user.mustChangePassword).toBe(true);

      const policyCases: Array<{
        label: string;
        currentPassword: string;
        newPassword: string;
        message: string;
        code?: string;
      }> = [
        {
          label: "short password",
          currentPassword: agent.temporaryPassword,
          newPassword: "short",
          message: "Password must be at least 12 characters",
        },
        {
          label: "low complexity",
          currentPassword: agent.temporaryPassword,
          newPassword: "alllowercaseonly",
          message:
            "Password must include at least 3 of: lowercase, uppercase, numbers, symbols",
        },
        {
          label: "banned pattern",
          currentPassword: agent.temporaryPassword,
          newPassword: "MyPassword!2345",
          message: "Choose a less common password",
        },
        {
          label: "over max length",
          currentPassword: agent.temporaryPassword,
          newPassword: `Aa1!${"x".repeat(130)}`,
          message: "Password must be at most 128 characters",
        },
        {
          label: "same as current",
          currentPassword: agent.temporaryPassword,
          newPassword: agent.temporaryPassword,
          message: "New password must be different from the current password",
        },
        {
          label: "wrong current password",
          currentPassword: uniquePassword("WrongCurrent"),
          newPassword: uniquePassword("Next"),
          message: "Invalid password",
          code: "INVALID_PASSWORD",
        },
      ];

      for (const testCase of policyCases) {
        const response = await api.post("/api/auth/change-password", {
          headers: trustedJsonHeaders(),
          data: {
            currentPassword: testCase.currentPassword,
            newPassword: testCase.newPassword,
          },
        });
        expect(
          response.status(),
          `Policy case "${testCase.label}" should be rejected`,
        ).toBe(400);
        const body = (await response.json()) as { message?: string; code?: string };
        expect(body.message).toBe(testCase.message);
        if (testCase.code) {
          expect(body.code).toBe(testCase.code);
        }
      }

      const sessionAfterFailures = await getSession(api);
      expect(sessionAfterFailures?.user.mustChangePassword).toBe(true);
      expect((await api.get("/api/tickets")).status()).toBe(403);
    } finally {
      await api.dispose();
    }
  });

  test("an agent can complete the forced password change and then use the app", async ({
    page,
  }) => {
    const agent = await provisionAgent({ ready: false });
    const newPassword = uniquePassword("Forced");

    await signInViaUi(page, agent.email, agent.temporaryPassword);
    await expectChangePasswordPage(page);

    await submitChangePassword(page, {
      current: agent.temporaryPassword,
      next: newPassword,
    });

    await expect(
      page.getByText("Password updated. Other sessions have been signed out.", {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      page.getByText(/Your account uses a temporary password/),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Back to tickets" }),
    ).toBeVisible();
    await expect(
      page.getByLabel("Current password", { exact: true }),
    ).toHaveValue("");
    await expect(page.getByLabel("New password", { exact: true })).toHaveValue(
      "",
    );
    await expect(
      page.getByLabel("Confirm new password", { exact: true }),
    ).toHaveValue("");

    const sessionAfterChange = await getSessionViaPage(page);
    expect(sessionAfterChange?.user.mustChangePassword).toBe(false);

    await page.reload();
    await expectChangePasswordPage(page);
    await expect(
      page.getByText(/Your account uses a temporary password/),
    ).toHaveCount(0);
    await expect(
      page.getByRole("link", { name: "Back to tickets" }),
    ).toBeVisible();

    await page.getByRole("link", { name: "Back to tickets" }).click();
    await expect(page).toHaveURL(WEB_HOME_URL);
    await expect(
      page.getByRole("heading", { name: "Tickets", exact: true }),
    ).toBeVisible();

    const ticketsResponse = await page.request.get(apiUrl("/api/tickets"));
    expect(ticketsResponse.status()).toBe(200);
    const usersResponse = await page.request.get(apiUrl("/api/users"));
    expect(usersResponse.status()).toBe(200);
    const agentsResponse = await page.request.get(apiUrl("/api/agents"));
    expect(agentsResponse.status()).toBe(403);
    expect(await agentsResponse.json()).toEqual({ error: "Forbidden" });

    await signOutViaUi(page);

    await gotoLogin(page);
    await fillLoginForm(page, agent.email, agent.temporaryPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByText("Invalid email or password", { exact: true }),
    ).toBeVisible();
    await expect(page).toHaveURL(WEB_LOGIN_URL);

    await fillLoginForm(page, agent.email, newPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expectDashboard(page);
  });

  test("admin password reset revokes active sessions and forces another rotation", async () => {
    const agent = await provisionAgent();
    const agentCtx = await createApiContext();
    try {
      await signInViaApi(agentCtx, agent.email, agent.password);
      expect((await getSession(agentCtx))?.user.mustChangePassword).toBe(false);
      expect((await agentCtx.get("/api/tickets")).status()).toBe(200);

      await withAdminApi(async (adminCtx) => {
        const weakReset = await adminCtx.post(
          "/api/auth/admin/set-user-password",
          {
            headers: trustedJsonHeaders(),
            data: { userId: agent.id, newPassword: "short" },
          },
        );
        expect(weakReset.status()).toBe(400);
        expect(await weakReset.json()).toEqual({
          message: "Password must be at least 12 characters",
        });

        // A rejected reset must not revoke the agent's current session.
        expect((await getSession(agentCtx))?.user.email).toBe(agent.email);
        expect((await agentCtx.get("/api/tickets")).status()).toBe(200);

        const resetPassword = uniquePassword("Reset");
        const resetResponse = await adminCtx.post(
          "/api/auth/admin/set-user-password",
          {
            headers: trustedJsonHeaders(),
            data: { userId: agent.id, newPassword: resetPassword },
          },
        );
        expect(resetResponse.status()).toBe(200);
        expect(await resetResponse.json()).toEqual({ status: true });

        expect(await getSession(agentCtx)).toBeNull();
        expect((await agentCtx.get("/api/tickets")).status()).toBe(401);

        const oldLoginCtx = await createApiContext();
        try {
          const oldLogin = await postSignInViaApi(
            oldLoginCtx,
            agent.email,
            agent.password,
          );
          expect(oldLogin.status()).toBe(401);
        } finally {
          await oldLoginCtx.dispose();
        }

        const resetLoginCtx = await createApiContext();
        try {
          const resetLogin = await postSignInViaApi(
            resetLoginCtx,
            agent.email,
            resetPassword,
          );
          expect(resetLogin.status()).toBe(200);
          const session = await getSession(resetLoginCtx);
          expect(session?.user.mustChangePassword).toBe(true);
          const tickets = await resetLoginCtx.get("/api/tickets");
          expect(tickets.status()).toBe(403);
          expect(await tickets.json()).toEqual({
            error: "Password change required",
            code: "PASSWORD_CHANGE_REQUIRED",
          });
        } finally {
          await resetLoginCtx.dispose();
        }
      });
    } finally {
      await agentCtx.dispose();
    }
  });

  test("Better Auth admin create-user provisions a flagged agent account", async () => {
    const email = uniqueEmail("auth-admin-created");
    const password = uniquePassword("AuthCreate");
    const newPassword = uniquePassword("AuthChange");

    await withAdminApi(async (adminCtx) => {
      const weakCreate = await adminCtx.post("/api/auth/admin/create-user", {
        headers: trustedJsonHeaders(),
        data: {
          email: uniqueEmail("auth-admin-weak"),
          password: "short",
          name: "Weak Account",
        },
      });
      expect(weakCreate.status()).toBe(400);
      expect(await weakCreate.json()).toEqual({
        message: "Password must be at least 12 characters",
      });

      const createResponse = await adminCtx.post("/api/auth/admin/create-user", {
        headers: trustedJsonHeaders(),
        data: { email, password, name: uniqueName("Auth Created") },
      });
      expect(createResponse.status()).toBe(200);
      const createdBody = (await createResponse.json()) as {
        user?: { email?: string; role?: string };
      };
      expect(createdBody.user?.email).toBe(email);
      expect(createdBody.user?.role).toBe("agent");
    });

    const agentCtx = await createApiContext();
    try {
      await signInViaApi(agentCtx, email, password);
      const flaggedSession = await getSession(agentCtx);
      expect(flaggedSession?.user.mustChangePassword).toBe(true);
      const blocked = await agentCtx.get("/api/tickets");
      expect(blocked.status()).toBe(403);
      expect(await blocked.json()).toEqual({
        error: "Password change required",
        code: "PASSWORD_CHANGE_REQUIRED",
      });

      const changeResponse = await agentCtx.post("/api/auth/change-password", {
        headers: trustedJsonHeaders(),
        data: { currentPassword: password, newPassword },
      });
      expect(changeResponse.status()).toBe(200);

      const updatedSession = await getSession(agentCtx);
      expect(updatedSession?.user.mustChangePassword).toBe(false);
      expect((await agentCtx.get("/api/tickets")).status()).toBe(200);
    } finally {
      await agentCtx.dispose();
    }
  });
});
