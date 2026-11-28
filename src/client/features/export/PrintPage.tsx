import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Printer } from 'lucide-react'
import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router'
import { dayLabel, longDateLabel, monthLabel, monthOf, todayDhaka } from '../../../shared/date.ts'
import { month as monthSchema } from '../../../shared/schemas/common.ts'
import { Button } from '../../ui/Button.tsx'
import { Money } from '../../ui/Money.tsx'
import { reportQuery } from './load-report.ts'
import { entryRows, printDays, typeLabel, type EntryRow } from './report.ts'

/**
 * Print-ready month report, outside the app shell. Opens the print dialog once loaded;
 * the user picks "Save as PDF" (no PDF library needed).
 */
export function PrintPage() {
  const [params] = useSearchParams()
  const raw = params.get('month')
  const month = raw && monthSchema.safeParse(raw).success ? raw : monthOf(todayDhaka())
  const report = useQuery(reportQuery(month))

  useEffect(() => {
    if (!report.data) return
    // a beat for fonts and layout before the dialog snapshots the page
    const timer = setTimeout(() => window.print(), 400)
    return () => clearTimeout(timer)
  }, [report.data])

  const toolbar = (
    <div className="mb-6 flex items-center justify-between gap-2 print:hidden">
      <Link to={`/export?month=${month}`} className="inline-flex h-10 items-center gap-2 rounded-input px-2 text-label text-secondary hover:bg-surface-muted">
        <ArrowLeft size={18} aria-hidden /> Back
      </Link>
      <Button onClick={() => window.print()} disabled={!report.data}>
        <Printer size={16} aria-hidden /> Save as PDF
      </Button>
    </div>
  )

  if (!report.data) {
    return (
      <main className="px-gutter mx-auto max-w-3xl py-6">
        {toolbar}
        <p className={report.isError ? 'text-expense' : 'text-muted'}>
          {report.isError ? "Couldn't load this month. Check your connection." : 'Preparing report…'}
        </p>
      </main>
    )
  }

  const d = report.data
  const s = d.summary
  const rows = entryRows(d)
  const days = printDays(rows, d.groups)

  return (
    <main className="px-gutter mx-auto max-w-3xl bg-surface py-6 text-ink print:max-w-none print:px-0 print:py-0">
      {toolbar}

      <header className="flex items-baseline justify-between border-b border-border pb-3">
        <div>
          <p className="font-mono text-mono-label uppercase text-muted">Shompod · Monthly report</p>
          <h1 className="text-headline-sm">{monthLabel(month)}</h1>
        </div>
        <p className="text-body-sm text-muted">Exported {longDateLabel(todayDhaka())}</p>
      </header>

      <section className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 print:grid-cols-4">
        {[
          ['Income', <Money key="i" amount={s.income} />],
          ['Spent', <Money key="s" amount={s.spent} />],
          ['Saved', <Money key="v" amount={s.saved} className={s.saved < 0 ? 'text-expense' : ''} />],
          ['Savings', s.income > 0 ? `${Math.round(s.savingsRate * 100)}%` : '—'],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-card border border-border p-3 break-inside-avoid">
            <p className="font-mono text-mono-label uppercase text-muted">{label}</p>
            <p className="mt-1 font-mono text-money font-semibold">{value}</p>
          </div>
        ))}
      </section>

      <section className="mt-6 break-inside-avoid">
        <h2 className="text-title">Where it went</h2>
        {s.byCategory.length === 0 ? (
          <p className="mt-2 text-body-sm text-muted">No spending this month.</p>
        ) : (
          <table className="mt-2 w-full text-body-sm">
            <tbody className="divide-y divide-border">
              {s.byCategory.map((c) => (
                <tr key={c.categoryId}>
                  <td className="py-1.5">{c.category}</td>
                  <td className="py-1.5 text-right font-mono">
                    <Money amount={c.amount} />
                  </td>
                  <td className="w-14 py-1.5 text-right font-mono text-muted">{Math.round(c.share * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="mt-6">
        <h2 className="text-title">All entries</h2>
        {days.length === 0 && <p className="mt-2 text-body-sm text-muted">No entries this month.</p>}
        {days.map((day) => (
          <div key={day.date} className="mt-3 break-inside-avoid">
            <div className="flex items-baseline justify-between border-b border-border pb-1">
              <h3 className="font-mono text-mono-label uppercase text-muted">{dayLabel(day.date)}</h3>
              {day.spent > 0 && (
                <span className="text-body-sm text-muted">
                  Spent <Money amount={day.spent} />
                </span>
              )}
            </div>
            <table className="w-full text-body-sm">
              <tbody>
                {day.lines.map((line) =>
                  line.kind === 'entry' ? (
                    <Line key={line.row.id} row={line.row} />
                  ) : (
                    <GroupLines key={`g${line.groupId}`} title={line.title} total={line.total} rows={line.rows} />
                  ),
                )}
              </tbody>
            </table>
          </div>
        ))}
      </section>
    </main>
  )
}

function Line({ row, nested }: { row: EntryRow; nested?: boolean }) {
  return (
    <tr className="align-top">
      <td className={`py-1 pr-2 ${nested ? 'pl-5' : ''}`}>
        {row.note || row.category || typeLabel(row.type)}
        <span className="block text-muted">
          {[row.type === 'transfer' ? typeLabel(row.type) : row.category, row.account].filter(Boolean).join(' · ')}
        </span>
      </td>
      <td className="py-1 text-right font-mono whitespace-nowrap">
        <Money amount={row.amount} type={row.type} />
      </td>
    </tr>
  )
}

function GroupLines({ title, total, rows }: { title: string; total: number; rows: EntryRow[] }) {
  return (
    <>
      <tr className="align-top font-semibold">
        <td className="pt-1 pr-2">
          {title}
          <span className="block font-normal text-muted">
            {rows.length} {rows.length === 1 ? 'item' : 'items'} · {rows[0].account}
          </span>
        </td>
        <td className="pt-1 text-right font-mono whitespace-nowrap">
          <Money amount={total} type="expense" />
        </td>
      </tr>
      {rows.map((r) => (
        <Line key={r.id} row={r} nested />
      ))}
    </>
  )
}
