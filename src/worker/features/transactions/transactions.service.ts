// SQL for transactions. No HTTP here (docs/architecture.md).
import { and, desc, eq, gte, inArray, lt, or, type SQL } from 'drizzle-orm'
import { addMonths } from '../../../shared/date.ts'
import type { Transaction, TransactionInput, TransactionPage, TransactionQuery } from '../../../shared/schemas/transaction.ts'
import type { Db } from '../../db/index.ts'
import { accounts, categories, transactions } from '../../db/schema.ts'
import { HttpError, notFound } from '../../lib/http.ts'

export const PAGE_SIZE = 50

type Row = typeof transactions.$inferSelect

// The table's CHECK rules guarantee the union shape (transfer ⇔ toAccountId, else categoryId).
const toTransaction = ({ note, ...row }: Row) => ({ ...row, note: note ?? undefined }) as Transaction

/** Month as a date range, so SQLite uses the date index (never `substr(date)`). */
const inMonth = (month: string) => and(gte(transactions.date, `${month}-01`), lt(transactions.date, `${addMonths(month, 1)}-01`))

export async function listTransactions(db: Db, q: TransactionQuery): Promise<TransactionPage> {
  const where: (SQL | undefined)[] = [inMonth(q.month)]
  if (q.accountId) where.push(or(eq(transactions.accountId, q.accountId), eq(transactions.toAccountId, q.accountId)))
  if (q.categoryId) where.push(eq(transactions.categoryId, q.categoryId))
  if (q.type) where.push(eq(transactions.type, q.type))
  if (q.cursor) {
    // keyset paging: rows strictly after (cursorDate, cursorId) in date DESC, id DESC order
    const [date, id] = [q.cursor.slice(0, 10), Number(q.cursor.slice(11))]
    where.push(or(lt(transactions.date, date), and(eq(transactions.date, date), lt(transactions.id, id))))
  }

  const rows = await db
    .select()
    .from(transactions)
    .where(and(...where))
    .orderBy(desc(transactions.date), desc(transactions.id))
    .limit(PAGE_SIZE + 1)

  const items = rows.slice(0, PAGE_SIZE).map(toTransaction)
  const last = items.at(-1)
  return { items, nextCursor: rows.length > PAGE_SIZE && last ? `${last.date}_${last.id}` : null }
}

export async function getTransaction(db: Db, id: number): Promise<Transaction> {
  const row = await db.query.transactions.findFirst({ where: eq(transactions.id, id) })
  return row ? toTransaction(row) : notFound('Transaction')
}

/** Checks Zod can't: referenced accounts exist and the category's kind matches the type. */
async function checkReferences(db: Db, t: TransactionInput) {
  const accountIds = t.type === 'transfer' ? [t.accountId, t.toAccountId] : [t.accountId]
  const [found, category] = await Promise.all([
    db.select({ id: accounts.id }).from(accounts).where(inArray(accounts.id, accountIds)),
    t.categoryId ? db.query.categories.findFirst({ where: eq(categories.id, t.categoryId) }) : undefined,
  ])

  const fields: Record<string, string> = {}
  const known = new Set(found.map((a) => a.id))
  if (!known.has(t.accountId)) fields.accountId = 'Unknown account'
  if (t.type === 'transfer') {
    if (!known.has(t.toAccountId)) fields.toAccountId = 'Unknown account'
  } else if (!category) fields.categoryId = 'Unknown category'
  else if (category.kind !== t.type) fields.categoryId = `Pick an ${t.type} category`
  if (Object.keys(fields).length) throw new HttpError(400, 'validation', fields)
}

export async function createTransaction(db: Db, t: TransactionInput): Promise<Transaction> {
  await checkReferences(db, t)
  const [row] = await db.insert(transactions).values({ ...t, note: t.note ?? null }).returning()
  return toTransaction(row)
}

/** Edits replace the whole transaction (same schema as create); createdAt stays. */
export async function updateTransaction(db: Db, id: number, t: TransactionInput): Promise<Transaction> {
  await checkReferences(db, t)
  const [row] = await db
    .update(transactions)
    .set({ ...t, note: t.note ?? null })
    .where(eq(transactions.id, id))
    .returning()
  return row ? toTransaction(row) : notFound('Transaction')
}

export async function deleteTransaction(db: Db, id: number): Promise<void> {
  const [row] = await db.delete(transactions).where(eq(transactions.id, id)).returning({ id: transactions.id })
  if (!row) notFound('Transaction')
}
