import { useQueryClient } from '@tanstack/react-query'
import { Download, FileSpreadsheet, FileText } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { monthLabel, monthOf, todayDhaka } from '../../../shared/date.ts'
import { month as monthSchema } from '../../../shared/schemas/common.ts'
import { Button } from '../../ui/Button.tsx'
import { MonthSwitcher } from '../../ui/MonthSwitcher.tsx'
import { SegmentedControl } from '../../ui/SegmentedControl.tsx'
import { useToast } from '../../ui/toast-context.ts'
import { reportQuery } from './load-report.ts'
import { excelFileName, excelSheets } from './report.ts'

type Format = 'excel' | 'pdf'
const formats: { value: Format; label: string }[] = [
  { value: 'excel', label: 'Excel' },
  { value: 'pdf', label: 'PDF' },
]

/** Pick one month and a format; Excel downloads, PDF opens the print page ("Save as PDF"). */
export function ExportPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const raw = params.get('month')
  const month = raw && monthSchema.safeParse(raw).success ? raw : monthOf(todayDhaka())
  const [format, setFormat] = useState<Format>('excel')
  const [busy, setBusy] = useState(false)

  async function exportExcel() {
    setBusy(true)
    try {
      // The Excel library loads only now, so everyday use doesn't pay for it.
      const [report, { default: writeXlsxFile }] = await Promise.all([queryClient.fetchQuery(reportQuery(month)), import('write-excel-file/browser')])
      await writeXlsxFile(excelSheets(report)).toFile(excelFileName(month))
      toast({ message: `Exported ${monthLabel(month)}` })
    } catch {
      toast({ message: "Couldn't export. Check your connection and try again." })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="max-w-md space-y-6">
      <h1 className="text-headline-sm lg:text-headline">Export</h1>

      <section className="space-y-4 rounded-card border border-border bg-surface p-4 shadow-card">
        <div>
          <p className="mb-2 font-mono text-mono-label uppercase text-muted">Month</p>
          <MonthSwitcher month={month} onChange={(m) => setParams({ month: m }, { replace: true })} />
        </div>
        <div>
          <p className="mb-2 font-mono text-mono-label uppercase text-muted">Format</p>
          <SegmentedControl label="Format" options={formats} value={format} onChange={setFormat} />
        </div>
        <p className="flex gap-2 text-body-sm text-muted">
          {format === 'excel' ? <FileSpreadsheet size={18} aria-hidden className="shrink-0" /> : <FileText size={18} aria-hidden className="shrink-0" />}
          {format === 'excel'
            ? `Downloads ${excelFileName(month)}: a Summary sheet and an Entries sheet with every entry.`
            : 'Opens a print-ready report. In the print window, choose "Save as PDF". On a phone: Share → Print → Save as PDF.'}
        </p>
        <Button className="w-full" disabled={busy} onClick={() => (format === 'excel' ? exportExcel() : navigate(`/export/print?month=${month}`))}>
          <Download size={16} aria-hidden /> {busy ? 'Preparing…' : `Export ${monthLabel(month)}`}
        </Button>
      </section>
    </div>
  )
}
