# Ticket Management

A small full-stack helpdesk app: customers submit tickets through a public form, and support agents sign in to triage, assign, reply to, and track them. Built with Express 5 + React 19 + TypeScript on Bun, PostgreSQL via Drizzle ORM, and Better Auth.

This project was created **fully by a coding agent** (OpenCode) using skills (`create-auth`, `better-auth-best-practices`, `better-auth-security-best-practices` in `.opencode/skills/`) and subagents (`security-reviewer` for security audits, `e2e-test-writer` for Playwright tests). See `AGENTS.md` for project conventions.

## Run it

Prerequisites: [Bun](https://bun.sh), plus Docker only if you prefer Postgres over the embedded PGlite database.

```bash
# 1. Install dependencies
bun install

# 2. Create the server env file
cp apps/server/.env.example apps/server/.env
# Generate BETTER_AUTH_SECRET:
bun -e "console.log(crypto.randomUUID() + crypto.randomUUID())"
# Set a strong SEED_ADMIN_PASSWORD (12+ chars, 3 of: lower/upper/numbers/symbols)
```

Pick a database mode in `apps/server/.env`:

- **Embedded PGlite (no Docker):** `DATABASE_DRIVER=pglite`, `PGLITE_DATA_DIR=./.pglite`, `DATABASE_URL=postgres://unused`
- **Docker Postgres:** `DATABASE_DRIVER=postgres`, `DATABASE_URL=postgres://ticket:ticket@localhost:5433/ticket_management`

```bash
# 3. Prepare the database
bun run db:up        # Docker option only
bun run db:migrate
bun run db:seed

# 4. Start the app
bun run dev
```

- Client: http://localhost:5173 (public intake at `/submit`)
- API: http://localhost:4000 (health: `/api/health`)
- Sign in at `/login` with `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`

Other useful scripts: `bun run build`, `bun run typecheck`, `bun run test:e2e` (see `.env.test.example`), `bun run db:seed:admin`, `bun run db:studio`.

## What's inside

- **Roles:** admin and agent. Admins create agent accounts from `/agents`; new agents must change their temporary password on first sign-in.
- **Tickets:** status (`open`, `resolved`, `closed`) with enforced transitions, optional category (`general`, `technical`, `refund`), assignment, messages, and an activity audit log.
- **Pages:** Dashboard, Ticket detail, Submit ticket, Agents, Users, Login, Change password.
- **Hardening:** server-side auth checks, Origin validation, production-only database-backed rate limiting, secure session cookies.

AI classification, knowledge-base reply drafting, and escalation are the next phases — see `problem.md`, `implementation-plan.md`, and `tech-stack.md`.
