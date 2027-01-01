import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowDownLeft, ArrowUpRight, CalendarDays, HandCoins, IndianRupee, Plus, Receipt, ShoppingCart, TrendingUp, Truck, Users, Wallet } from 'lucide-react'
import { outstanding, sum, totalsFor, useAllData, type AllData } from '../lib/data'
import { CATEGORY_LABELS, fmtDate, inRange, isoDate, money, rangeFor, shortMonth, today } from '../lib/format'
import { useAuth } from '../lib/auth'
import { Badge, PageHeader, StatCard } from '../components/ui'
import { BarChart, type Series } from '../components/BarChart'
import { LinkMore, SectionCard } from '../components/Layout'
import { PayBadge } from '../components/Bank'
import { TradeForm } from './Trades'
import { BusinessCashBook } from './CashBook'

type Tab = 'sales' | 'purchases' | 'income' | 'payments' | 'cashbook'

const TABS: { value: Tab; label: string; icon: ReactNode; ownerOnly?: boolean }[] = [
  { value: 'sales', label: 'Sales', icon: <ShoppingCart size={18} /> },
  { value: 'purchases', label: 'Purchases', icon: <Truck size={18} /> },
  { value: 'income', label: 'Income', icon: <TrendingUp size={18} /> },
  { value: 'payments', label: 'Outgoing Payments', icon: <HandCoins size={18} /> },
  { value: 'cashbook', label: 'Cash book', icon: <Wallet size={18} />, ownerOnly: true },
]

/** The business module: one dashboard with a page for each part, each showing only its own figures. */
export function BusinessPage() {
  const data = useAllData()
  const { isOwner } = useAuth()
  const [params, setParams] = useSearchParams()
  const tabs = TABS.filter((t) => !t.ownerOnly || isOwner)
  const tab = (tabs.find((t) => t.value === params.get('tab'))?.value || 'sales') as Tab
  const pick = (t: Tab) => setParams({ tab: t }, { replace: true })

  if (!data) return <div className="p-10 text-center text-slate-400">Loading…</div>
  return (
    <>
      <PageHeader title="Business" subtitle="Sales, purchases, income and outgoing payments, each on its own" />
      <div className="flex gap-2 overflow-x-auto pb-1 mb-5 -mx-1 px-1 no-print" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.value}
            role="tab"
            aria-selected={tab === t.value}
            onClick={() => pick(t.value)}
            className={`flex items-center gap-2 h-11 px-4 rounded-xl text-sm font-semibold whitespace-nowrap transition cursor-pointer border ${tab === t.value ? 'bg-brand-800 border-brand-800 text-white shadow-sm' : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'sales' && <TradeTab kind="sales" data={data} />}
      {tab === 'purchases' && <TradeTab kind="purchases" data={data} />}
      {tab === 'income' && <IncomeTab data={data} />}
      {tab === 'payments' && <PaymentsTab data={data} />}
      {tab === 'cashbook' && <BusinessCashBook data={data} />}
    </>
  )
}

/** Monthly figures for the last n months. */
function months<T extends Record<string, number>>(n: number, f: (r: { from: string; to: string }) => T) {
  const now = new Date()
  return Array.from({ length: n }, (_, i) => {
    const from = isoDate(new Date(now.getFullYear(), now.getMonth() - n + 1 + i, 1))
    const to = isoDate(new Date(now.getFullYear(), now.getMonth() - n + 2 + i, 0))
    return { label: shortMonth(from), ...f({ from, to }) }
  })
}

const tons = (n: number) => `${n.toLocaleString('en-IN', { maximumFractionDigits: 3 })} ton`

function TabHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 mb-3">
      <h2 className="text-xs font-bold uppercase tracking-widest text-slate-400">{title}</h2>
      {action}
    </div>
  )
}

function ChartCard({ title, data, series, more }: { title: string; data: ({ label: string } & Record<string, number | string>)[]; series: Series[]; more: { to: string; label: string } }) {
  return (
    <SectionCard title={title} className="lg:col-span-2" action={<LinkMore to={more.to}>{more.label}</LinkMore>}>
      <div className="p-4 sm:p-5">
        <BarChart data={data} series={series} />
      </div>
    </SectionCard>
  )
}

function ListRow({ icon, tone, title, sub, right, rightSub }: { icon: ReactNode; tone: string; title: ReactNode; sub: ReactNode; right: ReactNode; rightSub?: ReactNode }) {
  return (
    <li className="flex items-center gap-3 px-4 sm:px-5 py-3">
      <div className={`size-9 shrink-0 rounded-xl grid place-items-center ${tone}`}>{icon}</div>
      <div className="flex-1 min-w-0">
        <div className="font-semibold text-sm text-slate-900 truncate">{title}</div>
        <div className="text-xs text-slate-500 truncate">{sub}</div>
      </div>
      <div className="text-right">
        <div className="font-bold text-sm tabular-nums text-slate-900">{right}</div>
        {rightSub && <div className="text-[11px] tabular-nums">{rightSub}</div>}
      </div>
    </li>
  )
}

function Empty({ text }: { text: string }) {
  return <p className="p-8 text-center text-sm text-slate-500">{text}</p>
}

/* ---------- Sales / Purchases ---------- */

function TradeTab({ kind, data }: { kind: 'sales' | 'purchases'; data: AllData }) {
  const [adding, setAdding] = useState(false)
  const sale = kind === 'sales'
  const t = totalsFor(data, rangeFor('today'))
  const m = totalsFor(data, rangeFor('month'))
  const dues = useMemo(() => outstanding(data, sale ? 'customer' : 'supplier').filter((r) => r.balance > 0.004).sort((a, b) => b.balance - a.balance), [data, sale])
  const chart = useMemo(() => months(6, (r) => {
    const x = totalsFor(data, r)
    return sale ? { total: x.sales, paid: x.salesReceived } : { total: x.purchases, paid: x.purchasesPaid }
  }), [data, sale])
  const list = data[kind]
  const monthRows = list.filter((x) => inRange(x.date, rangeFor('month')))
  const due = sum(dues, (r) => r.balance)
  const word = sale ? 'Sale' : 'Purchase'
  const paidWord = sale ? 'Received' : 'Paid'
  const Icon = sale ? ShoppingCart : Truck
  const tone = sale ? 'bg-brand-50 text-brand-700' : 'bg-sky-50 text-sky-700'

  return (
    <>
      <TabHeader
        title={sale ? 'Sales' : 'Purchases'}
        action={
          <button className="btn-primary h-10" onClick={() => setAdding(true)}>
            <Plus size={16} /> New {word.toLowerCase()}
          </button>
        }
      />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <StatCard label={`${sale ? 'Sales' : 'Purchases'} today`} value={money(sale ? t.sales : t.purchases)} sub={`${paidWord} ${money(sale ? t.salesReceived : t.purchasesPaid)}`} icon={<Icon size={20} />} tone={sale ? 'green' : 'blue'} />
        <StatCard label="This month" value={money(sale ? m.sales : m.purchases)} sub={`${monthRows.length} bills · ${tons(sale ? m.salesQty : m.purchasesQty)}`} icon={<CalendarDays size={20} />} tone="violet" />
        <StatCard label={`${paidWord} this month`} value={money(sale ? m.salesReceived : m.purchasesPaid)} sub={`Pending ${money((sale ? m.sales - m.salesReceived : m.purchases - m.purchasesPaid) || 0)}`} icon={<IndianRupee size={20} />} tone="amber" />
        <StatCard label={sale ? 'Customers owe you' : 'You owe suppliers'} value={<span className={sale ? 'text-red-600' : 'text-amber-700'}>{money(due)}</span>} sub={`${dues.length} ${sale ? 'customers' : 'suppliers'}`} icon={sale ? <ArrowDownLeft size={20} /> : <ArrowUpRight size={20} />} tone={sale ? 'red' : 'amber'} />
      </div>

      <div className="grid lg:grid-cols-3 gap-4 sm:gap-5 mb-5">
        <ChartCard
          title="Last 6 months"
          data={chart}
          series={[
            { key: 'total', label: sale ? 'Sales' : 'Purchases', color: sale ? '#15803d' : '#0ea5e9' },
            { key: 'paid', label: paidWord, color: '#a3a3a3' },
          ]}
          more={{ to: `/${kind}`, label: `All ${kind}` }}
        />
        <SectionCard title={sale ? 'Dues to collect' : 'Dues to pay'} action={<LinkMore to={sale ? '/customers' : '/suppliers'}>{sale ? 'Customers' : 'Suppliers'}</LinkMore>}>
          {dues.length ? (
            <ul className="divide-y divide-slate-100">
              {dues.slice(0, 6).map((r) => (
                <ListRow key={r.party.id} icon={<Users size={16} />} tone="bg-slate-100 text-slate-600" title={r.party.name} sub={r.lastDate ? `Last bill ${fmtDate(r.lastDate)}` : 'Opening balance'} right={<span className={sale ? 'text-red-600' : 'text-amber-700'}>{money(r.balance)}</span>} />
              ))}
            </ul>
          ) : (
            <Empty text="No pending dues." />
          )}
        </SectionCard>
      </div>

      <SectionCard title={`Recent ${kind}`} action={<LinkMore to={`/${kind}`}>Open {kind}</LinkMore>}>
        {list.length ? (
          <ul className="divide-y divide-slate-100">
            {list.slice(0, 8).map((x) => (
              <ListRow
                key={x.id}
                icon={<Icon size={17} />}
                tone={tone}
                title={x.partyName}
                sub={`${fmtDate(x.date)} · ${x.billNo} · ${x.quantity} ${x.unit}${x.item ? ` · ${x.item}` : ''}`}
                right={money(x.total)}
                rightSub={x.balance > 0.004 ? <span className="text-red-600">Due {money(x.balance)}</span> : <span className="text-brand-700">{sale ? 'Received' : 'Paid'}</span>}
              />
            ))}
          </ul>
        ) : (
          <Empty text={`No ${kind} yet.`} />
        )}
      </SectionCard>
      {adding && <TradeForm kind={kind} trade={null} onClose={() => setAdding(false)} />}
    </>
  )
}

/* ---------- Income ---------- */

function IncomeTab({ data }: { data: AllData }) {
  const t = totalsFor(data, rangeFor('today'))
  const m = totalsFor(data, rangeFor('month'))
  const fy = totalsFor(data, rangeFor('fy'))
  const chart = useMemo(() => months(12, (r) => {
    const x = totalsFor(data, r)
    return { sales: x.sales, received: x.salesReceived }
  }), [data])
  // Money received from customers, newest first, from each bill's payment history.
  const receipts = useMemo(
    () =>
      data.sales
        .flatMap((s) => s.payments.map((p, i) => ({ key: `${s.id}-${i}`, date: p.date, at: s.createdAt + i, party: s.partyName, billNo: s.billNo, amount: p.amount, mode: p.mode, bankAccountId: p.bankAccountId })))
        .sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at),
    [data],
  )
  const receivedToday = sum(receipts.filter((r) => r.date === today()), (r) => r.amount)
  const receivedMonth = sum(receipts.filter((r) => inRange(r.date, rangeFor('month'))), (r) => r.amount)

  return (
    <>
      <TabHeader title="Income" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <StatCard label="Income today" value={money(t.sales)} sub={`Received ${money(receivedToday)}`} icon={<TrendingUp size={20} />} tone="green" />
        <StatCard label="This month" value={money(m.sales)} sub={`${tons(m.salesQty)} sold`} icon={<CalendarDays size={20} />} tone="violet" />
        <StatCard label="Received this month" value={money(receivedMonth)} sub="Cash, bank and UPI" icon={<IndianRupee size={20} />} tone="amber" />
        <StatCard label="Financial year" value={money(fy.sales)} sub={`Received ${money(fy.salesReceived)}`} icon={<Receipt size={20} />} tone="blue" />
      </div>
      <div className="grid lg:grid-cols-3 gap-4 sm:gap-5 mb-5">
        <ChartCard
          title="Last 12 months"
          data={chart}
          series={[
            { key: 'sales', label: 'Sales income', color: '#15803d' },
            { key: 'received', label: 'Received', color: '#a3a3a3' },
          ]}
          more={{ to: '/income', label: 'Daily & monthly' }}
        />
        <SectionCard title="Money received" action={<LinkMore to="/income">Income</LinkMore>}>
          {receipts.length ? (
            <ul className="divide-y divide-slate-100">
              {receipts.slice(0, 7).map((r) => (
                <ListRow key={r.key} icon={<ArrowDownLeft size={16} />} tone="bg-brand-50 text-brand-700" title={r.party} sub={`${fmtDate(r.date)} · ${r.billNo}`} right={<span className="text-brand-700">+{money(r.amount)}</span>} rightSub={<PayBadge mode={r.mode} accountId={r.bankAccountId} compact />} />
              ))}
            </ul>
          ) : (
            <Empty text="No money received yet." />
          )}
        </SectionCard>
      </div>
    </>
  )
}

/* ---------- Outgoing payments ---------- */

const CAT_ICON = { lorry: <Truck size={16} />, labour: <Users size={16} />, other: <Receipt size={16} /> }
const CAT_TONE = { lorry: 'amber', labour: 'violet', other: 'slate' } as const

function PaymentsTab({ data }: { data: AllData }) {
  const nav = useNavigate()
  const t = totalsFor(data, rangeFor('today'))
  const m = totalsFor(data, rangeFor('month'))
  const chart = useMemo(() => months(6, (r) => {
    const x = totalsFor(data, r)
    return { lorry: x.lorry, labour: x.labour, other: x.other }
  }), [data])
  // Who was paid most this month.
  const top = useMemo(() => {
    const month = rangeFor('month')
    const map = new Map<string, number>()
    for (const e of data.expenses) if (inRange(e.date, month)) map.set(e.paidTo, (map.get(e.paidTo) || 0) + e.amount)
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6)
  }, [data])

  return (
    <>
      <TabHeader
        title="Outgoing payments"
        action={
          <button className="btn-primary h-10" onClick={() => nav('/payments?new=1')}>
            <Plus size={16} /> New payment
          </button>
        }
      />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <StatCard label="Paid today" value={money(t.expenses)} sub={`Lorry ${money(t.lorry)} · Labour ${money(t.labour)}`} icon={<HandCoins size={20} />} tone="amber" />
        <StatCard label="Lorry this month" value={money(m.lorry)} sub="Transport charges" icon={<Truck size={20} />} tone="amber" />
        <StatCard label="Labour this month" value={money(m.labour)} sub="Loading and cutting" icon={<Users size={20} />} tone="violet" />
        <StatCard label="Total this month" value={money(m.expenses)} sub={`Other ${money(m.other)}`} icon={<CalendarDays size={20} />} tone="red" />
      </div>
      <div className="grid lg:grid-cols-3 gap-4 sm:gap-5 mb-5">
        <ChartCard
          title="Last 6 months"
          data={chart}
          series={[
            { key: 'lorry', label: 'Lorry', color: '#f59e0b' },
            { key: 'labour', label: 'Labour', color: '#8b5cf6' },
            { key: 'other', label: 'Other', color: '#94a3b8' },
          ]}
          more={{ to: '/payments', label: 'All payments' }}
        />
        <SectionCard title="Paid most this month">
          {top.length ? (
            <ul className="divide-y divide-slate-100">
              {top.map(([name, amt]) => (
                <ListRow key={name} icon={<HandCoins size={16} />} tone="bg-amber-50 text-amber-700" title={name} sub="This month" right={money(amt)} />
              ))}
            </ul>
          ) : (
            <Empty text="No payments this month." />
          )}
        </SectionCard>
      </div>
      <SectionCard title="Recent payments" action={<LinkMore to="/payments">Open payments</LinkMore>}>
        {data.expenses.length ? (
          <ul className="divide-y divide-slate-100">
            {data.expenses.slice(0, 8).map((e) => (
              <ListRow
                key={e.id}
                icon={CAT_ICON[e.category]}
                tone="bg-amber-50 text-amber-700"
                title={e.paidTo}
                sub={
                  <>
                    {fmtDate(e.date)} · <Badge tone={CAT_TONE[e.category]}>{CATEGORY_LABELS[e.category]}</Badge>
                    {e.vehicleNo ? ` · ${e.vehicleNo}` : ''}
                  </>
                }
                right={`−${money(e.amount)}`}
                rightSub={<PayBadge mode={e.mode} accountId={e.bankAccountId} compact />}
              />
            ))}
          </ul>
        ) : (
          <Empty text="No outgoing payments yet." />
        )}
      </SectionCard>
    </>
  )
}
