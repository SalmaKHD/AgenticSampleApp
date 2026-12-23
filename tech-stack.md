# Tech Stack

Full-stack TypeScript on the Bun runtime, organized as a Bun workspace monorepo. One database stores application data, auth sessions, and (later) knowledge-base embeddings.

## Core stack

| Layer | Choice | Notes |
|---|---|---|
| Runtime / package manager | **Bun** (workspaces) | Runs the API, scripts, installs, and tests |
| API | **Express 5** + TypeScript | `apps/server` |
| Frontend | **React 19** + Vite + TypeScript | `apps/client` SPA |
| UI | **Tailwind CSS v4** | Utility-first styling |
| Data fetching | **TanStack Query** | Server-state cache, mutations, invalidation |
| Shared package | `@ticket/shared` (`packages/shared`) | Zod schemas, enums, status-transition rules, API types shared by client and server |
| Database | **PostgreSQL** + **Drizzle ORM** | `apps/server/src/db` + SQL migrations in `apps/server/drizzle` |
| Local DB fallback | **PGlite** (`@electric-sql/pglite`) | Embedded Postgres for dev when Docker is unavailable; selected with `DATABASE_DRIVER=pglite` |
| Validation | **Zod** | Request payloads and filters validated server-side with shared schemas |
| Auth | **Better Auth** | Email/password, database sessions, role-based access (`admin`, `agent`) |
| API client | Native `fetch` wrapper with `credentials: "include"` | Vite dev proxy forwards `/api` to Express on port 4000 |

## Planned additions (not yet implemented)

| Concern | Choice |
|---|---|
| AI classification & drafting | Vercel AI SDK (server-side, provider/model IDs in env) |
| Vector search | `pgvector` extension on PostgreSQL (`docker-compose.yml` already uses the `pgvector/pgvector:pg17` image) |
| Background jobs | Inngest (or a Bun worker queue) for async classification, embedding, and draft generation |
| Hosting | Bun/Node server + static Vite build; managed Postgres (e.g. Neon/Supabase) or the provided Docker Compose Postgres |

## Authentication: database sessions

Sessions are **stored in the database**, not in stateless JWTs. Every authenticated request resolves the session cookie against the `session` table in PostgreSQL.

### Configuration

- **Better Auth** with the Drizzle adapter (`better-auth/adapters/drizzle`, provider `pg`).
- **Email + password** sign-in for admin, agents, and self-registered users. Public sign-up is enabled and assigns the non-staff `user` role; agents are created by an admin or promoted later.
- Mounted on Express with `toNodeHandler(auth)` at `/api/auth/*splat` **before** `express.json()`.
- CORS enabled for the configured trusted origins with `credentials: true`.
- Server-side session lookup uses `auth.api.getSession({ headers: fromNodeHeaders(req.headers) })`.

### Session storage & cookie

- The cookie (`better-auth.session_token`) holds a signed session token and is `HttpOnly`, `SameSite=Lax`, `Secure` in production, 7-day lifetime.
- The `session` table stores: `id`, `token` (unique), `userId`, `expiresAt`, `createdAt`, `updatedAt`, `ipAddress`, `userAgent`, `impersonatedBy`.
- Revocation is immediate: deleting a session row (sign-out, admin revokes user, user removed) invalidates the session on its next request. No token blocklist required.
- Sessions live in the same PostgreSQL database as ticket tables, managed by Drizzle so there is a single migration history.

### Roles & user management

- Roles: `admin`, `agent`, and non-staff `user` for self-registered accounts.
- Deployment creates **one admin account** (idempotent seed script driven by `SEED_ADMIN_*` env vars).
- The admin creates additional `agent` accounts from the `/agents` page or `POST /api/agents`. Account creation is a server-side service (`apps/server/src/services/users.ts`) that inserts the Better Auth user + credential account with a hashed password (`hashPassword` from `better-auth/crypto`).
- Public sign-up via `POST /api/auth/sign-up/email` creates a `user` account. `user` accounts can authenticate and hold a database session but are denied (403) on staff-only ticket and user endpoints until an admin assigns a staff role.
- The Better Auth **admin plugin** is enabled with `defaultRole: "user"` and `adminRoles: ["admin"]`; the client registers `adminClient()` for role typing / future admin features.
- Authorization is enforced server-side with `requireAuth` and `requireRole(...)` middleware on every protected route; a missing role is denied. Client route guards are UX only.

### Auth tables

- `user` — includes `role`, `banned`, `banReason`, `banExpires`
- `session` — database session records
- `account` — credential/provider records (password hash for email/password)
- `verification` — token verification records

## Database modes

| Mode | Env | Use case |
|---|---|---|
| Postgres | `DATABASE_DRIVER=postgres` + `DATABASE_URL` | Production and Docker-based local dev (`docker compose up -d`, port 5433) |
| PGlite | `DATABASE_DRIVER=pglite` + `PGLITE_DATA_DIR` | Zero-dependency local dev fallback; data stored in `apps/server/.pglite` |

Migrations are generated with `drizzle-kit generate` and applied with `bun run db:migrate`. PGlite applies the same SQL files and tracks them in `_app_migrations`.

## Open decisions

- Ticket intake channels beyond the built-in public form (email inbound webhook / helpdesk API)
- Auto-send vs human-in-the-loop drafts (current assumption: draft-only, human approves)
- Hosting target and managed vs self-hosted PostgreSQL
- LLM provider and data-processing constraints
