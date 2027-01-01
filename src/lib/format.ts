import type { Unit } from './db'

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 })
const inr0 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const num = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 })

export const money = (n: number) => inr.format(round2(n || 0))
export const moneyShort = (n: number) => {
  const a = Math.abs(n)
  if (a >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`
  if (a >= 1e5) return `₹${(n / 1e5).toFixed(2)} L`
  return inr0.format(n || 0)
}
/** Plain number with Indian grouping, for PDF/Excel where the ₹ glyph may not render. */
export const amount = (n: number) => new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(round2(n || 0))
export const qty = (n: number, unit?: Unit) => `${num.format(n || 0)}${unit ? ' ' + unit : ''}`
// toPrecision(15) drops binary noise first (0.5 x 20.15 = 10.075 becomes 10.08, not 10.07); "+ 0" turns -0 into 0.
// Keep in step with server/round.js.
const round = (n: number, f: number) => Math.round(Number((n * f).toPrecision(15))) / f + 0
export const round2 = (n: number) => round(n, 100)
/** For weights in tons: 3 decimals is 1 kg. */
export const round3 = (n: number) => round(n, 1000)
export const toTons = (q: number, unit: Unit) => (unit === 'kg' ? q / 1000 : q)

const pad = (n: number) => String(n).padStart(2, '0')
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const today = () => isoDate(new Date())
export const monthKey = (iso: string) => iso.slice(0, 7)

export function fmtDate(iso: string) {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export function fmtMonth(key: string) {
  const [y, m] = key.split('-')
  return `${MONTHS[Number(m) - 1]} ${y}`
}
export const shortMonth = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1]

export type RangePreset = 'today' | 'yesterday' | 'week' | 'month' | 'lastMonth' | 'year' | 'fy' | 'all' | 'custom'
export interface DateRange {
  preset: RangePreset
  from: string
  to: string
}

export function rangeFor(preset: RangePreset, custom?: { from: string; to: string }): DateRange {
  const now = new Date()
  const t = isoDate(now)
  switch (preset) {
    case 'today':
      return { preset, from: t, to: t }
    case 'yesterday': {
      const y = new Date(now)
      y.setDate(y.getDate() - 1)
      return { preset, from: isoDate(y), to: isoDate(y) }
    }
    case 'week': {
      const s = new Date(now)
      s.setDate(s.getDate() - ((s.getDay() + 6) % 7))
      return { preset, from: isoDate(s), to: t }
    }
    case 'month':
      return { preset, from: isoDate(new Date(now.getFullYear(), now.getMonth(), 1)), to: t }
    case 'lastMonth':
      return {
        preset,
        from: isoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
        to: isoDate(new Date(now.getFullYear(), now.getMonth(), 0)),
      }
    case 'year':
      return { preset, from: `${now.getFullYear()}-01-01`, to: t }
    case 'fy': {
      const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1
      return { preset, from: `${y}-04-01`, to: t }
    }
    case 'custom':
      return { preset, from: custom?.from || t, to: custom?.to || t }
    default:
      return { preset: 'all', from: '', to: '' }
  }
}

export const inRange = (iso: string, r: { from: string; to: string }) =>
  (!r.from || iso >= r.from) && (!r.to || iso <= r.to)

export const PRESET_LABELS: Record<RangePreset, string> = {
  today: 'Today',
  yesterday: 'Yesterday',
  week: 'This week',
  month: 'This month',
  lastMonth: 'Last month',
  year: 'This year',
  fy: 'Financial year',
  all: 'All time',
  custom: 'Custom',
}

export function rangeLabel(r: DateRange) {
  if (r.preset === 'all' || (!r.from && !r.to)) return 'All time'
  if (r.from === r.to) return fmtDate(r.from)
  if (!r.from) return `Up to ${fmtDate(r.to)}`
  if (!r.to) return `From ${fmtDate(r.from)}`
  return `${fmtDate(r.from)} to ${fmtDate(r.to)}`
}

export const MODE_LABELS = { cash: 'Cash', bank: 'Bank', upi: 'UPI', cheque: 'Cheque' } as const
export const CATEGORY_LABELS = { lorry: 'Lorry charges', labour: 'Labour charges', other: 'Other expense' } as const
export const CAPITAL_LABELS = { opening: 'Opening capital', add: 'Capital added', withdraw: 'Capital withdrawn' } as const
/** Weights in kg with Indian grouping, e.g. 15,000 kg. */
export const kg = (n: number) => `${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 }).format(n || 0)} kg`

/** Passwords are a 4-digit number (PIN). */
export const isPin = (s: string) => /^\d{4}$/.test(s)
export const PIN_MSG = 'Password must be a 4-digit number'
/** Keeps only digits, at most 4: for typing a PIN. */
export const pinDigits = (v: string) => v.replace(/\D/g, '').slice(0, 4)

/** The dates money was actually paid on, oldest first. Empty when nothing is paid. */
export const paymentDates = (t: { paid: number; payments: { date: string; amount: number }[] }) =>
  t.paid > 0 ? [...new Set(t.payments.filter((p) => p.amount > 0).map((p) => p.date))].sort() : []

export const isOverdue = (t: { dueDate?: string; balance: number }) => !!t.dueDate && t.balance > 0.004 && t.dueDate < today()
