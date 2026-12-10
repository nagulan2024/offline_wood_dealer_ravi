import { useMemo, useState, type FormEvent } from 'react'
import { CircleDollarSign, FileDown, Pencil, Plus, ShoppingCart, Trash2, Truck, Wallet } from 'lucide-react'
import { db, nextBillNo, type PayMode, type Trade, type Unit } from '../lib/db'
import { matches, sum, useAllData } from '../lib/data'
import { fmtDate, MODE_LABELS, money, qty, rangeLabel, round2, toTons, today } from '../lib/format'
import { useAuth } from '../lib/auth'
import { billPDF } from '../lib/bill'
import { Badge, EmptyState, Field, Modal, PageHeader, Segmented, StatCard, useUi } from '../components/ui'
import { DataTable, type Column } from '../components/DataTable'
import { DateRangePicker, SearchBox, Toolbar, useDateRange } from '../components/Filters'
import { ExportMenu } from '../components/ExportMenu'
import { SectionCard } from '../components/Layout'
import { inRange } from '../lib/format'

type Kind = 'purchases' | 'sales'

const TEXT = {
  purchases: { title: 'Purchases', one: 'purchase', party: 'Supplier', paid: 'Amount paid', paidShort: 'Paid', partyType: 'supplier' as const },
  sales: { title: 'Sales', one: 'sale', party: 'Customer', paid: 'Amount received', paidShort: 'Received', partyType: 'customer' as const },
}

export function TradesPage({ kind }: { kind: Kind }) {
  const T = TEXT[kind]
  const data = useAllData()
  const { isOwner } = useAuth()
  const { confirm, toast } = useUi()
  const [range, setRange] = useDateRange('month')
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<'all' | 'due' | 'paid'>('all')
  const [editing, setEditing] = useState<Trade | null | undefined>(undefined)
  const [paying, setPaying] = useState<Trade | null>(null)

  const rows = useMemo(() => {
    const list = data ? data[kind] : []
    return list.filter(
      (t) =>
        inRange(t.date, range) &&
        matches(q, t.partyName, t.billNo, t.item, t.vehicleNo, t.notes) &&
        (status === 'all' || (status === 'due' ? t.balance > 0.004 : t.balance <= 0.004)),
    )
  }, [data, kind, range, q, status])

  const tot = { total: sum(rows, (r) => r.total), paid: sum(rows, (r) => r.paid), balance: sum(rows, (r) => r.balance), tons: sum(rows, (r) => toTons(r.quantity, r.unit)) }

  const remove = async (t: Trade) => {
    if (await confirm({ title: `Delete ${T.one}?`, message: `${t.billNo} for ${t.partyName} (${money(t.total)}) will be deleted permanently.`, confirmText: 'Delete', danger: true })) {
      await db[kind].delete(t.id!)
      toast(`${T.title.slice(0, -1)} deleted`)
    }
  }

  const columns: Column<Trade>[] = [
    { key: 'date', header: 'Date', cell: (r) => fmtDate(r.date), mobile: 'subtitle' },
    { key: 'bill', header: 'Bill no', cell: (r) => <span className="text-slate-500">{r.billNo}</span>, mobile: 'subtitle' },
    { key: 'party', header: T.party, cell: (r) => <span className="font-semibold text-slate-900">{r.partyName}</span>, mobile: 'title' },
    { key: 'qty', header: 'Quantity', cell: (r) => qty(r.quantity, r.unit), align: 'right', mobile: 'detail' },
    { key: 'rate', header: 'Rate', cell: (r) => `${money(r.rate)}/${r.unit}`, align: 'right', mobile: 'hide' },
    { key: 'total', header: 'Total', cell: (r) => money(r.total), align: 'right', mobile: 'value' },
    { key: 'paid', header: T.paidShort, cell: (r) => money(r.paid), align: 'right', mobile: 'detail' },
    {
      key: 'balance',
      header: 'Balance',
      cell: (r) => (r.balance > 0.004 ? <span className="text-red-600 font-semibold">{money(r.balance)}</span> : <Badge tone="green">Settled</Badge>),
      align: 'right',
      mobile: 'detail',
    },
  ]

  return (
    <>
      <PageHeader
        title={T.title}
        subtitle={`${rangeLabel(range)} · ${rows.length} ${rows.length === 1 ? 'entry' : 'entries'}`}
        actions={
          <>
            <ExportMenu
              spec={() => ({
                title: `${T.title} register`,
                subtitle: rangeLabel(range),
                filename: `${kind}-${range.from || 'all'}-${range.to || ''}`,
                rows,
                columns: [
                  { header: 'Date', value: (r) => r.date, type: 'date' },
                  { header: 'Bill No', value: (r) => r.billNo },
                  { header: T.party, value: (r) => r.partyName },
                  { header: 'Item', value: (r) => r.item || '' },
                  { header: 'Qty', value: (r) => r.quantity, type: 'number' },
                  { header: 'Unit', value: (r) => r.unit },
                  { header: 'Rate', value: (r) => r.rate, type: 'money' },
                  { header: 'Total', value: (r) => r.total, type: 'money' },
                  { header: T.paidShort, value: (r) => r.paid, type: 'money' },
                  { header: 'Balance', value: (r) => r.balance, type: 'money' },
                  { header: 'Mode', value: (r) => MODE_LABELS[r.mode] },
                ],
                totals: { Date: 'Total', Total: tot.total, [T.paidShort]: tot.paid, Balance: tot.balance },
                summary: [
                  ['Entries', String(rows.length)],
                  ['Quantity', `${tot.tons.toFixed(3)} ton`],
                  ['Total', money(tot.total).replace('₹', 'Rs ')],
                ],
              })}
            />
            <button className="btn-primary" onClick={() => setEditing(null)}>
              <Plus size={16} /> New {T.one}
            </button>
          </>
        }
      />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <StatCard label={`Total ${T.title.toLowerCase()}`} value={money(tot.total)} icon={kind === 'sales' ? <ShoppingCart size={20} /> : <Truck size={20} />} tone={kind === 'sales' ? 'green' : 'blue'} />
        <StatCard label={T.paidShort} value={money(tot.paid)} icon={<Wallet size={20} />} tone="violet" />
        <StatCard label="Balance" value={money(tot.balance)} icon={<CircleDollarSign size={20} />} tone={tot.balance > 0 ? 'red' : 'slate'} />
        <StatCard label="Quantity" value={`${tot.tons.toLocaleString('en-IN', { maximumFractionDigits: 3 })} t`} sub="Total in tons" icon={<span className="text-xs font-bold">TON</span>} tone="amber" />
      </div>
      <SectionCard>
        <Toolbar>
          <DateRangePicker value={range} onChange={setRange} />
          <SearchBox value={q} onChange={setQ} placeholder={`Search ${T.party.toLowerCase()}, bill no, item, vehicle`} />
          <Segmented value={status} onChange={setStatus} options={[{ value: 'all', label: 'All' }, { value: 'due', label: 'Pending' }, { value: 'paid', label: 'Settled' }]} />
        </Toolbar>
        {!data ? (
          <div className="p-10 text-center text-slate-400">Loading…</div>
        ) : (
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(r) => r.id!}
            onRowClick={(r) => setEditing(r)}
            footer={rows.length ? { date: 'Total', total: money(tot.total), paid: money(tot.paid), balance: money(tot.balance), qty: `${tot.tons.toFixed(3)} t` } : undefined}
            actions={(r) => (
              <>
                {r.balance > 0.004 && (
                  <button className="btn-ghost btn-sm text-brand-800" onClick={() => setPaying(r)} title={kind === 'sales' ? 'Receive payment' : 'Make payment'}>
                    <Wallet size={14} /> {kind === 'sales' ? 'Receive' : 'Pay'}
                  </button>
                )}
                <button className="icon-btn" onClick={() => billPDF(r, kind)} title="Download bill PDF" aria-label="Download bill">
                  <FileDown size={16} />
                </button>
                <button className="icon-btn" onClick={() => setEditing(r)} title="Edit" aria-label="Edit">
                  <Pencil size={16} />
                </button>
                {isOwner && (
                  <button className="icon-btn hover:text-red-600 hover:bg-red-50" onClick={() => remove(r)} title="Delete" aria-label="Delete">
                    <Trash2 size={16} />
                  </button>
                )}
              </>
            )}
            empty={
              <EmptyState
                icon={kind === 'sales' ? <ShoppingCart size={26} /> : <Truck size={26} />}
                title={`No ${T.title.toLowerCase()} for this filter`}
                text="Change the date range or search, or add a new entry."
                action={<button className="btn-primary" onClick={() => setEditing(null)}><Plus size={16} /> New {T.one}</button>}
              />
            }
          />
        )}
      </SectionCard>
      {editing !== undefined && <TradeForm kind={kind} trade={editing} onClose={() => setEditing(undefined)} />}
      {paying && <PaymentForm kind={kind} trade={paying} onClose={() => setPaying(null)} />}
    </>
  )
}

export function TradeForm({ kind, trade, onClose }: { kind: Kind; trade: Trade | null; onClose: () => void }) {
  const T = TEXT[kind]
  const data = useAllData()
  const { user } = useAuth()
  const { toast } = useUi()
  const [f, setF] = useState({
    date: trade?.date || today(),
    partyName: trade?.partyName || '',
    item: trade?.item || '',
    vehicleNo: trade?.vehicleNo || '',
    quantity: trade ? String(trade.quantity) : '',
    unit: (trade?.unit || 'ton') as Unit,
    rate: trade ? String(trade.rate) : '',
    paid: trade ? String(trade.paid) : '',
    mode: (trade?.mode || 'cash') as PayMode,
    notes: trade?.notes || '',
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const parties = data?.parties.filter((p) => p.type === T.partyType) || []
  const items = [...new Set([...(data?.purchases || []), ...(data?.sales || [])].map((t) => t.item).filter(Boolean))] as string[]
  const total = round2((Number(f.quantity) || 0) * (Number(f.rate) || 0))
  const paid = round2(Number(f.paid) || 0)
  const balance = round2(total - paid)
  const isNewParty = f.partyName.trim() && !parties.some((p) => p.name.toLowerCase() === f.partyName.trim().toLowerCase())
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    const name = f.partyName.trim()
    if (!name) return setErr(`${T.party} name is required`)
    if (!(Number(f.quantity) > 0)) return setErr('Quantity must be more than 0')
    if (!(Number(f.rate) > 0)) return setErr('Rate must be more than 0')
    if (paid < 0) return setErr(`${T.paid} cannot be negative`)
    if (paid > total + 0.004) return setErr(`${T.paid} cannot be more than the total (${money(total)})`)
    setBusy(true)
    try {
      let party = parties.find((p) => p.name.toLowerCase() === name.toLowerCase())
      if (!party) {
        const id = await db.parties.add({ type: T.partyType, name, openingBalance: 0, createdAt: Date.now() })
        party = { id, type: T.partyType, name, openingBalance: 0, createdAt: Date.now() }
      }
      const base = {
        date: f.date,
        partyId: party.id!,
        partyName: party.name,
        item: f.item.trim(),
        vehicleNo: f.vehicleNo.trim().toUpperCase(),
        quantity: Number(f.quantity),
        unit: f.unit,
        rate: Number(f.rate),
        total,
        paid,
        balance,
        mode: f.mode,
        notes: f.notes.trim(),
      }
      if (trade?.id) {
        const history = [...(trade.payments || [])]
        const diff = round2(paid - sum(history, (p) => p.amount))
        if (Math.abs(diff) > 0.004) history.push({ date: today(), amount: diff, mode: f.mode, note: 'Adjusted on edit' })
        await db[kind].update(trade.id, { ...base, payments: history, updatedAt: Date.now() })
        toast(`${trade.billNo} updated`)
      } else {
        const billNo = await nextBillNo(kind)
        await db[kind].add({ ...base, billNo, payments: paid > 0 ? [{ date: f.date, amount: paid, mode: f.mode }] : [], createdAt: Date.now(), createdBy: user?.username || '' })
        toast(`${T.title.slice(0, -1)} ${billNo} saved`)
      }
      onClose()
    } catch (e2) {
      setErr(String(e2))
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={trade ? `Edit ${T.one} · ${trade.billNo}` : `New ${T.one}`}
      size="lg"
      footer={
        <>
          <button className="btn-secondary" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" form="trade-form" disabled={busy}>
            {busy ? 'Saving…' : `Save ${T.one}`}
          </button>
        </>
      }
    >
      <form id="trade-form" onSubmit={submit} className="grid grid-cols-2 sm:grid-cols-6 gap-4">
        <Field label={`${kind === 'sales' ? 'Sales' : 'Purchase'} date *`} className="col-span-2 sm:col-span-2">
          <input type="date" className="input" value={f.date} onChange={set('date')} required />
        </Field>
        <Field label={`${T.party} name *`} className="col-span-2 sm:col-span-4" hint={isNewParty ? <span className="text-brand-700 font-medium">New {T.party.toLowerCase()} will be added to the master list</span> : undefined}>
          <input className="input" list={`parties-${kind}`} value={f.partyName} onChange={set('partyName')} placeholder={`Type or pick a ${T.party.toLowerCase()}`} autoComplete="off" required autoFocus={!trade} />
          <datalist id={`parties-${kind}`}>
            {parties.map((p) => (
              <option key={p.id} value={p.name} />
            ))}
          </datalist>
        </Field>
        <Field label="Wood / item" className="col-span-1 sm:col-span-3">
          <input className="input" list="items" value={f.item} onChange={set('item')} placeholder="e.g. Teak, Eucalyptus" />
          <datalist id="items">
            {items.map((i) => (
              <option key={i} value={i} />
            ))}
          </datalist>
        </Field>
        <Field label="Vehicle no" className="col-span-1 sm:col-span-3">
          <input className="input uppercase" value={f.vehicleNo} onChange={set('vehicleNo')} placeholder="TN 00 AB 1234" />
        </Field>
        <Field label="Quantity *" className="col-span-1 sm:col-span-2">
          <div className="flex">
            <input type="number" inputMode="decimal" step="0.001" min="0" className="input rounded-r-none" value={f.quantity} onChange={set('quantity')} placeholder="0" required />
            <select className="input w-20 rounded-l-none border-l-0 px-2" value={f.unit} onChange={set('unit')} aria-label="Unit">
              <option value="ton">ton</option>
              <option value="kg">kg</option>
            </select>
          </div>
        </Field>
        <Field label={`Rate per ${f.unit} (₹) *`} className="col-span-1 sm:col-span-2">
          <input type="number" inputMode="decimal" step="0.01" min="0" className="input" value={f.rate} onChange={set('rate')} placeholder="0.00" required />
        </Field>
        <Field label="Total amount (auto)" className="col-span-2 sm:col-span-2">
          <div className="input flex items-center bg-slate-50 font-bold text-slate-900 tabular-nums">{money(total)}</div>
        </Field>
        <Field label={T.paid} className="col-span-1 sm:col-span-2">
          <div className="relative">
            <input type="number" inputMode="decimal" step="0.01" min="0" className="input pr-16" value={f.paid} onChange={set('paid')} placeholder="0.00" />
            <button type="button" className="absolute right-1.5 top-1/2 -translate-y-1/2 btn-sm btn bg-brand-50 text-brand-800 hover:bg-brand-100" onClick={() => setF({ ...f, paid: String(total) })}>
              Full
            </button>
          </div>
        </Field>
        <Field label="Payment mode" className="col-span-1 sm:col-span-2">
          <select className="input" value={f.mode} onChange={set('mode')}>
            {Object.entries(MODE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Balance (auto)" className="col-span-2 sm:col-span-2">
          <div className={`input flex items-center font-bold tabular-nums ${balance > 0 ? 'bg-red-50 text-red-700 border-red-200' : 'bg-brand-50 text-brand-800 border-brand-200'}`}>{money(balance)}</div>
        </Field>
        <Field label="Notes" className="col-span-2 sm:col-span-6">
          <textarea className="input" rows={2} value={f.notes} onChange={set('notes')} placeholder="Optional details" />
        </Field>
        {trade && trade.payments?.length > 0 && (
          <div className="col-span-2 sm:col-span-6">
            <div className="label">Payment history</div>
            <div className="rounded-xl border border-slate-200 divide-y divide-slate-100 text-sm">
              {trade.payments.map((p, i) => (
                <div key={i} className="flex justify-between gap-3 px-3 py-2">
                  <span className="text-slate-600">
                    {fmtDate(p.date)} · {MODE_LABELS[p.mode]}
                    {p.note ? ` · ${p.note}` : ''}
                  </span>
                  <span className="font-semibold tabular-nums">{money(p.amount)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {err && <div className="col-span-2 sm:col-span-6 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{err}</div>}
      </form>
    </Modal>
  )
}

function PaymentForm({ kind, trade, onClose }: { kind: Kind; trade: Trade; onClose: () => void }) {
  const { toast } = useUi()
  const [f, setF] = useState({ date: today(), amount: String(trade.balance), mode: 'cash' as PayMode, note: '' })
  const [err, setErr] = useState('')
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const amt = round2(Number(f.amount) || 0)
    if (amt <= 0) return setErr('Enter an amount more than 0')
    if (amt > trade.balance + 0.004) return setErr(`Amount cannot be more than the balance (${money(trade.balance)})`)
    const paid = round2(trade.paid + amt)
    await db[kind].update(trade.id!, {
      paid,
      balance: round2(trade.total - paid),
      payments: [...(trade.payments || []), { date: f.date, amount: amt, mode: f.mode, note: f.note.trim() }],
      updatedAt: Date.now(),
    })
    toast(`${money(amt)} ${kind === 'sales' ? 'received from' : 'paid to'} ${trade.partyName}`)
    onClose()
  }
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={kind === 'sales' ? 'Receive payment' : 'Make payment'}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" form="pay-form">
            Save payment
          </button>
        </>
      }
    >
      <div className="rounded-xl bg-slate-50 p-3 mb-4 text-sm">
        <div className="font-semibold text-slate-900">{trade.partyName}</div>
        <div className="text-slate-500">
          {trade.billNo} · Total {money(trade.total)} · Balance <span className="text-red-600 font-semibold">{money(trade.balance)}</span>
        </div>
      </div>
      <form id="pay-form" onSubmit={submit} className="grid grid-cols-2 gap-4">
        <Field label="Date">
          <input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required />
        </Field>
        <Field label="Mode">
          <select className="input" value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as PayMode })}>
            {Object.entries(MODE_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Amount (₹)" className="col-span-2">
          <input type="number" inputMode="decimal" step="0.01" className="input text-lg font-semibold" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} autoFocus />
        </Field>
        <Field label="Note" className="col-span-2">
          <input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Optional" />
        </Field>
        {err && <div className="col-span-2 text-sm text-red-700 bg-red-50 rounded-xl px-3 py-2">{err}</div>}
      </form>
    </Modal>
  )
}
