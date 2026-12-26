import { expect, test } from "@playwright/test";
import {
  apiUrl,
  fillLoginForm,
  gotoLogin,
  expectDashboard,
  signInViaUi,
  uniqueEmail,
  uniquePassword,
  WEB_HOME_URL,
  WEB_LOGIN_URL,
} from "../support/auth";
import { testAdmin } from "../support/test-env";

test.describe("authentication access control and login page", () => {
  test("unauthenticated visitors are redirected from protected routes to login", async ({
    page,
  }) => {
    const protectedRoutes: Array<{ path: string; forbiddenHeading: string }> = [
      { path: "/", forbiddenHeading: "Tickets" },
      { path: "/agents", forbiddenHeading: "Agents" },
      { path: "/users", forbiddenHeading: "Users" },
      { path: "/change-password", forbiddenHeading: "Change password" },
      {
        path: "/tickets/123e4567-e89b-12d3-a456-426614174000",
        forbiddenHeading: "Tickets",
      },
    ];

    for (const route of protectedRoutes) {
      await page.goto(route.path);
      await expect(page).toHaveURL(WEB_LOGIN_URL);
      await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
      await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
      await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
      await expect(
        page.getByRole("heading", { name: route.forbiddenHeading }),
      ).toHaveCount(0);
    }

    await page.goto("/definitely-not-a-real-route");
    await expect(page).toHaveURL(WEB_LOGIN_URL);
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  });

  test("login form validates required fields and email format before sending requests", async ({
    page,
  }) => {
    const signInRequests: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/api/auth/sign-in/email")) {
        signInRequests.push(request.url());
      }
    });

    await gotoLogin(page);

    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("Email is required", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Password is required", { exact: true }),
    ).toBeVisible();
    expect(signInRequests).toHaveLength(0);

    await fillLoginForm(page, "not-an-email", uniquePassword("Form"));
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByText("Enter a valid email address", { exact: true }),
    ).toBeVisible();
    expect(signInRequests).toHaveLength(0);

    await page.getByLabel("Email", { exact: true }).fill(uniqueEmail("form"));
    await page.getByLabel("Password", { exact: true }).fill("");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByText("Password is required", { exact: true }),
    ).toBeVisible();
    expect(signInRequests).toHaveLength(0);
    await expect(page).toHaveURL(WEB_LOGIN_URL);
  });

  test("invalid credentials show a generic error and do not establish a session", async ({
    page,
  }) => {
    await gotoLogin(page);
    await fillLoginForm(page, testAdmin.email, uniquePassword("Wrong"));
    await page.getByRole("button", { name: "Sign in" }).click();

    await expect(
      page.getByText("Invalid email or password", { exact: true }),
    ).toBeVisible();
    await expect(page).toHaveURL(WEB_LOGIN_URL);
    await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();

    // Unknown accounts should produce the same generic message to avoid
    // leaking whether an email exists.
    await fillLoginForm(page, uniqueEmail("missing"), uniquePassword("Missing"));
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByText("Invalid email or password", { exact: true }),
    ).toBeVisible();
    await expect(page).toHaveURL(WEB_LOGIN_URL);

    const sessionResponse = await page.request.get(
      apiUrl("/api/auth/get-session"),
    );
    expect(sessionResponse.status()).toBe(200);
    expect(await sessionResponse.json()).toBeNull();

    await page.goto("/");
    await expect(page).toHaveURL(WEB_LOGIN_URL);
  });

  test("authenticated users visiting the login page are redirected to the dashboard", async ({
    page,
  }) => {
    await signInViaUi(page, testAdmin.email, testAdmin.password);
    await expectDashboard(page);

    await page.goto("/login");
    await expect(page).toHaveURL(WEB_HOME_URL);
    await expect(
      page.getByRole("heading", { name: "Tickets", exact: true }),
    ).toBeVisible();
  });

  test("public ticket intake is accessible without authentication", async ({
    page,
  }) => {
    const customerEmail = uniqueEmail("customer");

    await page.goto("/submit");
    await expect(
      page.getByText("Submit a ticket", { exact: true }),
    ).toBeVisible();

    await page.getByLabel("Your name", { exact: true }).fill("Public Visitor");
    await page.getByLabel("Email", { exact: true }).fill(customerEmail);
    await page
      .getByLabel("Subject", { exact: true })
      .fill(`Public intake ${customerEmail}`);
    await page
      .getByLabel("What can we help with?", { exact: true })
      .fill("I need help with an unauthenticated ticket submission.");
    await page.getByRole("button", { name: "Submit ticket" }).click();

    await expect(
      page.getByText(`Ticket received. We'll reply to ${customerEmail}.`, {
        exact: false,
      }),
    ).toBeVisible();

    await page.getByRole("link", { name: "Go to dashboard" }).click();
    await expect(page).toHaveURL(WEB_LOGIN_URL);
    await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  });
});
