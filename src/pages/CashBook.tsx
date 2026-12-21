import { useMemo, useState } from 'react'
import { ArrowDownLeft, ArrowUpRight, Landmark, Wallet } from 'lucide-react'
import type { PayMode } from '../lib/db'
import { CASH_KIND_LABELS, cashBook, cashSummary, matches, sum, type AllData, type CashKind, type CashRow } from '../lib/data'
import { fmtDate, inRange, MODE_LABELS, money, rangeLabel } from '../lib/format'
import { Badge, EmptyState, Segmented, StatCard, type Tone } from '../components/ui'
import { DataTable, type Column } from '../components/DataTable'
import { DateRangePicker, SearchBox, Toolbar, useDateRange } from '../components/Filters'
import { ExportMenu } from '../components/ExportMenu'
import { SectionCard } from '../components/Layout'
import { PayBadge } from '../components/Bank'
import { payLabel } from '../lib/banks'
import { BankAccountsSection } from './BankAccounts'

const KIND_TONE: Record<CashKind, Tone> = { receipt: 'green', supplier: 'blue', lorry: 'amber', labour: 'amber', other: 'slate' }
const rs = (n: number) => money(n).replace('₹', 'Rs ')

type Filter = 'all' | 'in' | 'out'

/** The business cash book: money received from customers and paid out for the business, by cash and bank account. Owner only. */
export function BusinessCashBook({ data }: { data: AllData }) {
  const [range, setRange] = useDateRange('month')
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')

  const all = useMemo(() => cashBook(data), [data])
  const total = useMemo(() => cashSummary(all), [all])

  const before = range.from ? all.filter((r) => r.date < range.from) : []
  const broughtForward = before.length ? before[before.length - 1].balance : 0
  const inPeriod = all.filter((r) => inRange(r.date, range))
  const rows = inPeriod.filter((r) => matches(q, r.title, r.detail, CASH_KIND_LABELS[r.kind]) && (filter === 'all' || (filter === 'in' ? r.amount > 0 : r.amount < 0))).reverse()
  const moneyIn = sum(rows.filter((r) => r.amount > 0), (r) => r.amount)
  const moneyOut = sum(rows.filter((r) => r.amount < 0), (r) => -r.amount)
  const closing = inPeriod.length ? inPeriod[inPeriod.length - 1].balance : broughtForward

  const columns: Column<CashRow>[] = [
    { key: 'date', header: 'Date', cell: (r) => fmtDate(r.date), mobile: 'subtitle' },
    { key: 'kind', header: 'Type', cell: (r) => <Badge tone={KIND_TONE[r.kind]}>{CASH_KIND_LABELS[r.kind]}</Badge>, mobile: 'subtitle' },
    {
      key: 'title',
      header: 'Details',
      cell: (r) => (
        <div className="min-w-0">
          <div className="font-semibold text-slate-900">{r.title}</div>
          {r.detail && <div className="text-xs text-slate-500 truncate max-w-[280px]">{r.detail}</div>}
        </div>
      ),
      mobile: 'title',
    },
    { key: 'mode', header: 'Cash / bank', cell: (r) => <PayBadge mode={r.mode} accountId={r.bankAccountId} />, mobile: 'detail' },
    { key: 'in', header: 'Money in', cell: (r) => (r.amount > 0 ? <span className="text-brand-700 font-semibold">{money(r.amount)}</span> : ''), align: 'right', mobile: 'hide' },
    { key: 'out', header: 'Money out', cell: (r) => (r.amount < 0 ? <span className="text-red-600 font-semibold">{money(-r.amount)}</span> : ''), align: 'right', mobile: 'hide' },
    {
      key: 'amount',
      header: 'Amount',
      cell: (r) => (
        <span className={`font-semibold ${r.amount < 0 ? 'text-red-600' : 'text-brand-700'}`}>
          {r.amount < 0 ? '−' : '+'}
          {money(Math.abs(r.amount))}
        </span>
      ),
      align: 'right',
      mobile: 'value',
    },
    { key: 'balance', header: 'Balance', cell: (r) => <span className={`font-semibold ${r.balance < 0 ? 'text-red-600' : 'text-slate-900'}`}>{money(r.balance)}</span>, align: 'right', mobile: 'detail' },
  ]
  const empty = <EmptyState icon={<Wallet size={26} />} title="No money movements for this filter" text="Customer receipts, supplier payments, lorry and labour charges show here." />

  return (
    <>
      <div className="grid lg:grid-cols-3 gap-4 sm:gap-5 mb-5">
        <div className="card p-5 sm:p-6 bg-gradient-to-br from-sky-900 to-slate-900 text-white">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-sky-200/80">
            <Wallet size={14} /> Business cash in hand
          </div>
          <div className={`mt-2 text-3xl sm:text-4xl font-bold tabular-nums ${total.balance < 0 ? 'text-red-300' : ''}`}>{money(total.balance)}</div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
            {(Object.keys(MODE_LABELS) as PayMode[]).map((m) => (
              <div key={m} className="rounded-xl bg-white/8 px-2.5 py-2 min-w-0">
                <div className="text-sky-200/80">{MODE_LABELS[m]}</div>
                <div className={`font-semibold tabular-nums whitespace-nowrap text-[11px] sm:text-xs ${total.byMode[m] < 0 ? 'text-red-300' : ''}`}>{money(total.byMode[m])}</div>
              </div>
            ))}
          </div>
          <div className="mt-3 text-xs text-sky-200/70">Business money only. Capital and personal entries are in Cash &amp; Capital.</div>
        </div>
        <SectionCard title="How it is worked out" className="lg:col-span-2">
          <dl className="p-4 sm:p-5 grid sm:grid-cols-2 gap-x-8 gap-y-2 text-sm">
            <Line label="Customer receipts" value={total.receipts} sign="+" />
            <Line label="Supplier payments" value={total.supplierPayments} sign="−" />
            <Line label="Lorry charges" value={total.lorry} sign="−" />
            <Line label="Labour charges" value={total.labour} sign="−" />
            {total.other > 0 && <Line label="Other expenses" value={total.other} sign="−" />}
            <div className="sm:col-span-2 border-t border-slate-200 mt-1 pt-2 flex justify-between font-bold">
              <dt>Business cash in hand</dt>
              <dd className={`tabular-nums ${total.balance < 0 ? 'text-red-600' : 'text-brand-700'}`}>{money(total.balance)}</dd>
            </div>
          </dl>
        </SectionCard>
      </div>

      <BankAccountsSection accounts={data.bankAccounts} rows={all} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <StatCard label="Opening balance" value={money(broughtForward)} sub={range.from ? `Before ${fmtDate(range.from)}` : 'Start of records'} icon={<Landmark size={20} />} tone="slate" />
        <StatCard label="Money in" value={money(moneyIn)} sub={rangeLabel(range)} icon={<ArrowDownLeft size={20} />} tone="green" />
        <StatCard label="Money out" value={money(moneyOut)} sub={rangeLabel(range)} icon={<ArrowUpRight size={20} />} tone="red" />
        <StatCard label="Closing balance" value={<span className={closing < 0 ? 'text-red-600' : ''}>{money(closing)}</span>} sub={range.to ? `On ${fmtDate(range.to)}` : 'Today'} icon={<Wallet size={20} />} tone="violet" />
      </div>

      <SectionCard
        title="Cash book"
        action={
          <ExportMenu
            spec={() => ({
              title: 'Business cash book',
              subtitle: rangeLabel(range),
              filename: `cash-book-${range.from || 'all'}`,
              rows: [...rows].reverse(),
              columns: [
                { header: 'Date', value: (r) => r.date, type: 'date' },
                { header: 'Type', value: (r) => CASH_KIND_LABELS[r.kind] },
                { header: 'Details', value: (r) => [r.title, r.detail].filter(Boolean).join(' - ') },
                { header: 'Cash / bank', value: (r) => payLabel(r.mode, r.bankAccountId, data.bankAccounts) },
                { header: 'Money in', value: (r) => (r.amount > 0 ? r.amount : ''), type: 'money' },
                { header: 'Money out', value: (r) => (r.amount < 0 ? -r.amount : ''), type: 'money' },
                { header: 'Balance', value: (r) => r.balance, type: 'money' },
              ],
              totals: { Date: 'Total', 'Money in': moneyIn, 'Money out': moneyOut },
              summary: [
                ['Opening balance', rs(broughtForward)],
                ['Closing balance', rs(closing)],
                ['Current balance', rs(total.balance)],
              ],
            })}
          />
        }
      >
        <Toolbar>
          <DateRangePicker value={range} onChange={setRange} />
          <SearchBox value={q} onChange={setQ} placeholder="Search name, bill no, note" />
          <Segmented value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'in', label: 'Money in' }, { value: 'out', label: 'Money out' }]} />
        </Toolbar>
        <div className="hidden md:block">
          <DataTable columns={columns.filter((c) => c.key !== 'amount')} rows={rows} rowKey={(r) => r.id} footer={rows.length ? { date: 'Total', in: money(moneyIn), out: money(moneyOut) } : undefined} empty={empty} />
        </div>
        <div className="md:hidden">
          <DataTable columns={columns.filter((c) => c.key !== 'in' && c.key !== 'out')} rows={rows} rowKey={(r) => r.id} empty={empty} />
        </div>
      </SectionCard>
    </>
  )
}

export function Line({ label, value, sign }: { label: string; value: number; sign: '+' | '−' }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-slate-600">
        <span className={`inline-block w-4 font-bold ${sign === '+' ? 'text-brand-700' : 'text-red-600'}`}>{sign}</span>
        {label}
      </dt>
      <dd className="font-semibold tabular-nums">{money(value)}</dd>
    </div>
  )
}
