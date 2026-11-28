// Summary math. Runs in workerd against a migrated local D1 (seed: Bank 1, Cash 2, bKash 3;
// Rent 1, Food 2, Travel 4; Salary 9). Storage is shared within this file, so each test uses its own months.
import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { MonthTotals, Summary } from '../../../shared/schemas/summary.ts'
import type { NewTransaction } from '../../../shared/schemas/transaction.ts'
import app from '../../index.ts'

const BANK = 1, CASH = 2, BKASH = 3, RENT = 1, FOOD = 2, TRAVEL = 4, SALARY = 9

const get = (path: string) => app.request(`/api/summary${path}`, {}, env)
const summary = async (month: string) => (await (await get(`?month=${month}`)).json()) as Summary
const months = async (from: string, to: string) => (await (await get(`/months?from=${from}&to=${to}`)).json()) as MonthTotals[]

async function add(...entries: NewTransaction[]) {
  for (const t of entries) {
    const res = await app.request('/api/transactions', { method: 'POST', body: JSON.stringify(t), headers: { 'content-type': 'application/json' } }, env)
    expect(res.status).toBe(201)
  }
}
const expense = (date: string, amount: number, categoryId: number): NewTransaction => ({ type: 'expense', date, amount, accountId: CASH, categoryId })
const income = (date: string, amount: number): NewTransaction => ({ type: 'income', date, amount, accountId: BANK, categoryId: SALARY })
const transfer = (date: string, amount: number): NewTransaction => ({ type: 'transfer', date, amount, accountId: BANK, toAccountId: BKASH })

describe('GET /api/summary', () => {
  it('sums income and spending, never transfers', async () => {
    await add(income('2032-01-01', 80000), expense('2032-01-02', 22000, RENT), expense('2032-01-10', 6000, FOOD), transfer('2032-01-03', 15000))
    expect(await summary('2032-01')).toMatchObject({ income: 80000, spent: 28000, saved: 52000, savingsRate: 52000 / 80000 })
  })

  it('splits spending by category, biggest first, shares adding up to 1', async () => {
    await add(expense('2032-02-01', 500, FOOD), expense('2032-02-02', 1500, RENT), expense('2032-02-03', 700, FOOD), expense('2032-02-04', 300, TRAVEL))
    const s = await summary('2032-02')
    expect(s.byCategory.map((c) => [c.category, c.amount])).toEqual([['Rent', 1500], ['Food', 1200], ['Travel', 300]])
    expect(s.byCategory.reduce((n, c) => n + c.share, 0)).toBeCloseTo(1)
    expect(s.byCategory[0]).toMatchObject({ categoryId: RENT, share: 0.5 })
  })

  it('saved can be negative; savings rate is 0 with no income', async () => {
    await add(expense('2032-03-05', 900, FOOD))
    expect(await summary('2032-03')).toMatchObject({ income: 0, spent: 900, saved: -900, savingsRate: 0 })
  })

  it('an empty month is all zeros', async () => {
    expect(await summary('2032-04')).toEqual({ income: 0, spent: 0, saved: 0, savingsRate: 0, byCategory: [] })
  })

  it('counts the last day of the month, not the next 1st', async () => {
    await add(expense('2032-05-31', 100, FOOD), expense('2032-06-01', 999, FOOD), expense('2032-04-30', 999, FOOD))
    expect((await summary('2032-05')).spent).toBe(100)
  })

  it('rejects a bad month', async () => {
    const res = await get('?month=2032-5')
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'validation', fields: { month: 'Use YYYY-MM' } })
  })
})

describe('GET /api/summary/months', () => {
  it('returns every month in order, ৳0 for empty ones, transfers excluded', async () => {
    await add(income('2033-01-01', 50000), expense('2033-01-09', 20000, RENT), transfer('2033-02-01', 9999), expense('2033-03-15', 4000, FOOD))
    expect(await months('2032-12', '2033-03')).toEqual([
      { month: '2032-12', income: 0, spent: 0, saved: 0 },
      { month: '2033-01', income: 50000, spent: 20000, saved: 30000 },
      { month: '2033-02', income: 0, spent: 0, saved: 0 },
      { month: '2033-03', income: 0, spent: 4000, saved: -4000 },
    ])
  })

  it('matches /summary for the same month', async () => {
    const [m] = await months('2032-01', '2032-01')
    const s = await summary('2032-01')
    expect(m).toEqual({ month: '2032-01', income: s.income, spent: s.spent, saved: s.saved })
  })

  it('allows 24 months, rejects 25 and a reversed range', async () => {
    expect(await months('2031-01', '2032-12')).toHaveLength(24)
    const tooMany = await get('/months?from=2031-01&to=2033-01')
    expect(tooMany.status).toBe(400)
    expect(await tooMany.json()).toMatchObject({ fields: { to: 'At most 24 months' } })
    expect((await get('/months?from=2033-02&to=2033-01')).status).toBe(400)
  })
})
