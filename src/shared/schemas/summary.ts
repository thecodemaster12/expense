import { z } from 'zod'
import { id, month } from './common.ts'

const taka = z.number().int()

export const summary = z.object({
  income: taka,
  spent: taka,
  saved: taka,
  savingsRate: z.number(), // 0..1, 0 when income is 0
  byCategory: z.array(
    z.object({ categoryId: id, category: z.string(), amount: taka, share: z.number() }),
  ),
})

export const monthTotals = z.object({ month, income: taka, spent: taka, saved: taka })

export const summaryQuery = z.object({ month })

/** Max months per /summary/months request: keeps one bad request from eating the free D1 read limit. */
export const MAX_MONTHS = 24
const monthIndex = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7))

export const monthsQuery = z
  .object({ from: month, to: month })
  .refine((q) => q.from <= q.to, { path: ['to'], error: 'Must be on or after "from"' })
  .refine((q) => monthIndex(q.to) - monthIndex(q.from) < MAX_MONTHS, { path: ['to'], error: `At most ${MAX_MONTHS} months` })

export type Summary = z.infer<typeof summary>
export type MonthTotals = z.infer<typeof monthTotals>
