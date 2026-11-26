# OpenCode Console — Feature Research & Build Plan

## 1. What the Console is

The Console (`opencode.ai/console`) is Anomaly's **hosted team/enterprise layer** on top of the open-source OpenCode server. It is *not* in this repo. It provides:

- **Inference**: unified access to 600+ models (frontier + open-weight) through the world's largest inference provider, with transparent per-token pricing (input/output/cache-read/cache-write).
- **Subscriptions**: "OpenCode Go" / "Go Plus" — fixed monthly cost for open-weight models, with per-model request & spend quotas.
- **Teams**: workspace management — members, roles (Owner/Admin/Member), SSO (Okta/Entra/Google Workspace), budgets, spend controls, tool rules.
- **Enterprise**: volume pricing, BAAs, security reviews, private networks, custom gateways.
- **Integrations**: Claude Code, Codex, Pi, DeepSeek Harness, Hermes Agent connect via `npx @opencode/console setup <agent>`; each agent uses workspace models and checks Tool rules before every tool call.
- **Provider connections**: 30+ providers (Anthropic, NVIDIA, etc.) — bring your own keys or use OpenCode's inference.

## 2. Feature breakdown

### A. Inference & Models
- Unified model catalog with capabilities (+N), pricing, enabled/disabled toggle.
- Connect external providers (Anthropic, NVIDIA, …) by API key.
- OpenCode's own inference (optional) with cache pricing.
- Model access control per workspace (which models members can use).

### B. Subscriptions (Go / Go Plus)
- Fixed monthly cost per seat.
- Per-model estimated requests per 5h + monthly usage caps.
- Auto-reload credits when balance falls below threshold.
- Recurring + one-time credit pools.

### C. Teams & Workspaces
- Invite members by email; pending invitations with expiry.
- Roles: Owner (full control), Admin (invite + manage plan/credit/payments/billing), Member (use OpenCode).
- SSO: Okta, Microsoft Entra ID, Google Workspace.
- Workspace-level + per-user monthly spend limits.
- Auto-reload: add $X when balance < $Y.
- Credit pools: recurring + one-time.

### D. Tool Rules (governance)
- "Tools rules" checked before every tool call by connected agents.
- Per-workspace policy on which tools/commands agents may run.

### E. Spend & Budgets
- Real-time usage tracking (requests, tokens, $).
- Monthly caps per workspace and per user.
- Alerts when balance low.
- One-time vs recurring credit separation.

### F. Enterprise
- Volume pricing, inference commitments.
- BAAs, custom terms.
- Security reviews.
- Private networks, existing gateways (bring your own infra).
- Custom contracts.

### G. Integrations
- One-command setup for Claude Code, Codex, Pi, DeepSeek Harness, Hermes.
- Each agent uses workspace models + tool rules.

### H. Analytics / Funnel (site-side)
- Site emits `section.viewed`, clicks, copy events via `src/lib/funnel.ts`.
- Console hosts the tracker and reports.

## 3. How to build your own Console (on top of this repo)

The open-source server (`packages/server`, `packages/core`) already exposes: sessions, messages, models, providers, tools, permissions, VCS, files. The Console is a **layer on top**. To build your own:

### Phase 1 — Foundation (reuse existing)
- Deploy `packages/server` as your backend (self-hosted).
- Use the app's existing model/provider system; add a workspace/org concept to the DB.
- Reuse `packages/hub` patterns (SQLite, content-addressed blobs, tokens) for multi-tenant data.

### Phase 2 — Billing & Subscriptions
- Add a billing service (Stripe or similar) — *not in repo; build new*.
- Credit pools: recurring + one-time, with auto-reload rules.
- Per-model quotas (requests/5h, monthly $).
- Spend tracking: log every model call's tokens/$ to a usage table.

### Phase 3 — Teams & Governance
- Org/workspace/member tables + roles (Owner/Admin/Member).
- SSO: integrate Okta/Entra/Google Workspace (OIDC/SAML).
- Invite flow with expiry tokens.
- Tool rules engine: a policy checked before each tool call (hook into `packages/core` tool execution).
- Per-user + per-workspace spend caps enforced at request time.

### Phase 4 — Inference Aggregation (optional)
- Either route through OpenCode's inference (their hosted service) or aggregate your own provider keys.
- Unified model catalog with pricing; toggle models per workspace.

### Phase 5 — Analytics & Admin
- Receive funnel events from the site (`src/lib/funnel.ts` already emits them).
- Build admin dashboard: usage, spend, members, audit log.
- Crash/error reporting (Crashpad already collects; send to your backend).

### Phase 6 — Integrations
- Implement the `npx @opencode/console setup <agent>` flow: write config so external agents use your workspace's models + tool rules.

## 4. Key gaps vs. OpenCode Console (what you'd be missing)

- **No billing code** in this repo — build from scratch.
- **No SSO code** — build OIDC/SAML.
- **No multi-tenant org model** — the server is single-user/single-workspace today; needs org/workspace tables.
- **No usage metering** — model calls aren't billed/tracked for cost.
- **No admin UI** — build a dashboard (could be a new `services/console` app).
- **No tool-rules engine** — needs a policy layer in `packages/core` tool execution.

## 5. Recommended first milestone

Start with **Phase 1 + Phase 2 partial**: self-host the server, add org/member tables, add a usage log table that records each model call's cost, and a simple admin page (even a CLI) to view spend. Skip SSO/billing initially — use API tokens (already in Hub) for auth. This gives you "manage spend" without the full enterprise surface.

## 6. What's already reusable

- Auth: `packages/hub` has password hashing (argon2id), session cookies, tokens.
- Storage: SQLite + content-addressed blobs.
- Models/providers: `packages/server` already lists models and calls providers.
- Flags: `packages/schema/src/config/flag.ts` for feature gating.
- Funnel: site already emits events.

---

**Bottom line:** The Console is a separate product. You can self-host the *open-source backend* (sessions, models, providers) today, but the Console (billing, teams, SSO, spend control, analytics) must be built on top. Start with usage metering + org tables, then layer billing/SSO. I can help implement any specific piece when you're ready. No code written this round — research + plan only, per your request.
