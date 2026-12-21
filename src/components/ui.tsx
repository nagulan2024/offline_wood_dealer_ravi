import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'

/* ---------- Modal ---------- */
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'md',
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])
  if (!open) return null
  const w = size === 'sm' ? 'sm:max-w-md' : size === 'lg' ? 'sm:max-w-3xl' : 'sm:max-w-xl'
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center no-print" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-[2px]" onClick={onClose} />
      <div className={`relative w-full ${w} max-h-[92dvh] flex flex-col bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl animate-[slideup_.18s_ease-out]`}>
        <div className="flex items-center justify-between gap-4 px-5 pt-5 pb-3 border-b border-slate-100">
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <div className="px-5 py-4 overflow-y-auto">{children}</div>
        {footer && <div className="px-5 py-4 border-t border-slate-100 flex justify-end gap-2 safe-bottom">{footer}</div>}
      </div>
      <style>{`@keyframes slideup{from{transform:translateY(24px);opacity:.4}to{transform:none;opacity:1}}`}</style>
    </div>
  )
}

/* ---------- Toasts + confirm ---------- */
type Toast = { id: number; kind: 'success' | 'error' | 'info'; text: string }
interface ConfirmOpts {
  title: string
  message: ReactNode
  confirmText?: string
  danger?: boolean
}
const UiCtx = createContext<{
  toast: (text: string, kind?: Toast['kind']) => void
  confirm: (o: ConfirmOpts) => Promise<boolean>
}>(null as never)
export const useUi = () => useContext(UiCtx)

export function UiProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const [dlg, setDlg] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null)
  const idRef = useRef(0)
  const toast = useCallback((text: string, kind: Toast['kind'] = 'success') => {
    const id = ++idRef.current
    setToasts((t) => [...t, { id, kind, text }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200)
  }, [])
  const confirm = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setDlg({ ...o, resolve })), [])
  const close = (v: boolean) => {
    dlg?.resolve(v)
    setDlg(null)
  }
  return (
    <UiCtx.Provider value={{ toast, confirm }}>
      {children}
      <div className="fixed z-[60] top-4 left-1/2 -translate-x-1/2 flex flex-col gap-2 w-[min(92vw,380px)] no-print">
        {toasts.map((t) => (
          <div key={t.id} className="flex items-start gap-2.5 rounded-xl bg-slate-900 text-white px-4 py-3 shadow-xl text-sm">
            {t.kind === 'success' ? <CheckCircle2 size={18} className="text-brand-500 shrink-0" /> : t.kind === 'error' ? <AlertTriangle size={18} className="text-red-400 shrink-0" /> : <Info size={18} className="text-sky-400 shrink-0" />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
      <Modal
        open={!!dlg}
        onClose={() => close(false)}
        title={dlg?.title}
        size="sm"
        footer={
          <>
            <button className="btn-secondary" onClick={() => close(false)}>
              Cancel
            </button>
            <button className={dlg?.danger ? 'btn-danger' : 'btn-primary'} onClick={() => close(true)} autoFocus>
              {dlg?.confirmText || 'Confirm'}
            </button>
          </>
        }
      >
        <div className="text-sm text-slate-600 leading-relaxed">{dlg?.message}</div>
      </Modal>
    </UiCtx.Provider>
  )
}

/* ---------- Layout bits ---------- */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="text-sm text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 no-print">{actions}</div>}
    </div>
  )
}

export function Field({ label, children, hint, className = '' }: { label: string; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-500 mt-1">{hint}</span>}
    </label>
  )
}

const TONES = {
  green: 'bg-brand-50 text-brand-800',
  blue: 'bg-sky-50 text-sky-700',
  amber: 'bg-amber-50 text-amber-700',
  red: 'bg-red-50 text-red-700',
  violet: 'bg-violet-50 text-violet-700',
  slate: 'bg-slate-100 text-slate-700',
} as const
export type Tone = keyof typeof TONES

export function StatCard({ label, value, sub, icon, tone = 'green' }: { label: string; value: ReactNode; sub?: ReactNode; icon?: ReactNode; tone?: Tone }) {
  return (
    <div className="card p-3.5 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide">{label}</div>
          <div className="mt-1.5 text-[17px] sm:text-xl 2xl:text-2xl leading-tight font-bold text-slate-900 tabular-nums break-words sm:whitespace-nowrap">{value}</div>
          {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
        </div>
        {icon && <div className={`hidden sm:grid shrink-0 size-10 rounded-xl place-items-center ${TONES[tone]}`}>{icon}</div>}
      </div>
    </div>
  )
}

export function Badge({ tone = 'slate', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`badge ${TONES[tone]}`}>{children}</span>
}

export function EmptyState({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center py-14 px-6">
      {icon && <div className="size-14 rounded-2xl bg-slate-100 text-slate-400 grid place-items-center mb-3">{icon}</div>}
      <div className="font-semibold text-slate-800">{title}</div>
      {text && <p className="text-sm text-slate-500 mt-1 max-w-sm">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1 overflow-x-auto max-w-full">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`px-3 h-8 rounded-lg text-sm font-semibold whitespace-nowrap transition cursor-pointer ${value === o.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
