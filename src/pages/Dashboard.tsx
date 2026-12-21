import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Briefcase, HandCoins, Landmark, Plus, ShoppingCart, TrendingUp, Truck, Wallet, Warehouse } from 'lucide-react'
import { outstanding, personalBook, personalSummary, stockTons, sum, totalsFor, useAllData } from '../lib/data'
import { CATEGORY_LABELS, fmtDate, money, rangeFor } from '../lib/format'
import { useAuth } from '../lib/auth'
import { StatCard } from '../components/ui'
import { SectionCard } from '../components/Layout'
import { TradeForm } from './Trades'

/** Home: a short overview that opens the two modules, Business and Cash & Capital. */
export function Dashboard() {
  const data = useAllData()
  const { user, isOwner } = useAuth()
  const nav = useNavigate()
  const [adding, setAdding] = useState<'sales' | 'purchases' | null>(null)

  const t = useMemo(() => (data ? totalsFor(data, rangeFor('today')) : null), [data])
  const m = useMemo(() => (data ? totalsFor(data, rangeFor('month')) : null), [data])
  const custDue = useMemo(() => (data ? outstanding(data, 'customer').filter((r) => r.balance > 0.004) : []), [data])
  const suppDue = useMemo(() => (data ? outstanding(data, 'supplier').filter((r) => r.balance > 0.004) : []), [data])
  const cap = useMemo(() => (data && isOwner ? personalSummary(personalBook(data)) : null), [data, isOwner])
  const stock = useMemo(() => (data ? stockTons(data) : 0), [data])
  const recent = useMemo(() => {
    if (!data) return []
    return [
      ...data.sales.slice(0, 6).map((x) => ({ kind: 'sale' as const, date: x.date, at: x.createdAt, title: x.partyName, sub: `${x.billNo} · ${x.quantity} ${x.unit}`, amount: x.total })),
      ...data.purchases.slice(0, 6).map((x) => ({ kind: 'purchase' as const, date: x.date, at: x.createdAt, title: x.partyName, sub: `${x.billNo} · ${x.quantity} ${x.unit}`, amount: x.total })),
      ...data.expenses.slice(0, 6).map((x) => ({ kind: 'expense' as const, date: x.date, at: x.createdAt, title: x.paidTo, sub: CATEGORY_LABELS[x.category], amount: x.amount })),
    ]
      .sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at)
      .slice(0, 6)
  }, [data])

  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  if (!data || !t || !m) return <div className="p-10 text-center text-slate-400">Loading…</div>

  return (
    <>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <p className="text-sm text-slate-500">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {greet}, {user?.fullName.split(' ')[0]}
          </h1>
        </div>
        <div className="grid grid-cols-3 md:flex gap-2">
          <button className="btn-primary h-11 px-3 sm:px-4" onClick={() => setAdding('sales')}>
            <Plus size={16} /> Sale
          </button>
          <button className="btn-secondary h-11 px-3 sm:px-4" onClick={() => setAdding('purchases')}>
            <Plus size={16} /> Purchase
          </button>
          <button className="btn-secondary h-11 px-3 sm:px-4" onClick={() => nav('/payments?new=1')}>
            <HandCoins size={16} /> Payment
          </button>
        </div>
      </div>

      <div className={`grid gap-4 sm:gap-5 mb-6 ${cap ? 'lg:grid-cols-2' : ''}`}>
        <ModuleCard
          title="Business"
          text="Sales, purchases, income and outgoing payments"
          icon={<Briefcase size={22} />}
          className="from-brand-800 to-brand-950"
          onOpen={() => nav('/business')}
          figures={[
            { label: 'Sales today', value: money(t.sales), to: '/business?tab=sales' },
            { label: 'Purchases today', value: money(t.purchases), to: '/business?tab=purchases' },
            { label: 'Income this month', value: money(m.sales), to: '/business?tab=income' },
            { label: 'Payments this month', value: money(m.expenses), to: '/business?tab=payments' },
          ]}
          onFigure={nav}
        />
        {cap && (
          <ModuleCard
            title="Cash & Capital"
            text="Your own money: capital, deposits and credits given"
            icon={<Landmark size={22} />}
            className="from-slate-800 to-slate-950"
            onOpen={() => nav('/cash')}
            figures={[
              { label: 'Capital balance', value: money(cap.balance), negative: cap.balance < 0 },
              { label: 'Capital put in', value: money(cap.capital) },
              { label: 'Deposits', value: money(cap.deposits) },
              { label: 'Others owe you', value: money(cap.creditOutstanding) },
            ]}
            onFigure={() => nav('/cash')}
            empty={data.capital.length === 0 ? 'Enter your opening capital to start' : undefined}
          />
        )}
      </div>

      <div className={`grid grid-cols-2 ${isOwner ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-3 sm:gap-4 mb-6`}>
        <StatCard label="Wood in stock" value={<span className={stock < 0 ? 'text-red-600' : ''}>{`${stock.toLocaleString('en-IN', { maximumFractionDigits: 3 })} ton`}</span>} sub="Bought − sold" icon={<Warehouse size={20} />} tone="amber" />
        <button onClick={() => nav('/business?tab=sales')} className="text-left cursor-pointer rounded-2xl ring-brand-700/20 hover:ring-4 transition [&>*]:h-full">
          <StatCard label="Customers owe you" value={<span className="text-red-600">{money(sum(custDue, (r) => r.balance))}</span>} sub={`${custDue.length} customers`} icon={<ArrowDownLeft size={20} />} tone="red" />
        </button>
        <button onClick={() => nav('/business?tab=purchases')} className="text-left cursor-pointer rounded-2xl ring-brand-700/20 hover:ring-4 transition [&>*]:h-full">
          <StatCard label="You owe suppliers" value={<span className="text-amber-700">{money(sum(suppDue, (r) => r.balance))}</span>} sub={`${suppDue.length} suppliers`} icon={<ArrowUpRight size={20} />} tone="amber" />
        </button>
        {isOwner && <StatCard label="Profit this month" value={<span className={m.profit < 0 ? 'text-red-600' : ''}>{money(m.profit)}</span>} sub="Sales − purchases − expenses" icon={<TrendingUp size={20} />} tone="violet" />}
      </div>

      <SectionCard title="Recent activity">
        {recent.length ? (
          <ul className="divide-y divide-slate-100">
            {recent.map((r, i) => (
              <li key={i} className="flex items-center gap-3 px-4 sm:px-5 py-3">
                <div className={`size-9 shrink-0 rounded-xl grid place-items-center ${r.kind === 'sale' ? 'bg-brand-50 text-brand-700' : r.kind === 'purchase' ? 'bg-sky-50 text-sky-700' : 'bg-amber-50 text-amber-700'}`}>
                  {r.kind === 'sale' ? <ShoppingCart size={17} /> : r.kind === 'purchase' ? <Truck size={17} /> : <HandCoins size={17} />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm text-slate-900 truncate">{r.title}</div>
                  <div className="text-xs text-slate-500 truncate">
                    {fmtDate(r.date)} · {r.sub}
                  </div>
                </div>
                <div className={`font-bold text-sm tabular-nums ${r.kind === 'sale' ? 'text-brand-700' : 'text-slate-900'}`}>
                  {r.kind === 'sale' ? '+' : '−'}
                  {money(r.amount)}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="p-10 text-center">
            <Wallet className="mx-auto text-slate-300 mb-2" size={32} />
            <div className="font-semibold text-slate-700">No entries yet</div>
            <p className="text-sm text-slate-500 mt-1">Start by adding your first sale or purchase.</p>
          </div>
        )}
      </SectionCard>
      {adding && <TradeForm kind={adding} trade={null} onClose={() => setAdding(null)} />}
    </>
  )
}

interface Figure {
  label: string
  value: string
  to?: string
  negative?: boolean
}

function ModuleCard({ title, text, icon, className, figures, onOpen, onFigure, empty }: { title: string; text: string; icon: ReactNode; className: string; figures: Figure[]; onOpen: () => void; onFigure: (to: string) => void; empty?: string }) {
  return (
    <section className={`rounded-2xl p-5 sm:p-6 text-white bg-gradient-to-br shadow-sm ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="size-11 shrink-0 rounded-xl bg-white/12 grid place-items-center">{icon}</div>
          <div className="min-w-0">
            <h2 className="text-lg font-bold leading-tight">{title}</h2>
            <p className="text-xs text-white/70">{text}</p>
          </div>
        </div>
        <button onClick={onOpen} className="shrink-0 inline-flex items-center gap-1 h-9 px-3 rounded-xl bg-white text-slate-900 text-sm font-semibold hover:bg-white/90 cursor-pointer">
          Open <ArrowRight size={15} />
        </button>
      </div>
      {empty && <div className="mt-4 text-sm rounded-xl bg-amber-400/15 text-amber-200 px-3 py-2">{empty}</div>}
      <div className="mt-5 grid grid-cols-2 gap-2.5">
        {figures.map((f) => (
          <button key={f.label} onClick={() => onFigure(f.to || '')} className="text-left rounded-xl bg-white/8 hover:bg-white/14 transition px-3.5 py-3 cursor-pointer min-w-0">
            <div className="text-[11px] uppercase tracking-wide text-white/60 font-semibold">{f.label}</div>
            <div className={`mt-0.5 text-[15px] sm:text-xl font-bold tabular-nums break-words ${f.negative ? 'text-red-300' : ''}`}>{f.value}</div>
          </button>
        ))}
      </div>
    </section>
  )
}
