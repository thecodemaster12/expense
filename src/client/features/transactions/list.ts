// Pure helpers for the Transactions list (tested in list.test.ts).
import { formatTaka } from '../../../shared/money.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import type { Category } from '../../../shared/schemas/category.ts'
import { transactionQuery, type Transaction, type TransactionQuery } from '../../../shared/schemas/transaction.ts'

export type DayGroup = { date: string; spent: number; items: Transaction[] }

/** Items arrive newest first; consecutive same-day rows form one group. Transfers never count as spent. */
export function groupByDay(items: Transaction[]): DayGroup[] {
  const groups: DayGroup[] = []
  for (const t of items) {
    let group = groups.at(-1)
    if (group?.date !== t.date) {
      group = { date: t.date, spent: 0, items: [] }
      groups.push(group)
    }
    group.items.push(t)
    if (t.type === 'expense') group.spent += t.amount
  }
  return groups
}

export type Row = { kind: 'single'; t: Transaction } | { kind: 'group'; groupId: number; items: Transaction[] }

/** A day's items as rows: a group's items (consecutive, same groupId) fold into one collapsible row. */
export function foldGroups(items: Transaction[]): Row[] {
  const rows: Row[] = []
  for (const t of items) {
    const last = rows.at(-1)
    if (t.groupId === null) rows.push({ kind: 'single', t })
    else if (last?.kind === 'group' && last.groupId === t.groupId) last.items.push(t)
    else rows.push({ kind: 'group', groupId: t.groupId, items: [t] })
  }
  return rows
}

/** "৳450 · Food" or "৳5,000 · Bank → bKash" for toasts and confirm dialogs. */
export function describe(t: Transaction, accounts: Account[] = [], categories: Category[] = []) {
  const name = (list: { id: number; name: string }[], id: number | null) => list.find((x) => x.id === id)?.name ?? '?'
  const label =
    t.type === 'transfer' ? `${name(accounts, t.accountId)} → ${name(accounts, t.toAccountId)}` : name(categories, t.categoryId)
  return `${formatTaka(t.amount)} · ${label}`
}

/** URL ?month=&account=&category=&type= → query. Anything invalid falls back to just the current month. */
export function readFilters(params: URLSearchParams, currentMonth: string): TransactionQuery {
  const parsed = transactionQuery.safeParse({
    month: params.get('month') ?? currentMonth,
    accountId: params.get('account') ?? undefined,
    categoryId: params.get('category') ?? undefined,
    type: params.get('type') ?? undefined,
  })
  return parsed.success ? parsed.data : { month: currentMonth }
}

export function writeFilters(q: TransactionQuery): URLSearchParams {
  const params = new URLSearchParams({ month: q.month })
  if (q.accountId) params.set('account', String(q.accountId))
  if (q.categoryId) params.set('category', String(q.categoryId))
  if (q.type) params.set('type', q.type)
  return params
}

/** Account for the "left" card: the filtered one, else the one named Cash, else the first with the cash icon. */
export function balanceAccount(accounts: Account[] = [], accountId?: number): Account | undefined {
  if (accountId) return accounts.find((a) => a.id === accountId)
  const open = accounts.filter((a) => !a.archived)
  return open.find((a) => a.name.trim().toLowerCase() === 'cash') ?? open.find((a) => a.icon === 'cash')
}
