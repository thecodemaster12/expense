# Shompod — Build Plan

Personal expense tracker. See `CLAUDE.md` for rules and `docs/` for architecture.

Workflow: plan each step → get a "go" → build → commit. One commit per checklist item.

---

## Phase 1: UI with dummy data

Goal: every screen working in the browser, on phone and desktop, with no backend.
Screens get data **only** through `src/client/lib/api.ts`, which returns dummy data for now.

- [x] Scaffold React + Vite + TypeScript (strict) + Tailwind, using the current Cloudflare React template (check docs first)
- [x] Design tokens in Tailwind from `docs/design-system.md` (colors, fonts, radii)
- [x] Shared Zod schemas in `src/shared` (account, category, transaction, summary) + `formatTaka()` + Dhaka date helpers, with tests
- [x] Dummy data fixtures + `api.ts` returning them (shaped by the Zod types)
- [x] App shell: bottom tab bar (mobile), sidebar (desktop), floating "+" button
- [x] Add screen: type toggle, amount, category chips, account chips, date, note, transfer mode, Undo toast
- [x] Transactions screen: grouped by day, filters, edit, delete with confirm, "Load more"
- [x] Dashboard: month picker, 4 cards, category donut + list, account balances, 6-month bar chart
- [x] Accounts screen: total, balances, opening balances, add/edit/archive/restore, colors
- [x] Profile placeholder: top-right avatar menu with name, email, disabled Sign out
- [x] Settings screen: category manager (add, rename, delete that moves entries into another existing category), import/export buttons (UI only), app version
- [x] Check every screen at 360px and desktop

## Phase 2: Backend

Goal: real data, deployed to `shompod.<you>.workers.dev`. Live: https://shompod.thecodemaster26.workers.dev

- [x] Cloudflare account + `wrangler login` + create D1 (`docs/cloudflare.md`)
- [x] Hono Worker serving `/api/*` and the built SPA
- [x] Drizzle schema, first migration, seed script
- [x] Transactions API (CRUD, filters, paging) with Zod validation + tests for transfer rules
- [x] Accounts + categories API, balance in SQL + tests for the balance formula
- [x] Summary APIs (`/summary`, `/summary/months`) in SQL + tests for summary math
- [x] Switch `api.ts` from dummy data to real API (no screen changes)
- [x] First deploy with remote D1

## Phase 3: Daily use

- [x] Group expense: `transaction_groups` table + `transactions.group_id`; Add screen "Group" switch (title, account, date, item rows with own category); collapsible group rows in Transactions; edit/delete group (`decisions/0006-group-expense.md`)
- [x] Month export (one month per file): Export button → pick month + year (same picker as the month switcher) → Excel (`.xlsx`, formatted, library lazy-loaded) and PDF (print-ready page + browser "Save as PDF"); summary, categories, all entries by day with groups
- [ ] Cloudflare Access login wall: only allow-listed emails, email one-time code, 30-day session; Access on `workers.dev` + preview URLs off (`docs/cloudflare.md`, `decisions/0005-auth.md`)
- [x] Worker verifies the Access token (signature, app audience, email in `ALLOWED_EMAILS`); skipped in local dev
- [x] Security headers (CSP, no framing, no sniffing)
- [x] Real profile: `GET /api/me` reads the Access email; Sign out goes to `/cdn-cgi/access/logout`
- [x] PWA: manifest, icons, install, offline shell
- [x] CSV import with preview (parser tests) and CSV export
- [x] Dark mode from the same tokens

## Phase 4: Later

- [ ] Multi-user: add the email to Access + `ALLOWED_EMAILS`; `created_by` from the Access email. Decide then: one shared household book (default today) or a separate book per person (filter every query by owner)
- [ ] Monthly budget per category, warning at 80%
- [ ] Recurring entries (rent on the 1st)
- [ ] Weekly cash count / reconcile (from the Stitch design)
- [ ] Search, batch entry
- [ ] Year view, month-over-month comparison
- [ ] Offline queue for adding entries without network
