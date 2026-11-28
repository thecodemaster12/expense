// SQL for group expenses (decisions/0006-group-expense.md). No HTTP here.
// A group's items are ordinary expense rows with group_id, so balances and summaries need nothing extra.
// Every write runs as one D1 batch (one transaction), so a group is never half-saved.
import { asc, eq, inArray, sql } from 'drizzle-orm'
import type { Group, GroupInput } from '../../../shared/schemas/group.ts'
import type { Db } from '../../db/index.ts'
import { accounts, categories, transactionGroups, transactions } from '../../db/schema.ts'
import { HttpError, notFound } from '../../lib/http.ts'

/** Account exists; every item's category exists and is an expense category. Errors land on the item's field. */
async function checkReferences(db: Db, g: GroupInput) {
  const categoryIds = [...new Set(g.items.map((i) => i.categoryId))]
  const [account, cats] = await Promise.all([
    db.query.accounts.findFirst({ where: eq(accounts.id, g.accountId), columns: { id: true } }),
    db.select({ id: categories.id, kind: categories.kind }).from(categories).where(inArray(categories.id, categoryIds)),
  ])
  const kindOf = new Map(cats.map((c) => [c.id, c.kind]))

  const fields: Record<string, string> = {}
  if (!account) fields.accountId = 'Unknown account'
  g.items.forEach((item, i) => {
    const kind = kindOf.get(item.categoryId)
    if (!kind) fields[`items.${i}.categoryId`] = 'Unknown category'
    else if (kind !== 'expense') fields[`items.${i}.categoryId`] = 'Pick an expense category'
  })
  if (Object.keys(fields).length) throw new HttpError(400, 'validation', fields)
}

const itemRows = (g: GroupInput, groupId: number | ReturnType<typeof sql>) =>
  g.items.map((i) => ({ type: 'expense' as const, date: g.date, accountId: g.accountId, categoryId: i.categoryId, amount: i.amount, note: i.note, groupId }))

export async function getGroup(db: Db, id: number): Promise<Group> {
  const [group, items] = await Promise.all([
    db.query.transactionGroups.findFirst({ where: eq(transactionGroups.id, id) }),
    db.select().from(transactions).where(eq(transactions.groupId, id)).orderBy(asc(transactions.id)),
  ])
  if (!group || items.length === 0) return notFound('Group')
  return {
    id,
    title: group.title,
    date: items[0].date,
    accountId: items[0].accountId,
    items: items.map((t) => ({ id: t.id, note: t.note ?? '', amount: t.amount, categoryId: t.categoryId ?? 0 })),
  }
}

export async function createGroup(db: Db, g: GroupInput): Promise<Group> {
  await checkReferences(db, g)
  // The batch is one transaction and D1 runs one write at a time, so max(id) is the group just inserted.
  const [[group]] = await db.batch([
    db.insert(transactionGroups).values({ title: g.title }).returning({ id: transactionGroups.id }),
    db.insert(transactions).values(itemRows(g, sql`(select max(id) from transaction_groups)`)),
  ])
  return getGroup(db, group.id)
}

/** Replaces title, date, account and every item. Item ids change; the group id stays. */
export async function updateGroup(db: Db, id: number, g: GroupInput): Promise<Group> {
  await getGroup(db, id) // 404 if missing
  await checkReferences(db, g)
  await db.batch([
    db.update(transactionGroups).set({ title: g.title }).where(eq(transactionGroups.id, id)),
    db.delete(transactions).where(eq(transactions.groupId, id)),
    db.insert(transactions).values(itemRows(g, id)),
  ])
  return getGroup(db, id)
}

export async function deleteGroup(db: Db, id: number): Promise<void> {
  await getGroup(db, id)
  await db.batch([
    db.delete(transactions).where(eq(transactions.groupId, id)),
    db.delete(transactionGroups).where(eq(transactionGroups.id, id)),
  ])
}
