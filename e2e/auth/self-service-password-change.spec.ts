import { expect, test } from "@playwright/test";
import {
  apiUrl,
  createApiContext,
  expectDashboard,
  fillChangePasswordForm,
  getSession,
  getSessionViaPage,
  postSignInViaApi,
  provisionAgent,
  signInViaApi,
  signInViaUi,
  signOutViaUi,
  submitChangePassword,
  trustedJsonHeaders,
  uniquePassword,
  WEB_CHANGE_PASSWORD_URL,
  WEB_HOME_URL,
} from "../support/auth";

test.describe("self-service password change", () => {
  test("change-password form validates input and surfaces server errors without changing the password", async ({
    page,
  }) => {
    const agent = await provisionAgent();
    const candidatePassword = uniquePassword("Candidate");

    await signInViaUi(page, agent.email, agent.password);
    await expectDashboard(page);

    await page
      .getByRole("navigation")
      .getByRole("link", { name: "Change password", exact: true })
      .click();
    await expect(page).toHaveURL(WEB_CHANGE_PASSWORD_URL);
    await expect(
      page.getByLabel("Current password", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText(/Your account uses a temporary password/)).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("link", { name: "Back to tickets" }),
    ).toBeVisible();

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

    await submitChangePassword(page, {
      current: agent.password,
      next: "alllowercaseonly",
    });
    await expect(
      page.getByText(
        "Password must include at least 3 of: lowercase, uppercase, numbers, symbols",
        { exact: true },
      ),
    ).toBeVisible();

    await submitChangePassword(page, {
      current: agent.password,
      next: "Changeme!2345x",
    });
    await expect(
      page.getByText("Choose a less common password", { exact: true }),
    ).toBeVisible();

    await fillChangePasswordForm(page, {
      current: agent.password,
      next: uniquePassword("Next"),
      confirm: uniquePassword("Other"),
    });
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(
      page.getByText("Passwords do not match", { exact: true }),
    ).toBeVisible();

    // Reusing the current password passes client validation but is rejected by
    // the server.
    await submitChangePassword(page, {
      current: agent.password,
      next: agent.password,
    });
    await expect(
      page.getByText("New password must be different from the current password", {
        exact: true,
      }),
    ).toBeVisible();

    // Wrong current password is rejected by the server.
    await submitChangePassword(page, {
      current: uniquePassword("WrongCurrent"),
      next: candidatePassword,
    });
    await expect(
      page.getByText("Invalid password", { exact: true }),
    ).toBeVisible();

    const session = await getSessionViaPage(page);
    expect(session?.user.mustChangePassword).toBe(false);
    expect((await page.request.get(apiUrl("/api/tickets"))).status()).toBe(200);

    const oldLoginCtx = await createApiContext();
    try {
      const oldLogin = await postSignInViaApi(
        oldLoginCtx,
        agent.email,
        agent.password,
      );
      expect(oldLogin.status()).toBe(200);
    } finally {
      await oldLoginCtx.dispose();
    }

    const candidateLoginCtx = await createApiContext();
    try {
      const candidateLogin = await postSignInViaApi(
        candidateLoginCtx,
        agent.email,
        candidatePassword,
      );
      expect(candidateLogin.status()).toBe(401);
    } finally {
      await candidateLoginCtx.dispose();
    }
  });

  test("a signed-in agent can change password, remains signed in, and the old password stops working", async ({
    page,
  }) => {
    const agent = await provisionAgent();
    const newPassword = uniquePassword("Changed");

    await signInViaUi(page, agent.email, agent.password);
    await expectDashboard(page);
    await page
      .getByRole("navigation")
      .getByRole("link", { name: "Change password", exact: true })
      .click();
    await expect(page).toHaveURL(WEB_CHANGE_PASSWORD_URL);

    await submitChangePassword(page, {
      current: agent.password,
      next: newPassword,
    });

    await expect(
      page.getByText("Password updated. Other sessions have been signed out.", {
        exact: true,
      }),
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

    const session = await getSessionViaPage(page);
    expect(session?.user.email).toBe(agent.email);
    expect(session?.user.mustChangePassword).toBe(false);
    expect((await page.request.get(apiUrl("/api/tickets"))).status()).toBe(200);

    await page.getByRole("link", { name: "Back to tickets" }).click();
    await expect(page).toHaveURL(WEB_HOME_URL);
    await expect(
      page.getByRole("heading", { name: "Tickets", exact: true }),
    ).toBeVisible();

    await signOutViaUi(page);

    await page.getByLabel("Email", { exact: true }).fill(agent.email);
    await page.getByLabel("Password", { exact: true }).fill(agent.password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByText("Invalid email or password", { exact: true }),
    ).toBeVisible();

    await page.getByLabel("Email", { exact: true }).fill(agent.email);
    await page.getByLabel("Password", { exact: true }).fill(newPassword);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expectDashboard(page);
  });

  test("changing password revokes other sessions even when the caller asks to keep them", async () => {
    const agent = await provisionAgent();
    const newPassword = uniquePassword("Revoke");
    const sessionA = await createApiContext();
    const sessionB = await createApiContext();
    try {
      await signInViaApi(sessionA, agent.email, agent.password);
      await signInViaApi(sessionB, agent.email, agent.password);

      expect((await getSession(sessionA))?.user.email).toBe(agent.email);
      expect((await getSession(sessionB))?.user.email).toBe(agent.email);
      expect((await sessionA.get("/api/tickets")).status()).toBe(200);
      expect((await sessionB.get("/api/tickets")).status()).toBe(200);

      const changeResponse = await sessionA.post("/api/auth/change-password", {
        headers: trustedJsonHeaders(),
        data: {
          currentPassword: agent.password,
          newPassword,
          revokeOtherSessions: false,
        },
      });
      expect(changeResponse.status()).toBe(200);

      const currentSession = await getSession(sessionA);
      expect(currentSession?.user.email).toBe(agent.email);
      expect(currentSession?.user.mustChangePassword).toBe(false);
      expect((await sessionA.get("/api/tickets")).status()).toBe(200);

      expect(await getSession(sessionB)).toBeNull();
      expect((await sessionB.get("/api/tickets")).status()).toBe(401);

      const oldLoginCtx = await createApiContext();
      try {
        expect(
          (
            await postSignInViaApi(oldLoginCtx, agent.email, agent.password)
          ).status(),
        ).toBe(401);
      } finally {
        await oldLoginCtx.dispose();
      }

      const newLoginCtx = await createApiContext();
      try {
        const newLogin = await postSignInViaApi(
          newLoginCtx,
          agent.email,
          newPassword,
        );
        expect(newLogin.status()).toBe(200);
        expect((await getSession(newLoginCtx))?.user.email).toBe(agent.email);
      } finally {
        await newLoginCtx.dispose();
      }
    } finally {
      await sessionA.dispose();
      await sessionB.dispose();
    }
  });

  test("change-password API enforces the shared password policy", async () => {
    const agent = await provisionAgent();
    const ctx = await createApiContext();
    try {
      await signInViaApi(ctx, agent.email, agent.password);

      const cases: Array<{
        label: string;
        currentPassword: string;
        newPassword: string;
        message: string;
        code?: string;
      }> = [
        {
          label: "short",
          currentPassword: agent.password,
          newPassword: "short",
          message: "Password must be at least 12 characters",
        },
        {
          label: "too long",
          currentPassword: agent.password,
          newPassword: `Aa1!${"x".repeat(130)}`,
          message: "Password must be at most 128 characters",
        },
        {
          label: "one character class",
          currentPassword: agent.password,
          newPassword: "alllowercaseonly",
          message:
            "Password must include at least 3 of: lowercase, uppercase, numbers, symbols",
        },
        {
          label: "common pattern",
          currentPassword: agent.password,
          newPassword: "MyPassword!2345",
          message: "Choose a less common password",
        },
        {
          label: "reuses current password",
          currentPassword: agent.password,
          newPassword: agent.password,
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

      for (const testCase of cases) {
        const response = await ctx.post("/api/auth/change-password", {
          headers: trustedJsonHeaders(),
          data: {
            currentPassword: testCase.currentPassword,
            newPassword: testCase.newPassword,
          },
        });
        expect(
          response.status(),
          `Change-password case "${testCase.label}" should return 400`,
        ).toBe(400);
        const body = (await response.json()) as { message?: string; code?: string };
        expect(body.message).toBe(testCase.message);
        if (testCase.code) {
          expect(body.code).toBe(testCase.code);
        }
      }

      expect((await getSession(ctx))?.user.email).toBe(agent.email);
      expect((await ctx.get("/api/tickets")).status()).toBe(200);

      const oldPasswordCtx = await createApiContext();
      try {
        const oldPasswordLogin = await postSignInViaApi(
          oldPasswordCtx,
          agent.email,
          agent.password,
        );
        expect(oldPasswordLogin.status()).toBe(200);
      } finally {
        await oldPasswordCtx.dispose();
      }
    } finally {
      await ctx.dispose();
    }
  });
});
