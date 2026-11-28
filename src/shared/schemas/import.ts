// CSV import in the Google Sheet format (docs/api.md → CSV import).
// Columns: Date, Type, Category, Amount (৳), Account, To account, Note, Month[, Group]
// Month is ignored; Group is optional (written by our own export so groups survive a round-trip).
import { z } from 'zod'
import { parseCsv, unguard } from '../csv.ts'
import { isValidDate, MONTHS } from '../date.ts'
import { amount, isoDate } from './common.ts'
import { transactionType } from './transaction.ts'

/** Rows per POST /api/import: keeps each request well under the Worker's CPU limit. */
export const IMPORT_CHUNK = 500

const label = z.string().trim().min(1).max(40)

/** One row with names (not ids): the API matches them case-insensitively and creates missing ones. */
export const importRow = z
  .object({
    line: z.number().int().positive(), // line in the file, for error messages
    date: isoDate,
    type: transactionType,
    category: label.nullable(),
    amount,
    account: label,
    toAccount: label.nullable(),
    note: z.string().trim().max(200).optional(),
    group: z.string().trim().min(1).max(60).optional(),
  })
  .superRefine((r, ctx) => {
    const fail = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })
    if (r.type === 'transfer') {
      if (!r.toAccount) fail('toAccount', 'A transfer needs a "To account"')
      else if (r.toAccount.toLowerCase() === r.account.toLowerCase()) fail('toAccount', '"To account" must differ from Account')
      if (r.category) fail('category', 'A transfer has no category')
    } else {
      if (!r.category) fail('category', 'Missing category')
      if (r.toAccount) fail('toAccount', `An ${r.type} has no "To account"`)
    }
    if (r.group && r.type !== 'expense') fail('group', 'Only expenses can be in a group')
  })

export const importBody = z.object({ rows: z.array(importRow).min(1).max(IMPORT_CHUNK) })

export type ImportRow = z.infer<typeof importRow>
export type ImportResult = { imported: number; createdAccounts: string[]; createdCategories: string[] }
export type SheetError = { line: number; message: string }

const TYPES: Record<string, ImportRow['type']> = { income: 'income', expense: 'expense', transfer: 'transfer' }

/** "3 Nov 2026", "03 november 2026" or "2026-11-03" → "2026-11-03"; anything else → null. */
export function parseSheetDate(value: string): string | null {
  const v = value.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return isValidDate(v) ? v : null
  const m = /^(\d{1,2})\s+([a-z]{3,9})\s+(\d{4})$/i.exec(v)
  if (!m) return null
  const month = MONTHS.findIndex((name) => name.slice(0, 3).toLowerCase() === m[2].slice(0, 3).toLowerCase()) + 1
  if (month === 0) return null
  const iso = `${m[3]}-${String(month).padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return isValidDate(iso) ? iso : null
}

/** "৳1,15,000" or "1150" → 1150; decimals, negatives or text → null. */
export function parseSheetAmount(value: string): number | null {
  const v = value.replace(/[৳,\s]/g, '')
  return /^\d+$/.test(v) && Number(v) > 0 ? Number(v) : null
}

/** Parses the whole file: valid rows, plus one message per bad line (shown in the preview). */
export function parseSheet(text: string): { rows: ImportRow[]; errors: SheetError[] } {
  const table = parseCsv(text)
  const hasHeader = table[0]?.[0]?.trim().toLowerCase() === 'date'
  const rows: ImportRow[] = []
  const errors: SheetError[] = []

  table.forEach((cells, i) => {
    if (i === 0 && hasHeader) return
    const line = i + 1
    const [date = '', type = '', category = '', amountText = '', account = '', toAccount = '', note = '', , group = ''] = cells.map((c) => unguard(c.trim()))
    const iso = parseSheetDate(date)
    const kind = TYPES[type.toLowerCase()]
    const value = parseSheetAmount(amountText)
    const problems = [
      !iso && `Date "${date}" isn't "3 Nov 2026" or "2026-11-03"`,
      !kind && `Type "${type}" isn't Income, Expense or Transfer`,
      value === null && `Amount "${amountText}" isn't a whole number above 0`,
    ].filter(Boolean)
    if (problems.length) return errors.push({ line, message: problems.join('; ') })

    const parsed = importRow.safeParse({
      line,
      date: iso,
      type: kind,
      category: category || null,
      amount: value,
      account,
      toAccount: toAccount || null,
      note: note || undefined,
      group: group || undefined,
    })
    if (parsed.success) rows.push(parsed.data)
    else errors.push({ line, message: parsed.error.issues.map((e) => (e.path[0] === 'account' ? 'Missing account' : e.message)).join('; ') })
  })
  return { rows, errors }
}

/** Splits rows into upload chunks without cutting a group in two. */
export function chunkRows(rows: ImportRow[], size = IMPORT_CHUNK): ImportRow[][] {
  const chunks: ImportRow[][] = []
  let current: ImportRow[] = []
  rows.forEach((row, i) => {
    const continuesGroup = row.group && rows[i - 1]?.group === row.group && rows[i - 1]?.date === row.date
    if (current.length >= size && !continuesGroup) {
      chunks.push(current)
      current = []
    }
    current.push(row)
  })
  if (current.length) chunks.push(current)
  return chunks
}
