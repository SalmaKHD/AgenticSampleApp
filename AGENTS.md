# Project Memory — Ticket Management

## Stack & layout
- Bun workspaces monorepo: `apps/server` (Express 5 + TypeScript, port 4000), `apps/client` (React 19 + Vite + Tailwind v4 + shadcn/ui, port 5173), `packages/shared` (Zod schemas, enums, types).
- PostgreSQL via Drizzle ORM (`apps/server/.env` uses local Postgres on port 5432, db `helpdesk`); PGlite fallback supported via `DATABASE_DRIVER=pglite`.
- Auth: Better Auth with database sessions and `admin` plugin; roles are `admin` and `agent` (`USER_ROLE` in `packages/shared`). Email/password sign-in only; public sign-up disabled.
- Admin routes are protected server-side by `requireAuth` + `requireRole(...)` in `apps/server/src/middleware/auth.ts`; client guards `RequireAuth` / `RequireAdmin` in `apps/client/src/components/RequireAuth.tsx` are UX only.

## Client routes
- `/login` public, `/submit` public ticket intake.
- Authenticated layout routes: `/` (Dashboard), `/tickets/:id`.
- Admin-only (wrapped in `RequireAdmin`, non-admins redirect to `/`):
  - `/agents` — `pages/Agents.tsx`, lists agents and creates new agent accounts via `POST /api/agents`.
  - `/users` — `pages/Users.tsx`, minimal page containing only an `h1` "Users" heading (heading style: `text-2xl font-semibold tracking-tight text-foreground`). No data fetching yet.
- Nav in `components/Layout.tsx`: Tickets, New ticket, plus admin-only "Agents" and "Users" links rendered together inside the `data?.user.role === "admin"` check.

## API overview
- Public: `GET /api/health`, `ALL /api/auth/*`, `POST /api/tickets`.
- Agent/admin: `GET/POST /api/tickets*`, messages, `GET /api/users` (assignee picker).
- Admin only: `GET /api/agents`, `POST /api/agents` (creates `agent` role user with hashed password via `createAgent` in `apps/server/src/services/users.ts`).
- Rate limiting (production only, `NODE_ENV=production`): Better Auth applies 5 requests/60s each to `/sign-in/email` and `/change-password` via the `rate_limit` table; public ticket intake is limited to 20 requests/10min per IP via `ticket_rate_limit`. Both are disabled/no-op in development and test.

## Local dev environment notes
- Bun is installed at `C:\Users\Salma\.bun\bin\bun.exe` but is not on the PowerShell PATH; invoke by full path or use `node_modules/.bin/tsc.exe -p apps/client/tsconfig.json --noEmit` for client typecheck.
- Server on port 4000, client on 5173, Postgres on 5432/5434 may already be running in dev.
- Local seed admin credentials come from `apps/server/.env` (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`); passwords are not recorded in this file. Seed env vars are validated in `seed-env.ts` and only loaded by seed scripts, not the runtime server.
- A dev agent account exists in the local DB: `agent@example.com`, name `Agent`, role `agent` (created via admin API `POST /api/agents`).
- Agent creation via API: sign in at `POST /api/auth/sign-in/email` with admin credentials (include `Origin: http://localhost:5173`), reuse the cookie with `POST /api/agents` body `{ name, email, password }`. Passwords must be 12+ chars, avoid common patterns, and use at least 3 character classes.
- Auth hardening: env validation rejects placeholder/weak secrets and enforces HTTPS/non-localhost origins in production; rate limiting is enabled only when `env.NODE_ENV === "production"` (Better Auth `rateLimit.enabled`, `storage: "database"`, table `rate_limit`; public ticket intake `ticket_rate_limit` middleware is a no-op outside production), so dev/test runs and the E2E harness are never throttled. When active, limits are database-backed and shared across instances (migration `0004_rate_limit_storage.sql`); `TRUSTED_PROXIES` configures the same exact proxy IPs/CIDRs for Express `trust proxy` and Better Auth, and `/api/auth` normalizes `X-Forwarded-For` to Express's resolved `req.ip` so spoofed headers cannot bypass limits; failed `/sign-in/email` attempts log email, IP, user agent, status and code (never passwords). State-changing API routes require a trusted `Origin` (`middleware/origin.ts`); `GET /api/users` returns only `id`/`name`/`role` (no emails); `GET /api/agents` remains admin-only and lists only agent accounts; ticket assignees are validated; self-service password change is at `/change-password`; all responses get `Cache-Control: no-store`.
- Forced password rotation: `user.must_change_password` (Better Auth additional field `mustChangePassword`, migration `0003_security_hardening.sql`). Admin-created agents get it `true`; seed admin gets `false`; `RequireAuth` redirects flagged users to `/change-password` (UX only) and server `requireAuth` returns `403 PASSWORD_CHANGE_REQUIRED` for flagged sessions. Password complexity is enforced server-side in `auth.ts` `hooks.before` for `/change-password`, `/admin/set-user-password`, `/admin/create-user`, and `/reset-password`. `/change-password` rejects reusing the current password and forces `revokeOtherSessions: true` server-side; the `hooks.after` success handler clears the flag (`/change-password`) or sets it and deletes the target user's sessions (`/admin/set-user-password`, `/admin/create-user`). Seed admin credential rotation deletes the admin's existing sessions.
- Impersonation: Better Auth admin plugin impersonation is disabled in `hooks.before` (`/admin/impersonate-user` → 403), and `requireAuth` rejects mutating app API requests carrying an `impersonatedBy` session with `403 IMPERSONATION_WRITE_FORBIDDEN` so audit attribution cannot be spoofed.
- Audit trail: `ticket_audit_log` table records `ticketId`, `actorUserId`, `actorName`, `field` (`status`/`category`/`assignedToUserId`), `oldValue`, `newValue`, `createdAt` inside the ticket PATCH transaction; `GET /api/tickets/:id` returns `auditLog` and `TicketDetail` shows an Activity card.
- Dependencies pinned to exact versions in server/client/shared `package.json` files; unused Prisma packages removed; `bun.lock` updated. `docker-compose.yml` publishes Postgres only on `127.0.0.1:5433`.
- Response security headers (including `Cache-Control: no-store`) and JSON body-parse error handling are set in `apps/server/src/index.ts`.

## E2E test harness
- Playwright is pinned at root (`@playwright/test` 1.66.1, Chromium installed) with config in `playwright.config.ts`, `tsconfig.e2e.json`, and `e2e/` (`global-setup.ts`, `support/test-env.ts`). No `*.spec.ts` files exist yet; root `type: "module"` is required for Playwright to load the ESM support files.
- Test DB is a separate local Postgres database `ticket_management_test` on the same local server as dev (`localhost:5432`), configured in gitignored `apps/server/.env.test` (template: `.env.test.example`). Do not record its credentials here.
- `test:e2e` starts API on **4100** and Vite client on **5273** with `reuseExistingServer: false`; Vite proxies `/api` via `VITE_API_PROXY_TARGET` and runs with `--strictPort --bypass-lock` so it can run alongside dev Vite on 5173. Test auth URLs are `BETTER_AUTH_URL=http://localhost:4100` and `TRUSTED_ORIGINS=http://localhost:5273`.
- `e2e/global-setup.ts` runs `apps/server/src/scripts/reset-test-db.ts` (Bun resolved from `BUN_BIN`, process.execPath when already under Bun, else `npm_execpath` set by `bun run`, else `bun` on PATH). Reset guard requires test NODE_ENV, local Postgres, DB name ending `_test`; it resets `public`/`drizzle` schemas, runs migrations, then `seed.ts` (test admin + 3 sample tickets). `test:e2e:db:reset` does the same standalone.
- Commands: `bun run test:e2e`, `test:e2e:ui`, `test:e2e:db:reset`, `test:e2e:install`. `test:e2e -- --pass-with-no-tests` is a useful zero-spec smoke check that starts/stops both test servers and resets/seeds the test DB. Playwright support helper `e2e/support/test-env.ts` exports `testEnv` and `testAdmin` for future specs; never hardcode test credentials.

## Recent changes
- Added admin-only `/users` page (`pages/Users.tsx`, heading only) with `RequireAdmin` guard and admin-only nav links for Agents and Users (commit `a513f44`).
- Created local dev agent account `agent@example.com` (name `Agent`, role `agent`) via the admin API.
- Added this `AGENTS.md` as the project memory file; keep it updated with routes, conventions, environment quirks, and notable dev data changes.
- Added OpenCode subagent `security-reviewer` at `.opencode/agents/security-reviewer.md` (read-only, no edit/shell; reports vulnerabilities by severity with file/line refs). Invoke via `subagent` tool with agent `security-reviewer`.
- Security hardening applied: env/secret validation, rate limiting, Origin/CSRF checks, password policy, self-service + forced first-login password change, minimal `/api/users` projection, assignee validation, security headers, JSON error handling, seed promotion guard, dependency pinning, and ticket change audit trail (`ticket_audit_log` + Activity UI). Local dev admin/agent passwords were rotated (not stored here).
- Added Playwright E2E harness (Chromium, root `playwright.config.ts`, `e2e/global-setup.ts`, `e2e/support/test-env.ts`, `apps/server/src/scripts/reset-test-db.ts`, `.env.test.example`) with separate local `ticket_management_test` DB, guarded schema reset + migrations + existing `seed.ts` (test admin + 3 sample tickets), test ports API 4100 / client 5273, Vite proxy override, root scripts, and typecheck coverage. No test specs were added. Local ignored `apps/server/.env.test` has generated test-only secret/admin credentials; test DB is populated with the seed.
- Rate limiting now runs only in production: Better Auth `rateLimit.enabled` is `env.NODE_ENV === "production"`, and the public ticket intake `rateLimit` middleware returns a pass-through handler outside production. Development/test/E2E requests are not limited. Verified by typecheck and runtime probes (dev/test disabled/pass-through; production enabled, ticket limiter returned 429 over its limit); test DB was reset/re-seeded afterward.

## Conventions
- New pages: add `pages/<Name>.tsx` exporting a named component, register route in `src/App.tsx`; wrap admin pages with `<RequireAdmin>`.
- Client API calls use TanStack Query + `apiFetch` from `src/lib/api.ts`; paths aliased with `@/` to `src/`.
- Shared validation/types live in `packages/shared/src/index.ts`.
- E2E specs go in `e2e/**/*.spec.ts` and run against the test DB; import test credentials/URLs from `e2e/support/test-env.ts` rather than hardcoding them or using dev credentials.
