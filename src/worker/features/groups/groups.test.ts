// Group expense. Runs in workerd against a migrated local D1 (seed: Bank 1, Cash 2; Rent 1, Food 2, Health 6; Salary 9).
// Storage is shared within this file, so each test uses its own month.
import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { Account } from '../../../shared/schemas/account.ts'
import type { Group, GroupInput } from '../../../shared/schemas/group.ts'
import type { Summary } from '../../../shared/schemas/summary.ts'
import type { TransactionPage } from '../../../shared/schemas/transaction.ts'
import app from '../../index.ts'

const BANK = 1, CASH = 2, RENT = 1, FOOD = 2, HEALTH = 6, SALARY = 9

const send = (method: string, path: string, body?: unknown) =>
  app.request(`/api${path}`, body === undefined ? { method } : { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }, env)
const json = async <T>(res: Response) => (await res.json()) as T
const fieldsOf = async (res: Response) => (await json<{ fields: Record<string, string> }>(res)).fields

const shopno = (date: string, accountId = CASH): GroupInput => ({
  title: 'Shopno',
  date,
  accountId,
  items: [
    { note: 'Rice', amount: 900, categoryId: FOOD },
    { note: 'Oil', amount: 350, categoryId: FOOD },
    { note: 'Shampoo', amount: 250, categoryId: HEALTH },
  ],
})

async function create(g: GroupInput) {
  const res = await send('POST', '/groups', g)
  expect(res.status).toBe(201)
  return json<Group>(res)
}

const cash = async () => (await json<Account[]>(await send('GET', '/accounts'))).find((a) => a.id === CASH)!.balance

describe('create', () => {
  it('saves every item as an expense on the group date and account', async () => {
    const g = await create(shopno('2034-01-10'))
    expect(g).toMatchObject({ title: 'Shopno', date: '2034-01-10', accountId: CASH })
    expect(g.items.map((i) => [i.note, i.amount, i.categoryId])).toEqual([['Rice', 900, FOOD], ['Oil', 350, FOOD], ['Shampoo', 250, HEALTH]])

    const page = await json<TransactionPage>(await send('GET', '/transactions?month=2034-01'))
    expect(page.items.every((t) => t.groupId === g.id && t.type === 'expense' && t.accountId === CASH)).toBe(true)
    expect(page.groups[g.id]).toEqual({ title: 'Shopno', total: 1500, count: 3 })
  })

  it('items count in balances and the summary, each under its own category', async () => {
    const before = await cash()
    await create(shopno('2034-02-10'))
    expect(await cash()).toBe(before - 1500)

    const s = await json<Summary>(await send('GET', '/summary?month=2034-02'))
    expect(s.spent).toBe(1500)
    expect(s.byCategory.map((c) => [c.categoryId, c.amount])).toEqual([[FOOD, 1250], [HEALTH, 250]])
  })

  it('validates title, items and categories with per-item field errors', async () => {
    expect(await fieldsOf(await send('POST', '/groups', { ...shopno('2034-03-01'), title: ' ', items: [] }))).toEqual({
      title: 'Enter a title',
      items: 'Add at least one item',
    })
    const bad = shopno('2034-03-01')
    bad.items[1] = { note: '', amount: 0, categoryId: FOOD }
    expect(Object.keys(await fieldsOf(await send('POST', '/groups', bad))).sort()).toEqual(['items.1.amount', 'items.1.note'])

    bad.items[1] = { note: 'Salary?', amount: 10, categoryId: SALARY }
    expect(await fieldsOf(await send('POST', '/groups', bad))).toEqual({ 'items.1.categoryId': 'Pick an expense category' })
    expect(await fieldsOf(await send('POST', '/groups', { ...shopno('2034-03-01'), accountId: 999 }))).toEqual({ accountId: 'Unknown account' })
    // nothing was saved by the failed attempts
    expect((await json<TransactionPage>(await send('GET', '/transactions?month=2034-03'))).items).toEqual([])
  })
})

describe('edit and delete', () => {
  it('replaces title, date, account and items; old items are gone', async () => {
    const g = await create(shopno('2034-04-05'))
    const res = await send('PATCH', `/groups/${g.id}`, {
      title: 'Agora',
      date: '2034-04-06',
      accountId: BANK,
      items: [{ note: 'Fish', amount: 1200, categoryId: FOOD }],
    })
    expect(res.status).toBe(200)
    expect(await json<Group>(res)).toMatchObject({ id: g.id, title: 'Agora', date: '2034-04-06', accountId: BANK, items: [{ note: 'Fish', amount: 1200 }] })

    const page = await json<TransactionPage>(await send('GET', '/transactions?month=2034-04'))
    expect(page.items.map((t) => [t.note, t.date, t.accountId])).toEqual([['Fish', '2034-04-06', BANK]])
    expect(page.groups[g.id]).toEqual({ title: 'Agora', total: 1200, count: 1 })
  })

  it('deletes the group and all its items', async () => {
    const before = await cash()
    const g = await create(shopno('2034-05-05'))
    expect((await send('DELETE', `/groups/${g.id}`)).status).toBe(204)
    expect((await send('GET', `/groups/${g.id}`)).status).toBe(404)
    expect((await json<TransactionPage>(await send('GET', '/transactions?month=2034-05'))).items).toEqual([])
    expect(await cash()).toBe(before)
  })

  it('a single item cannot be edited or deleted on its own', async () => {
    const g = await create(shopno('2034-06-05'))
    const itemId = g.items[0].id
    const patch = await send('PATCH', `/transactions/${itemId}`, { type: 'expense', date: '2034-06-05', amount: 1, accountId: CASH, categoryId: RENT })
    expect(patch.status).toBe(400)
    expect(await fieldsOf(patch)).toEqual({ form: 'This item is part of a group. Edit the group instead.' })
    expect((await send('DELETE', `/transactions/${itemId}`)).status).toBe(400)
    expect((await json<Group>(await send('GET', `/groups/${g.id}`))).items).toHaveLength(3)
  })

  it('returns 404 for an unknown group', async () => {
    expect((await send('PATCH', '/groups/9999', shopno('2034-07-01'))).status).toBe(404)
    expect((await send('DELETE', '/groups/9999')).status).toBe(404)
  })
})
