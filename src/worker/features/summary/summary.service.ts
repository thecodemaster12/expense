// SQL for the monthly numbers (docs/data-model.md → Monthly summary). No HTTP here.
// Only income and expense are summed, so transfers never count. Every query has a date range.
import { and, desc, eq, gte, lt, sql } from 'drizzle-orm'
import { addMonths } from '../../../shared/date.ts'
import type { MonthTotals, Summary } from '../../../shared/schemas/summary.ts'
import type { Db } from '../../db/index.ts'
import { categories, transactions } from '../../db/schema.ts'

/** [from-01, after-to-01): a date range, so SQLite uses the date index. */
const between = (from: string, to: string) =>
  and(gte(transactions.date, `${from}-01`), lt(transactions.date, `${addMonths(to, 1)}-01`))

const sumOf = (type: 'income' | 'expense') =>
  sql<number>`coalesce(sum(case when ${transactions.type} = ${type} then ${transactions.amount} end), 0)`.mapWith(Number)

export async function getSummary(db: Db, month: string): Promise<Summary> {
  const amount = sql<number>`sum(${transactions.amount})`.mapWith(Number)
  const [[totals], byCategory] = await Promise.all([
    db.select({ income: sumOf('income'), spent: sumOf('expense') }).from(transactions).where(between(month, month)),
    db
      .select({ categoryId: categories.id, category: categories.name, amount })
      .from(transactions)
      .innerJoin(categories, eq(categories.id, transactions.categoryId))
      .where(and(between(month, month), eq(transactions.type, 'expense')))
      .groupBy(categories.id)
      .orderBy(desc(amount), categories.name),
  ])

  const { income, spent } = totals
  const saved = income - spent
  return {
    income,
    spent,
    saved,
    savingsRate: income > 0 ? saved / income : 0,
    byCategory: byCategory.map((c) => ({ ...c, share: spent > 0 ? c.amount / spent : 0 })),
  }
}

/** One row per month from `from` to `to`; months with no entries come back as ৳0 so the chart has no gaps. */
export async function getMonthTotals(db: Db, from: string, to: string): Promise<MonthTotals[]> {
  const month = sql<string>`substr(${transactions.date}, 1, 7)`
  const rows = await db
    .select({ month, income: sumOf('income'), spent: sumOf('expense') })
    .from(transactions)
    .where(between(from, to))
    .groupBy(month)
  const byMonth = new Map(rows.map((r) => [r.month, r]))

  const result: MonthTotals[] = []
  for (let m = from; m <= to; m = addMonths(m, 1)) {
    const { income = 0, spent = 0 } = byMonth.get(m) ?? {}
    result.push({ month: m, income, spent, saved: income - spent })
  }
  return result
}
