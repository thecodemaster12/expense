// Runs in workerd against a migrated local D1 (seed: accounts 1–3, expense categories 1–8, income 9–10).
// Storage is shared within this file, so each test uses its own month.
import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { NewTransaction, Transaction, TransactionPage } from '../../../shared/schemas/transaction.ts'
import app from '../../index.ts'
import { PAGE_SIZE } from './transactions.service.ts'

const BANK = 1, CASH = 2, BKASH = 3, FOOD = 2, SALARY = 9

const call = (method: string, path: string, body?: unknown) =>
  app.request(`/api/transactions${path}`, body === undefined ? { method } : { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }, env)

async function create(t: NewTransaction) {
  const res = await call('POST', '', t)
  expect(res.status).toBe(201)
  return (await res.json()) as Transaction
}

const fieldsOf = async (res: Response) => ((await res.json()) as { fields: Record<string, string> }).fields

const list = async (query: string) => (await (await call('GET', `?${query}`)).json()) as TransactionPage

describe('transfer rules', () => {
  it('saves a transfer with no category', async () => {
    const t = await create({ type: 'transfer', date: '2031-01-05', amount: 5000, accountId: BANK, toAccountId: BKASH })
    expect(t).toMatchObject({ type: 'transfer', accountId: BANK, toAccountId: BKASH, categoryId: null })
  })

  it('rejects a transfer to the same account', async () => {
    const res = await call('POST', '', { type: 'transfer', date: '2031-01-05', amount: 100, accountId: CASH, toAccountId: CASH })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'validation', fields: { toAccountId: 'Pick a different account' } })
  })

  it('rejects a transfer without a "to" account', async () => {
    const res = await call('POST', '', { type: 'transfer', date: '2031-01-05', amount: 100, accountId: CASH })
    expect(res.status).toBe(400)
    expect(await fieldsOf(res)).toHaveProperty('toAccountId')
  })

  it('rejects a transfer that carries a category', async () => {
    const res = await call('POST', '', { type: 'transfer', date: '2031-01-06', amount: 100, accountId: CASH, toAccountId: BANK, categoryId: FOOD })
    expect(res.status).toBe(400)
    expect(await fieldsOf(res)).toHaveProperty('categoryId')
  })

  it('rejects an unknown "to" account', async () => {
    const res = await call('POST', '', { type: 'transfer', date: '2031-01-05', amount: 100, accountId: CASH, toAccountId: 999 })
    expect(res.status).toBe(400)
    expect(await fieldsOf(res)).toEqual({ toAccountId: 'Unknown account' })
  })
})

describe('category rules', () => {
  it('rejects an income category on an expense', async () => {
    const res = await call('POST', '', { type: 'expense', date: '2031-02-01', amount: 100, accountId: CASH, categoryId: SALARY })
    expect(res.status).toBe(400)
    expect(await fieldsOf(res)).toEqual({ categoryId: 'Pick an expense category' })
  })

  it('rejects an expense category on income', async () => {
    const res = await call('POST', '', { type: 'income', date: '2031-02-01', amount: 100, accountId: BANK, categoryId: FOOD })
    expect(await fieldsOf(res)).toEqual({ categoryId: 'Pick an income category' })
  })

  it('rejects amount 0 and a bad date with field errors', async () => {
    const res = await call('POST', '', { type: 'expense', date: '2031-02-30', amount: 0, accountId: CASH, categoryId: FOOD })
    expect(res.status).toBe(400)
    expect(Object.keys(await fieldsOf(res)).sort()).toEqual(['amount', 'date'])
  })
})

describe('list', () => {
  it('pages newest first with no gaps or duplicates', async () => {
    const total = PAGE_SIZE + 12
    const stmt = env.DB.prepare("INSERT INTO transactions (date, type, amount, account_id, category_id) VALUES (?, 'expense', ?, 2, 2)")
    await env.DB.batch(Array.from({ length: total }, (_, i) => stmt.bind(`2031-03-${String((i % 28) + 1).padStart(2, '0')}`, i + 1)))

    const first = await list('month=2031-03')
    expect(first.items).toHaveLength(PAGE_SIZE)
    expect(first.nextCursor).not.toBeNull()
    const second = await list(`month=2031-03&cursor=${first.nextCursor}`)
    expect(second.items).toHaveLength(12)
    expect(second.nextCursor).toBeNull()

    const all = [...first.items, ...second.items]
    expect(new Set(all.map((t) => t.id)).size).toBe(total)
    const keys = all.map((t) => `${t.date}_${String(t.id).padStart(6, '0')}`)
    expect(keys).toEqual([...keys].sort().reverse())
  })

  it('keeps to the month and applies filters', async () => {
    await create({ type: 'expense', date: '2031-04-30', amount: 10, accountId: CASH, categoryId: FOOD })
    await create({ type: 'expense', date: '2031-05-01', amount: 20, accountId: CASH, categoryId: FOOD })
    await create({ type: 'income', date: '2031-04-01', amount: 30, accountId: BANK, categoryId: SALARY })
    await create({ type: 'transfer', date: '2031-04-02', amount: 40, accountId: BANK, toAccountId: CASH })

    expect((await list('month=2031-04')).items.map((t) => t.amount).sort()).toEqual([10, 30, 40])
    expect((await list('month=2031-04&type=income')).items.map((t) => t.amount)).toEqual([30])
    expect((await list(`month=2031-04&categoryId=${FOOD}`)).items.map((t) => t.amount)).toEqual([10])
    // account filter includes transfers into the account
    expect((await list(`month=2031-04&accountId=${CASH}`)).items.map((t) => t.amount).sort()).toEqual([10, 40])
  })

  it('requires a valid month', async () => {
    const res = await call('GET', '?month=2031-13')
    expect(res.status).toBe(400)
    expect(await fieldsOf(res)).toEqual({ month: 'Use YYYY-MM' })
  })
})

describe('get, edit, delete', () => {
  it('edits the whole transaction, keeps createdAt, then deletes it', async () => {
    const t = await create({ type: 'expense', date: '2031-06-01', amount: 100, accountId: CASH, categoryId: FOOD, note: 'Tea' })

    const res = await call('PATCH', `/${t.id}`, { type: 'transfer', date: '2031-06-02', amount: 900, accountId: BANK, toAccountId: CASH })
    expect(res.status).toBe(200)
    const edited = (await res.json()) as Transaction
    expect(edited).toMatchObject({ id: t.id, type: 'transfer', amount: 900, categoryId: null, createdAt: t.createdAt })
    expect(edited.note).toBeUndefined()

    expect(((await (await call('GET', `/${t.id}`)).json()) as Transaction).amount).toBe(900)
    expect((await call('DELETE', `/${t.id}`)).status).toBe(204)
    expect((await call('GET', `/${t.id}`)).status).toBe(404)
  })

  it('returns 404 for unknown ids and 400 for bad ids', async () => {
    expect((await call('PATCH', '/99999', { type: 'expense', date: '2031-06-01', amount: 1, accountId: CASH, categoryId: FOOD })).status).toBe(404)
    expect((await call('DELETE', '/99999')).status).toBe(404)
    expect((await call('GET', '/abc')).status).toBe(400)
  })

  it('rejects a body that is not JSON', async () => {
    const res = await app.request('/api/transactions', { method: 'POST', body: 'nope' }, env)
    expect(res.status).toBe(400)
  })
})
