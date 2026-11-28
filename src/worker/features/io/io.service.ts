// CSV import/export (docs/api.md). No HTTP here.
import { asc, eq, sql, type SQL } from 'drizzle-orm'
import type { BatchItem } from 'drizzle-orm/batch'
import { alias } from 'drizzle-orm/sqlite-core'
import { toCsv } from '../../../shared/csv.ts'
import { nextColor, type Color } from '../../../shared/schemas/common.ts'
import type { ImportResult, ImportRow } from '../../../shared/schemas/import.ts'
import type { Db } from '../../db/index.ts'
import { accounts, categories, transactionGroups, transactions } from '../../db/schema.ts'
import { HttpError } from '../../lib/http.ts'

const TYPE = { income: 'Income', expense: 'Expense', transfer: 'Transfer' } as const
export const CSV_HEADER = ['Date', 'Type', 'Category', 'Amount (৳)', 'Account', 'To account', 'Note', 'Month', 'Group']

/**
 * Every entry as CSV in the Google Sheet column order, plus Group, oldest first.
 * The one full read of `transactions` besides balances: a rare, manual backup (~7,000 rows a year).
 */
export async function exportCsv(db: Db): Promise<string> {
  const to = alias(accounts, 'to_account')
  const rows = await db
    .select({
      date: transactions.date,
      type: transactions.type,
      category: categories.name,
      amount: transactions.amount,
      account: accounts.name,
      toAccount: to.name,
      note: transactions.note,
      group: transactionGroups.title,
    })
    .from(transactions)
    .innerJoin(accounts, eq(accounts.id, transactions.accountId))
    .leftJoin(to, eq(to.id, transactions.toAccountId))
    .leftJoin(categories, eq(categories.id, transactions.categoryId))
    .leftJoin(transactionGroups, eq(transactionGroups.id, transactions.groupId))
    .orderBy(asc(transactions.date), asc(transactions.id))

  return toCsv([
    CSV_HEADER,
    ...rows.map((r) => [r.date, TYPE[r.type], r.category ?? '', r.amount, r.account, r.toAccount ?? '', r.note ?? '', r.date.slice(0, 7), r.group ?? '']),
  ])
}

// D1 allows 100 bound parameters per statement; 8 columns per row → 12 rows per INSERT.
const ROWS_PER_INSERT = 12

/**
 * Imports one chunk (≤ IMPORT_CHUNK rows) in a single D1 batch. Names match case-insensitively;
 * missing accounts and categories are created first. Consecutive rows with the same Group, date
 * and account become one group expense.
 */
export async function importRows(db: Db, rows: ImportRow[]): Promise<ImportResult> {
  const [accountList, categoryList] = await Promise.all([
    db.select({ id: accounts.id, name: accounts.name, color: accounts.color, sortOrder: accounts.sortOrder }).from(accounts),
    db.select({ id: categories.id, name: categories.name, kind: categories.kind, color: categories.color, sortOrder: categories.sortOrder }).from(categories),
  ])
  const key = (s: string) => s.trim().toLowerCase()
  const accountId = new Map(accountList.map((a) => [key(a.name), a.id]))
  const category = new Map(categoryList.map((c) => [key(c.name), { id: c.id, kind: c.kind }]))

  // Names to create, first spelling wins; a category's kind comes from the rows that use it.
  const newAccounts = new Map<string, string>()
  const newCategories = new Map<string, { name: string; kind: 'income' | 'expense' }>()
  const fields: Record<string, string> = {}
  for (const r of rows) {
    for (const name of [r.account, r.toAccount]) if (name && !accountId.has(key(name)) && !newAccounts.has(key(name))) newAccounts.set(key(name), name)
    if (!r.category || r.type === 'transfer') continue
    const known = category.get(key(r.category)) ?? newCategories.get(key(r.category))
    if (!known) newCategories.set(key(r.category), { name: r.category, kind: r.type })
    else if (known.kind !== r.type) fields[`line ${r.line}`] = `"${r.category}" is an ${known.kind} category, but this row is ${r.type}`
  }
  if (Object.keys(fields).length) throw new HttpError(400, 'validation', fields)

  // Create missing names first so the rows can point at their ids.
  const accountColors: Color[] = accountList.map((a) => a.color)
  let accountOrder = Math.max(-1, ...accountList.map((a) => a.sortOrder))
  for (const [k, name] of newAccounts) {
    const color = nextColor(accountColors)
    accountColors.push(color)
    const [row] = await db.insert(accounts).values({ name, color, sortOrder: ++accountOrder }).returning({ id: accounts.id })
    accountId.set(k, row.id)
  }
  for (const [k, c] of newCategories) {
    const sameKind = categoryList.filter((x) => x.kind === c.kind)
    const color = nextColor(sameKind.map((x) => x.color), c.kind === 'income' ? 'green' : undefined)
    const sortOrder = Math.max(-1, ...sameKind.map((x) => x.sortOrder)) + 1
    const [row] = await db.insert(categories).values({ ...c, color, sortOrder }).returning({ id: categories.id })
    categoryList.push({ id: row.id, name: c.name, kind: c.kind, color, sortOrder })
    category.set(k, { id: row.id, kind: c.kind })
  }

  const values = (r: ImportRow, groupId: number | SQL | null = null) => ({
    date: r.date,
    type: r.type,
    amount: r.amount,
    accountId: accountId.get(key(r.account))!,
    toAccountId: r.toAccount ? accountId.get(key(r.toAccount))! : null,
    categoryId: r.category && r.type !== 'transfer' ? category.get(key(r.category))!.id : null,
    note: r.note ?? null,
    groupId,
  })

  const statements: BatchItem<'sqlite'>[] = []
  const plain: ReturnType<typeof values>[] = []
  const flush = () => {
    for (let i = 0; i < plain.length; i += ROWS_PER_INSERT) statements.push(db.insert(transactions).values(plain.slice(i, i + ROWS_PER_INSERT)))
    plain.length = 0
  }
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]
    if (!r.group) {
      plain.push(values(r))
      continue
    }
    // A group: this row plus the following rows with the same group, date and account.
    const items = [r]
    while (rows[i + 1]?.group === r.group && rows[i + 1].date === r.date && key(rows[i + 1].account) === key(r.account)) items.push(rows[++i])
    flush()
    statements.push(db.insert(transactionGroups).values({ title: r.group }))
    // The batch runs as one transaction, one write at a time, so max(id) is the group just inserted.
    const groupId = sql`(select max(id) from transaction_groups)`
    for (let j = 0; j < items.length; j += ROWS_PER_INSERT) {
      statements.push(db.insert(transactions).values(items.slice(j, j + ROWS_PER_INSERT).map((it) => values(it, groupId))))
    }
  }
  flush()

  const [first, ...rest] = statements
  await db.batch([first, ...rest])
  return { imported: rows.length, createdAccounts: [...newAccounts.values()], createdCategories: [...newCategories.values()].map((c) => c.name) }
}
