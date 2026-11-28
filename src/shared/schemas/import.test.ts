import { describe, expect, it } from 'vitest'
import { parseCsv, toCsv, unguard } from '../csv.ts'
import { chunkRows, parseSheet, parseSheetAmount, parseSheetDate, type ImportRow } from './import.ts'

describe('parseCsv / toCsv', () => {
  it('handles quotes, commas, newlines in quotes, CRLF, BOM and blank lines', () => {
    const text = '﻿a,"b, c","say ""hi"""\r\n\r\n1,"two\nlines",3\n'
    expect(parseCsv(text)).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['1', 'two\nlines', '3'],
    ])
  })

  it('round-trips, and guards formula-looking text', () => {
    const rows = [['=SUM(A1)', 'plain', '-500 owed', 'a,b'], ['x', 'y', 'z', 'w']]
    const csv = toCsv(rows)
    expect(csv).toContain("'=SUM(A1)")
    expect(parseCsv(csv).map((r) => r.map(unguard))).toEqual(rows)
  })
})

describe('sheet values', () => {
  it.each([
    ['3 Nov 2026', '2026-11-03'],
    ['03 nov 2026', '2026-11-03'],
    ['15 November 2026', '2026-11-15'],
    ['2026-11-03', '2026-11-03'],
    ['31 Feb 2026', null],
    ['2026-13-01', null],
    ['11/03/2026', null],
    ['', null],
  ])('date %s → %s', (input, out) => expect(parseSheetDate(input)).toBe(out))

  it.each([
    ['৳1,15,000', 115000],
    ['1150', 1150],
    [' 12,500 ', 12500],
    ['0', null],
    ['-50', null],
    ['12.50', null],
    ['abc', null],
  ])('amount %s → %s', (input, out) => expect(parseSheetAmount(input)).toBe(out))
})

const SHEET = `Date,Type,Category,Amount (৳),Account,To account,Note,Month
1 Nov 2026,Income,Salary,"৳85,000",Bank,,Monthly salary,Nov 2026
2 Nov 2026,expense,Rent,"22,000",Bank,,Flat rent,Nov 2026
3 Nov 2026,Transfer,,15000,Bank,bKash,Add money,Nov 2026
4 Nov 2026,Expense,Food,450,cash,,,Nov 2026`

describe('parseSheet', () => {
  it('reads the Google Sheet format, ignoring Month, case-insensitive type', () => {
    const { rows, errors } = parseSheet(SHEET)
    expect(errors).toEqual([])
    expect(rows.map((r) => [r.line, r.date, r.type, r.category, r.amount, r.account, r.toAccount, r.note ?? null])).toEqual([
      [2, '2026-11-01', 'income', 'Salary', 85000, 'Bank', null, 'Monthly salary'],
      [3, '2026-11-02', 'expense', 'Rent', 22000, 'Bank', null, 'Flat rent'],
      [4, '2026-11-03', 'transfer', null, 15000, 'Bank', 'bKash', 'Add money'],
      [5, '2026-11-04', 'expense', 'Food', 450, 'cash', null, null],
    ])
  })

  it('works without a header row', () => {
    expect(parseSheet(SHEET.split('\n').slice(1).join('\n')).rows).toHaveLength(4)
  })

  it('reports each bad line with what is wrong, and keeps the good ones', () => {
    const { rows, errors } = parseSheet(`Date,Type,Category,Amount,Account,To account,Note,Month
32 Nov 2026,Expense,Food,10,Cash,,,
1 Nov 2026,Lunch,Food,10,Cash,,,
1 Nov 2026,Expense,Food,0,Cash,,,
1 Nov 2026,Transfer,,10,Cash,Cash,,
1 Nov 2026,Transfer,Food,10,Cash,,,
1 Nov 2026,Expense,,10,Cash,,,
1 Nov 2026,Income,Salary,10,Bank,Cash,,
1 Nov 2026,Expense,Food,10,,,,
1 Nov 2026,Expense,Food,10,Cash,,ok,`)
    expect(rows.map((r) => r.line)).toEqual([10])
    expect(errors.map((e) => e.line)).toEqual([2, 3, 4, 5, 6, 7, 8, 9])
    expect(errors[0].message).toContain('Date "32 Nov 2026"')
    expect(errors[1].message).toContain('Type "Lunch"')
    expect(errors[2].message).toContain('Amount "0"')
    expect(errors[3].message).toBe('"To account" must differ from Account')
    expect(errors[4].message).toContain('A transfer needs a "To account"')
    expect(errors[4].message).toContain('A transfer has no category')
    expect(errors[5].message).toBe('Missing category')
    expect(errors[6].message).toBe('An income has no "To account"')
    expect(errors[7].message).toBe('Missing account')
  })

  it('reads the optional Group column; only expenses can be grouped', () => {
    const { rows, errors } = parseSheet(`Date,Type,Category,Amount,Account,To account,Note,Month,Group
3 Nov 2026,Expense,Food,900,Cash,,Rice,2026-11,Shopno
3 Nov 2026,Income,Salary,10,Cash,,,2026-11,Shopno`)
    expect(rows[0].group).toBe('Shopno')
    expect(errors).toEqual([{ line: 3, message: 'Only expenses can be in a group' }])
  })
})

describe('chunkRows', () => {
  const row = (line: number, group?: string): ImportRow => ({
    line, date: '2026-11-03', type: 'expense', category: 'Food', amount: 1, account: 'Cash', toAccount: null, group,
  })

  it('splits by size but never cuts a group', () => {
    const rows = [row(1), row(2), row(3, 'G'), row(4, 'G'), row(5, 'G'), row(6)]
    expect(chunkRows(rows, 3).map((c) => c.map((r) => r.line))).toEqual([[1, 2, 3, 4, 5], [6]])
    expect(chunkRows(rows, 2).map((c) => c.map((r) => r.line))).toEqual([[1, 2], [3, 4, 5], [6]])
  })
})
