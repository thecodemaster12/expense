// Runs in workerd against a migrated local D1 (seed: expense 1–8, income Salary 9 + Other Income 10).
import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { todayDhaka, addDays } from '../../../shared/date.ts'
import type { Category, CategoryInput } from '../../../shared/schemas/category.ts'
import type { Transaction } from '../../../shared/schemas/transaction.ts'
import app from '../../index.ts'

const CASH = 2, RENT = 1, FOOD = 2, SALARY = 9, OTHER_INCOME = 10

const send = (method: string, path: string, body?: unknown) =>
  app.request(path, body === undefined ? { method } : { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }, env)

async function newCategory(input: CategoryInput) {
  const res = await send('POST', '/api/categories', input)
  expect(res.status).toBe(201)
  return (await res.json()) as Category
}

async function spend(categoryId: number, date = todayDhaka()) {
  const res = await send('POST', '/api/transactions', { type: 'expense', date, amount: 100, accountId: CASH, categoryId })
  return (await res.json()) as Transaction
}

const list = async () => (await (await send('GET', '/api/categories')).json()) as Category[]
const fieldsOf = async (res: Response) => ((await res.json()) as { fields: Record<string, string> }).fields

describe('list and create', () => {
  it('counts uses in the last 90 days only', async () => {
    const c = await newCategory({ name: 'Snacks', kind: 'expense' })
    await spend(c.id)
    await spend(c.id, addDays(todayDhaka(), -89))
    await spend(c.id, addDays(todayDhaka(), -200))
    expect((await list()).find((x) => x.id === c.id)?.uses).toBe(2)
    expect(await (await send('GET', `/api/categories/${c.id}/usage`)).json()).toEqual({ count: 3 })
  })

  it('puts a new category at the end of its kind, with an unused color', async () => {
    const before = (await list()).filter((c) => c.kind === 'income')
    const c = await newCategory({ name: 'Bonus', kind: 'income' })
    expect(c.sortOrder).toBe(Math.max(...before.map((x) => x.sortOrder)) + 1)
    expect(before.map((x) => x.color)).not.toContain(c.color)
  })

  it('rejects a duplicate name, ignoring case', async () => {
    const res = await send('POST', '/api/categories', { name: 'food', kind: 'expense' })
    expect(res.status).toBe(400)
    expect(await fieldsOf(res)).toEqual({ name: 'Already exists' })
  })

  it('a rename changes only the name', async () => {
    const c = await newCategory({ name: 'Gym', kind: 'expense', color: 'orange' })
    const res = await send('PATCH', `/api/categories/${c.id}`, { name: 'Fitness' })
    expect(await res.json()).toEqual({ ...c, name: 'Fitness' })
  })
})

describe('delete', () => {
  it('deletes an unused category without moveTo', async () => {
    const c = await newCategory({ name: 'Unused', kind: 'expense' })
    expect((await send('DELETE', `/api/categories/${c.id}`)).status).toBe(204)
    expect((await list()).some((x) => x.id === c.id)).toBe(false)
  })

  it('moves entries into moveTo, then deletes', async () => {
    const c = await newCategory({ name: 'Tea', kind: 'expense' })
    const t = await spend(c.id)
    expect((await send('DELETE', `/api/categories/${c.id}?moveTo=${FOOD}`)).status).toBe(204)
    const moved = (await (await send('GET', `/api/transactions/${t.id}`)).json()) as Transaction
    expect(moved.categoryId).toBe(FOOD)
  })

  it('needs moveTo when entries use it, and it must be another category of the same kind', async () => {
    const c = await newCategory({ name: 'Books', kind: 'expense' })
    await spend(c.id)
    expect(await fieldsOf(await send('DELETE', `/api/categories/${c.id}`))).toEqual({ moveTo: 'Pick where to move 1 entries' })
    expect(await fieldsOf(await send('DELETE', `/api/categories/${c.id}?moveTo=${SALARY}`))).toEqual({ moveTo: 'Pick another expense category' })
    expect(await fieldsOf(await send('DELETE', `/api/categories/${c.id}?moveTo=${c.id}`))).toEqual({ moveTo: 'Pick another expense category' })
    // nothing changed
    expect(await (await send('GET', `/api/categories/${c.id}/usage`)).json()).toEqual({ count: 1 })
  })

  it('keeps at least one category of each kind', async () => {
    const extras = (await list()).filter((c) => c.kind === 'income' && c.id !== SALARY)
    for (const c of extras) expect((await send('DELETE', `/api/categories/${c.id}?moveTo=${SALARY}`)).status).toBe(204)
    expect(extras.map((c) => c.id)).toContain(OTHER_INCOME)
    const res = await send('DELETE', `/api/categories/${SALARY}`)
    expect(res.status).toBe(400)
    expect(await fieldsOf(res)).toEqual({ form: 'Keep at least one income category' })
  })

  it('returns 404 for an unknown id', async () => {
    expect((await send('DELETE', `/api/categories/9999?moveTo=${RENT}`)).status).toBe(404)
  })
})
