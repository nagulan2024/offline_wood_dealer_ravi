import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowDownLeft, ArrowUpRight, HandCoins, Landmark, Plus, ShoppingCart, TrendingDown, TrendingUp, Truck, Wallet, Scale, Warehouse } from 'lucide-react'
import { cashBook, cashSummary, outstanding, stockTons, sum, totalsFor, useAllData } from '../lib/data'
import { CATEGORY_LABELS, fmtDate, isoDate, money, rangeFor, shortMonth } from '../lib/format'
import { useAuth } from '../lib/auth'
import { StatCard } from '../components/ui'
import { BarChart } from '../components/BarChart'
import { LinkMore, SectionCard } from '../components/Layout'
import { TradeForm } from './Trades'

export function Dashboard() {
  const data = useAllData()
  const { user, isOwner } = useAuth()
  const nav = useNavigate()
  const [adding, setAdding] = useState<'sales' | 'purchases' | null>(null)

  const t = useMemo(() => (data ? totalsFor(data, rangeFor('today')) : null), [data])
  const m = useMemo(() => (data ? totalsFor(data, rangeFor('month')) : null), [data])
  const cust = useMemo(() => (data ? outstanding(data, 'customer').filter((r) => r.balance > 0.004).sort((a, b) => b.balance - a.balance) : []), [data])
  const supp = useMemo(() => (data ? outstanding(data, 'supplier').filter((r) => r.balance > 0.004).sort((a, b) => b.balance - a.balance) : []), [data])
  const chart = useMemo(() => {
    if (!data) return []
    const now = new Date()
    return Array.from({ length: 6 }, (_, i) => {
      const s = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1)
      const e = new Date(now.getFullYear(), now.getMonth() - 4 + i, 0)
      const x = totalsFor(data, { from: isoDate(s), to: isoDate(e) })
      return { label: shortMonth(isoDate(s)), sales: x.sales, purchases: x.purchases, expenses: x.expenses }
    })
  }, [data])
  const cash = useMemo(() => (data && isOwner ? cashSummary(cashBook(data)) : null), [data, isOwner])
  const stock = useMemo(() => (data ? stockTons(data) : 0), [data])
  const recent = useMemo(() => {
    if (!data) return []
    return [
      ...data.sales.slice(0, 8).map((x) => ({ kind: 'sale' as const, date: x.date, at: x.createdAt, title: x.partyName, sub: `${x.billNo} · ${x.quantity} ${x.unit}`, amount: x.total })),
      ...data.purchases.slice(0, 8).map((x) => ({ kind: 'purchase' as const, date: x.date, at: x.createdAt, title: x.partyName, sub: `${x.billNo} · ${x.quantity} ${x.unit}`, amount: x.total })),
      ...data.expenses.slice(0, 8).map((x) => ({ kind: 'expense' as const, date: x.date, at: x.createdAt, title: x.paidTo, sub: CATEGORY_LABELS[x.category], amount: x.amount })),
    ]
      .sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at)
      .slice(0, 8)
  }, [data])

  const hour = new Date().getHours()
  const greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  if (!data || !t || !m) return <div className="p-10 text-center text-slate-400">Loading…</div>
  const custDue = sum(cust, (r) => r.balance)
  const suppDue = sum(supp, (r) => r.balance)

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
          <button className="btn-secondary h-11 px-3 sm:px-4" onClick={() => nav('/payments')}>
            <HandCoins size={16} /> Payment
          </button>
        </div>
      </div>

      <div className={`grid grid-cols-2 ${cash ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-3 sm:gap-4 mb-6`}>
        {cash && (
          <button onClick={() => nav('/cash')} className="text-left cursor-pointer rounded-2xl ring-brand-700/20 hover:ring-4 transition [&>*]:h-full">
            <StatCard
              label="Cash balance"
              value={<span className={cash.balance < 0 ? 'text-red-600' : ''}>{money(cash.balance)}</span>}
              sub={data.capital.length ? `Cash ${money(cash.byMode.cash)} · Bank ${money(cash.byMode.bank + cash.byMode.upi)}` : 'Enter opening capital'}
              icon={<Landmark size={20} />}
              tone="violet"
            />
          </button>
        )}
        <StatCard label="Wood in stock" value={<span className={stock < 0 ? 'text-red-600' : ''}>{`${stock.toLocaleString('en-IN', { maximumFractionDigits: 3 })} ton`}</span>} sub="Bought − sold" icon={<Warehouse size={20} />} tone="amber" />
        <button onClick={() => nav('/reports?tab=customers')} className="text-left cursor-pointer rounded-2xl ring-brand-700/20 hover:ring-4 transition [&>*]:h-full">
          <StatCard label="Customer outstanding" value={<span className="text-red-600">{money(custDue)}</span>} sub={`${cust.length} customers owe you`} icon={<ArrowDownLeft size={20} />} tone="red" />
        </button>
        <button onClick={() => nav('/reports?tab=suppliers')} className="text-left cursor-pointer rounded-2xl ring-brand-700/20 hover:ring-4 transition [&>*]:h-full">
          <StatCard label="Supplier outstanding" value={<span className="text-amber-700">{money(suppDue)}</span>} sub={`You owe ${supp.length} suppliers`} icon={<ArrowUpRight size={20} />} tone="amber" />
        </button>
      </div>

      <h2 className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-2">Today</h2>
      <div className={`grid grid-cols-2 ${isOwner ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-3 sm:gap-4 mb-6`}>
        <StatCard label="Sales" value={money(t.sales)} sub={`Received ${money(t.salesReceived)}`} icon={<ShoppingCart size={20} />} tone="green" />
        <StatCard label="Purchases" value={money(t.purchases)} sub={`Paid ${money(t.purchasesPaid)}`} icon={<Truck size={20} />} tone="blue" />
        <StatCard label="Expenses" value={money(t.expenses)} sub={`Lorry ${money(t.lorry)} · Labour ${money(t.labour)}`} icon={<HandCoins size={20} />} tone="amber" />
        {isOwner && <StatCard label="Profit today" value={<span className={t.profit < 0 ? 'text-red-600' : ''}>{money(t.profit)}</span>} sub="Sales − purchases − expenses" icon={t.profit < 0 ? <TrendingDown size={20} /> : <TrendingUp size={20} />} tone={t.profit < 0 ? 'red' : 'violet'} />}
      </div>

      <h2 className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-2">This month</h2>
      <div className={`grid grid-cols-2 ${isOwner ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-3 sm:gap-4 mb-6`}>
        <StatCard label="Sales" value={money(m.sales)} sub={`${m.salesQty.toLocaleString('en-IN', { maximumFractionDigits: 2 })} ton sold`} icon={<ShoppingCart size={20} />} tone="green" />
        <StatCard label="Purchases" value={money(m.purchases)} sub={`${m.purchasesQty.toLocaleString('en-IN', { maximumFractionDigits: 2 })} ton bought`} icon={<Truck size={20} />} tone="blue" />
        <StatCard label="Expenses" value={money(m.expenses)} sub={`Lorry ${money(m.lorry)} · Labour ${money(m.labour)}`} icon={<HandCoins size={20} />} tone="amber" />
        {isOwner && <StatCard label="Net profit" value={<span className={m.profit < 0 ? 'text-red-600' : ''}>{money(m.profit)}</span>} sub={m.sales ? `${((m.profit / m.sales) * 100).toFixed(1)}% margin` : '—'} icon={<Scale size={20} />} tone={m.profit < 0 ? 'red' : 'violet'} />}
      </div>

      <div className="grid lg:grid-cols-3 gap-4 sm:gap-5 mb-5">
        <SectionCard title="Last 6 months" className="lg:col-span-2" action={<LinkMore to="/reports">Reports</LinkMore>}>
          <div className="p-4 sm:p-5">
            <BarChart
              data={chart}
              series={[
                { key: 'sales', label: 'Sales', color: '#15803d' },
                { key: 'purchases', label: 'Purchases', color: '#0ea5e9' },
                { key: 'expenses', label: 'Expenses', color: '#f59e0b' },
              ]}
            />
          </div>
        </SectionCard>
        <SectionCard title="Outstanding">
          <div className="p-4 sm:p-5 space-y-3">
            <button onClick={() => nav('/customers')} className="w-full text-left rounded-xl bg-red-50 p-4 hover:bg-red-100/70 transition cursor-pointer">
              <div className="flex items-center gap-2 text-xs font-semibold text-red-700 uppercase tracking-wide">
                <ArrowDownLeft size={14} /> Customers owe you
              </div>
              <div className="text-2xl font-bold text-red-700 tabular-nums mt-1">{money(custDue)}</div>
              <div className="text-xs text-red-700/70">{cust.length} customers with balance</div>
            </button>
            <button onClick={() => nav('/suppliers')} className="w-full text-left rounded-xl bg-amber-50 p-4 hover:bg-amber-100/70 transition cursor-pointer">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 uppercase tracking-wide">
                <ArrowUpRight size={14} /> You owe suppliers
              </div>
              <div className="text-2xl font-bold text-amber-800 tabular-nums mt-1">{money(suppDue)}</div>
              <div className="text-xs text-amber-800/70">{supp.length} suppliers to pay</div>
            </button>
          </div>
        </SectionCard>
      </div>

      <div className="grid lg:grid-cols-3 gap-4 sm:gap-5">
        <SectionCard title="Recent activity" className="lg:col-span-2">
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
        <SectionCard title="Top dues to collect" action={<LinkMore to="/reports?tab=customers">All</LinkMore>}>
          {cust.length ? (
            <ul className="divide-y divide-slate-100">
              {cust.slice(0, 6).map((r) => (
                <li key={r.party.id} className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">{r.party.name}</div>
                    <div className="text-xs text-slate-500">{r.lastDate ? `Last sale ${fmtDate(r.lastDate)}` : 'Opening balance'}</div>
                  </div>
                  <div className="text-sm font-bold text-red-600 tabular-nums">{money(r.balance)}</div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-8 text-center text-sm text-slate-500">No pending dues. 🎉</p>
          )}
        </SectionCard>
      </div>
      {adding && <TradeForm kind={adding} trade={null} onClose={() => setAdding(null)} />}
    </>
  )
}
