import { useMemo, useState } from 'react'
import { CalendarDays, CalendarRange, TrendingUp, Wallet } from 'lucide-react'
import { groupByPeriod, sum, totalsFor, useAllData, type PeriodRow } from '../lib/data'
import { fmtDate, fmtMonth, isoDate, money, rangeFor, rangeLabel, round3, shortMonth, today } from '../lib/format'
import { EmptyState, PageHeader, Segmented, StatCard } from '../components/ui'
import { DataTable, type Column } from '../components/DataTable'
import { DateRangePicker, Toolbar } from '../components/Filters'
import { ExportMenu } from '../components/ExportMenu'
import { SectionCard } from '../components/Layout'
import { BarChart } from '../components/BarChart'

export function IncomePage() {
  const data = useAllData()
  const [period, setPeriod] = useState<'day' | 'month'>('day')
  const [range, setRange] = useState(() => rangeFor('month'))
  const switchPeriod = (p: 'day' | 'month') => {
    setPeriod(p)
    setRange(rangeFor(p === 'day' ? 'month' : 'fy'))
  }
  const rows = useMemo(() => (data ? groupByPeriod(data, range, period).filter((r) => r.salesCount > 0) : []), [data, range, period])
  const todayT = data ? totalsFor(data, rangeFor('today')) : null
  const monthT = data ? totalsFor(data, rangeFor('month')) : null
  const tot = { sales: sum(rows, (r) => r.sales), received: sum(rows, (r) => r.received), qty: round3(rows.reduce((a, r) => a + r.salesQty, 0)), count: sum(rows, (r) => r.salesCount) }

  const chart = useMemo(() => {
    if (!data) return []
    if (period === 'day') {
      const out = []
      for (let i = 13; i >= 0; i--) {
        const d = new Date()
        d.setDate(d.getDate() - i)
        const k = isoDate(d)
        const t = totalsFor(data, { from: k, to: k })
        out.push({ label: k.slice(8), sales: t.sales, received: t.salesReceived })
      }
      return out
    }
    const out = []
    const now = new Date()
    for (let i = 11; i >= 0; i--) {
      const s = new Date(now.getFullYear(), now.getMonth() - i, 1)
      const e = new Date(now.getFullYear(), now.getMonth() - i + 1, 0)
      const t = totalsFor(data, { from: isoDate(s), to: isoDate(e) })
      out.push({ label: shortMonth(isoDate(s)), sales: t.sales, received: t.salesReceived })
    }
    return out
  }, [data, period])

  const label = (r: PeriodRow) => (period === 'day' ? fmtDate(r.key) : fmtMonth(r.key))
  const columns: Column<PeriodRow>[] = [
    { key: 'key', header: period === 'day' ? 'Date' : 'Month', cell: (r) => <span className="font-semibold text-slate-900">{label(r)}</span>, mobile: 'title' },
    { key: 'count', header: 'Sales', cell: (r) => r.salesCount, align: 'right', mobile: 'subtitle' },
    { key: 'qty', header: 'Quantity (t)', cell: (r) => r.salesQty.toLocaleString('en-IN', { maximumFractionDigits: 3 }), align: 'right', mobile: 'detail' },
    { key: 'sales', header: 'Sales income', cell: (r) => <span className="font-semibold">{money(r.sales)}</span>, align: 'right', mobile: 'value' },
    { key: 'received', header: 'Received', cell: (r) => <span className="text-brand-700">{money(r.received)}</span>, align: 'right', mobile: 'detail' },
    { key: 'pending', header: 'Pending', cell: (r) => <span className={r.sales - r.received > 0.004 ? 'text-red-600' : 'text-slate-400'}>{money(r.sales - r.received)}</span>, align: 'right', mobile: 'detail' },
  ]

  return (
    <>
      <PageHeader
        title="Income"
        subtitle="Sales income is pulled automatically from your sales entries"
        actions={
          <ExportMenu
            spec={() => ({
              title: period === 'day' ? 'Daily income' : 'Monthly income',
              subtitle: rangeLabel(range),
              filename: `income-${period}-${range.from || 'all'}`,
              rows,
              columns: [
                { header: period === 'day' ? 'Date' : 'Month', value: (r) => label(r) },
                { header: 'Sales', value: (r) => r.salesCount, type: 'number' },
                { header: 'Quantity (t)', value: (r) => r.salesQty, type: 'number' },
                { header: 'Sales income', value: (r) => r.sales, type: 'money' },
                { header: 'Received', value: (r) => r.received, type: 'money' },
                { header: 'Pending', value: (r) => r.sales - r.received, type: 'money' },
              ],
              totals: { [period === 'day' ? 'Date' : 'Month']: 'Total', Sales: tot.count, 'Quantity (t)': tot.qty, 'Sales income': tot.sales, Received: tot.received, Pending: tot.sales - tot.received },
            })}
          />
        }
      />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <StatCard label="Today's income" value={money(todayT?.sales || 0)} sub={`Received ${money(todayT?.salesReceived || 0)}`} icon={<CalendarDays size={20} />} />
        <StatCard label="This month" value={money(monthT?.sales || 0)} sub={`Received ${money(monthT?.salesReceived || 0)}`} icon={<CalendarRange size={20} />} tone="blue" />
        <StatCard label="Selected period" value={money(tot.sales)} sub={rangeLabel(range)} icon={<TrendingUp size={20} />} tone="violet" />
        <StatCard label="Pending to collect" value={money(tot.sales - tot.received)} sub="In selected period" icon={<Wallet size={20} />} tone="red" />
      </div>
      <SectionCard title={period === 'day' ? 'Last 14 days' : 'Last 12 months'} className="mb-5" action={<Segmented value={period} onChange={switchPeriod} options={[{ value: 'day', label: 'Daily' }, { value: 'month', label: 'Monthly' }]} />}>
        <div className="p-4 sm:p-5">
          <BarChart
            data={chart}
            series={[
              { key: 'sales', label: 'Sales income', color: '#15803d' },
              { key: 'received', label: 'Received', color: '#fbbf24' },
            ]}
          />
        </div>
      </SectionCard>
      <SectionCard>
        <Toolbar>
          <DateRangePicker value={range} onChange={setRange} />
          <span className="text-xs text-slate-500 ml-auto">Today is {fmtDate(today())}</span>
        </Toolbar>
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.key}
          footer={rows.length ? { key: 'Total', count: tot.count, qty: tot.qty.toLocaleString('en-IN', { maximumFractionDigits: 3 }), sales: money(tot.sales), received: money(tot.received), pending: money(tot.sales - tot.received) } : undefined}
          empty={<EmptyState icon={<TrendingUp size={26} />} title="No sales in this period" text="Income appears here as soon as you add sales." />}
        />
      </SectionCard>
    </>
  )
}
