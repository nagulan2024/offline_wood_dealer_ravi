import { useEffect, useRef, useState } from 'react'
import { Download, FileSpreadsheet, FileText, Printer } from 'lucide-react'
import { exportExcel, exportPDF, printTable, type ExportSpec } from '../lib/export'
import { useUi } from './ui'

export function ExportMenu<T>({ spec }: { spec: () => ExportSpec<T> }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const { toast } = useUi()
  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])
  const run = async (fn: (s: ExportSpec<T>) => Promise<void>, msg?: string) => {
    setOpen(false)
    const s = spec()
    if (!s.rows.length) return toast('Nothing to export for this filter', 'info')
    setBusy(true)
    try {
      await fn(s)
      if (msg) toast(msg)
    } catch (e) {
      console.error(e)
      toast('Export failed. Please try again.', 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="relative" ref={ref}>
      <button className="btn-secondary" onClick={() => setOpen((o) => !o)} disabled={busy}>
        <Download size={16} /> {busy ? 'Preparing…' : 'Export'}
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-48 card p-1.5 shadow-xl z-30">
          <button className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm hover:bg-slate-50 cursor-pointer" onClick={() => run(exportPDF, 'PDF downloaded')}>
            <FileText size={16} className="text-red-600" /> Download PDF
          </button>
          <button className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm hover:bg-slate-50 cursor-pointer" onClick={() => run(exportExcel, 'Excel file downloaded')}>
            <FileSpreadsheet size={16} className="text-brand-700" /> Download Excel
          </button>
          <button className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm hover:bg-slate-50 cursor-pointer" onClick={() => run(printTable)}>
            <Printer size={16} className="text-slate-600" /> Print
          </button>
        </div>
      )}
    </div>
  )
}
