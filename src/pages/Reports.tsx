import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { BarChart3 } from 'lucide-react'
import { groupByPeriod, outstanding, sum, totalsFor, useAllData, matches, type PartyOutstanding, type PeriodRow } from '../lib/data'
import { amount, fmtDate, fmtMonth, money, rangeFor, rangeLabel } from '../lib/format'
import { useAuth } from '../lib/auth'
import { EmptyState, PageHeader, StatCard } from '../components/ui'
import { DataTable, type Column } from '../components/DataTable'
import { DateRangePicker, SearchBox, Toolbar } from '../components/Filters'
import { ExportMenu } from '../components/ExportMenu'
import { SectionCard } from '../components/Layout'
import type { ExportSpec } from '../lib/export'

type Tab = 'daily' | 'monthly' | 'customers' | 'suppliers' | 'pl'

export function ReportsPage() {
  const { isOwner } = useAuth()
  const [params, setParams] = useSearchParams()
  const tabs: { id: Tab; label: string }[] = [
    { id: 'daily', label: 'Daily accounts' },
    { id: 'monthly', label: 'Monthly accounts' },
    { id: 'customers', label: 'Customer outstanding' },
    { id: 'suppliers', label: 'Supplier outstanding' },
    ...(isOwner ? [{ id: 'pl' as Tab, label: 'Profit & loss' }] : []),
  ]
  const tab = (tabs.find((t) => t.id === params.get('tab'))?.id || 'daily') as Tab
  return (
    <>
      <PageHeader title="Reports" subtitle="Accounts, outstanding dues and profit. Export any report to PDF or Excel, or print it." />
      <div className="flex gap-1 overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 mb-5 no-print">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setParams({ tab: t.id }, { replace: true })}
            className={`px-4 h-10 rounded-xl text-sm font-semibold whitespace-nowrap transition cursor-pointer ${tab === t.id ? 'bg-brand-800 text-white shadow-sm' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'daily' && <AccountsReport period="day" />}
      {tab === 'monthly' && <AccountsReport period="month" />}
      {tab === 'customers' && <OutstandingReport type="customer" />}
      {tab === 'suppliers' && <OutstandingReport type="supplier" />}
      {tab === 'pl' && isOwner && <ProfitLoss />}
    </>
  )
}

const rs = (n: number) => `Rs ${amount(n)}`

function AccountsReport({ period }: { period: 'day' | 'month' }) {
  const data = useAllData()
  const { isOwner } = useAuth()
  const [range, setRange] = useState(() => rangeFor(period === 'day' ? 'month' : 'fy'))
  const rows = useMemo(() => (data ? groupByPeriod(data, range, period) : []), [data, range, period])
  const t = data ? totalsFor(data, range) : null
  const label = (r: PeriodRow) => (period === 'day' ? fmtDate(r.key) : fmtMonth(r.key))
  const P = period === 'day' ? 'Date' : 'Month'
  const columns: Column<PeriodRow>[] = [
    { key: 'key', header: P, cell: (r) => <span className="font-semibold text-slate-900">{label(r)}</span>, mobile: 'title' },
    { key: 'sales', header: 'Sales', cell: (r) => money(r.sales), align: 'right', mobile: 'detail' },
    { key: 'received', header: 'Received', cell: (r) => money(r.received), align: 'right', mobile: 'hide' },
    { key: 'purchases', header: 'Purchases', cell: (r) => money(r.purchases), align: 'right', mobile: 'detail' },
    { key: 'paid', header: 'Paid', cell: (r) => money(r.purchasesPaid), align: 'right', mobile: 'hide' },
    { key: 'lorry', header: 'Lorry', cell: (r) => money(r.lorry), align: 'right', mobile: 'detail' },
    { key: 'labour', header: 'Labour', cell: (r) => money(r.labour), align: 'right', mobile: 'detail' },
    { key: 'other', header: 'Other', cell: (r) => money(r.other), align: 'right', mobile: 'detail' },
    ...(isOwner ? [{ key: 'profit', header: 'Profit', cell: (r: PeriodRow) => <span className={`font-semibold ${r.profit < 0 ? 'text-red-600' : 'text-brand-700'}`}>{money(r.profit)}</span>, align: 'right' as const, mobile: 'value' as const }] : []),
  ]
  const spec = (): ExportSpec<PeriodRow> => ({
    title: period === 'day' ? 'Daily accounts' : 'Monthly accounts',
    subtitle: rangeLabel(range),
    filename: `${period === 'day' ? 'daily' : 'monthly'}-accounts-${range.from || 'all'}`,
    rows,
    landscape: true,
    columns: [
      { header: P, value: (r) => label(r) },
      { header: 'Sales', value: (r) => r.sales, type: 'money' },
      { header: 'Received', value: (r) => r.received, type: 'money' },
      { header: 'Purchases', value: (r) => r.purchases, type: 'money' },
      { header: 'Paid', value: (r) => r.purchasesPaid, type: 'money' },
      { header: 'Lorry', value: (r) => r.lorry, type: 'money' },
      { header: 'Labour', value: (r) => r.labour, type: 'money' },
      { header: 'Other', value: (r) => r.other, type: 'money' },
      ...(isOwner ? [{ header: 'Profit', value: (r: PeriodRow) => r.profit, type: 'money' as const }] : []),
    ],
    totals: t ? { [P]: 'Total', Sales: t.sales, Received: t.salesReceived, Purchases: t.purchases, Paid: t.purchasesPaid, Lorry: t.lorry, Labour: t.labour, Other: t.other, ...(isOwner ? { Profit: t.profit } : {}) } : undefined,
  })
  return (
    <>
      {t && (
        <div className={`grid grid-cols-2 ${isOwner ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-3 sm:gap-4 mb-5`}>
          <StatCard label="Sales" value={money(t.sales)} sub={`Received ${money(t.salesReceived)}`} />
          <StatCard label="Purchases" value={money(t.purchases)} sub={`Paid ${money(t.purchasesPaid)}`} tone="blue" />
          <StatCard label="Expenses" value={money(t.expenses)} tone="amber" />
          {isOwner && <StatCard label="Profit" value={<span className={t.profit < 0 ? 'text-red-600' : ''}>{money(t.profit)}</span>} tone="violet" />}
        </div>
      )}
      <SectionCard>
        <Toolbar>
          <DateRangePicker value={range} onChange={setRange} />
          <div className="ml-auto">
            <ExportMenu spec={spec} />
          </div>
        </Toolbar>
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.key}
          footer={
            rows.length && t
              ? { key: 'Total', sales: money(t.sales), received: money(t.salesReceived), purchases: money(t.purchases), paid: money(t.purchasesPaid), lorry: money(t.lorry), labour: money(t.labour), other: money(t.other), profit: money(t.profit) }
              : undefined
          }
          empty={<EmptyState icon={<BarChart3 size={26} />} title="No activity in this period" text="Pick a different date range." />}
        />
      </SectionCard>
    </>
  )
}

function OutstandingReport({ type }: { type: 'customer' | 'supplier' }) {
  const data = useAllData()
  const [q, setQ] = useState('')
  const [showAll, setShowAll] = useState(false)
  const rows = useMemo(
    () => (data ? outstanding(data, type).filter((r) => (showAll || Math.abs(r.balance) > 0.004) && matches(q, r.party.name, r.party.phone)).sort((a, b) => b.balance - a.balance) : []),
    [data, type, q, showAll],
  )
  const total = sum(rows, (r) => r.balance)
  const isC = type === 'customer'
  const columns: Column<PartyOutstanding>[] = [
    { key: 'name', header: isC ? 'Customer' : 'Supplier', cell: (r) => <span className="font-semibold text-slate-900">{r.party.name}</span>, mobile: 'title' },
    { key: 'phone', header: 'Phone', cell: (r) => r.party.phone || '—', mobile: 'subtitle' },
    { key: 'last', header: isC ? 'Last sale' : 'Last purchase', cell: (r) => (r.lastDate ? fmtDate(r.lastDate) : '—'), mobile: 'subtitle' },
    { key: 'opening', header: 'Opening', cell: (r) => money(r.opening), align: 'right', mobile: 'hide' },
    { key: 'billed', header: isC ? 'Total sold' : 'Total purchased', cell: (r) => money(r.billed), align: 'right', mobile: 'detail' },
    { key: 'paid', header: isC ? 'Received' : 'Paid', cell: (r) => money(r.paid), align: 'right', mobile: 'detail' },
    { key: 'balance', header: isC ? 'Owes you' : 'You owe', cell: (r) => <span className={`font-bold ${r.balance > 0 ? 'text-red-600' : 'text-slate-500'}`}>{money(r.balance)}</span>, align: 'right', mobile: 'value' },
  ]
  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 mb-5">
        <StatCard label={isC ? 'Total customers owe you' : 'Total you owe suppliers'} value={money(total)} tone={isC ? 'red' : 'amber'} />
        <StatCard label={isC ? 'Customers with dues' : 'Suppliers to pay'} value={rows.filter((r) => r.balance > 0.004).length} tone="slate" />
      </div>
      <SectionCard>
        <Toolbar>
          <SearchBox value={q} onChange={setQ} placeholder="Search name or phone" />
          <label className="flex items-center gap-2 text-sm text-slate-600 select-none">
            <input type="checkbox" className="size-4 accent-brand-800" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show settled too
          </label>
          <div className="ml-auto">
            <ExportMenu
              spec={() => ({
                title: isC ? 'Customer outstanding' : 'Supplier outstanding',
                subtitle: `As on ${fmtDate(new Date().toISOString().slice(0, 10))}`,
                filename: `${type}-outstanding`,
                rows,
                columns: [
                  { header: isC ? 'Customer' : 'Supplier', value: (r) => r.party.name },
                  { header: 'Phone', value: (r) => r.party.phone || '' },
                  { header: 'Last entry', value: (r) => r.lastDate || '', type: 'date' },
                  { header: 'Opening', value: (r) => r.opening, type: 'money' },
                  { header: 'Billed', value: (r) => r.billed, type: 'money' },
                  { header: isC ? 'Received' : 'Paid', value: (r) => r.paid, type: 'money' },
                  { header: 'Balance', value: (r) => r.balance, type: 'money' },
                ],
                totals: { [isC ? 'Customer' : 'Supplier']: 'Total', Balance: total },
              })}
            />
          </div>
        </Toolbar>
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.party.id!}
          footer={rows.length ? { name: 'Total', balance: money(total) } : undefined}
          empty={<EmptyState icon={<BarChart3 size={26} />} title={isC ? 'No customer dues' : 'Nothing to pay suppliers'} text="Everything is settled." />}
        />
      </SectionCard>
    </>
  )
}

function ProfitLoss() {
  const data = useAllData()
  const [range, setRange] = useState(() => rangeFor('month'))
  const t = data ? totalsFor(data, range) : null
  const months = useMemo(() => (data ? groupByPeriod(data, range, 'month') : []), [data, range])
  if (!t) return null
  const gross = t.sales - t.purchases
  const lines: [string, number, 'plus' | 'minus' | 'sub' | 'total'][] = [
    ['Sales income', t.sales, 'plus'],
    ['Less: Purchases', t.purchases, 'minus'],
    ['Gross profit', gross, 'sub'],
    ['Less: Lorry charges', t.lorry, 'minus'],
    ['Less: Labour charges', t.labour, 'minus'],
    ['Less: Other expenses', t.other, 'minus'],
    [t.profit >= 0 ? 'Net profit' : 'Net loss', t.profit, 'total'],
  ]
  const spec = (): ExportSpec<[string, number, string]> => ({
    title: 'Profit and loss statement',
    subtitle: rangeLabel(range),
    filename: `profit-loss-${range.from || 'all'}`,
    rows: [
      ...lines.map(([k, v]): [string, number, string] => [k, v, '']),
      ...months.map((m): [string, number, string] => [`${fmtMonth(m.key)} net profit`, m.profit, '']),
    ],
    columns: [
      { header: 'Particulars', value: (r) => r[0] },
      { header: 'Amount', value: (r) => r[1], type: 'money' },
    ],
    summary: [
      ['Sales', rs(t.sales)],
      ['Net profit', rs(t.profit)],
      ['Margin', t.sales ? `${((t.profit / t.sales) * 100).toFixed(1)}%` : '-'],
    ],
  })
  return (
    <div className="grid lg:grid-cols-5 gap-5">
      <SectionCard className="lg:col-span-3">
        <Toolbar>
          <DateRangePicker value={range} onChange={setRange} />
          <div className="ml-auto">
            <ExportMenu spec={spec} />
          </div>
        </Toolbar>
        <div className="p-4 sm:p-6">
          <div className="text-xs text-slate-500 mb-3">Profit = Sales − Purchases − Lorry − Labour − Other · {rangeLabel(range)}</div>
          <dl className="divide-y divide-slate-100">
            {lines.map(([k, v, kind]) => (
              <div key={k} className={`flex items-center justify-between py-3 ${kind === 'sub' ? 'bg-slate-50 -mx-3 px-3 rounded-lg' : ''} ${kind === 'total' ? 'border-t-2 border-slate-300 mt-1 pt-4' : ''}`}>
                <dt className={`${kind === 'minus' ? 'text-slate-600 pl-4' : 'font-semibold text-slate-900'} ${kind === 'total' ? 'text-lg' : ''}`}>{k}</dt>
                <dd className={`tabular-nums ${kind === 'total' ? `text-xl font-bold ${v < 0 ? 'text-red-600' : 'text-brand-700'}` : kind === 'sub' ? `font-bold ${v < 0 ? 'text-red-600' : ''}` : kind === 'minus' ? 'text-slate-700' : 'font-semibold'}`}>
                  {kind === 'minus' ? (v ? `− ${money(v)}` : money(0)) : money(v)}
                </dd>
              </div>
            ))}
          </dl>
          {t.sales > 0 && <div className="mt-4 text-sm text-slate-500">Net margin: <b className="text-slate-800">{((t.profit / t.sales) * 100).toFixed(1)}%</b></div>}
        </div>
      </SectionCard>
      <SectionCard title="Month by month" className="lg:col-span-2">
        {months.length ? (
          <ul className="divide-y divide-slate-100">
            {months.map((m) => (
              <li key={m.key} className="px-4 sm:px-5 py-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">{fmtMonth(m.key)}</span>
                  <span className={`font-bold tabular-nums ${m.profit < 0 ? 'text-red-600' : 'text-brand-700'}`}>{money(m.profit)}</span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Sales {money(m.sales)} · Purchases {money(m.purchases)} · Exp {money(m.lorry + m.labour + m.other)}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="p-8 text-sm text-center text-slate-500">No activity in this period.</p>
        )}
      </SectionCard>
    </div>
  )
}
