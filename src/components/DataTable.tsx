import { useState, type ReactNode } from 'react'

/** Rows drawn at first, and added by each "Show more". Drawing many thousands at once freezes the page. */
const PAGE = 200

export interface Column<T> {
  key: string
  header: string
  cell: (row: T) => ReactNode
  align?: 'left' | 'right'
  /** How this column shows in the mobile card view. */
  mobile?: 'title' | 'subtitle' | 'value' | 'detail' | 'hide'
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  actions,
  footer,
  empty,
}: {
  columns: Column<T>[]
  rows: T[]
  rowKey: (r: T) => string | number
  onRowClick?: (r: T) => void
  actions?: (r: T) => ReactNode
  footer?: Record<string, ReactNode>
  empty?: ReactNode
}) {
  const [limit, setLimit] = useState(PAGE)
  if (!rows.length) return <>{empty}</>
  const shown = rows.length > limit ? rows.slice(0, limit) : rows
  const more = rows.length > shown.length && (
    <div className="px-4 py-3 flex flex-wrap items-center justify-center gap-3 text-sm text-slate-500 border-t border-slate-100">
      Showing {shown.length} of {rows.length}. Totals and exports include all of them.
      <button type="button" className="btn-secondary btn-sm" onClick={() => setLimit(limit + PAGE)}>
        Show more
      </button>
    </div>
  )
  const title = columns.find((c) => c.mobile === 'title')
  const subtitle = columns.filter((c) => c.mobile === 'subtitle')
  const value = columns.find((c) => c.mobile === 'value')
  const details = columns.filter((c) => c.mobile === 'detail')
  return (
    <>
      {/* Desktop / tablet table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-slate-200">
              {columns.map((c) => (
                <th key={c.key} className={`th ${c.align === 'right' ? 'text-right' : ''}`}>
                  {c.header}
                </th>
              ))}
              {actions && <th className="th w-0" />}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map((r) => (
              <tr key={rowKey(r)} className={`group hover:bg-slate-50/80 ${onRowClick ? 'cursor-pointer' : ''}`} onClick={() => onRowClick?.(r)}>
                {columns.map((c) => (
                  <td key={c.key} className={`td ${c.align === 'right' ? 'num' : ''}`}>
                    {c.cell(r)}
                  </td>
                ))}
                {actions && (
                  <td className="td py-1.5" onClick={(e) => e.stopPropagation()}>
                    <div className="flex justify-end gap-0.5">{actions(r)}</div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          {footer && (
            <tfoot>
              <tr className="border-t-2 border-slate-200 bg-slate-50 font-bold">
                {columns.map((c) => (
                  <td key={c.key} className={`td font-bold text-slate-900 ${c.align === 'right' ? 'num' : ''}`}>
                    {footer[c.key]}
                  </td>
                ))}
                {actions && <td />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {/* Mobile cards */}
      <div className="md:hidden divide-y divide-slate-100">
        {shown.map((r) => (
          <div key={rowKey(r)} className={`px-4 py-3.5 ${onRowClick ? 'active:bg-slate-50' : ''}`} onClick={() => onRowClick?.(r)}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                {title && <div className="font-semibold text-slate-900 truncate">{title.cell(r)}</div>}
                {subtitle.length > 0 && (
                  <div className="text-xs text-slate-500 mt-0.5 flex flex-wrap gap-x-2">
                    {subtitle.map((c) => (
                      <span key={c.key}>{c.cell(r)}</span>
                    ))}
                  </div>
                )}
              </div>
              {value && <div className="font-bold text-slate-900 tabular-nums text-right shrink-0">{value.cell(r)}</div>}
            </div>
            {details.length > 0 && (
              <div className="mt-2 grid grid-cols-3 gap-2">
                {details.map((c) => (
                  <div key={c.key} className="min-w-0">
                    <div className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">{c.header}</div>
                    <div className="text-sm text-slate-700 tabular-nums truncate">{c.cell(r)}</div>
                  </div>
                ))}
              </div>
            )}
            {actions && (
              <div className="mt-2 flex justify-end gap-1 -mr-2" onClick={(e) => e.stopPropagation()}>
                {actions(r)}
              </div>
            )}
          </div>
        ))}
        {footer && (
          <div className="px-4 py-3 bg-slate-50 grid grid-cols-2 gap-2 text-sm">
            {columns
              .filter((c) => footer[c.key] !== undefined && footer[c.key] !== '' && c.mobile !== 'title')
              .map((c) => (
                <div key={c.key}>
                  <div className="text-[10px] uppercase tracking-wide text-slate-400 font-semibold">{c.header}</div>
                  <div className="font-bold text-slate-900 tabular-nums">{footer[c.key]}</div>
                </div>
              ))}
          </div>
        )}
      </div>
      {more}
    </>
  )
}
