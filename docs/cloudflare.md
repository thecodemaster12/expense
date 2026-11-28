# Cloudflare Setup Guide

Everything here uses Cloudflare's free plan. No card or domain is needed. The app runs at `https://shompod.<your-subdomain>.workers.dev`.

> Cloudflare's tooling changes often. Check the current docs before running these steps:
> - Workers + React (Vite plugin): https://developers.cloudflare.com/workers/vite-plugin/
> - D1: https://developers.cloudflare.com/d1/
> - Access: https://developers.cloudflare.com/cloudflare-one/

## What each piece does

| Piece | What it is |
|---|---|
| **Worker** | Runs the API and serves the React app. Free: 100k requests/day. |
| **D1** | The SQLite database. Free: 5 GB. |
| **Wrangler** | The command-line tool to run locally, migrate, and deploy. Installed as a project dev dependency. |
| **Access** | The login wall in front of the app. You sign in with a one-time code sent to your email. Free for up to 50 users. |

## One-time setup (Phase 2)

1. **Create an account** at https://dash.cloudflare.com/sign-up.
2. **Log in from the terminal** (this opens the browser):
   ```bash
   npx wrangler login
   ```
3. **Create the database:**
   ```bash
   npx wrangler d1 create shompod-db
   ```
   Copy the `database_id` it prints into `wrangler.jsonc` under `d1_databases` (binding `DB`). Local dev still uses a local copy in `.wrangler/state`, keyed by that ID: after adding it, run `npm run db:migrate:local` (and `npm run db:sample:local` if you want fake data).
   Done: `shompod-db` in APAC. `preview_urls` is off in `wrangler.jsonc`.
4. **Pick your workers.dev subdomain.** In the dashboard, go to Workers & Pages. Cloudflare asks for it on first use.

## Daily commands

```bash
npm run dev                 # app + API on your laptop, local copy of D1
npm run db:generate         # after changing src/worker/db/schema.ts
npm run db:migrate:local    # apply migrations to the local DB
npm run db:migrate:remote   # apply migrations to the real DB
npm run db:sample:local     # local only: replace transactions with 6 months of fake ones
npm run deploy              # build and ship
```

Order when shipping a schema change: `db:generate` → `db:migrate:remote` → `deploy`.

First time on a new machine: `npm run db:migrate:local` (creates the tables and the seed rows), then optionally `npm run db:sample:local`.

## Login wall with Access (Phase 3)

Nobody reaches the app or the API without signing in. There is no sign-up page: only emails you put on the allow list can get a code. See `decisions/0005-auth.md`.

**How signing in works:** open the app URL → Cloudflare's sign-in page → type your email → if it's on the list, a 6-digit code arrives by email → enter it → you stay signed in for 30 days.

**Adding a person later** gives them the same data as you (one shared book): add their email in step 4 below and to `ALLOWED_EMAILS`.

### Dashboard steps

1. In the dashboard, open **Zero Trust**. The first time, pick a team name and the **Free** plan. It may ask for a card for verification, but the Free plan is not charged. Note the team name: `https://<team>.cloudflareaccess.com`.
2. Go to **Access → Applications → Add an application → Self-hosted**.
3. Set the application domain to `shompod.<your-subdomain>.workers.dev`. Session duration: **1 month**.
4. Add a policy: Action **Allow**, Include **Emails** → your email only.
5. Login methods: keep **One-time PIN**. (Google login can be added later.)
6. Save. Copy the application's **Audience (AUD) tag** from its Overview.
7. In **Workers & Pages → shompod → Settings → Domains & Routes**: turn on **Cloudflare Access** for `workers.dev`, and turn **off Preview URLs** (they could skip the login).
8. Give the Worker its settings (not secrets, but kept out of the repo):
   ```bash
   npx wrangler secret put ACCESS_TEAM_DOMAIN   # https://<team>.cloudflareaccess.com
   npx wrangler secret put ACCESS_AUD           # the AUD tag from step 6
   npx wrangler secret put ALLOWED_EMAILS       # your email; comma-separate to add more later
   npx wrangler secret put DISPLAY_NAMES        # optional greeting names: you@example.com=Shihab
   ```
9. Open the app URL in a private window. You should see the Cloudflare sign-in page, and `/api/health` without signing in must not return data.

### Managing who can sign in

To add or remove a person, change the email in **both** places:

1. Zero Trust → Access → Applications → Shompod → Policies → edit the Allow policy's email list.
2. `npx wrangler secret put ALLOWED_EMAILS` with the full new list (comma-separated). It takes effect immediately; no deploy needed.

Removing someone from the Access policy ends their access at their next sign-in; removing them from `ALLOWED_EMAILS` blocks the API right away.

### What the Worker checks

Every `/api/*` request must carry a `Cf-Access-Jwt-Assertion` token. The Worker verifies its signature with the team's public keys, checks the audience is this app, and checks the email is in `ALLOWED_EMAILS`. Anything else gets `401`. So even if Access were misconfigured, the API stays closed. In local dev the check is skipped only because `.dev.vars` sets `DEV_AUTH_BYPASS=1` (copy `.dev.vars.example`; `.dev.vars` is gitignored and never deployed). If any production setting is missing, every API call gets `401`: it fails closed. If the 30-day login expires while the app is open, the app reloads into the sign-in page.

## Installing on your phone (PWA)

Open the app URL in Chrome (Android) or Safari (iPhone), sign in, then Settings → App → **Install app** (Android) or Share → **Add to Home Screen** (iPhone). The service worker (`public/sw.js`) caches only the app shell, never `/api`, so it opens offline but your data needs the internet.

If the install icon or name doesn't show up behind Access, add a second Access policy to the application: Action **Bypass**, Include **Everyone**, for the paths `/manifest.webmanifest` and `/icons/*` (they contain no data).

## Backups

D1 has Time Travel (point-in-time restore for the last 7 days on Free). For your own copy, use the app's CSV export now and then.

## If Cloudflare ever stops fitting

Plan B is Vercel + Neon (Postgres). Drizzle supports both, so most of the service code carries over. The schema file has to be rewritten for Postgres, and the Worker entry and database driver change. See `decisions/0001-cloudflare.md`.
