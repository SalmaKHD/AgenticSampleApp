import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin } from "better-auth/plugins";
import { USER_ROLE } from "@ticket/shared";
import { db } from "./db";
import * as schema from "./db/schema";
import { env } from "./env";

export const auth = betterAuth({
  appName: "Ticket Management",
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  trustedOrigins: env.trustedOrigins,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
  }),
  emailAndPassword: {
    enabled: true,
    // Accounts are provisioned by seed/admin; there is no public sign-up.
    disableSignUp: true,
  },
  plugins: [
    admin({
      defaultRole: USER_ROLE.AGENT,
      adminRoles: [USER_ROLE.ADMIN],
    }),
  ],
});
