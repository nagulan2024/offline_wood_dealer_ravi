import { Minus, Plus, Trash2 } from 'lucide-react'
import type { BillCharge } from '../lib/db'
import { round2 } from '../lib/format'

/** A charge line while it is being typed: the amount stays text until it is saved. */
export interface ChargeLine {
  label: string
  amount: string
  sign: 1 | -1
}

export const toLines = (c: BillCharge[] = []): ChargeLine[] => c.map((x) => ({ label: x.label, amount: x.amount ? String(x.amount) : '', sign: x.sign === -1 ? -1 : 1 }))

/** Lines with an amount, ready to send. */
export const toCharges = (lines: ChargeLine[]): BillCharge[] =>
  lines.map((l) => ({ label: l.label.trim(), amount: round2(Number(l.amount) || 0), sign: l.sign })).filter((c) => c.amount > 0)

/** Additions minus deductions. */
export const chargesNet = (c: BillCharge[] = []) => round2(c.reduce((a, x) => a + x.sign * x.amount, 0))

/** First problem with the lines, or ''. */
export const chargesError = (lines: ChargeLine[]) => {
  for (const l of lines) {
    const amt = Number(l.amount)
    if (l.amount !== '' && (Number.isNaN(amt) || amt < 0)) return 'A charge amount cannot be negative'
    if (amt > 0 && !l.label.trim()) return 'Give each charge a name, like Driver charges'
  }
  return ''
}

/** Add (+) or Deduct (−) toggle for one line. */
function SignToggle({ sign, onChange }: { sign: 1 | -1; onChange: (s: 1 | -1) => void }) {
  return (
    <div className="flex shrink-0 rounded-xl border border-slate-200 bg-white p-0.5" role="group" aria-label="Add or deduct">
      <button
        type="button"
        onClick={() => onChange(1)}
        aria-pressed={sign === 1}
        className={`flex items-center gap-1 rounded-lg px-2.5 h-9 text-xs font-semibold ${sign === 1 ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
      >
        <Plus size={13} /> Add
      </button>
      <button
        type="button"
        onClick={() => onChange(-1)}
        aria-pressed={sign === -1}
        className={`flex items-center gap-1 rounded-lg px-2.5 h-9 text-xs font-semibold ${sign === -1 ? 'bg-red-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
      >
        <Minus size={13} /> Deduct
      </button>
    </div>
  )
}

/** Editable list of charge lines. */
export function ChargesEditor({ lines, onChange, suggestions = [], idPrefix }: { lines: ChargeLine[]; onChange: (l: ChargeLine[]) => void; suggestions?: string[]; idPrefix: string }) {
  const put = (i: number, patch: Partial<ChargeLine>) => onChange(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)))
  const listId = `${idPrefix}-charge-names`
  return (
    <div className="space-y-2">
      <datalist id={listId}>
        {[...new Set(['Driver charges', 'Loading charges', 'Unloading charges', 'Commission', 'Weighbridge fee', 'Toll', 'Discount', 'Advance', ...suggestions])].map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
      {lines.map((l, i) => (
        <div key={i} className="flex flex-wrap sm:flex-nowrap items-center gap-2">
          <input className="input bg-white flex-1 min-w-40" list={listId} value={l.label} onChange={(e) => put(i, { label: e.target.value })} placeholder="e.g. Driver charges" aria-label="Charge name" maxLength={60} />
          <SignToggle sign={l.sign} onChange={(sign) => put(i, { sign })} />
          <div className="relative w-32 sm:w-36">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">₹</span>
            <input type="number" inputMode="decimal" step="0.01" min="0" className="input bg-white pl-7 tabular-nums" value={l.amount} onChange={(e) => put(i, { amount: e.target.value })} placeholder="0" aria-label="Charge amount" />
          </div>
          <button type="button" className="icon-btn hover:text-red-600 hover:bg-red-50" onClick={() => onChange(lines.filter((_, j) => j !== i))} title="Remove this charge" aria-label="Remove this charge">
            <Trash2 size={16} />
          </button>
        </div>
      ))}
      <button type="button" className="btn-secondary btn-sm" onClick={() => onChange([...lines, { label: '', amount: '', sign: lines[lines.length - 1]?.sign ?? 1 }])}>
        <Plus size={14} /> Add a charge
      </button>
    </div>
  )
}
