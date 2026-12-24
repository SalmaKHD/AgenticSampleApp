# Tech Stack

Full-stack TypeScript on the Bun runtime, organized as a Bun workspace monorepo. One database stores application data, auth sessions, and (later) knowledge-base embeddings.

## Core stack

| Layer | Choice | Notes |
|---|---|---|
| Runtime / package manager | **Bun** (workspaces) | Runs the API, scripts, installs, and tests |
| API | **Express 5** + TypeScript | `apps/server` |
| Frontend | **React 19** + Vite + TypeScript | `apps/client` SPA |
| UI | **Tailwind CSS v4** + **shadcn/ui** | Utility-first styling with shadcn/ui components on Base UI (`base-nova` preset, default theme) |
| Data fetching | **TanStack Query** | Server-state cache, mutations, invalidation |
| Shared package | `@ticket/shared` (`packages/shared`) | Zod schemas, enums, status-transition rules, API types shared by client and server |
| Database | **PostgreSQL** + **Drizzle ORM** | `apps/server/src/db` + SQL migrations in `apps/server/drizzle` |
| Local DB fallback | **PGlite** (`@electric-sql/pglite`) | Embedded Postgres for dev when Docker is unavailable; selected with `DATABASE_DRIVER=pglite` |
| Validation | **Zod** | Request payloads and filters validated server-side with shared schemas |
| Auth | **Better Auth** | Email/password, database sessions, role-based access (`admin`, `agent`) |
| API client | Native `fetch` wrapper with `credentials: "include"` | Vite dev proxy forwards `/api` to Express on port 4000 (overridable with `VITE_API_PROXY_TARGET`) |
| E2E tests | **Playwright** (Chromium) | Root `playwright.config.ts` + `e2e/`; separate local Postgres DB ending in `_test`, test API 4100 / client 5273; no specs yet |

## UI system: Tailwind CSS v4 + shadcn/ui

- **shadcn/ui** is initialized in `apps/client` with the default theme: `base-nova` style (Base UI primitives), `neutral` base color, CSS variables, Geist font (`@fontsource-variable/geist`), and lucide icons. Configuration lives in `apps/client/components.json`.
- Theme tokens and Tailwind v4 `@theme inline` mappings live in `apps/client/src/index.css`; light and dark (`:root` / `.dark`) variables are the stock shadcn defaults. Keep page styling on the semantic tokens (`bg-background`, `text-foreground`, `border-border`, …) where practical.
- `cn()` class-merging helper: `apps/client/src/lib/utils.ts` (re-exports `cn` from the `cn` package).
- Generated shadcn components go in `apps/client/src/components/ui`. Add more from `apps/client`:

  ```bash
  bunx shadcn@latest add <component>
  ```

- Installed components: `alert`, `badge`, `button`, `card`, `input`, `label`, `select`, `separator`, `skeleton`, `table`, `textarea`. All client screens (login, dashboard, ticket detail, agents, ticket intake) and shared components (`Layout`, `Badges`, `RequireAuth`) are built with these primitives and semantic theme tokens rather than raw HTML controls or hard-coded slate colors.

- Path alias `@/*` → `apps/client/src/*` is configured in both `apps/client/tsconfig.json` (TypeScript 6: `paths` only, no `baseUrl`) and `apps/client/vite.config.ts` (`resolve.alias` using `import.meta.dirname`).
- shadcn dependencies include `shadcn` (CLI/runtime theme import), `@base-ui/react`, `class-variance-authority`, `lucide-react`, `tw-animate-css`, and `cn`.

## Planned additions (not yet implemented)

| Concern | Choice |
|---|---|
| AI classification & drafting | Vercel AI SDK (server-side, provider/model IDs in env) |
| Vector search | `pgvector` extension on PostgreSQL (`docker-compose.yml` already uses the `pgvector/pgvector:pg17` image) |
| Background jobs | Inngest (or a Bun worker queue) for async classification, embedding, and draft generation |
| Hosting | Bun/Node server + static Vite build; managed Postgres (e.g. Neon/Supabase) or the provided Docker Compose Postgres |

## Authentication: database sessions

Sessions are **stored in the database**, not in stateless JWTs. Every authenticated request resolves the session cookie against the `session` table in PostgreSQL.

### Implementation map

| File | Responsibility |
|---|---|
| `apps/server/src/auth.ts` | Better Auth instance: Drizzle adapter, email/password, admin plugin, `trustedOrigins` |
| `apps/server/src/index.ts` | CORS with credentials + `toNodeHandler(auth)` mounted at `/api/auth/*splat` before `express.json()` |
| `apps/server/src/env.ts` | Zod-validated auth/seed env vars; invalid env exits at startup |
| `apps/server/src/middleware/auth.ts` | `requireAuth` (session lookup, 401) and `requireRole(...roles)` (403) |
| `apps/server/src/services/users.ts` | `createAgent`, `listAgents`, `findUserById`; password hashing and duplicate handling |
| `apps/server/src/scripts/seed-admin.ts` | Idempotent admin provisioning from `SEED_ADMIN_*` |
| `apps/server/src/db/auth-schema.ts` | Drizzle `user`, `session`, `account`, `verification` tables and relations |
| `apps/client/src/lib/auth-client.ts` | `createAuthClient` from `better-auth/react` + `adminClient()` plugin; `baseURL` from `VITE_API_URL` |
| `apps/client/src/components/RequireAuth.tsx` | `RequireAuth` (anonymous → `/login`) and `RequireAdmin` (non-admin → `/`) route guards |
| `apps/client/src/pages/Login.tsx` | react-hook-form + Zod sign-in form using `authClient.signIn.email` |
| `apps/client/src/pages/Agents.tsx` | Admin-only agent list/create UI |
| `apps/client/src/components/Layout.tsx` | Session-derived user/role display and sign-out (`authClient.signOut`) |

### Configuration

- **Better Auth** (`better-auth`) in `apps/server/src/auth.ts` with `appName: "Ticket Management"`, the Drizzle adapter (`better-auth/adapters/drizzle`, provider `pg`, full schema), and runtime env values.
- **Email + password** enabled (`emailAndPassword.enabled: true`); public sign-up is disabled (`disableSignUp: true`); no social/OAuth providers. Agents are created only by an admin or the seed script.
- **Env vars** (validated by `apps/server/src/env.ts` with Zod):
  - `BETTER_AUTH_SECRET` — required, min 32 chars.
  - `BETTER_AUTH_URL` — default `http://localhost:4000`; also the Express listen log URL.
  - `TRUSTED_ORIGINS` — comma-separated list, default `http://localhost:5173`; parsed into `env.trustedOrigins`, passed to Better Auth `trustedOrigins` and Express CORS `origin`.
  - `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` (min 8), `SEED_ADMIN_NAME` (default `"Admin"`) — consumed by `seed-admin.ts`.
- Mounted on Express with `toNodeHandler(auth)` at `/api/auth/*splat` **before** `express.json()` (required so Better Auth handles raw request bodies).
- CORS enabled for the configured trusted origins with `credentials: true`. The Vite client uses `VITE_API_URL` when set, otherwise same-origin `/api` via the Vite dev proxy to `http://localhost:4000`.
- Server-side session lookup uses `auth.api.getSession({ headers: fromNodeHeaders(req.headers) })`.

### Authorization middleware

- `requireAuth` calls `auth.api.getSession`, returns `401 { error: "Unauthorized" }` when absent, and stores the full session on `res.locals.session` for downstream handlers.
- `requireRole(...roles)` reads `res.locals.session.user.role` and returns `403 { error: "Forbidden" }` if the role is missing or not in the allowed list. It must run after `requireAuth`.
- **Role matrix:** public ticket intake (`POST /api/tickets`) and auth/health endpoints are public. Ticket list/detail/update, ticket messages, and `GET /api/users` require `admin` or `agent`. `GET /api/agents` and `POST /api/agents` require `admin`.
- Client route guards are UX only; every protected API route enforces `requireAuth` + `requireRole` server-side. A missing role never counts as a staff role.
- Roles are defined once in `packages/shared` (`USER_ROLE`, `USER_ROLE_VALUES`, `userRoleSchema`) and stored in the Postgres `user_role` enum (`admin`, `agent`); the Better Auth admin plugin is configured with `defaultRole: "agent"` and `adminRoles: ["admin"]`.
- Automated auth tests (Phase 1.8) are not yet implemented. The Playwright E2E harness and separate test database are configured, but no spec files are written yet.

### Session storage, cookie & client flow

- Better Auth defaults are used (no `session` override): session lifetime `expiresIn` 7 days, rolling refresh (`updateAge`) 1 day. The `session` table stores `id`, `token` (unique), `userId`, `expiresAt`, `createdAt`, `updatedAt`, `ipAddress`, `userAgent`, `impersonatedBy`; `userId` cascades on user delete.
- Cookie: `better-auth.session_token` (prefixed `__Secure-` when secure cookies are active in production), `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production. The cookie holds the signed session token; the session record lives in the DB.
- Revocation is immediate: sign-out or deleting a `session` row invalidates that session on its next request. No token blocklist required.
- Sessions live in the same PostgreSQL database as ticket tables, managed by Drizzle so there is a single migration history.
- Client sign-in: `authClient.signIn.email({ email, password })`; server errors are surfaced through react-hook-form's `root.server` field. On success (or when a session already exists) the user is redirected to `/`. Sign-out clears the TanStack Query cache and navigates to `/login`.
- `RequireAuth` redirects anonymous users to `/login` with `state.from` and shows a loading skeleton while the session resolves; `RequireAdmin` redirects non-admin users to `/`. The admin-only `Agents` nav link is rendered only when `session.user.role === "admin"`.

### Roles & user management

- Roles: `admin` and `agent`.
- Deployment creates **one admin account** via `apps/server/src/scripts/seed-admin.ts` (also run as part of `bun run db:seed` before sample tickets). The seed is idempotent: it lowercases `SEED_ADMIN_EMAIL`, hashes the password with `hashPassword` from `better-auth/crypto`, and inside a transaction creates the `user` (`role: "admin"`, `emailVerified: true`) + `credential` `account` row if missing, or updates the existing user/credential account.
- Admins create additional `agent` accounts from the `/agents` page or `POST /api/agents`. The route validates with shared `createAgentSchema` (name 1–120, valid email ≤ 320, password 8–128), then `createAgent` lowercases the email, checks duplicates (throws `DuplicateEmailError` → `409`), and transactionally inserts the Better Auth `user` (`role: "agent"`, `emailVerified: true`) plus a `credential` `account` with a `hashPassword` hash. Passwords are never stored in plaintext.
- `GET /api/users` and `GET /api/agents` return `UserSummary` rows (`id`, `name`, `email`, `role`) ordered by name for assignment pickers and the admin list.
- The Better Auth **admin plugin** is enabled with `defaultRole: "agent"` and `adminRoles: ["admin"]`; the client registers `adminClient()` for role typing / future admin features (ban, impersonation, etc. are not yet wired into UI).
- Public sign-up is disabled (`disableSignUp: true`); accounts are provisioned by the seed script or an admin. `POST /api/auth/sign-up/email` is rejected.

### Auth tables

- `user` — `id`, `name`, `email` (unique), `emailVerified`, `image`, timestamps, `role` (`user_role` enum, default `agent`), `banned`, `banReason`, `banExpires`
- `session` — database session records (`token` unique, `userId` FK cascade, expiry, IP/user-agent, `impersonatedBy`), indexed on `userId`
- `account` — credential/provider records (`providerId: "credential"` with `password` hash for email/password), `userId` FK cascade, indexed on `userId`
- `verification` — token verification records
- Drizzle relations: `user` has many `sessions`/`accounts`; `session` and `account` each belong to one `user`.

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
