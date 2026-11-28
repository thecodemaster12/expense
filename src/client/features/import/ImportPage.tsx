import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Upload } from 'lucide-react'
import { useState, type ChangeEvent } from 'react'
import { Link } from 'react-router'
import { dayLabel } from '../../../shared/date.ts'
import { formatTaka } from '../../../shared/money.ts'
import { chunkRows, parseSheet, type ImportResult, type ImportRow, type SheetError } from '../../../shared/schemas/import.ts'
import * as api from '../../lib/api.ts'
import { accountsQuery, categoriesQuery, invalidateMoney } from '../../lib/queries.ts'
import { Button } from '../../ui/Button.tsx'
import { preview } from './preview.ts'

type Parsed = { file: string; rows: ImportRow[]; errors: SheetError[] }
const SHOWN_ERRORS = 20

/** Google Sheet CSV → preview (count, totals, errors, new names) → import in chunks. */
export function ImportPage() {
  const queryClient = useQueryClient()
  const accounts = useQuery(accountsQuery)
  const categories = useQuery(categoriesQuery)
  const [parsed, setParsed] = useState<Parsed | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [result, setResult] = useState<ImportResult | null>(null)
  const [failure, setFailure] = useState<string | null>(null)

  async function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // picking the same file again still fires
    if (!file) return
    setResult(null)
    setFailure(null)
    setParsed({ file: file.name, ...parseSheet(await file.text()) })
  }

  async function runImport() {
    if (!parsed) return
    const chunks = chunkRows(parsed.rows)
    const total: ImportResult = { imported: 0, createdAccounts: [], createdCategories: [] }
    setProgress({ done: 0, total: parsed.rows.length })
    setFailure(null)
    try {
      for (const chunk of chunks) {
        const r = await api.importRows(chunk)
        total.imported += r.imported
        total.createdAccounts.push(...r.createdAccounts)
        total.createdCategories.push(...r.createdCategories)
        setProgress({ done: total.imported, total: parsed.rows.length })
      }
      setResult(total)
      setParsed(null)
    } catch (e) {
      const reason = e instanceof api.ApiError ? [e.message, ...Object.entries(e.fields).map(([k, v]) => `${k}: ${v}`)].join(' · ') : String(e)
      setFailure(
        total.imported > 0
          ? `Stopped after ${total.imported} of ${parsed.rows.length} entries were saved. ${reason}`
          : `Nothing was imported. ${reason}`,
      )
      if (total.imported > 0) setResult(total)
    } finally {
      setProgress(null)
      void invalidateMoney(queryClient)
    }
  }

  const p = parsed && accounts.data && categories.data ? preview(parsed.rows, accounts.data.map((a) => a.name), categories.data.map((c) => c.name)) : null

  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-headline-sm lg:text-headline">Import CSV</h1>

      <section className="space-y-3 rounded-card border border-border bg-surface p-4 shadow-card">
        <p className="text-body-sm text-muted">
          From your Google Sheet: File → Download → CSV of the Transactions tab. Columns: Date, Type, Category, Amount (৳), Account, To account, Note,
          Month. Dates like <span className="font-mono">3 Nov 2026</span> or <span className="font-mono">2026-11-03</span>. Missing accounts and
          categories are created.
        </p>
        <label className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-input border border-border-input bg-surface text-label font-semibold text-primary hover:bg-surface-muted focus-within:ring-3 focus-within:ring-primary/10">
          <Upload size={16} aria-hidden /> {parsed ? 'Choose another file' : 'Choose a CSV file'}
          <input type="file" accept=".csv,text/csv" onChange={pick} className="sr-only" />
        </label>
      </section>

      {parsed && p && (
        <section className="space-y-4 rounded-card border border-border bg-surface p-4 shadow-card" aria-label="Preview">
          <div>
            <h2 className="text-title">Preview</h2>
            <p className="text-body-sm text-muted">{parsed.file}</p>
          </div>

          {p.count > 0 ? (
            <dl className="grid grid-cols-2 gap-3 text-body-sm">
              <Fact label="Entries to import" value={String(p.count)} />
              <Fact label="Dates" value={p.from && p.to ? `${dayLabel(p.from)} – ${dayLabel(p.to)} ${p.to.slice(0, 4)}` : '—'} />
              <Fact label="Income" value={formatTaka(p.income)} />
              <Fact label="Spent" value={formatTaka(p.expense)} />
              <Fact label="Transfers" value={String(p.transfers)} />
              <Fact label="New accounts" value={p.newAccounts.join(', ') || 'None'} />
              <div className="col-span-2">
                <Fact label="New categories" value={p.newCategories.join(', ') || 'None'} />
              </div>
            </dl>
          ) : (
            <p className="text-body text-expense">No valid entries found in this file.</p>
          )}

          {parsed.errors.length > 0 && (
            <div className="rounded-input bg-expense-soft p-3 text-body-sm">
              <p className="flex items-center gap-2 font-semibold text-expense">
                <AlertTriangle size={16} aria-hidden /> {parsed.errors.length} {parsed.errors.length === 1 ? 'line has' : 'lines have'} errors and will be skipped
              </p>
              <ul className="mt-2 space-y-1">
                {parsed.errors.slice(0, SHOWN_ERRORS).map((e) => (
                  <li key={e.line}>
                    <span className="font-mono">Line {e.line}:</span> {e.message}
                  </li>
                ))}
                {parsed.errors.length > SHOWN_ERRORS && <li className="text-muted">…and {parsed.errors.length - SHOWN_ERRORS} more</li>}
              </ul>
            </div>
          )}

          <p className="text-body-sm text-muted">Importing the same file twice adds its entries twice.</p>
          <Button className="w-full" disabled={p.count === 0 || !!progress} onClick={runImport}>
            {progress ? `Importing ${progress.done} of ${progress.total}…` : `Import ${p.count} ${p.count === 1 ? 'entry' : 'entries'}`}
          </Button>
        </section>
      )}

      {failure && <p className="rounded-input bg-expense-soft p-3 text-body-sm text-expense">{failure}</p>}

      {result && (
        <section className="space-y-2 rounded-card border border-border bg-surface p-4 shadow-card">
          <p className="flex items-center gap-2 text-title">
            <CheckCircle2 size={20} aria-hidden className="text-primary" /> Imported {result.imported} {result.imported === 1 ? 'entry' : 'entries'}
          </p>
          {result.createdAccounts.length > 0 && <p className="text-body-sm text-muted">New accounts: {result.createdAccounts.join(', ')}</p>}
          {result.createdCategories.length > 0 && <p className="text-body-sm text-muted">New categories: {result.createdCategories.join(', ')}</p>}
          <Link to="/transactions" className="inline-block text-label font-semibold text-primary">
            See Transactions
          </Link>
        </section>
      )}
    </div>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="font-mono text-mono-label uppercase text-muted">{label}</dt>
      <dd className="mt-0.5 text-body">{value}</dd>
    </div>
  )
}
