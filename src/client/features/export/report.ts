// Pure month-report building for Excel and PDF (tested in report.test.ts). No fetching, no DOM.
import { monthLabel } from '../../../shared/date.ts'
import type { Account } from '../../../shared/schemas/account.ts'
import type { Category } from '../../../shared/schemas/category.ts'
import type { Summary } from '../../../shared/schemas/summary.ts'
import type { GroupInfo, Transaction } from '../../../shared/schemas/transaction.ts'

export type ReportData = {
  month: string
  summary: Summary
  /** Every entry of the month, any order. */
  items: Transaction[]
  groups: Record<number, GroupInfo>
  accounts: Account[]
  categories: Category[]
}

export type EntryRow = {
  id: number
  date: string
  type: Transaction['type']
  category: string
  /** "Bank" or "Bank → bKash" for transfers. */
  account: string
  groupId: number | null
  group: string
  note: string
  amount: number
}

const TYPE_LABEL = { income: 'Income', expense: 'Expense', transfer: 'Transfer' } as const

/** Entries oldest first (a report reads top to bottom), with names resolved. Group items keep entry order. */
export function entryRows(d: ReportData): EntryRow[] {
  const name = (list: { id: number; name: string }[], id: number | null) => list.find((x) => x.id === id)?.name ?? ''
  return [...d.items]
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
    .map((t) => ({
      id: t.id,
      date: t.date,
      type: t.type,
      category: t.type === 'transfer' ? '' : name(d.categories, t.categoryId),
      account: t.type === 'transfer' ? `${name(d.accounts, t.accountId)} → ${name(d.accounts, t.toAccountId)}` : name(d.accounts, t.accountId),
      groupId: t.groupId,
      group: t.groupId ? (d.groups[t.groupId]?.title ?? '') : '',
      note: t.note ?? '',
      amount: t.amount,
    }))
}

export type PrintLine = { kind: 'entry'; row: EntryRow } | { kind: 'group'; groupId: number; title: string; total: number; rows: EntryRow[] }
export type PrintDay = { date: string; spent: number; lines: PrintLine[] }

/** For the PDF: days in order, each with its entries; a group's items nest under one titled line. */
export function printDays(rows: EntryRow[], groups: Record<number, GroupInfo>): PrintDay[] {
  const days: PrintDay[] = []
  for (const row of rows) {
    let day = days.at(-1)
    if (day?.date !== row.date) days.push((day = { date: row.date, spent: 0, lines: [] }))
    if (row.type === 'expense') day.spent += row.amount

    const last = day.lines.at(-1)
    if (row.groupId === null) day.lines.push({ kind: 'entry', row })
    else if (last?.kind === 'group' && last.groupId === row.groupId) last.rows.push(row)
    else day.lines.push({ kind: 'group', groupId: row.groupId, title: row.group, total: groups[row.groupId]?.total ?? row.amount, rows: [row] })
  }
  return days
}

// --- Excel ---

type Cell = { value?: string | number; type?: StringConstructor | NumberConstructor; format?: string; fontWeight?: 'bold'; fontSize?: number; backgroundColor?: string; align?: 'right' } | null
export type SheetSpec = { sheet: string; columns: { width: number }[]; data: Cell[][] }

/** Whole taka with lakh grouping in Excel: ৳1,15,000 and ৳1,25,00,000 (cells stay real numbers). */
export const TAKA_FORMAT = '[>=10000000]"৳"##\\,##\\,##\\,##0;[>=100000]"৳"##\\,##\\,##0;"৳"##,##0'
// Excel cell fill (inside the file, not the app UI, so design tokens don't apply).
const HEADER_FILL = '#E8EEF0'

const text = (value: string, style: Omit<NonNullable<Cell>, 'value' | 'type'> = {}): Cell => ({ value, type: String, ...style })
const taka = (value: number, bold = false): Cell => ({ value, type: Number, format: TAKA_FORMAT, ...(bold && { fontWeight: 'bold' as const }) })
const percent = (value: number): Cell => ({ value, type: Number, format: '0%' })
const header = (labels: string[]) => labels.map((l) => text(l, { fontWeight: 'bold', backgroundColor: HEADER_FILL }))

/** Two sheets: Summary (totals + where it went) and Entries (one row per entry, group items labelled). */
export function excelSheets(d: ReportData): SheetSpec[] {
  const s = d.summary
  const summary: Cell[][] = [
    [text(`Shompod · ${monthLabel(d.month)}`, { fontWeight: 'bold', fontSize: 14 })],
    [],
    header(['', 'Amount']),
    [text('Income'), taka(s.income)],
    [text('Spent'), taka(s.spent)],
    [text('Saved'), taka(s.saved, true)],
    [text('Savings %'), percent(s.savingsRate)],
    [],
    header(['Where it went', 'Amount', 'Share']),
    ...s.byCategory.map((c) => [text(c.category), taka(c.amount), percent(c.share)]),
    [text('Total', { fontWeight: 'bold' }), taka(s.spent, true), s.spent > 0 ? percent(1) : null],
  ]

  const rows = entryRows(d)
  const entries: Cell[][] = [
    header(['Date', 'Type', 'Category', 'Account', 'Group', 'Note', 'Amount']),
    ...rows.map((r) => [text(r.date), text(TYPE_LABEL[r.type]), text(r.category), text(r.account), text(r.group), text(r.note), taka(r.amount)]),
  ]

  return [
    { sheet: 'Summary', columns: [{ width: 24 }, { width: 16 }, { width: 10 }], data: summary },
    { sheet: 'Entries', columns: [{ width: 12 }, { width: 10 }, { width: 20 }, { width: 22 }, { width: 16 }, { width: 28 }, { width: 14 }], data: entries },
  ]
}

export const excelFileName = (month: string) => `shompod-${month}.xlsx`
export const typeLabel = (type: Transaction['type']) => TYPE_LABEL[type]
