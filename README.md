# Ticket Management

A full-stack ticket management app: Express + React + TypeScript on the Bun runtime, with PostgreSQL (Drizzle ORM) and Better Auth database sessions.

This repository currently implements the **authenticated ticket foundation** from [`implementation-plan.md`](./implementation-plan.md):

- Admin / agent accounts with database-backed sessions
- Admin creates additional agent accounts; public email/password sign-up is available and creates a non-staff `user` account
- Ticket intake, list/filter, detail view, status, single category, assignment, and conversation messages
- React dashboard for agents, plus a public ticket submission form

AI classification, knowledge-base retrieval, draft replies, and escalation are planned next (Phases 3–5 of the implementation plan).

See [`problem.md`](./problem.md) for the product scope and [`tech-stack.md`](./tech-stack.md) for stack decisions.

## Stack

| Layer | Choice |
| --- | --- |
| Runtime / package manager | Bun (workspaces) |
| API | Express 5 + TypeScript |
| Frontend | React 19 + Vite 8 + TypeScript + Tailwind CSS v4 |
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
    src/
      pages/           Login, Dashboard, TicketDetail, Agents, SubmitTicket
      components/      Layout, route guards, badges
      lib/             api client, auth client, formatting helpers
packages/
  shared/            Zod schemas, enums, status-transition rules, shared types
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

Sign in with the seeded admin from `apps/server/.env` (defaults in `.env.example`):

```
admin@example.com / admin12345
```

> Change these defaults in any shared environment. The seed script is idempotent and promotes the configured email to `admin` if it already exists.

## Scripts

| Command | Description |
| --- | --- |
| `bun run dev` | Run API (watch mode) and Vite client concurrently |
| `bun run build` | Typecheck + production build of client, bundle server |
| `bun run typecheck` | Typecheck shared, server, and client |
| `bun run db:generate` | Generate Drizzle migration from schema changes |
| `bun run db:migrate` | Apply pending migrations (Postgres or PGlite) |
| `bun run db:seed` | Create admin (idempotent) and seed sample tickets if empty |
| `bun run db:studio` | Drizzle Studio (Postgres only) |

Reset local PGlite data: delete `apps/server/.pglite`, then run `bun run db:migrate && bun run db:seed`.

## Authentication & roles

- Better Auth is configured in `apps/server/src/auth.ts` with the Drizzle adapter. **Sessions are stored in the database** (`session` table) and the cookie holds only the signed session token. Signing out or deleting a session row revokes access immediately.
- The `session` table is defined in `apps/server/src/db/auth-schema.ts` and was generated with the Better Auth CLI.
- Public sign-up is enabled through `POST /api/auth/sign-up/email` (no sign-up UI is included).
- Roles: `admin`, `agent`, and `user`.
  - An admin account is seeded at deployment.
  - Public sign-ups receive the non-staff `user` role and get `403` from staff-only ticket and user endpoints until promoted.
  - Admins manage agent accounts from `/agents` (or `POST /api/agents`); created agents receive the `agent` role.
  - Agents can work tickets and list users for assignment, but cannot create or list agent accounts.
- Authorization is enforced server-side via `requireAuth` / `requireRole` middleware. Client route guards are UX only; the server does not treat a missing role as a staff role.
- The admin plugin is enabled in Better Auth with `defaultRole: "user"` and `adminRoles: ["admin"]`; the client registers `adminClient()` for role typing and future admin features.

### Session behavior

- Cookie: `better-auth.session_token`, `HttpOnly`, `SameSite=Lax`, `Path=/`, 7-day expiry (set `Secure` automatically in production).
- Every authenticated request calls `auth.api.getSession({ headers: fromNodeHeaders(req.headers) })` on the server.
- In this repo `session` rows can be inspected in Postgres; deleting a row logs that session out on its next request.

## API overview

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | public | Health check |
| `ALL` | `/api/auth/*` | public | Better Auth endpoints (`sign-up/email`, `sign-in/email`, `sign-out`, `get-session`, ...) |
| `POST` | `/api/tickets` | public | Customer ticket intake; creates an `open`, uncategorized ticket + inbound message |
| `GET` | `/api/tickets` | agent/admin | List tickets; filters: `status`, `category`, `assignedToUserId` |
| `GET` | `/api/tickets/:id` | agent/admin | Ticket with its messages |
| `PATCH` | `/api/tickets/:id` | agent/admin | Update `status`, `category`, `assignedToUserId` |
| `POST` | `/api/tickets/:id/messages` | agent/admin | Add an outbound reply message |
| `GET` | `/api/users` | agent/admin | List users for the assignee picker |
| `GET` | `/api/agents` | admin | List accounts |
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
