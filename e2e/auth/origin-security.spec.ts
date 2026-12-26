import { expect, test } from "@playwright/test";
import {
  createApiContext,
  getSession,
  jsonHeaders,
  provisionAgent,
  trustedJsonHeaders,
  uniqueEmail,
  uniqueName,
  uniquePassword,
  withAdminApi,
} from "../support/auth";
import { E2E_API_URL, E2E_WEB_URL, testAdmin } from "../support/test-env";

test.describe("authentication security hardening", () => {
  test("state-changing app APIs require a trusted Origin", async () => {
    const ctx = await createApiContext();
    try {
      const ticketPayload = {
        subject: `Origin check ${uniquePassword("Ticket")}`,
        body: "Testing trusted origin enforcement.",
        customerName: "Origin Tester",
        customerEmail: uniqueEmail("origin-ticket"),
      };

      const untrustedRequests: Array<{
        label: string;
        headers: Record<string, string>;
      }> = [
        {
          label: "missing origin",
          headers: { "Content-Type": "application/json" },
        },
        {
          label: "external origin",
          headers: jsonHeaders("http://evil.example"),
        },
        {
          label: "API origin instead of web origin",
          headers: jsonHeaders(E2E_API_URL),
        },
      ];

      for (const request of untrustedRequests) {
        const response = await ctx.post("/api/tickets", {
          headers: request.headers,
          data: ticketPayload,
        });
        expect(
          response.status(),
          `${request.label} should be rejected`,
        ).toBe(403);
        expect(await response.json()).toEqual({ error: "Untrusted origin" });
      }

      const created = await ctx.post("/api/tickets", {
        headers: trustedJsonHeaders(),
        data: ticketPayload,
      });
      expect(created.status()).toBe(201);
      const createdTicket = (await created.json()) as {
        subject: string;
        status: string;
      };
      expect(createdTicket.subject).toBe(ticketPayload.subject);
      expect(createdTicket.status).toBe("open");

      const invalid = await ctx.post("/api/tickets", {
        headers: trustedJsonHeaders(),
        data: {
          subject: "",
          body: "",
          customerName: "",
          customerEmail: "not-an-email",
        },
      });
      expect(invalid.status()).toBe(400);
      expect(await invalid.json()).toMatchObject({ error: "Invalid input" });

      // Origin is enforced before authentication on protected write routes.
      const agentsNoOrigin = await ctx.post("/api/agents", {
        headers: { "Content-Type": "application/json" },
        data: {
          name: "No Origin",
          email: uniqueEmail("no-origin"),
          password: uniquePassword("NoOrigin"),
        },
      });
      expect(agentsNoOrigin.status()).toBe(403);
      expect(await agentsNoOrigin.json()).toEqual({
        error: "Untrusted origin",
      });

      const agentsTrustedOrigin = await ctx.post("/api/agents", {
        headers: trustedJsonHeaders(),
        data: {
          name: "No Session",
          email: uniqueEmail("no-session"),
          password: uniquePassword("NoSession"),
        },
      });
      expect(agentsTrustedOrigin.status()).toBe(401);
      expect(await agentsTrustedOrigin.json()).toEqual({
        error: "Unauthorized",
      });

      const ticketId = "123e4567-e89b-12d3-a456-426614174000";
      const patchNoOrigin = await ctx.patch(`/api/tickets/${ticketId}`, {
        headers: { "Content-Type": "application/json" },
        data: { status: "closed" },
      });
      expect(patchNoOrigin.status()).toBe(403);
      expect(await patchNoOrigin.json()).toEqual({
        error: "Untrusted origin",
      });

      const patchTrustedOrigin = await ctx.patch(`/api/tickets/${ticketId}`, {
        headers: trustedJsonHeaders(),
        data: { status: "closed" },
      });
      expect(patchTrustedOrigin.status()).toBe(401);
      expect(await patchTrustedOrigin.json()).toEqual({
        error: "Unauthorized",
      });

      // Safe methods do not require an Origin header.
      const safeGet = await ctx.get("/api/tickets");
      expect(safeGet.status()).toBe(401);
      expect(await safeGet.json()).toEqual({ error: "Unauthorized" });
    } finally {
      await ctx.dispose();
    }

    await withAdminApi(async (adminCtx) => {
      const attemptedEmail = uniqueEmail("csrf-blocked");
      const blockedCreate = await adminCtx.post("/api/agents", {
        headers: jsonHeaders("http://evil.example"),
        data: {
          name: uniqueName("CSRF Blocked"),
          email: attemptedEmail,
          password: uniquePassword("Blocked"),
        },
      });
      expect(blockedCreate.status()).toBe(403);
      expect(await blockedCreate.json()).toEqual({
        error: "Untrusted origin",
      });

      const agentsResponse = await adminCtx.get("/api/agents");
      const agents = (await agentsResponse.json()) as Array<{ email: string }>;
      expect(agents.some((agent) => agent.email === attemptedEmail)).toBe(false);

      const trustedCreate = await adminCtx.post("/api/agents", {
        headers: trustedJsonHeaders(),
        data: {
          name: uniqueName("CSRF Allowed"),
          email: attemptedEmail,
          password: uniquePassword("Allowed"),
        },
      });
      expect(trustedCreate.status()).toBe(201);
    });
  });

  test("responses include security headers and trusted CORS configuration", async () => {
    const ctx = await createApiContext();
    try {
      const health = await ctx.get("/api/health", {
        headers: { Origin: E2E_WEB_URL },
      });
      expect(health.status()).toBe(200);
      expect(await health.json()).toEqual({ status: "ok" });
      const headers = health.headers();
      expect(headers["x-content-type-options"]).toBe("nosniff");
      expect(headers["x-frame-options"]).toBe("DENY");
      expect(headers["referrer-policy"]).toBe("no-referrer");
      expect(headers["content-security-policy"]).toBe(
        "default-src 'none'; frame-ancestors 'none'",
      );
      expect(headers["permissions-policy"]).toBe(
        "camera=(), microphone=(), geolocation=()",
      );
      expect(headers["cache-control"]).toBe("no-store");
      expect(headers["x-powered-by"]).toBeUndefined();
      expect(headers["strict-transport-security"]).toBeUndefined();
      expect(headers["access-control-allow-origin"]).toBe(E2E_WEB_URL);
      expect(headers["access-control-allow-credentials"]).toBe("true");

      const evilHealth = await ctx.get("/api/health", {
        headers: { Origin: "http://evil.example" },
      });
      expect(evilHealth.status()).toBe(200);
      expect(
        evilHealth.headers()["access-control-allow-origin"],
      ).toBeUndefined();
      expect(evilHealth.headers()["cache-control"]).toBe("no-store");

      const sessionResponse = await ctx.get("/api/auth/get-session");
      expect(sessionResponse.headers()["cache-control"]).toBe("no-store");

      const preflight = await ctx.fetch("/api/tickets", {
        method: "OPTIONS",
        headers: {
          Origin: E2E_WEB_URL,
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "content-type",
        },
      });
      expect(preflight.status()).toBe(204);
      expect(preflight.headers()["access-control-allow-origin"]).toBe(
        E2E_WEB_URL,
      );
      expect(preflight.headers()["access-control-allow-credentials"]).toBe(
        "true",
      );

      const evilPreflight = await ctx.fetch("/api/tickets", {
        method: "OPTIONS",
        headers: {
          Origin: "http://evil.example",
          "Access-Control-Request-Method": "POST",
          "Access-Control-Request-Headers": "content-type",
        },
      });
      expect(
        evilPreflight.headers()["access-control-allow-origin"],
      ).toBeUndefined();
    } finally {
      await ctx.dispose();
    }
  });

  test("malformed JSON and oversized bodies return JSON errors", async () => {
    const ctx = await createApiContext();
    try {
      const malformed = await ctx.post("/api/tickets", {
        headers: trustedJsonHeaders(),
        data: '{"subject": "broken"',
      });
      expect(malformed.status()).toBe(400);
      expect(await malformed.json()).toEqual({ error: "Invalid JSON body" });

      const oversized = await ctx.post("/api/tickets", {
        headers: trustedJsonHeaders(),
        data: {
          subject: "Oversized body",
          body: "x".repeat(1_100_000),
          customerName: "Large Body",
          customerEmail: uniqueEmail("large-body"),
        },
      });
      expect(oversized.status()).toBe(413);
      expect(await oversized.json()).toEqual({ error: "Request body too large" });
    } finally {
      await ctx.dispose();
    }
  });

  test("impersonation is disabled for admin sessions", async () => {
    const agent = await provisionAgent();

    await withAdminApi(async (adminCtx) => {
      const response = await adminCtx.post(
        "/api/auth/admin/impersonate-user",
        {
          headers: trustedJsonHeaders(),
          data: { userId: agent.id },
        },
      );
      expect(response.status()).toBe(403);
      expect(await response.json()).toEqual({
        message: "Impersonation is disabled",
      });

      const session = await getSession(adminCtx);
      expect(session?.user.email).toBe(testAdmin.email);
      expect(session?.user.role).toBe("admin");
    });
  });

  test("public sign-up is disabled and does not create accounts", async () => {
    const ctx = await createApiContext();
    const email = uniqueEmail("signup");
    const password = uniquePassword("Signup");
    try {
      const signUp = await ctx.post("/api/auth/sign-up/email", {
        headers: trustedJsonHeaders(),
        data: { email, password, name: "Self Service" },
      });
      expect(signUp.status()).toBe(400);
      expect(await signUp.json()).toEqual({
        message: "Email and password sign up is not enabled",
        code: "EMAIL_PASSWORD_SIGN_UP_DISABLED",
      });
      expect(await getSession(ctx)).toBeNull();

      const login = await ctx.post("/api/auth/sign-in/email", {
        headers: trustedJsonHeaders(),
        data: { email, password },
      });
      expect(login.status()).toBe(401);
      expect(await login.json()).toEqual({
        message: "Invalid email or password",
        code: "INVALID_EMAIL_OR_PASSWORD",
      });
      expect(await getSession(ctx)).toBeNull();
    } finally {
      await ctx.dispose();
    }
  });
});
