# Implementation Plan

Build order: foundations → auth → tickets → AI classification → knowledge base / RAG → review & escalation workflow → hardening → evaluation & deploy. Each phase ends with a deliverable and exit criteria so work can stop or reorder safely.

> **Progress:** Phases 0, 1, and 2 are implemented in the current Bun + Express + React project (see `README.md`). Auth is live: Better Auth database sessions (email/password, public sign-up disabled), `admin`/`agent` roles enforced by `requireAuth`/`requireRole`, idempotent admin seed, admin-managed agent accounts, and client login/guards. shadcn/ui is installed in `apps/client` with the default `base-nova` theme and all client screens use it. Verified by build, typecheck, and HTTP smoke tests; committed automated tests (including Phase 1.8 auth tests) are still to be added. Phase 5 is partially anticipated: outbound reply messages are recorded on tickets and the reply UI works, but AI drafts, approval states, escalation queue, and audit trail are not built yet. Phase 3/4 (AI) have not started.

## Assumptions (flag if wrong)

- **Human-in-the-loop:** AI produces a draft; an agent reviews/edits and sends. No fully automatic customer replies in v1.
- **Intake:** built-in ticket creation via a public form / `POST /api/tickets` first; email or helpdesk integration is a later add-on.
- **Single-tenant:** one deployment, one seeded admin. Admin manages KB articles and agent accounts.
- **AI provider:** accessed server-side through the Vercel AI SDK; model IDs in env vars so provider is swappable.
- **Sizes:** S ≈ <2h, M ≈ half day, L ≈ 1 day. Estimates are rough.

---

## Phase 0 — Project setup & foundations

| # | Task | Size |
|---|---|---|
| 0.1 | Init Bun workspace monorepo: Express API + React (Vite) client + shared package + TypeScript + Tailwind | S |
| 0.2 | Type-safe env config module (validated at startup): DB URL, auth secret, AI keys, model IDs | S |
| 0.3 | PostgreSQL instance (Docker Compose locally / Neon in cloud) | S |
| 0.4 | Drizzle setup, initial migration baseline, migration scripts | S |
| 0.5 | Scripts + CI: `lint`, `typecheck`, `test`, `build` | S |
| 0.6 | App shell layout (sidebar/nav, protected area placeholders) | S |

**Exit:** app boots, connects to Postgres, CI green on empty skeleton.

---

## Phase 1 — Auth & roles (database sessions)

Depends on: Phase 0.

| # | Task | Size |
|---|---|---|
| 1.1 | Better Auth config with Drizzle adapter + email/password | M |
| 1.2 | Generate auth migration: `user` (with `role`), `session`, `account`, `verification`; verify session table shape | S |
| 1.3 | Idempotent seed-admin script (env-driven credentials) run on first deploy | S |
| 1.4 | Login / logout pages and session cookie handling (HttpOnly, Secure, SameSite) | M |
| 1.5 | Server-side session lookup helper + `requireRole("admin" \| "agent")` guard | S |
| 1.6 | Route protection for dashboard and `/admin/*` (client route guards + server-side requireAuth/requireRole checks) | S |
| 1.7 | Admin → agent management page: list agents, create agent account (admin-only server endpoint with hashed credential account) | M |
| 1.8 | Auth tests: anonymous redirect, agent blocked from admin routes, revoked/deleted session rejected immediately, agent cannot create users | M |

**Exit:** admin logs in, creates an agent; agent logs in and cannot reach admin pages; deleting a session row logs the user out instantly.

---

## Phase 2 — Ticket model & dashboard

Depends on: Phase 1.

| # | Task | Size |
|---|---|---|
| 2.1 | Schema: `tickets` — id, subject, body, customer name/email, `status` enum (`open`,`resolved`,`closed`) default `open`, `category` enum (`general`,`technical`,`refund`) nullable until classified, `assignedToUserId` nullable, timestamps | M |
| 2.2 | Schema: `ticket_messages` — ticketId, direction (inbound/outbound), body, author, createdAt | S |
| 2.3 | Schema + migration for status transition rules (open → resolved → closed, reopen closed → open) in a single service function | S |
| 2.4 | Ticket repository/service layer (create, list with filters, get by id, update status/category/assignee) | M |
| 2.5 | Public intake endpoint/form: creates `open` ticket with no category, validates input (zod), basic spam guard | M |
| 2.6 | Dashboard: ticket list with filters by status, category, assignee | M |
| 2.7 | Ticket detail page: body, messages, status control, category control (manual override), assignee control | M |
| 2.8 | Seed script: sample tickets across statuses/categories | S |
| 2.9 | Tests: invalid status transitions rejected, one category only, filters correct, authz on ticket actions | M |

**Exit:** tickets can be created, listed, filtered, assigned, categorized, and moved through statuses by an authorized user.

---

## Phase 3 — AI classification & escalation signals

Depends on: Phase 2. Can run in parallel with Phase 4.

| # | Task | Size |
|---|---|---|
| 3.1 | Server-side AI client wrapper: model config, timeout, retry, token/cost logging | M |
| 3.2 | Classification prompt + structured output schema: `{ category, confidence, isComplex, reason }` | M |
| 3.3 | Background job triggered on ticket creation: run classification, persist suggested category/confidence/complexity, never block ingestion on failure | M |
| 3.4 | Escalation rule engine: low confidence, `isComplex`, refund category policy, explicit human request — configurable thresholds in one module | M |
| 3.5 | Ticket UI: show AI-suggested category vs applied category, confidence, "needs human" badge and reason | S |
| 3.6 | Fixture test suite: ~20–30 labeled tickets, check category accuracy and escalation flags; snapshot results | M |
| 3.7 | Failure path tests: provider error/timeout leaves ticket open + flagged for human | S |

**Exit:** new tickets get categorized with confidence and escalation flags; fixture suite runs in CI; AI failure degrades gracefully.

---

## Phase 4 — Knowledge base, retrieval & draft replies

Depends on: Phase 2 (parallel with Phase 3).

| # | Task | Size |
|---|---|---|
| 4.1 | Schema: `kb_articles` (title, body, tags, timestamps) + pgvector extension and `embedding` column migration | M |
| 4.2 | Chunking + embedding job for KB articles (re-run on edit, delete stale chunks) | M |
| 4.3 | Admin KB management pages: list / create / edit / delete articles (admin-only) | M |
| 4.4 | Retrieval function: top-k similarity with score threshold; explicit "no match" result | S |
| 4.5 | Reply drafting prompt: retrieved context + ticket + customer name/category, tone guidelines; structured output `{ reply, citedArticleIds, confidence }` | L |
| 4.6 | Guardrail prompt rules: no invented policies/ETAs, no refund promises, match customer language, admit uncertainty | S |
| 4.7 | No-match behavior: if retrieval empty/low score → flag for human, no draft shown as ready | S |
| 4.8 | Fixture tests: retrieval hit rate on sample tickets, draft citations point to real KB ids | M |

**Exit:** admin can load KB articles; a ticket yields a cited, human-toned draft or a clear "needs human" outcome with no fabricated policy.

---

## Phase 5 — Review, reply & escalation workflow

Depends on: Phases 3 and 4.

| # | Task | Size |
|---|---|---|
| 5.1 | Schema: `ticket_drafts` (ticketId, body, citedArticleIds, confidence, state: `suggested`/`edited`/`approved`/`discarded`, model info) + migration | M |
| 5.2 | Generate-draft job + "Generate draft" button on ticket detail with loading/error states | M |
| 5.3 | Draft review UI: editable textarea, approve / edit-and-approve / regenerate / discard | M |
| 5.4 | Send reply action: record outbound message, send via configured channel (email provider in live mode, log-only in dev) | M |
| 5.5 | Auto status change: sending a reply moves `open → resolved`; agent can `close` or reopen | S |
| 5.6 | Escalation UI: "Forward to human" action → unassigned/needs-human queue, assign to agent, notify assignee (in-app) | M |
| 5.7 | Audit trail: record who classified/approved/sent, original vs edited draft, model + prompt version | M |
| 5.8 | Tests: end-to-end flow (intake → draft → approve → resolved), escalation flow, agent-only actions | M |

**Exit:** an agent can work a ticket from intake to resolved or escalate to another agent; every AI suggestion and human decision is traceable.

---

## Phase 6 — Hardening & polish

Depends on: Phase 5.

| # | Task | Size |
|---|---|---|
| 6.1 | Input validation (zod) on every route/action; consistent error responses | S |
| 6.2 | Authz sweep: every server action/route checks role + ownership; add regression tests | M |
| 6.3 | Rate limiting on login and public intake; basic bot/duplicate protection | S |
| 6.4 | Logging hygiene: don't log full ticket text/PII; redact before LLM calls where feasible | S |
| 6.5 | UI polish: loading/empty/error states, accessible forms, keyboard nav | M |
| 6.6 | Security headers, cookie flags review, secret handling audit | S |

**Exit:** no route lacks authz/validation; PII avoided in logs; UI handles failure states cleanly.

---

## Phase 7 — Evaluation, deployment & launch

Depends on: Phase 6.

| # | Task | Size |
|---|---|---|
| 7.1 | Eval harness: run full fixture set for classification + draft quality; record metrics (category accuracy, escalation precision/recall, citation validity) | M |
| 7.2 | E2E tests (Playwright): admin seed → create agent → intake → draft → approve → resolved; escalation path | M |
| 7.3 | Production deploy (Bun server + static client + managed Postgres): migrations in deploy pipeline, admin seed runbook | M |
| 7.4 | Observability: error tracking, structured logs, AI latency/cost dashboard | M |
| 7.5 | Docs: README, setup, env vars, operational runbook (revoke session, rotate keys, re-embed KB) | S |
| 7.6 | Launch checklist walkthrough with the admin account | S |

**Exit:** deployed system with passing evals, working admin/agent flows, and a runbook.

---

## Critical path & notes

- **Critical path:** 0 → 1 → 2 → 3/4 (parallel) → 5 → 6 → 7.
- **Ordering rationale:** auth and ticket schema must exist before AI features so AI output has somewhere to live; RAG and classification are independent once tickets exist.
- **Blocking decisions and when they're needed:**
  - Ticket intake channel → needed at 2.5 / 5.4 (email provider choice).
  - Auto-send vs draft-only → assumed draft-only; revisit at 5.3.
  - Hosting/LLM provider → needed at 3.1 / 7.3.
- **Deferred beyond v1:** multi-tenant, attachments/images, chat channel, multi-label categories, customer portal, outbound email threading, auto-send mode.
