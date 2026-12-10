import { useState } from 'react'
import { moneyShort, money } from '../lib/format'

export interface Series {
  key: string
  label: string
  color: string
}

/** Lightweight grouped bar chart in SVG (no chart library, works offline). */
export function BarChart({ data, series, height = 240 }: { data: ({ label: string } & Record<string, number | string>)[]; series: Series[]; height?: number }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(1, ...data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0)))
  const nice = niceMax(max)
  const W = 640
  const H = height
  const padL = 52
  const padB = 26
  const padT = 10
  const plotW = W - padL - 8
  const plotH = H - padB - padT
  const groupW = plotW / Math.max(1, data.length)
  const barW = Math.min(18, (groupW * 0.7) / series.length)
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * nice)
  return (
    <div className="relative">
      <div className="flex flex-wrap gap-4 mb-3">
        {series.map((s) => (
          <div key={s.key} className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
            <span className="size-2.5 rounded-sm" style={{ background: s.color }} /> {s.label}
          </div>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Chart">
        {ticks.map((t) => {
          const y = padT + plotH - (t / nice) * plotH
          return (
            <g key={t}>
              <line x1={padL} x2={W - 8} y1={y} y2={y} stroke="#e2e8f0" strokeDasharray={t ? '3 4' : undefined} />
              <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#94a3b8">
                {moneyShort(t)}
              </text>
            </g>
          )
        })}
        {data.map((d, i) => {
          const gx = padL + i * groupW + (groupW - barW * series.length - (series.length - 1) * 3) / 2
          return (
            <g key={i} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={() => setHover(i)}>
              <rect x={padL + i * groupW} y={padT} width={groupW} height={plotH} fill={hover === i ? '#f1f5f9' : 'transparent'} />
              {series.map((s, j) => {
                const v = Number(d[s.key]) || 0
                const h = (v / nice) * plotH
                return <rect key={s.key} x={gx + j * (barW + 3)} y={padT + plotH - h} width={barW} height={Math.max(0, h)} rx={3} fill={s.color} />
              })}
              <text x={padL + i * groupW + groupW / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="#64748b">
                {d.label}
              </text>
            </g>
          )
        })}
      </svg>
      {hover !== null && data[hover] && (
        <div className="absolute top-8 right-2 card px-3 py-2 text-xs shadow-lg pointer-events-none">
          <div className="font-semibold text-slate-800 mb-1">{data[hover].label}</div>
          {series.map((s) => (
            <div key={s.key} className="flex items-center gap-2">
              <span className="size-2 rounded-sm" style={{ background: s.color }} />
              <span className="text-slate-500">{s.label}</span>
              <span className="ml-auto font-semibold tabular-nums pl-3">{money(Number(data[hover][s.key]) || 0)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function niceMax(v: number) {
  const p = Math.pow(10, Math.floor(Math.log10(v)))
  const n = v / p
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p
}
