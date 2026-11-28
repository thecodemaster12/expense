import { ChevronRight, Download, FileDown, Smartphone, Upload } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { todayDhaka } from '../../../shared/date.ts'
import * as api from '../../lib/api.ts'
import { useInstall } from '../../lib/install.ts'
import { Button } from '../../ui/Button.tsx'
import { useToast } from '../../ui/toast-context.ts'
import { CategoryManager } from './CategoryManager.tsx'

export function SettingsPage() {
  const toast = useToast()
  const [exporting, setExporting] = useState(false)
  const app = useInstall()

  async function exportAll() {
    setExporting(true)
    try {
      const url = URL.createObjectURL(await api.exportCsv())
      const a = document.createElement('a')
      a.href = url
      a.download = `shompod-all-${todayDhaka()}.csv`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      toast({ message: "Couldn't export. Check your connection and try again." })
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-headline-sm lg:text-headline">Settings</h1>

      <CategoryManager />

      <section className="rounded-card border border-border bg-surface p-4 shadow-card">
        <h2 className="text-title">Data</h2>
        <Link
          to="/export"
          className="mt-3 flex items-center gap-3 rounded-input border border-border px-3 py-3 hover:bg-surface-muted"
        >
          <FileDown size={18} aria-hidden className="shrink-0 text-primary" />
          <span className="flex-1">
            <span className="block text-label font-semibold">Export a month</span>
            <span className="block text-body-sm text-muted">Excel or PDF report</span>
          </span>
          <ChevronRight size={18} aria-hidden className="text-muted" />
        </Link>
        <p className="mt-4 text-body-sm text-muted">
          Move data in from your Google Sheet, or download everything as CSV (a backup you can import again).
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Link
            to="/import"
            className="inline-flex h-11 items-center justify-center gap-2 rounded-input border border-border-input bg-surface text-label font-semibold text-secondary hover:bg-surface-muted"
          >
            <Upload size={16} aria-hidden /> Import CSV
          </Link>
          <Button variant="secondary" disabled={exporting} onClick={exportAll}>
            <Download size={16} aria-hidden /> {exporting ? 'Exporting…' : 'Export CSV'}
          </Button>
        </div>
      </section>

      <section className="rounded-card border border-border bg-surface p-4 shadow-card">
        <h2 className="flex items-center gap-2 text-title">
          <Smartphone size={18} aria-hidden className="text-primary" /> App
        </h2>
        {app.state === 'installed' ? (
          <p className="mt-1 text-body-sm text-muted">Installed. Shompod opens from your home screen, even without internet (your data loads when you're back online).</p>
        ) : app.state === 'available' ? (
          <>
            <p className="mt-1 text-body-sm text-muted">Add Shompod to your home screen: it opens like an app, full screen and fast.</p>
            <Button className="mt-3 w-full" onClick={() => void app.install()}>
              Install app
            </Button>
          </>
        ) : app.state === 'ios' ? (
          <p className="mt-1 text-body-sm text-muted">On iPhone: tap Share in Safari, then "Add to Home Screen".</p>
        ) : (
          <p className="mt-1 text-body-sm text-muted">To install, open Shompod in Chrome (Android) or Safari (iPhone) and use "Add to Home screen".</p>
        )}
      </section>

      <p className="text-center font-mono text-mono-label text-muted">Shompod v{__APP_VERSION__}</p>
    </div>
  )
}
