// SQL for categories. No HTTP here (docs/architecture.md).
import { and, asc, count, eq, getTableColumns, ne, sql } from 'drizzle-orm'
import { addDays, todayDhaka } from '../../../shared/date.ts'
import type { Category, CategoryKind, CategoryPatch } from '../../../shared/schemas/category.ts'
import { nextColor, type Color } from '../../../shared/schemas/common.ts'
import type { Db } from '../../db/index.ts'
import { categories, transactions } from '../../db/schema.ts'
import { HttpError, notFound, uniqueName } from '../../lib/http.ts'

type NewCategory = { name: string; kind: CategoryKind; color?: Color; sortOrder?: number; archived: boolean }

/** Entries in the last 90 days, for most-used-first chips. Uses the category_id index + a date range.
 *  `categories.id` is written out: Drizzle renders `${categories.id}` unqualified, which would bind to `t.id`. */
const uses = (since: string) =>
  sql<number>`(select count(*) from ${transactions} t
    where t.category_id = categories.id and t.date >= ${since})`.mapWith(Number)

const withUses = (db: Db) => db.select({ ...getTableColumns(categories), uses: uses(addDays(todayDhaka(), -90)) }).from(categories)

export async function listCategories(db: Db): Promise<Category[]> {
  return withUses(db).orderBy(asc(categories.kind), asc(categories.sortOrder), asc(categories.id))
}

async function getCategory(db: Db, id: number): Promise<Category> {
  const [row] = await withUses(db).where(eq(categories.id, id))
  return row ?? notFound('Category')
}

/** New categories go to the end of their kind's list and get the next unused color, unless given. */
export async function createCategory(db: Db, input: NewCategory): Promise<Category> {
  const sameKind = await db.select({ color: categories.color, sortOrder: categories.sortOrder }).from(categories).where(eq(categories.kind, input.kind))
  const sortOrder = input.sortOrder ?? Math.max(-1, ...sameKind.map((c) => c.sortOrder)) + 1
  const color = input.color ?? nextColor(sameKind.map((c) => c.color), input.kind === 'income' ? 'green' : undefined)
  const [row] = await uniqueName(db.insert(categories).values({ ...input, sortOrder, color }).returning({ id: categories.id }))
  return getCategory(db, row.id)
}

export async function updateCategory(db: Db, id: number, patch: CategoryPatch): Promise<Category> {
  if (Object.keys(patch).length) {
    const [row] = await uniqueName(db.update(categories).set(patch).where(eq(categories.id, id)).returning({ id: categories.id }))
    if (!row) notFound('Category')
  }
  return getCategory(db, id)
}

/** All-time count shown before deleting (chips' `uses` only covers 90 days). Uses the category_id index. */
export async function getCategoryUsage(db: Db, id: number): Promise<{ count: number }> {
  await getCategory(db, id)
  const [row] = await db.select({ count: count() }).from(transactions).where(eq(transactions.categoryId, id))
  return { count: row.count }
}

/**
 * Deletes a category. Its entries never lose their category: if any use it, `moveTo` (another
 * category of the same kind) is required, and the move + delete run in one D1 batch.
 */
export async function deleteCategory(db: Db, id: number, moveTo: number | undefined): Promise<void> {
  const category = await getCategory(db, id)
  const others = await db
    .select({ id: categories.id })
    .from(categories)
    .where(and(eq(categories.kind, category.kind), ne(categories.id, id)))
  if (others.length === 0) throw new HttpError(400, 'validation', { form: `Keep at least one ${category.kind} category` })

  const { count: used } = await getCategoryUsage(db, id)
  if (used > 0) {
    if (moveTo === undefined) throw new HttpError(400, 'validation', { moveTo: `Pick where to move ${used} entries` })
    if (!others.some((c) => c.id === moveTo)) throw new HttpError(400, 'validation', { moveTo: `Pick another ${category.kind} category` })
  }

  await db.batch([
    db.update(transactions).set({ categoryId: moveTo ?? null }).where(eq(transactions.categoryId, id)),
    db.delete(categories).where(eq(categories.id, id)),
  ])
}
