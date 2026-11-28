// Pure preview of a parsed CSV before importing (tested in preview.test.ts).
import type { ImportRow } from '../../../shared/schemas/import.ts'

export type Preview = {
  count: number
  income: number
  expense: number
  transfers: number
  from: string | null
  to: string | null
  newAccounts: string[]
  newCategories: string[]
}

/** What the import will do: totals, date range, and which names don't exist yet (they'll be created). */
export function preview(rows: ImportRow[], accountNames: string[], categoryNames: string[]): Preview {
  const known = (names: string[]) => new Set(names.map((n) => n.toLowerCase()))
  const accounts = known(accountNames)
  const cats = known(categoryNames)
  const newAccounts = new Map<string, string>()
  const newCategories = new Map<string, string>()
  const sum = (type: ImportRow['type']) => rows.filter((r) => r.type === type).reduce((n, r) => n + r.amount, 0)

  for (const r of rows) {
    for (const name of [r.account, r.toAccount]) if (name && !accounts.has(name.toLowerCase())) newAccounts.set(name.toLowerCase(), newAccounts.get(name.toLowerCase()) ?? name)
    if (r.category && !cats.has(r.category.toLowerCase())) newCategories.set(r.category.toLowerCase(), newCategories.get(r.category.toLowerCase()) ?? r.category)
  }
  const dates = rows.map((r) => r.date).sort()
  return {
    count: rows.length,
    income: sum('income'),
    expense: sum('expense'),
    transfers: rows.filter((r) => r.type === 'transfer').length,
    from: dates[0] ?? null,
    to: dates.at(-1) ?? null,
    newAccounts: [...newAccounts.values()],
    newCategories: [...newCategories.values()],
  }
}
