import { describe, expect, it } from 'vitest'
import type { Account } from '../../../shared/schemas/account.ts'
import type { Category } from '../../../shared/schemas/category.ts'
import type { Transaction } from '../../../shared/schemas/transaction.ts'
import { entryRows, excelSheets, printDays, TAKA_FORMAT, type ReportData } from './report.ts'

const accounts = (['Bank', 'Cash', 'bKash'] as const).map(
  (name, i): Account => ({ id: i + 1, name, color: 'gray', icon: 'wallet', openingBalance: 0, sortOrder: i, archived: false, balance: 0 }),
)
const categories: Category[] = [
  { id: 2, name: 'Food', kind: 'expense', color: 'amber', sortOrder: 0, archived: false, uses: 0 },
  { id: 6, name: 'Health', kind: 'expense', color: 'teal', sortOrder: 1, archived: false, uses: 0 },
  { id: 9, name: 'Salary', kind: 'income', color: 'green', sortOrder: 0, archived: false, uses: 0 },
]
const base = { createdAt: '', note: undefined, groupId: null }
const items: Transaction[] = [
  { ...base, id: 5, date: '2026-11-03', type: 'expense', amount: 300, accountId: 2, categoryId: 6, toAccountId: null, groupId: 1, note: 'Shampoo' },
  { ...base, id: 4, date: '2026-11-03', type: 'expense', amount: 1200, accountId: 2, categoryId: 2, toAccountId: null, groupId: 1, note: 'Rice' },
  { ...base, id: 3, date: '2026-11-03', type: 'transfer', amount: 5000, accountId: 1, toAccountId: 3, categoryId: null },
  { ...base, id: 1, date: '2026-11-01', type: 'income', amount: 85000, accountId: 1, categoryId: 9, toAccountId: null, note: 'Monthly salary' },
]
const data: ReportData = {
  month: '2026-11',
  summary: {
    income: 85000,
    spent: 1500,
    saved: 83500,
    savingsRate: 83500 / 85000,
    byCategory: [
      { categoryId: 2, category: 'Food', amount: 1200, share: 0.8 },
      { categoryId: 6, category: 'Health', amount: 300, share: 0.2 },
    ],
  },
  items,
  groups: { 1: { title: 'Shopno', total: 1500, count: 2 } },
  accounts,
  categories,
}

describe('entryRows', () => {
  it('lists every entry oldest first with names, transfers as from → to, group items labelled', () => {
    expect(entryRows(data).map((r) => [r.date, r.type, r.category, r.account, r.group, r.note, r.amount])).toEqual([
      ['2026-11-01', 'income', 'Salary', 'Bank', '', 'Monthly salary', 85000],
      ['2026-11-03', 'transfer', '', 'Bank → bKash', '', '', 5000],
      ['2026-11-03', 'expense', 'Food', 'Cash', 'Shopno', 'Rice', 1200],
      ['2026-11-03', 'expense', 'Health', 'Cash', 'Shopno', 'Shampoo', 300],
    ])
  })
})

describe('printDays', () => {
  it('nests a group under one line, and day spending excludes transfers and income', () => {
    const days = printDays(entryRows(data), data.groups)
    expect(days.map((d) => [d.date, d.spent])).toEqual([['2026-11-01', 0], ['2026-11-03', 1500]])
    const lines = days[1].lines
    expect(lines.map((l) => l.kind)).toEqual(['entry', 'group'])
    expect(lines[1]).toMatchObject({ title: 'Shopno', total: 1500 })
    expect(lines[1].kind === 'group' && lines[1].rows.map((r) => r.note)).toEqual(['Rice', 'Shampoo'])
  })

  it('an empty month has no days', () => expect(printDays([], {})).toEqual([]))
})

describe('excelSheets', () => {
  const [summary, entries] = excelSheets(data)
  const values = (rows: typeof summary.data) => rows.map((row) => row.map((c) => c?.value ?? null))

  it('summary totals match the month summary, as real numbers in taka format', () => {
    const v = values(summary.data)
    expect(v.slice(3, 7)).toEqual([['Income', 85000], ['Spent', 1500], ['Saved', 83500], ['Savings %', 83500 / 85000]])
    expect(summary.data[3][1]).toMatchObject({ type: Number, format: TAKA_FORMAT })
    expect(v.slice(9)).toEqual([['Food', 1200, 0.8], ['Health', 300, 0.2], ['Total', 1500, 1]])
  })

  it('entries sheet has a header and one row per entry; category amounts add up to spent', () => {
    expect(entries.data).toHaveLength(1 + items.length)
    expect(values(entries.data)[0]).toEqual(['Date', 'Type', 'Category', 'Account', 'Group', 'Note', 'Amount'])
    const spent = entries.data.slice(1).filter((r) => r[1]?.value === 'Expense').reduce((n, r) => n + Number(r[6]?.value), 0)
    expect(spent).toBe(data.summary.spent)
  })

  it('works for an empty month', () => {
    const empty = excelSheets({ ...data, items: [], groups: {}, summary: { income: 0, spent: 0, saved: 0, savingsRate: 0, byCategory: [] } })
    expect(empty[1].data).toHaveLength(1)
    expect(values(empty[0].data).at(-1)).toEqual(['Total', 0, null])
  })
})
