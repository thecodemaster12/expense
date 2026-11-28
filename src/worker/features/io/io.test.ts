// CSV import/export against a migrated local D1 (seed: Bank, Cash, bKash; Food expense; Salary income).
// Storage is shared within this file, so each test uses its own month.
import { env } from 'cloudflare:workers'
import { describe, expect, it } from 'vitest'
import { parseCsv } from '../../../shared/csv.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import type { Category } from '../../../shared/schemas/category.ts'
import { parseSheet, type ImportResult, type ImportRow } from '../../../shared/schemas/import.ts'
import type { Summary } from '../../../shared/schemas/summary.ts'
import type { TransactionPage } from '../../../shared/schemas/transaction.ts'
import app from '../../index.ts'

const send = (method: string, path: string, body?: unknown) =>
  app.request(`/api${path}`, body === undefined ? { method } : { method, body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }, env)
const json = async <T>(res: Response) => (await res.json()) as T

async function importCsv(csv: string) {
  const { rows, errors } = parseSheet(csv)
  expect(errors).toEqual([])
  const res = await send('POST', '/import', { rows })
  return { res, result: res.status === 201 ? await json<ImportResult>(res) : null }
}

describe('POST /api/import', () => {
  it('imports the sheet format, matching names ignoring case and creating missing ones', async () => {
    const { res, result } = await importCsv(`Date,Type,Category,Amount (৳),Account,To account,Note,Month
1 Jan 2035,Income,salary,"৳85,000",BANK,,Monthly salary,Jan 2035
2 Jan 2035,Expense,Groceries,"1,200",Cash,,Bazar,Jan 2035
3 Jan 2035,Transfer,,5000,Bank,Nagad,Add money,Jan 2035
4 Jan 2035,Expense,groceries,300,Nagad,,,Jan 2035`)
    expect(res.status).toBe(201)
    expect(result).toEqual({ imported: 4, createdAccounts: ['Nagad'], createdCategories: ['Groceries'] })

    const accounts = await json<Account[]>(await send('GET', '/accounts'))
    expect(accounts.filter((a) => a.name.toLowerCase() === 'nagad')).toHaveLength(1)
    const cats = await json<Category[]>(await send('GET', '/categories'))
    expect(cats.find((c) => c.name === 'Groceries')).toMatchObject({ kind: 'expense' })

    const s = await json<Summary>(await send('GET', '/summary?month=2035-01'))
    expect([s.income, s.spent]).toEqual([85000, 1500]) // the transfer isn't counted
  })

  it('rebuilds groups from the Group column', async () => {
    await importCsv(`Date,Type,Category,Amount,Account,To account,Note,Month,Group
5 Feb 2035,Expense,Food,900,Cash,,Rice,,Shopno
5 Feb 2035,Expense,Food,350,Cash,,Oil,,Shopno
5 Feb 2035,Expense,Food,40,Cash,,Tea,,`)
    const page = await json<TransactionPage>(await send('GET', '/transactions?month=2035-02'))
    const ids = Object.keys(page.groups)
    expect(ids).toHaveLength(1)
    expect(page.groups[Number(ids[0])]).toEqual({ title: 'Shopno', total: 1250, count: 2 })
    expect(page.items.filter((t) => t.groupId === null).map((t) => t.note)).toEqual(['Tea'])
  })

  it('rejects a category used with the wrong type, saving nothing', async () => {
    const rows: ImportRow[] = [
      { line: 2, date: '2035-03-01', type: 'expense', category: 'Food', amount: 10, account: 'Cash', toAccount: null },
      { line: 3, date: '2035-03-02', type: 'income', category: 'Food', amount: 10, account: 'Cash', toAccount: null },
    ]
    const res = await send('POST', '/import', { rows })
    expect(res.status).toBe(400)
    expect((await json<{ fields: Record<string, string> }>(res)).fields).toEqual({ 'line 3': '"Food" is an expense category, but this row is income' })
    expect((await json<TransactionPage>(await send('GET', '/transactions?month=2035-03'))).items).toEqual([])
  })

  it('validates rows on the server too', async () => {
    const res = await send('POST', '/import', { rows: [{ line: 2, date: '2035-04-01', type: 'transfer', category: null, amount: 5, account: 'Cash', toAccount: 'cash' }] })
    expect(res.status).toBe(400)
    expect((await send('POST', '/import', { rows: [] })).status).toBe(400)
  })
})

describe('GET /api/export.csv', () => {
  it('exports every entry in the sheet format, and re-importing it gives the same month', async () => {
    const res = await send('GET', '/export.csv')
    expect(res.headers.get('content-type')).toContain('text/csv')
    expect(res.headers.get('content-disposition')).toMatch(/attachment; filename="shompod-all-\d{4}-\d{2}-\d{2}\.csv"/)
    const text = await res.text()
    const table = parseCsv(text)
    expect(table[0]).toEqual(['Date', 'Type', 'Category', 'Amount (৳)', 'Account', 'To account', 'Note', 'Month', 'Group'])

    // Round-trip February (with its group) into an empty month by shifting the year.
    const feb = table.filter((r) => r[0].startsWith('2035-02')).map((r) => [r[0].replace('2035', '2036'), ...r.slice(1)])
    expect(feb.map((r) => [r[1], r[2], r[3], r[4], r[6], r[8]])).toEqual([
      ['Expense', 'Food', '900', 'Cash', 'Rice', 'Shopno'],
      ['Expense', 'Food', '350', 'Cash', 'Oil', 'Shopno'],
      ['Expense', 'Food', '40', 'Cash', 'Tea', ''],
    ])
    const csv = [table[0], ...feb].map((r) => r.join(',')).join('\n')
    await importCsv(csv)
    const page = await json<TransactionPage>(await send('GET', '/transactions?month=2036-02'))
    expect(Object.values(page.groups)).toEqual([{ title: 'Shopno', total: 1250, count: 2 }])
  })
})
