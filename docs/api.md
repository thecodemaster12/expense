# API

All routes are JSON under `/api`. Every input is validated with the shared Zod schemas. When validation fails, the API returns `400` with field errors:

```json
{ "error": "validation", "fields": { "amount": "Must be more than 0" } }
```

An unknown id returns `404 { "error": "Transaction not found" }`; an unknown path returns `404 { "error": "not found" }`. Create returns `201`, delete returns `204`.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/me` | `{ name, email }` of the signed-in person: email from the verified Access token, name from `DISPLAY_NAMES` or the email's first word |
| GET | `/api/accounts` | List accounts with computed `balance` |
| POST | `/api/accounts` | Create account. Gets the next unused `color` unless one is given. |
| PATCH | `/api/accounts/:id` | Rename, change opening balance, archive. Only the fields sent change. |
| GET | `/api/categories` | List categories, each with `uses` (transactions in the last 90 days) for most-used-first chips |
| POST | `/api/categories` | Create category. Goes to the end of its list unless `sortOrder` is given, and gets the next unused `color` unless one is given. |
| PATCH | `/api/categories/:id` | Rename, recolor, reorder, archive. Only the fields sent change. |
| GET | `/api/categories/:id/usage` | `{ count }`: all-time number of entries using it (shown before deleting) |
| DELETE | `/api/categories/:id?moveTo=ID` | Delete. If entries use it, `moveTo` (another category of the same kind) is required and they move there in the same batch. The last category of a kind can't be deleted. |
| GET | `/api/transactions` | Filtered list, newest first, paged |
| GET | `/api/transactions/:id` | One transaction (for the edit screen) |
| POST | `/api/transactions` | Create |
| PATCH | `/api/transactions/:id` | Update (send the whole transaction, same schema as create). A group item returns 400: edit its group. |
| DELETE | `/api/transactions/:id` | Delete. A group item returns 400: delete its group. |
| GET | `/api/groups/:id` | One group with its items (for the edit screen) |
| POST | `/api/groups` | Create a group with its items in one batch: `{ title, date, accountId, items: [{ note, amount, categoryId }] }` |
| PATCH | `/api/groups/:id` | Replace title, date, account and items (same body as create) |
| DELETE | `/api/groups/:id` | Delete the group and its items in one batch |
| GET | `/api/summary?month=YYYY-MM` | `{ income, spent, saved, savingsRate, byCategory: [{ category, amount, share }] }` |
| GET | `/api/summary/months?from=YYYY-MM&to=YYYY-MM` | Per-month `{ month, income, spent, saved }`, every month in the range (empty ones as 0). At most 24 months per request. |
| GET | `/api/export.csv` | Every entry as CSV (sheet columns + Group), oldest first: a backup you can import again |
| POST | `/api/import` | `{ rows }`: up to 500 parsed rows (names, not ids). Matches names ignoring case, creates missing accounts/categories, saves the rows in one batch |

## Transactions list and paging

```
GET /api/transactions?month=2026-11&accountId=&categoryId=&type=&cursor=
```

- `month` is required, so the query always has a date range (`date >= '2026-11-01' AND date < '2026-12-01'`, which uses the date index).
- `accountId` matches both sides of a transfer.
- Returns 50 rows, newest first, ordered by `date DESC, id DESC`.
- Response: `{ items: [...], nextCursor: "2026-11-03_412" | null }`.
- The client shows a "Load more" button while `nextCursor` isn't null.
- The cursor is keyset paging (`(date, id) < (cursorDate, cursorId)`). It stays fast as the data grows.

List items carry `groupId`, and the response adds `groups: { [id]: { title, total, count } }` for the groups on the page, so the client can draw collapsible group rows.

## Month export

Made in the browser from existing endpoints (summary + all pages of the month's transactions); no export endpoint. Screen: `/export?month=` (Dashboard download icon, Settings → Data). Excel uses `write-excel-file`, loaded only when exporting: sheets Summary and Entries, amounts as numbers in a ৳ lakh format. PDF is `/export/print?month=`, a print-ready page outside the app shell; the browser's "Save as PDF" makes the file. Code: `src/client/features/export/`.

## CSV import

The sheet's columns, in order: `Date, Type, Category, Amount (৳), Account, To account, Note, Month`, plus an optional `Group` column (our own export writes it, so groups survive a round-trip).

- The browser parses the file (`src/shared/schemas/import.ts`, tested) and shows a preview: entry count, totals, date range, new accounts/categories, and every bad line with the reason. Bad lines are skipped.
- `Month` is ignored. Dates may be `3 Nov 2026` or `2026-11-03`. Amount has `৳` and commas stripped; it must be a whole number above 0.
- Type, category and account are matched by name, ignoring case. Missing ones are created (a category gets its kind from the rows that use it; using one name as both expense and income is an error).
- Rows go to the API in chunks of 500 (never splitting a group) to stay under the Worker's CPU limit. Each chunk is checked again on the server and saved in one D1 batch, so a chunk is all-or-nothing; if a later chunk fails, the earlier ones stay and the screen says how many were saved.
- Importing the same file twice adds its entries twice.
- Export guards cells that start with `=`, `+`, `-` or `@` with a leading `'` (so Excel doesn't run them as formulas); import removes that guard.

## Auth

Cloudflare Access protects the whole domain. In production, the Worker also verifies the `Cf-Access-Jwt-Assertion` token on every `/api/*` request (signature, audience, email in `ALLOWED_EMAILS`) and returns `401 { "error": "unauthorized" }` otherwise. In local dev, the check is skipped. Details: `docs/cloudflare.md`, `decisions/0005-auth.md`.
