import { describe, expect, it } from 'vitest'
import { parseSheet } from '../../../shared/schemas/import.ts'
import { preview } from './preview.ts'

describe('import preview', () => {
  it('totals by type, date range, and names that will be created (ignoring case)', () => {
    const { rows } = parseSheet(`Date,Type,Category,Amount,Account,To account,Note,Month
3 Nov 2026,Expense,Groceries,450,cash,,,
1 Nov 2026,Income,Salary,85000,Bank,,,
2 Nov 2026,Transfer,,5000,Bank,Nagad,,
4 Nov 2026,Expense,groceries,50,NAGAD,,,`)
    expect(preview(rows, ['Bank', 'Cash', 'bKash'], ['Food', 'Salary'])).toEqual({
      count: 4,
      income: 85000,
      expense: 500,
      transfers: 1,
      from: '2026-11-01',
      to: '2026-11-04',
      newAccounts: ['Nagad'],
      newCategories: ['Groceries'],
    })
  })

  it('handles an empty file', () => {
    expect(preview([], [], [])).toMatchObject({ count: 0, from: null, to: null, newAccounts: [] })
  })
})
