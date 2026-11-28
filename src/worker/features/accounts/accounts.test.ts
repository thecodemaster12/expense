// Runs in workerd against a migrated local D1 (seed: Bank, Cash, bKash at ৳0; Food = 2, Salary = 9).
// Storage is shared within this file, so each test makes its own accounts.
import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import type { Account, AccountInput } from '../../../shared/schemas/account.ts'
import type { NewTransaction } from '../../../shared/schemas/transaction.ts'
import app from '../../index.ts'

const FOOD = 2, SALARY = 9

const send = (method: string, path: string, body?: unknown) =>
  app.request(path, body === undefined ? { method } : { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }, env)

async function newAccount(input: AccountInput) {
  const res = await send('POST', '/api/accounts', input)
  expect(res.status).toBe(201)
  return (await res.json()) as Account
}

async function add(t: NewTransaction) {
  expect((await send('POST', '/api/transactions', t)).status).toBe(201)
}

const balances = async () => {
  const list = (await (await send('GET', '/api/accounts')).json()) as Account[]
  return Object.fromEntries(list.map((a) => [a.name, a.balance]))
}

const fieldsOf = async (res: Response) => ((await res.json()) as { fields: Record<string, string> }).fields

describe('balance formula', () => {
  it('opening + income − expense − transfers out + transfers in, across months', async () => {
    const a = await newAccount({ name: 'Wallet A', openingBalance: 1000 })
    const b = await newAccount({ name: 'Wallet B', openingBalance: -500 }) // money owed

    await add({ type: 'income', date: '2030-01-01', amount: 50000, accountId: a.id, categoryId: SALARY })
    await add({ type: 'expense', date: '2030-01-02', amount: 1200, accountId: a.id, categoryId: FOOD })
    await add({ type: 'transfer', date: '2030-02-03', amount: 10000, accountId: a.id, toAccountId: b.id })
    await add({ type: 'expense', date: '2030-03-04', amount: 300, accountId: b.id, categoryId: FOOD })

    const got = await balances()
    expect(got['Wallet A']).toBe(1000 + 50000 - 1200 - 10000)
    expect(got['Wallet B']).toBe(-500 + 10000 - 300)
  })

  it('a transfer moves money but leaves the total unchanged', async () => {
    const before = Object.values(await balances()).reduce((s, n) => s + n, 0)
    const a = await newAccount({ name: 'Wallet C', openingBalance: 2000 })
    const b = await newAccount({ name: 'Wallet D' })
    await add({ type: 'transfer', date: '2030-04-01', amount: 750, accountId: a.id, toAccountId: b.id })
    const after = await balances()
    expect([after['Wallet C'], after['Wallet D']]).toEqual([1250, 750])
    expect(Object.values(after).reduce((s, n) => s + n, 0)).toBe(before + 2000)
  })

  it('archived accounts keep their balance', async () => {
    const a = await newAccount({ name: 'Old Card', openingBalance: 400 })
    const res = await send('PATCH', `/api/accounts/${a.id}`, { archived: true })
    expect(await res.json()).toMatchObject({ archived: true, balance: 400 })
  })
})

describe('create and edit', () => {
  it('picks a color when none is given, keeps a chosen one', async () => {
    expect((await newAccount({ name: 'Auto Color' })).color).toBeTruthy()
    expect((await newAccount({ name: 'Chosen Color', color: 'orange' })).color).toBe('orange')
  })

  it('puts a new account at the end of the list', async () => {
    const before = (await (await send('GET', '/api/accounts')).json()) as Account[]
    const a = await newAccount({ name: 'Newest' })
    const after = (await (await send('GET', '/api/accounts')).json()) as Account[]
    expect(a.sortOrder).toBe(Math.max(...before.map((x) => x.sortOrder)) + 1)
    expect(after.at(-1)?.id).toBe(a.id)
  })

  it('a rename changes only the name', async () => {
    const a = await newAccount({ name: 'Savings Box', openingBalance: 7000, icon: 'safe', color: 'teal' })
    const res = await send('PATCH', `/api/accounts/${a.id}`, { name: 'Savings Jar' })
    expect(await res.json()).toEqual({ ...a, name: 'Savings Jar' })
  })

  it('rejects a duplicate name, ignoring case', async () => {
    const res = await send('POST', '/api/accounts', { name: 'BKASH' })
    expect(res.status).toBe(400)
    expect(await fieldsOf(res)).toEqual({ name: 'Already exists' })
  })

  it('validates input and returns 404 for an unknown id', async () => {
    expect(await fieldsOf(await send('POST', '/api/accounts', { name: '', openingBalance: 1.5 }))).toHaveProperty('openingBalance')
    expect((await send('PATCH', '/api/accounts/9999', { name: 'Nope' })).status).toBe(404)
  })

  it('keeps at least one account active', async () => {
    const all = (await (await send('GET', '/api/accounts')).json()) as Account[]
    const active = all.filter((a) => !a.archived)
    for (const a of active.slice(1)) await send('PATCH', `/api/accounts/${a.id}`, { archived: true })
    const res = await send('PATCH', `/api/accounts/${active[0].id}`, { archived: true })
    expect(res.status).toBe(400)
    expect(await fieldsOf(res)).toEqual({ form: 'Keep at least one active account' })
  })
})
