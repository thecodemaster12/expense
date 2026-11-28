// SQL for accounts. No HTTP here (docs/architecture.md).
import { and, asc, eq, getTableColumns, ne, sql } from 'drizzle-orm'
import type { Account, AccountPatch } from '../../../shared/schemas/account.ts'
import { nextColor, type Color } from '../../../shared/schemas/common.ts'
import type { Db } from '../../db/index.ts'
import { accounts, transactions } from '../../db/schema.ts'
import { HttpError, notFound, uniqueName } from '../../lib/http.ts'

type NewAccount = Omit<Account, 'id' | 'balance' | 'color' | 'sortOrder'> & { color?: Color; sortOrder?: number }

/**
 * balance = opening + income − expense − transfers out + transfers in (docs/data-model.md → Balance).
 * All-time by design: the one allowed query without a date range. The subqueries use the
 * account_id / to_account_id indexes, so each account only reads its own rows.
 * `accounts.id` is written out: Drizzle renders `${accounts.id}` unqualified, which would bind to `t.id`.
 */
const balance = sql<number>`${accounts.openingBalance}
  + coalesce((select sum(case when t.type = 'income' then t.amount else -t.amount end)
              from ${transactions} t where t.account_id = accounts.id), 0)
  + coalesce((select sum(t.amount) from ${transactions} t where t.to_account_id = accounts.id), 0)`.mapWith(Number)

const withBalance = (db: Db) => db.select({ ...getTableColumns(accounts), balance }).from(accounts)

export async function listAccounts(db: Db): Promise<Account[]> {
  return withBalance(db).orderBy(asc(accounts.sortOrder), asc(accounts.id))
}

async function getAccount(db: Db, id: number): Promise<Account> {
  const [row] = await withBalance(db).where(eq(accounts.id, id))
  return row ?? notFound('Account')
}

/** New accounts go to the end of the list and get the next unused color, unless given. */
export async function createAccount(db: Db, input: NewAccount): Promise<Account> {
  const existing = await db.select({ color: accounts.color, sortOrder: accounts.sortOrder }).from(accounts)
  const sortOrder = input.sortOrder ?? Math.max(-1, ...existing.map((a) => a.sortOrder)) + 1
  const color = input.color ?? nextColor(existing.map((a) => a.color))
  const [row] = await uniqueName(db.insert(accounts).values({ ...input, color, sortOrder }).returning({ id: accounts.id }))
  return getAccount(db, row.id)
}

/** Only the fields sent change. At least one account stays active. */
export async function updateAccount(db: Db, id: number, patch: AccountPatch): Promise<Account> {
  if (patch.archived) {
    const [other] = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(and(ne(accounts.id, id), eq(accounts.archived, false)))
      .limit(1)
    if (!other) throw new HttpError(400, 'validation', { form: 'Keep at least one active account' })
  }
  if (Object.keys(patch).length) {
    const [row] = await uniqueName(db.update(accounts).set(patch).where(eq(accounts.id, id)).returning({ id: accounts.id }))
    if (!row) notFound('Account')
  }
  return getAccount(db, id)
}
