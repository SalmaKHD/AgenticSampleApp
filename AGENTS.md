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

## Local dev environment notes
- Bun is installed at `C:\Users\Salma\.bun\bin\bun.exe` but is not on the PowerShell PATH; invoke by full path or use `node_modules/.bin/tsc.exe -p apps/client/tsconfig.json --noEmit` for client typecheck.
- Server on port 4000, client on 5173, Postgres on 5432/5434 may already be running in dev.
- Local seed admin comes from `apps/server/.env` (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`; password `password123` in dev).
- A dev agent account exists in the local DB: `agent@example.com`, name `Agent`, role `agent` (created via admin API `POST /api/agents`).
- Agent creation via API: sign in at `POST /api/auth/sign-in/email` with admin credentials (include `Origin: http://localhost:5173`), reuse the cookie with `POST /api/agents` body `{ name, email, password }`.

## Recent changes
- Added admin-only `/users` page (`pages/Users.tsx`, heading only) with `RequireAdmin` guard and admin-only nav links for Agents and Users (commit `a513f44`).
- Created local dev agent account `agent@example.com` (name `Agent`, role `agent`) via the admin API.
- Added this `AGENTS.md` as the project memory file; keep it updated with routes, conventions, environment quirks, and notable dev data changes.

## Conventions
- New pages: add `pages/<Name>.tsx` exporting a named component, register route in `src/App.tsx`; wrap admin pages with `<RequireAdmin>`.
- Client API calls use TanStack Query + `apiFetch` from `src/lib/api.ts`; paths aliased with `@/` to `src/`.
- Shared validation/types live in `packages/shared/src/index.ts`.
