import { betterAuth } from "better-auth";
import {
  APIError,
  createAuthMiddleware,
  getIP,
} from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { passwordSchema, USER_ROLE } from "@ticket/shared";
import { db } from "./db";
import * as schema from "./db/schema";
import { env } from "./env";

function readPasswordCandidate(path: string, body: unknown): string | undefined {
  if (!body || typeof body !== "object") return undefined;
  const record = body as Record<string, unknown>;
  if (
    path === "/change-password" ||
    path === "/admin/set-user-password" ||
    path === "/reset-password"
  ) {
    return typeof record.newPassword === "string" ? record.newPassword : undefined;
  }
  if (path === "/admin/create-user") {
    return typeof record.password === "string" ? record.password : undefined;
  }
  return undefined;
}

function readIdField(body: unknown, field: string): string | undefined {
  if (!body || typeof body !== "object") return undefined;
  const value = (body as Record<string, unknown>)[field];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export const auth = betterAuth({
  appName: "Ticket Management",
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  trustedOrigins: env.trustedOrigins,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
  }),
  user: {
    additionalFields: {
      mustChangePassword: {
        type: "boolean",
        required: false,
        defaultValue: false,
        input: false,
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // Impersonation is not used by the app and would obscure audit
      // attribution; keep the admin plugin's endpoint disabled.
      if (ctx.path === "/admin/impersonate-user") {
        throw new APIError("FORBIDDEN", {
          message: "Impersonation is disabled",
        });
      }

      const password = readPasswordCandidate(ctx.path, ctx.body);
      if (password !== undefined) {
        const parsed = passwordSchema.safeParse(password);
        if (!parsed.success) {
          throw new APIError("BAD_REQUEST", {
            message:
              parsed.error.issues[0]?.message ??
              "Password does not meet security requirements",
          });
        }
      }

      if (
        ctx.path === "/change-password" &&
        ctx.body &&
        typeof ctx.body === "object"
      ) {
        const body = ctx.body as Record<string, unknown>;
        if (
          typeof body.newPassword === "string" &&
          typeof body.currentPassword === "string" &&
          body.newPassword === body.currentPassword
        ) {
          throw new APIError("BAD_REQUEST", {
            message: "New password must be different from the current password",
          });
        }

        // Always revoke other sessions on password change, regardless of what
        // the caller requested.
        return {
          context: {
            body: { ...body, revokeOtherSessions: true },
          },
        };
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      const returned = ctx.context.returned;
      const failed = returned instanceof APIError;

      if (ctx.path === "/sign-in/email") {
        if (!failed) return;

        const requestHeaders =
          ctx.headers instanceof Headers
            ? ctx.headers
            : ctx.request?.headers instanceof Headers
              ? ctx.request.headers
              : undefined;
        const ip = requestHeaders
          ? (getIP(requestHeaders, ctx.context.options) ?? "unknown")
          : "unknown";
        const userAgent = (
          requestHeaders?.get("user-agent") ?? "unknown"
        )
          .replace(/[\r\n]+/g, " ")
          .slice(0, 200);
        const email =
          ctx.body &&
          typeof ctx.body === "object" &&
          typeof (ctx.body as { email?: unknown }).email === "string"
            ? (ctx.body as { email: string }).email.trim().toLowerCase()
            : "unknown";
        const code =
          returned.body &&
          typeof returned.body === "object" &&
          typeof returned.body.code === "string"
            ? returned.body.code
            : String(returned.statusCode);

        console.warn(
          "[security] failed sign-in",
          JSON.stringify({
            email,
            ip,
            userAgent,
            status: returned.statusCode,
            code,
            at: new Date().toISOString(),
          }),
        );
        return;
      }

      if (failed) return;

      try {
        if (ctx.path === "/change-password") {
          const session = ctx.context.session as
            | { user?: { id?: string } }
            | null
            | undefined;
          const userId = session?.user?.id;
          if (userId) {
            await db
              .update(schema.user)
              .set({ mustChangePassword: false, updatedAt: new Date() })
              .where(eq(schema.user.id, userId));
          }
          return;
        }

        if (ctx.path === "/admin/set-user-password") {
          const userId = readIdField(ctx.body, "userId");
          if (userId) {
            await db.transaction(async (tx) => {
              await tx
                .update(schema.user)
                .set({ mustChangePassword: true, updatedAt: new Date() })
                .where(eq(schema.user.id, userId));
              await tx
                .delete(schema.session)
                .where(eq(schema.session.userId, userId));
            });
          }
          return;
        }

        if (ctx.path === "/admin/create-user") {
          const email = readIdField(ctx.body, "email");
          if (email) {
            await db
              .update(schema.user)
              .set({ mustChangePassword: true, updatedAt: new Date() })
              .where(eq(schema.user.email, email.trim().toLowerCase()));
          }
          return;
        }
      } catch (error) {
        console.error(
          "[security] failed to update password rotation state:",
          error instanceof Error ? error.message : "Unknown error",
        );
      }
    }),
  },
  emailAndPassword: {
    enabled: true,
    // Accounts are provisioned by seed/admin; there is no public sign-up.
    disableSignUp: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
  },
  rateLimit: {
    // Rate limiting is a production-only safeguard so local development and
    // test runs are not throttled by the shared test database.
    enabled: env.NODE_ENV === "production",
    window: 60,
    max: 100,
    storage: "database",
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/change-password": { window: 60, max: 5 },
    },
  },
  advanced: {
    ipAddress: {
      ipAddressHeaders: ["x-forwarded-for"],
      trustedProxies: env.trustedProxies,
    },
    useSecureCookies: env.NODE_ENV === "production",
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: "lax",
      secure: env.NODE_ENV === "production",
    },
  },
  plugins: [
    admin({
      defaultRole: USER_ROLE.AGENT,
      adminRoles: [USER_ROLE.ADMIN],
    }),
  ],
});
