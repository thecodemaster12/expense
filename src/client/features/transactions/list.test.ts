import { describe as group, expect, it } from 'vitest'
import type { Account } from '../../../shared/schemas/account.ts'
import type { Transaction } from '../../../shared/schemas/transaction.ts'
import { balanceAccount, describe, foldGroups, groupByDay, readFilters, writeFilters } from './list.ts'

let nextId = 1
const tx = (date: string, type: Transaction['type'], amount: number): Transaction =>
  type === 'transfer'
    ? { id: nextId++, createdAt: '', groupId: null, date, type, amount, accountId: 1, toAccountId: 2, categoryId: null }
    : { id: nextId++, createdAt: '', groupId: null, date, type, amount, accountId: 1, categoryId: 5, toAccountId: null }

group('groupByDay', () => {
  it('groups consecutive days and sums only expenses', () => {
    const groups = groupByDay([
      tx('2026-10-30', 'expense', 450),
      tx('2026-10-30', 'transfer', 5000),
      tx('2026-10-30', 'income', 2000),
      tx('2026-10-30', 'expense', 50),
      tx('2026-10-28', 'transfer', 1000),
    ])
    expect(groups.map((g) => [g.date, g.items.length, g.spent])).toEqual([
      ['2026-10-30', 4, 500],
      ['2026-10-28', 1, 0],
    ])
  })

  it('handles an empty list', () => expect(groupByDay([])).toEqual([]))
})

group('foldGroups', () => {
  it('folds consecutive items of one group into a single row, keeping order', () => {
    const inGroup = (groupId: number) => ({ ...tx('2026-11-02', 'expense', 100), groupId })
    const [a, b, c, d] = [tx('2026-11-02', 'expense', 1), inGroup(7), inGroup(7), inGroup(8)]
    const rows = foldGroups([a, b, c, d])
    expect(rows.map((r) => (r.kind === 'single' ? r.t.id : [r.groupId, r.items.map((t) => t.id)]))).toEqual([a.id, [7, [b.id, c.id]], [8, [d.id]]])
  })
})

group('describe', () => {
  const accounts = [{ id: 1, name: 'Bank' }, { id: 2, name: 'bKash' }].map((a) => ({ ...a, color: 'gray' as const, icon: 'wallet' as const, openingBalance: 0, sortOrder: 0, archived: false, balance: 0 }))
  const categories = [{ id: 5, name: 'Food', kind: 'expense' as const, color: 'amber' as const, sortOrder: 0, archived: false, uses: 0 }]

  it('names the category or the transfer route', () => {
    expect(describe(tx('2026-10-30', 'expense', 115000), accounts, categories)).toBe('৳1,15,000 · Food')
    expect(describe(tx('2026-10-30', 'transfer', 5000), accounts, categories)).toBe('৳5,000 · Bank → bKash')
  })
})

group('URL filters', () => {
  it('round-trips', () => {
    const q = { month: '2026-09', accountId: 2, categoryId: 5, type: 'expense' as const }
    expect(readFilters(writeFilters(q), '2026-10')).toEqual(q)
  })

  it('defaults to the current month', () => {
    expect(readFilters(new URLSearchParams(), '2026-10')).toEqual({ month: '2026-10' })
  })

  it('falls back on junk instead of crashing', () => {
    expect(readFilters(new URLSearchParams('month=nope&account=abc'), '2026-10')).toEqual({ month: '2026-10' })
  })
})

group('balanceAccount', () => {
  const acc = (id: number, name: string, icon: Account['icon'], archived = false): Account =>
    ({ id, name, icon, archived, color: 'teal', openingBalance: 0, sortOrder: id, balance: id * 100 }) as Account
  const bank = acc(1, 'Bank', 'bank')
  const wallet = acc(2, 'Pocket', 'cash')
  const cash = acc(3, ' cash ', 'wallet')

  it('picks the filtered account first', () => expect(balanceAccount([bank, cash], 1)).toBe(bank))
  it('prefers the account named Cash, ignoring case', () => expect(balanceAccount([bank, wallet, cash])).toBe(cash))
  it('falls back to the cash icon', () => expect(balanceAccount([bank, wallet])).toBe(wallet))
  it('skips archived accounts', () => expect(balanceAccount([bank, acc(4, 'Cash', 'cash', true)])).toBeUndefined())
  it('shows nothing without a cash account or data', () => {
    expect(balanceAccount([bank])).toBeUndefined()
    expect(balanceAccount(undefined)).toBeUndefined()
  })
})
