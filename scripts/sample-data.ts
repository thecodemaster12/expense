// Local-only sample data: 6 months of made-up entries ending this month, written as SQL for
// `npm run db:sample:local`. Replaces all transactions in the LOCAL database. Never run against --remote.
// Account/category ids match migrations/0001_seed.sql.
import { mkdirSync, writeFileSync } from 'node:fs'
import { addMonths, monthOf, todayDhaka } from '../src/shared/date.ts'
import type { TransactionInput } from '../src/shared/schemas/transaction.ts'

const BANK = 1, CASH = 2, BKASH = 3
const RENT = 1, FOOD = 2, BILLS = 3, TRAVEL = 4, SHOPPING = 5, HEALTH = 6, FAMILY = 7, OTHER = 8
const SALARY = 9, OTHER_INCOME = 10

const openingBalances: Record<number, number> = { [BANK]: 40000, [CASH]: 3000, [BKASH]: 2000 }

/** Seeded PRNG so the sample is the same on every run. */
function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function generateTransactions(lastMonth: string, months = 6): TransactionInput[] {
  const rand = mulberry32(42)
  const between = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1))
  const round = (n: number, to: number) => Math.max(to, Math.round(n / to) * to)
  const pick = <T,>(items: T[]) => items[Math.floor(rand() * items.length)]
  const drafts: TransactionInput[] = []

  for (let i = months - 1; i >= 0; i--) {
    const month = addMonths(lastMonth, -i)
    const day = (d: number) => `${month}-${String(d).padStart(2, '0')}`
    const spend = (d: number, amount: number, accountId: number, categoryId: number, note?: string) =>
      drafts.push({ type: 'expense', date: day(d), amount, accountId, categoryId, toAccountId: null, note })

    drafts.push({ type: 'income', date: day(1), amount: 85000, accountId: BANK, categoryId: SALARY, toAccountId: null, note: 'Monthly salary' })
    spend(2, 22000, BANK, RENT, 'Flat rent')
    drafts.push({ type: 'transfer', date: day(3), amount: 15000, accountId: BANK, toAccountId: BKASH, categoryId: null, note: 'Add money' })
    drafts.push({ type: 'transfer', date: day(5), amount: 10000, accountId: BANK, toAccountId: CASH, categoryId: null, note: 'ATM' })
    spend(10, round(between(1800, 2600), 10), BKASH, BILLS, 'DESCO prepaid')

    for (let n = 0; n < 15; n++) spend(between(1, 28), round(between(150, 1500), 10), pick([CASH, BKASH]), FOOD, pick(['Groceries', 'Lunch', 'Bazar', undefined]))
    for (let n = 0; n < 6; n++) spend(between(1, 28), round(between(60, 400), 10), CASH, TRAVEL, pick(['Rickshaw', 'CNG', 'Bus', undefined]))
    for (let n = 0; n < 2; n++) spend(between(1, 28), round(between(800, 4000), 50), pick([BKASH, BANK]), SHOPPING)
    spend(between(1, 28), round(between(300, 2000), 10), CASH, HEALTH, 'Pharmacy')
    spend(between(1, 28), round(between(3000, 6000), 500), BKASH, FAMILY, 'Send home')
    spend(between(1, 28), round(between(100, 800), 10), CASH, OTHER)
    if (rand() < 0.4) {
      drafts.push({ type: 'income', date: day(between(10, 28)), amount: round(between(2000, 8000), 500), accountId: BKASH, categoryId: OTHER_INCOME, toAccountId: null, note: 'Freelance' })
    }
  }
  return drafts.sort((a, b) => a.date.localeCompare(b.date))
}

const text = (v: string | null | undefined) => (v == null ? 'NULL' : `'${v.replaceAll("'", "''")}'`)
const num = (v: number | null) => (v == null ? 'NULL' : String(v))

const rows = generateTransactions(monthOf(todayDhaka())).map(
  (t) =>
    `(${text(t.date)}, ${text(t.type)}, ${t.amount}, ${t.accountId}, ${num(t.toAccountId)}, ${num(t.categoryId)}, ${text(t.note)}, ${text(`${t.date} 09:00:00`)})`,
)

const sql = [
  'DELETE FROM transactions;',
  ...Object.entries(openingBalances).map(([id, amount]) => `UPDATE accounts SET opening_balance = ${amount} WHERE id = ${id};`),
  `INSERT INTO transactions (date, type, amount, account_id, to_account_id, category_id, note, created_at) VALUES\n${rows.join(',\n')};`,
].join('\n')

mkdirSync('.wrangler', { recursive: true })
writeFileSync('.wrangler/sample.sql', sql)
console.log(`Wrote ${rows.length} sample transactions to .wrangler/sample.sql`)
