import { ChevronRight, Download, FileDown, Upload } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '../../ui/Button.tsx'
import { CategoryManager } from './CategoryManager.tsx'

export function SettingsPage() {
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
        <p className="mt-4 text-body-sm text-muted">Import from your Google Sheet or export everything as CSV. Coming in Phase 3.</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button variant="secondary" disabled>
            <Upload size={16} aria-hidden /> Import CSV
          </Button>
          <Button variant="secondary" disabled>
            <Download size={16} aria-hidden /> Export CSV
          </Button>
        </div>
      </section>

      <p className="text-center font-mono text-mono-label text-muted">Shompod v{__APP_VERSION__}</p>
    </div>
  )
}
