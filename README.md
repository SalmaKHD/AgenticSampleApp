# Ticket Management

A full-stack ticket management app: Express + React + TypeScript on the Bun runtime, with PostgreSQL (Drizzle ORM) and Better Auth database sessions.

This repository currently implements the **authenticated ticket foundation** from [`implementation-plan.md`](./implementation-plan.md):

- Admin / agent accounts with database-backed sessions
- Admin creates additional agent accounts (no public sign-up)
- Ticket intake, list/filter, detail view, status, single category, assignment, and conversation messages
- React dashboard for agents, plus a public ticket submission form

AI classification, knowledge-base retrieval, draft replies, and escalation are planned next (Phases 3–5 of the implementation plan).

See [`problem.md`](./problem.md) for the product scope and [`tech-stack.md`](./tech-stack.md) for stack decisions.

## Stack

| Layer | Choice |
| --- | --- |
| Runtime / package manager | Bun (workspaces) |
| API | Express 5 + TypeScript |
| Frontend | React 19 + Vite 8 + TypeScript + Tailwind CSS v4 + shadcn/ui |
| UI | shadcn/ui (default `base-nova` preset, Base UI, neutral theme variables, Geist font, lucide icons) |
| Data fetching | TanStack Query |
| Database | PostgreSQL + Drizzle ORM (embedded PGlite fallback for local dev) |
| Auth | Better Auth (email/password, database sessions, `admin` / `agent` roles) |
| Validation | Zod (shared schemas between client and server) |

## Project layout

```
apps/
  server/            Express API
    src/
      auth.ts        Better Auth configuration (drizzle adapter, database sessions)
      env.ts         Validated environment variables
      index.ts       Express app, CORS, auth handler mount, routes
      db/
        auth-schema.ts   user / session / account / verification tables
        tickets.ts       tickets + ticket_messages tables
        schema.ts        combined schema
        index.ts         database connection (Postgres or PGlite)
      middleware/auth.ts requireAuth + requireRole
      routes/            tickets.ts, agents.ts, users.ts
      services/users.ts  agent creation, listing
      scripts/           migrate.ts, seed.ts
    drizzle/           generated SQL migrations
  client/            React SPA (Vite)
    components.json  shadcn/ui configuration (base-nova, neutral, CSS variables)
    src/
      pages/           Login, Dashboard, TicketDetail, Agents, SubmitTicket
      components/      Layout, route guards, badges
      components/ui/   shadcn/ui components (add with `bunx shadcn@latest add <name>`)
      lib/             api client, auth client, formatting helpers, `utils.ts` (`cn`)
      index.css        Tailwind v4 + shadcn default theme tokens (light/dark)
packages/
  shared/            Zod schemas, enums, status-transition rules, shared types
e2e/
  global-setup.ts    Resets, migrates, and seeds the test database before a run
  support/           Test env loader and Playwright helpers (no specs yet)
playwright.config.ts Playwright E2E config (Chromium, API 4100, client 5273)
docker-compose.yml   PostgreSQL (pgvector image) on port 5433
```

## Quick start

Prerequisites: [Bun](https://bun.sh). Docker is optional (only for the Postgres mode).

```bash
# 1. Install dependencies
bun install

# 2. Configure the server environment
cp apps/server/.env.example apps/server/.env
#    - generate BETTER_AUTH_SECRET:
#      bun -e "console.log(crypto.randomUUID() + crypto.randomUUID())"
```

Choose a database mode in `apps/server/.env`:

**Option A — embedded Postgres (PGlite), no Docker needed**

```env
DATABASE_DRIVER=pglite
PGLITE_DATA_DIR=./.pglite
DATABASE_URL=postgres://unused  # required by env validation; not connected
```

**Option B — PostgreSQL via Docker**

```env
DATABASE_DRIVER=postgres
DATABASE_URL=postgres://ticket:ticket@localhost:5433/ticket_management
```

Start the database, apply migrations, and seed the admin + sample tickets:

```bash
bun run db:up        # only for Option B (Postgres via Docker)
bun run db:migrate
bun run db:seed
```

Start both apps:

```bash
bun run dev
```

- Client: http://localhost:5173
- API: http://localhost:4000 (health check: http://localhost:4000/api/health)

Sign in with the admin configured by `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `apps/server/.env`.

> Keep seed credentials in environment variables (`.env` is gitignored; `.env.example` has placeholders). The admin seed is idempotent: rerunning it updates the configured user to `admin` and refreshes its password, or creates the user if missing.

## Scripts

| Command | Description |
| --- | --- |
| `bun run dev` | Run API (watch mode) and Vite client concurrently |
| `bun run build` | Typecheck + production build of client, bundle server |
| `bun run typecheck` | Typecheck shared, server, client, and Playwright config/support files |
| `bun run test:e2e` | Run Playwright specs against the isolated test DB and test ports |
| `bun run test:e2e:ui` | Open Playwright UI mode |
| `bun run test:e2e:db:reset` | Create/reset `ticket_management_test`, migrate, and seed admin + sample tickets |
| `bun run test:e2e:install` | Install the Playwright Chromium browser |
| `bun run db:generate` | Generate Drizzle migration from schema changes |
| `bun run db:migrate` | Apply pending migrations (Postgres or PGlite) |
| `bun run db:seed` | Create admin (idempotent) and seed sample tickets if empty |
| `bun run db:seed:admin` | Create or update only the admin account |
| `bun run db:studio` | Drizzle Studio (Postgres only) |

Reset local PGlite data: delete `apps/server/.pglite`, then run `bun run db:migrate && bun run db:seed`.

## End-to-end test harness (Playwright)

Playwright is configured for Chromium against a **separate Postgres database** (default name `ticket_management_test` on the same local server as dev). No E2E spec files are written yet; the harness, database reset, and seed are ready for them.

1. Install the browser once: `bun run test:e2e:install`.
2. Copy `apps/server/.env.test.example` to `apps/server/.env.test` (gitignored). Point `DATABASE_URL` at a local Postgres database whose name ends in `_test`; never reuse the dev database URL. Generate a test-only `BETTER_AUTH_SECRET` and `SEED_ADMIN_PASSWORD`.
3. Reset and seed the test database manually with `bun run test:e2e:db:reset` (it runs migrations and `seed.ts`, creating the admin and sample tickets).

`bun run test:e2e` starts the API on port **4100** and the Vite client on port **5273** (proxying `/api` to 4100 via `VITE_API_PROXY_TARGET`). Playwright's global setup resets the test DB schemas and seeds it before tests run. Both servers use `reuseExistingServer: false`, so the harness never reuses the dev servers on 4000/5173. The client uses `--bypass-lock` so it can run alongside an already-running Vite dev server on a different port.

`apps/server/src/scripts/reset-test-db.ts` refuses to run unless `NODE_ENV=test`, `DATABASE_DRIVER=postgres`, the host is localhost, and the database name ends in `_test`. Test admin credentials live only in the ignored `.env.test`; future specs can import `testEnv` / `testAdmin` from `e2e/support/test-env.ts`.

## Authentication & roles

- Better Auth is configured in `apps/server/src/auth.ts` with `appName: "Ticket Management"`, the Drizzle adapter, `baseURL` / `trustedOrigins` from env, email + password, and the admin plugin. **Sessions are stored in the database** (`session` table) and the cookie holds only the signed session token.
- Auth env vars validated in `apps/server/src/env.ts`: `BETTER_AUTH_SECRET` (min 32 chars, rejects placeholders/weak values), `BETTER_AUTH_URL` (default `http://localhost:4000`; must be HTTPS in production), `TRUSTED_ORIGINS` (comma-separated, default `http://localhost:5173` in development; must be explicit HTTPS non-localhost origins in production), and `TRUSTED_PROXIES` (optional comma-separated proxy IPs/CIDRs, validated as IP/CIDR entries and used for both Express `trust proxy` and Better Auth `advanced.ipAddress.trustedProxies`; leave empty when clients connect directly). Seed-only vars (`SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_ADMIN_NAME`) are validated in `apps/server/src/seed-env.ts` and loaded only by seed scripts; passwords require 12+ chars, 3 character classes, and no common weak patterns.
- Better Auth is mounted at `/api/auth/*splat` **before** `express.json()`; CORS allows `TRUSTED_ORIGINS` with `credentials: true`. The client (`apps/client/src/lib/auth-client.ts`) uses `createAuthClient` from `better-auth/react` with `adminClient()`, and `VITE_API_URL` when set (otherwise same-origin via the Vite `/api` proxy).
- The `session` table is defined in `apps/server/src/db/auth-schema.ts` (generated with the Better Auth CLI), alongside `user`, `account`, and `verification`.
- Public sign-up is disabled (`emailAndPassword.disableSignUp: true`), so `POST /api/auth/sign-up/email` is blocked.
- Roles: `admin` and `agent` (shared `USER_ROLE` constants in `packages/shared`, Postgres `user_role` enum, default `agent`).
  - An admin account is seeded idempotently at deployment by `apps/server/src/scripts/seed-admin.ts` (`bun run db:seed:admin` or as part of `bun run db:seed`): lowercases email, hashes password with `better-auth/crypto` `hashPassword`, and transactionally creates/updates the `user` + `credential` `account`.
  - Admins manage agent accounts from `/agents` (or `POST /api/agents`); created agents receive the `agent` role, `emailVerified: true`, and a hashed password (`createAgent` in `apps/server/src/services/users.ts`, duplicate email → `409`). Passwords must be at least 12 characters with 3 of lowercase/uppercase/numbers/symbols. New agents must change their temporary password on first sign-in (`mustChangePassword`); the flag is enforced server-side (`requireAuth` returns `403 PASSWORD_CHANGE_REQUIRED`), reusing the current password is rejected, other sessions are always revoked on change, and admin password resets set the flag and delete the target user's sessions.
  - `GET /api/agents` and `POST /api/agents` are admin-only; `GET /api/users` (assignee picker) returns only `id`, `name`, and `role` and, like all ticket routes except public intake, requires `admin` or `agent`.
  - Rate limiting (production only, `NODE_ENV=production`): Better Auth limits sign-in and password-change attempts using database storage (`rate_limit` table); public `POST /api/tickets` is limited per client IP in `ticket_rate_limit` (shared, database-backed). In development and test, both limiters are disabled so local/test runs are not throttled. Express `trust proxy` and Better Auth's IP handling use the same optional `TRUSTED_PROXIES` list, and `/api/auth` normalizes `X-Forwarded-For` to Express's resolved client IP so forged headers cannot bypass limits. Failed sign-in attempts are logged with email, IP, user agent, status and code (never passwords). State-changing custom API routes require a trusted `Origin` header. All responses include `Cache-Control: no-store`.
  - Signed-in users can change their own password at `/change-password`; admin-created agents are required to change their temporary password before accessing other pages. Seed admin password rotation also revokes existing admin sessions.
  - Better Auth admin-plugin impersonation is disabled (`/admin/impersonate-user` returns `403`), and `requireAuth` blocks mutating app API requests on any session with `impersonatedBy` set (`403 IMPERSONATION_WRITE_FORBIDDEN`).
  - Ticket status/category/assignee changes are recorded in `ticket_audit_log` (actor, field, old/new value, timestamp) and returned as `auditLog` on `GET /api/tickets/:id`.
- Authorization is enforced server-side via `requireAuth` (401 when no session, stores session in `res.locals.session`) and `requireRole(...)` (403 when role is missing/not allowed) in `apps/server/src/middleware/auth.ts`. Client route guards (`RequireAuth`, `RequireAdmin` in `apps/client/src/components/RequireAuth.tsx`) are UX only; the server does not treat a missing role as a staff role.
- Client sign-in (`pages/Login.tsx`) uses react-hook-form + Zod with `authClient.signIn.email`; sign-out in `Layout.tsx` clears the TanStack Query cache and returns to `/login`.
- The admin plugin is enabled in Better Auth with `defaultRole: "agent"` and `adminRoles: ["admin"]`; the client registers `adminClient()` for role typing and future admin features.
- Automated auth tests (Phase 1.8) are not yet in the repo. The Playwright E2E harness and isolated test database are configured (see above), but no spec files exist yet.

### Session behavior

- Better Auth defaults: 7-day session lifetime (`expiresIn`), rolling refresh every 1 day (`updateAge`).
- Cookie: `better-auth.session_token` (with `__Secure-` prefix when secure cookies are active), `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production.
- Every authenticated request calls `auth.api.getSession({ headers: fromNodeHeaders(req.headers) })` on the server.
- Signing out or deleting a `session` row revokes access immediately on the next request (no token blocklist).
- See [`tech-stack.md`](./tech-stack.md) for the detailed auth implementation map, role matrix, and invariants.

## API overview

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | public | Health check |
| `ALL` | `/api/auth/*` | public | Better Auth endpoints (`sign-in/email`, `sign-out`, `get-session`, ...) |
| `POST` | `/api/tickets` | public | Customer ticket intake; creates an `open`, uncategorized ticket + inbound message |
| `GET` | `/api/tickets` | agent/admin | List tickets; filters: `status`, `category`, `assignedToUserId` |
| `GET` | `/api/tickets/:id` | agent/admin | Ticket with its messages |
| `PATCH` | `/api/tickets/:id` | agent/admin | Update `status`, `category`, `assignedToUserId` |
| `POST` | `/api/tickets/:id/messages` | agent/admin | Add an outbound reply message |
| `GET` | `/api/users` | agent/admin | List minimal assignee summaries (`id`, `name`, `role`) for the assignee picker |
| `GET` | `/api/agents` | admin | List agent accounts |
| `POST` | `/api/agents` | admin | Create an agent account |

### Ticket rules

- **Status:** `open`, `resolved`, `closed`.
  - Allowed transitions: `open → resolved | closed`, `resolved → closed | open`, `closed → open`. Invalid transitions return `409`.
- **Category:** exactly zero or one of `general`, `technical`, `refund`. New tickets start uncategorized; category is set manually until AI classification is added.
- **Assignment:** `assignedToUserId` is nullable; admin/agent can assign or unassign.
- Input validation uses the shared Zod schemas in `packages/shared/src/index.ts`; invalid requests return `400` with issue details.

## Database notes

- Schema lives in `apps/server/src/db/` and is split into auth tables (`auth-schema.ts`) and ticket tables (`tickets.ts`).
- Migrations are SQL files in `apps/server/drizzle/`. `bun run db:migrate` uses Drizzle's migrator against Postgres, or executes the SQL files against PGlite while tracking applied files in `_app_migrations`.
- **PGlite** (`@electric-sql/pglite`) is an embedded WASM build of Postgres used as a zero-dependency dev fallback when Docker is unavailable. It is cast to the node-postgres Drizzle type because the query surface is identical. Production should use real Postgres with the pgvector image (`docker-compose.yml`) so knowledge-base embeddings can be added later.

## What's next

1. **Phase 3 — AI classification:** structured-output classifier for category/confidence/complexity, escalation rule engine.
2. **Phase 4 — Knowledge base & RAG:** `kb_articles` with pgvector embeddings, admin KB pages, reply drafting with guardrails.
3. **Phase 5 — Review & escalation workflow:** draft review UI, approve/edit/send, human-forward queue, audit trail.
4. **Phase 6/7:** rate limiting, automated tests, eval harness, deployment and observability.

See [`implementation-plan.md`](./implementation-plan.md) for task-level detail.
