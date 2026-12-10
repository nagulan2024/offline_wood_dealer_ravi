import { useState } from 'react'
import { Calendar, Search, X } from 'lucide-react'
import { PRESET_LABELS, rangeFor, type DateRange, type RangePreset } from '../lib/format'

const PRESETS: RangePreset[] = ['today', 'yesterday', 'week', 'month', 'lastMonth', 'year', 'fy', 'all', 'custom']

export function useDateRange(initial: RangePreset = 'month') {
  return useState<DateRange>(() => rangeFor(initial))
}

export function DateRangePicker({ value, onChange, presets = PRESETS }: { value: DateRange; onChange: (r: DateRange) => void; presets?: RangePreset[] }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative">
        <Calendar size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
        <select
          className="input h-10 pl-9 pr-8 w-auto text-sm font-medium"
          value={value.preset}
          onChange={(e) => onChange(rangeFor(e.target.value as RangePreset, value))}
          aria-label="Date range"
        >
          {presets.map((p) => (
            <option key={p} value={p}>
              {PRESET_LABELS[p]}
            </option>
          ))}
        </select>
      </div>
      {value.preset === 'custom' && (
        <div className="flex items-center gap-2">
          <input type="date" className="input h-10 w-auto text-sm" value={value.from} max={value.to} onChange={(e) => onChange({ ...value, from: e.target.value })} aria-label="From date" />
          <span className="text-slate-400 text-sm">to</span>
          <input type="date" className="input h-10 w-auto text-sm" value={value.to} min={value.from} onChange={(e) => onChange({ ...value, to: e.target.value })} aria-label="To date" />
        </div>
      )}
    </div>
  )
}

export function SearchBox({ value, onChange, placeholder = 'Search…' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="relative flex-1 min-w-[180px]">
      <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
      <input className="input h-10 pl-9 pr-9 text-sm" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label="Search" />
      {value && (
        <button className="absolute right-2 top-1/2 -translate-y-1/2 icon-btn size-7" onClick={() => onChange('')} aria-label="Clear search">
          <X size={14} />
        </button>
      )}
    </div>
  )
}

export function Toolbar({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center gap-2 p-3 sm:p-4 border-b border-slate-100 no-print">{children}</div>
}
