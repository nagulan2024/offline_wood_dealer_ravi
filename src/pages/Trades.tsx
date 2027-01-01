import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { AlertTriangle, Camera, Receipt, CircleDollarSign, FileDown, Image as ImageIcon, Pencil, Plus, Scale, ShoppingCart, Trash2, Truck, Wallet, X } from 'lucide-react'
import type { DefaultCharges, Trade, Unit } from '../lib/db'
import { ChargesEditor, chargesError, chargesNet, toCharges, toLines, type ChargeLine } from '../components/Charges'
import { api, ApiError } from '../lib/api'
import { mutate, refresh } from '../lib/store'
import { matches, sum, sumTons, useAllData } from '../lib/data'
import { fmtDate, kg, money, qty, isOverdue, paymentDates, rangeLabel, round2, round3, today } from '../lib/format'
import { compressImage } from '../lib/image'
import { PayBadge, PaySelect } from '../components/Bank'
import { CASH, payLabel, type PayChoice } from '../lib/banks'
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
        matches(q, t.partyName, t.billNo, t.item, t.vehicleNo, t.notes, t.slipNo) &&
        (status === 'all' || (status === 'due' ? t.balance > 0.004 : t.balance <= 0.004)),
    )
  }, [data, kind, range, q, status])

  const tot = { total: sum(rows, (r) => r.total), paid: sum(rows, (r) => r.paid), balance: sum(rows, (r) => r.balance), tons: sumTons(rows) }

  const remove = async (t: Trade) => {
    if (await confirm({ title: `Delete ${T.one}?`, message: `${t.billNo} for ${t.partyName} (${money(t.total)}) will be deleted permanently.`, confirmText: 'Delete', danger: true })) {
      try {
        await mutate(() => api(`/trades/${kind}/${t.id}`, { method: 'DELETE' }))
        toast(`${T.title.slice(0, -1)} deleted`)
      } catch (e) {
        toast((e as Error).message, 'error')
      }
    }
  }

  const columns: Column<Trade>[] = [
    { key: 'date', header: kind === 'sales' ? 'Sales date' : 'Purchase date', cell: (r) => fmtDate(r.date), mobile: 'subtitle' },
    {
      key: 'payDates',
      header: 'Payment date',
      cell: (r) => {
        const paidOn = paymentDates(r)
        const toPay = r.balance > 0.004 ? r.dueDate : undefined
        if (!paidOn.length && !toPay) return <span className="text-slate-400">—</span>
        return (
          <span className="inline-block whitespace-nowrap text-xs">
            {paidOn.length > 0 && <span className="block">Paid {paidOn.map(fmtDate).join(', ')}</span>}
            {toPay && (
              <span className={`block ${isOverdue(r) ? 'text-red-600 font-semibold' : 'text-slate-500'}`}>
                To pay {fmtDate(toPay)}
                {isOverdue(r) && ' (overdue)'}
              </span>
            )}
          </span>
        )
      },
      mobile: 'detail',
    },
    { key: 'bill', header: 'Bill no', cell: (r) => <span className="text-slate-500">{r.billNo}</span>, mobile: 'subtitle' },
    { key: 'party', header: T.party, cell: (r) => <span className="font-semibold text-slate-900">{r.partyName}</span>, mobile: 'title' },
    {
      key: 'qty',
      header: 'Quantity',
      cell: (r) => (
        <span title={r.grossWeight != null ? `Weighbridge: ${kg(r.grossWeight)} − ${kg(r.tareWeight || 0)}` : undefined}>
          {r.grossWeight != null && <Scale size={13} className="inline mr-1 text-slate-400 align-[-2px]" />}
          {qty(r.quantity, r.unit)}
        </span>
      ),
      align: 'right',
      mobile: 'detail',
    },
    { key: 'rate', header: 'Rate', cell: (r) => `${money(r.rate)}/${r.unit}`, align: 'right', mobile: 'hide' },
    {
      key: 'total',
      header: 'Total',
      cell: (r) =>
        r.charges?.length ? (
          <span title={r.charges.map((c) => `${c.sign === 1 ? '+' : '−'} ${c.label} ${money(c.amount)}`).join('\n')}>
            {money(r.total)}
            <span className="block text-[11px] font-normal text-slate-500">
              {chargesNet(r.charges) >= 0 ? '+' : '−'}
              {money(Math.abs(chargesNet(r.charges)))} charges
            </span>
          </span>
        ) : (
          money(r.total)
        ),
      align: 'right',
      mobile: 'value',
    },
    { key: 'paid', header: T.paidShort, cell: (r) => money(r.paid), align: 'right', mobile: 'detail' },
    {
      key: 'by',
      header: 'Paid by',
      // The latest payment shows which bank account (or cash) the money went through.
      cell: (r) => {
        const last = r.payments[r.payments.length - 1]
        return last ? <PayBadge mode={last.mode} accountId={last.bankAccountId} compact /> : <span className="text-slate-400">—</span>
      },
      mobile: 'detail',
    },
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
                  { header: 'Payment date', value: (r) => paymentDates(r).map(fmtDate).join(', ') },
                  { header: 'Date to pay', value: (r) => (r.dueDate ? fmtDate(r.dueDate) : '') },
                  { header: 'Bill No', value: (r) => r.billNo },
                  { header: T.party, value: (r) => r.partyName },
                  { header: 'Item', value: (r) => r.item || '' },
                  { header: 'Lorry No', value: (r) => r.vehicleNo || '' },
                  { header: 'Gross kg', value: (r) => r.grossWeight ?? '', type: 'number' },
                  { header: 'Tare kg', value: (r) => r.tareWeight ?? '', type: 'number' },
                  { header: 'Net kg', value: (r) => (r.grossWeight != null ? r.grossWeight - (r.tareWeight || 0) : ''), type: 'number' },
                  { header: 'Slip No', value: (r) => r.slipNo || '' },
                  { header: 'Qty', value: (r) => r.quantity, type: 'number' },
                  { header: 'Unit', value: (r) => r.unit },
                  { header: 'Rate', value: (r) => r.rate, type: 'money' },
                  { header: 'Amount', value: (r) => round2(r.quantity * r.rate), type: 'money' },
                  { header: 'Charges', value: (r) => (r.charges || []).map((c) => `${c.sign === 1 ? '+' : '-'} ${c.label} ${c.amount}`).join(', ') },
                  { header: 'Charges net', value: (r) => chargesNet(r.charges), type: 'money' },
                  { header: 'Total', value: (r) => r.total, type: 'money' },
                  { header: T.paidShort, value: (r) => r.paid, type: 'money' },
                  { header: 'Balance', value: (r) => r.balance, type: 'money' },
                  { header: 'Paid by', value: (r) => (r.payments.length ? payLabel(r.payments[r.payments.length - 1].mode, r.payments[r.payments.length - 1].bankAccountId, data?.bankAccounts) : '') },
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
          <SearchBox value={q} onChange={setQ} placeholder={`Search ${T.party.toLowerCase()}, bill no, item, lorry, slip no`} />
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
  const { toast } = useUi()
  // A bill with one payment can have that payment's date and mode corrected here.
  const only = trade?.payments?.length === 1 ? trade.payments[0] : undefined
  // While money is still due, the payment date field shows the date to pay, not the date of a payment already made.
  const showsDue = !!trade && trade.balance > 0.004 && !!trade.dueDate && (!only || trade.dueDate > only.date)
  const [f, setF] = useState({
    date: trade?.date || today(),
    // When the money was paid, or when it will be. '' = not set.
    paymentDate: (showsDue ? trade?.dueDate : only?.date || trade?.dueDate) || '',
    partyName: trade?.partyName || '',
    item: trade?.item || '',
    vehicleNo: trade?.vehicleNo || '',
    quantity: trade ? String(trade.quantity) : '',
    unit: (trade?.unit || 'ton') as Unit,
    rate: trade ? String(trade.rate) : '',
    paid: trade ? String(trade.paid) : '',
    notes: trade?.notes || '',
    grossWeight: trade?.grossWeight != null ? String(trade.grossWeight) : '',
    tareWeight: trade?.tareWeight != null ? String(trade.tareWeight) : '',
    slipNo: trade?.slipNo || '',
  })
  const [pay, setPay] = useState<PayChoice>(only ? { mode: only.mode, bankAccountId: only.bankAccountId } : trade ? { mode: trade.mode, bankAccountId: trade.bankAccountId } : CASH)
  // Charges such as driver charges: a saved bill keeps its own, a new bill starts from the defaults in Settings.
  const [lines, setLines] = useState<ChargeLine[]>(() => toLines(trade?.charges))
  const [touched, setTouched] = useState(!!trade)
  const [dateTouched, setDateTouched] = useState(false)
  useEffect(() => {
    if (trade) return
    let live = true
    api<DefaultCharges>('/settings/charges')
      .then((d) => live && setLines((cur) => (cur.length ? cur : toLines(d[kind]))))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [trade, kind])
  const editLines = (l: ChargeLine[]) => (setLines(l), setTouched(true))
  // undefined = keep the saved photo, null = remove it, string = new photo
  const [photo, setPhoto] = useState<string | null | undefined>(undefined)
  const [viewPhoto, setViewPhoto] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  // Weighbridge: weights in kg; net weight fills the quantity in the bill's unit.
  const weighed = f.grossWeight !== '' || f.tareWeight !== ''
  const gross = Number(f.grossWeight) || 0
  const tare = Number(f.tareWeight) || 0
  const net = gross - tare
  const weightError = !weighed ? '' : f.grossWeight === '' ? 'Enter the gross weight' : f.tareWeight === '' ? 'Enter the tare weight' : gross < tare ? 'Gross weight is less than tare weight. Check the slip.' : net === 0 ? 'Net weight is 0' : ''
  const netQty = weighed && !weightError ? round3(f.unit === 'ton' ? net / 1000 : net) : 0
  const quantity = weighed ? (weightError ? 0 : round3(f.unit === 'ton' ? net / 1000 : net)) : Number(f.quantity) || 0
  const hasPhoto = photo === undefined ? !!trade?.hasPhoto : !!photo
  const pickPhoto = async (file?: File) => {
    if (!file) return
    try {
      setPhoto(await compressImage(file))
      setViewPhoto(null)
    } catch {
      toast('Could not read that photo. Try another one.', 'error')
    }
  }
  const showPhoto = async () => {
    if (photo) return setViewPhoto(photo)
    try {
      setViewPhoto((await api<{ data: string }>(`/trades/${kind}/${trade!.id}/photo`)).data)
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  const parties = data?.parties.filter((p) => p.type === T.partyType) || []
  const items = [...new Set([...(data?.purchases || []), ...(data?.sales || [])].map((t) => t.item).filter(Boolean))] as string[]
  const amount = round2(quantity * (Number(f.rate) || 0))
  const charges = toCharges(lines)
  const added = round2(charges.filter((c) => c.sign === 1).reduce((a, c) => a + c.amount, 0))
  const deducted = round2(charges.filter((c) => c.sign === -1).reduce((a, c) => a + c.amount, 0))
  const total = round2(amount + chargesNet(charges))
  const paid = round2(Number(f.paid) || 0)
  const balance = round2(total - paid)
  const later = f.paymentDate > today()
  const paidChanged = paid !== (trade?.paid ?? 0)
  const paidMore = paid > (trade?.paid ?? 0)
  // An untouched date to pay is never used as the date of a payment.
  const keepsDue = showsDue && !dateTouched
  // The date applies to a change in the paid amount, or corrects a single payment when the field shows that payment's date.
  const dateUsed = paid > 0 && !keepsDue && (paidMore || (!showsDue && (paidChanged || !!only)))
  // A payment already made on that date is not a date to pay: saving it as one would mark the rest of the bill overdue the next day.
  const datePaidOnly = dateUsed && !!f.paymentDate && !later
  // Money can be paid in advance, before the bill date; a date to pay cannot be before it.
  const advanceOk = paid > 0 && !showsDue
  const isNewParty = f.partyName.trim() && !parties.some((p) => p.name.toLowerCase() === f.partyName.trim().toLowerCase())
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    const name = f.partyName.trim()
    if (!name) return setErr(`${T.party} name is required`)
    if (weightError) return setErr(weightError)
    if (!(quantity > 0)) return setErr('Quantity must be more than 0')
    if (!(Number(f.rate) > 0)) return setErr('Rate must be more than 0')
    const chErr = chargesError(lines)
    if (chErr) return setErr(chErr)
    if (!(total > 0)) return setErr('The bill total must be more than 0. Check the deductions.')
    if (paid < 0) return setErr(`${T.paid} cannot be negative`)
    if (paid > total + 0.004) return setErr(`${T.paid} cannot be more than the total (${money(total)})`)
    if (f.paymentDate && f.paymentDate < f.date && !advanceOk) return setErr(`Payment date cannot be before the ${T.one} date`)
    setBusy(true)
    try {
      // The server works out total and balance again, assigns the bill number and adds a new party if needed.
      const body = {
        date: f.date,
        paymentDate: dateUsed ? f.paymentDate || f.date : undefined,
        // undefined keeps the saved date to pay.
        dueDate: (trade && !dateTouched) || datePaidOnly || (f.paymentDate && f.paymentDate < f.date) ? undefined : f.paymentDate,
        ...(trade ? { baseUpdatedAt: trade.updatedAt ?? null } : {}),
        partyName: name,
        item: f.item.trim(),
        vehicleNo: f.vehicleNo.trim(),
        quantity,
        unit: f.unit,
        rate: Number(f.rate),
        charges,
        paid,
        mode: pay.mode,
        bankAccountId: pay.bankAccountId ?? null,
        notes: f.notes.trim(),
        grossWeight: weighed ? gross : null,
        tareWeight: weighed ? tare : null,
        slipNo: f.slipNo.trim(),
        ...(photo !== undefined ? { slipPhoto: photo } : {}),
      }
      const saved = await mutate(() => (trade?.id ? api<Trade>(`/trades/${kind}/${trade.id}`, { method: 'PUT', body }) : api<Trade>(`/trades/${kind}`, { body })))
      toast(trade?.id ? `${saved.billNo} updated` : `${T.title.slice(0, -1)} ${saved.billNo} saved`)
      onClose()
    } catch (e2) {
      setErr((e2 as Error).message)
      if (e2 instanceof ApiError && e2.status === 409) refresh()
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
        <Field label={`${kind === 'sales' ? 'Sales' : 'Purchase'} date *`} className="col-span-1 sm:col-span-3">
          <input type="date" className="input" value={f.date} onChange={set('date')} required />
        </Field>
        <Field label="Payment date" className="col-span-1 sm:col-span-3" hint={keepsDue && paidMore ? <span className="text-slate-500">Date to pay the balance. The change in amount paid is dated today</span> : later ? <span className="text-slate-500">{dateUsed ? 'Amount paid counts as paid, dated this day' : 'To be paid on this date'}</span> : undefined}>
          <input type="date" className="input" value={f.paymentDate} onChange={(e) => (setDateTouched(true), set('paymentDate')(e))} min={advanceOk ? undefined : f.date} />
        </Field>
        <Field label={`${T.party} name *`} className="col-span-2 sm:col-span-6" hint={isNewParty ? <span className="text-brand-700 font-medium">New {T.party.toLowerCase()} will be added to the master list</span> : undefined}>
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
        <Field label="Lorry no" className="col-span-1 sm:col-span-3">
          <input className="input uppercase" value={f.vehicleNo} onChange={set('vehicleNo')} placeholder="TN 00 AB 1234" />
        </Field>
        <fieldset className="col-span-2 sm:col-span-6 rounded-2xl border border-slate-200 bg-slate-50/60 p-3 sm:p-4">
          <legend className="px-1.5 text-sm font-semibold text-slate-700 flex items-center gap-1.5">
            <Scale size={15} className="text-brand-700" /> Weighbridge <span className="font-normal text-slate-500">(optional, weights in kg)</span>
          </legend>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
            <Field label="Gross weight (lorry + wood)" className="col-span-1 sm:col-span-2">
              <input type="number" inputMode="decimal" step="1" min="0" className="input bg-white" value={f.grossWeight} onChange={set('grossWeight')} placeholder="e.g. 15000" />
            </Field>
            <Field label="Tare weight (empty lorry)" className="col-span-1 sm:col-span-2">
              <input type="number" inputMode="decimal" step="1" min="0" className="input bg-white" value={f.tareWeight} onChange={set('tareWeight')} placeholder="e.g. 6000" />
            </Field>
            <Field label="Net weight (auto)" className="col-span-2 sm:col-span-2">
              <div className={`input flex items-center justify-between gap-2 font-bold tabular-nums ${weightError && f.grossWeight !== '' && f.tareWeight !== '' ? 'bg-red-50 text-red-700 border-red-200' : 'bg-white text-slate-900'}`}>
                <span>{weighed && f.grossWeight !== '' && f.tareWeight !== '' ? kg(net) : '—'}</span>
                {netQty > 0 && f.unit === 'ton' && <span className="text-xs font-semibold text-slate-500">= {qty(netQty, 'ton')}</span>}
              </div>
            </Field>
            {viewPhoto && hasPhoto && (
              <div className="col-span-2 sm:col-span-6 relative">
                <img src={viewPhoto} alt="Weighbridge slip" className="w-full max-h-[60dvh] object-contain rounded-xl border border-slate-200 bg-white" />
                <button type="button" className="absolute top-2 right-2 icon-btn bg-white/90 shadow" onClick={() => setViewPhoto(null)} aria-label="Close photo">
                  <X size={16} />
                </button>
              </div>
            )}
            {weightError && f.grossWeight !== '' && f.tareWeight !== '' && (
              <div className="col-span-2 sm:col-span-6 flex items-center gap-2 text-sm font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2" role="alert">
                <AlertTriangle size={16} /> {weightError}
              </div>
            )}
            <Field label="Slip no" className="col-span-1 sm:col-span-2">
              <input className="input bg-white" value={f.slipNo} onChange={set('slipNo')} placeholder="Optional" />
            </Field>
            <div className="col-span-1 sm:col-span-4">
              <span className="label">Slip photo</span>
              {hasPhoto ? (
                <div className="flex items-center gap-2">
                  {photo ? <img src={photo} alt="Weighbridge slip" className="size-10 rounded-lg object-cover border border-slate-200" /> : <ImageIcon size={18} className="text-slate-400" />}
                  <button type="button" className="btn-secondary btn-sm" onClick={showPhoto}>
                    View
                  </button>
                  <button type="button" className="icon-btn hover:text-red-600 hover:bg-red-50" onClick={() => (setPhoto(null), setViewPhoto(null))} title="Remove photo" aria-label="Remove photo">
                    <X size={16} />
                  </button>
                </div>
              ) : (
                <label className="btn-secondary h-11 cursor-pointer w-full sm:w-auto">
                  <Camera size={16} /> Add photo
                  <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => pickPhoto(e.target.files?.[0])} />
                </label>
              )}
            </div>
          </div>
        </fieldset>
        <Field label={weighed ? 'Quantity (from net weight)' : 'Quantity *'} className="col-span-1 sm:col-span-2">
          <div className="flex">
            {weighed ? (
              <div className="input rounded-r-none flex items-center bg-slate-50 font-semibold tabular-nums">{quantity ? qty(quantity) : '—'}</div>
            ) : (
              <input type="number" inputMode="decimal" step="0.001" min="0" className="input rounded-r-none" value={f.quantity} onChange={set('quantity')} placeholder="0" required />
            )}
            <select className="input w-20 rounded-l-none border-l-0 px-2" value={f.unit} onChange={set('unit')} aria-label="Unit">
              <option value="ton">ton</option>
              <option value="kg">kg</option>
            </select>
          </div>
        </Field>
        <Field label={`Rate per ${f.unit} (₹) *`} className="col-span-1 sm:col-span-2">
          <input type="number" inputMode="decimal" step="0.01" min="0" className="input" value={f.rate} onChange={set('rate')} placeholder="0.00" required />
        </Field>
        <Field label="Amount (quantity × rate)" className="col-span-2 sm:col-span-2">
          <div className="input flex items-center bg-slate-50 font-semibold text-slate-900 tabular-nums">{money(amount)}</div>
        </Field>
        <fieldset className="col-span-2 sm:col-span-6 rounded-2xl border border-slate-200 bg-slate-50/60 p-3 sm:p-4">
          <legend className="px-1.5 text-sm font-semibold text-slate-700 flex items-center gap-1.5">
            <Receipt size={15} className="text-brand-700" /> Charges <span className="font-normal text-slate-500">(driver charges, commission… Add or Deduct)</span>
          </legend>
          <ChargesEditor lines={lines} onChange={editLines} idPrefix={kind} />
          {!touched && !trade && lines.length > 0 && <p className="mt-2 text-xs text-slate-500">Filled in from your default charges. Change them in Settings → Default charges.</p>}
          <div className="mt-3 rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 text-sm">
            <div className="flex justify-between px-3 py-2">
              <span className="text-slate-600">Amount (quantity × rate)</span>
              <span className="tabular-nums">{money(amount)}</span>
            </div>
            {added > 0 && (
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-600">+ Charges added</span>
                <span className="tabular-nums">{money(added)}</span>
              </div>
            )}
            {deducted > 0 && (
              <div className="flex justify-between px-3 py-2">
                <span className="text-slate-600">− Deducted</span>
                <span className="tabular-nums text-red-700">−{money(deducted)}</span>
              </div>
            )}
            <div className="flex justify-between px-3 py-2.5 font-bold text-slate-900">
              <span>Bill total</span>
              <span className={`tabular-nums ${total < 0 ? 'text-red-700' : ''}`}>{money(total)}</span>
            </div>
          </div>
        </fieldset>
        <Field label={T.paid} className="col-span-1 sm:col-span-2">
          <div className="relative">
            <input type="number" inputMode="decimal" step="0.01" min="0" className="input pr-16" value={f.paid} onChange={set('paid')} placeholder="0.00" />
            <button type="button" className="absolute right-1.5 top-1/2 -translate-y-1/2 btn-sm btn bg-brand-50 text-brand-800 hover:bg-brand-100" onClick={() => setF({ ...f, paid: String(total) })}>
              Full
            </button>
          </div>
        </Field>
        <PaySelect className="col-span-1 sm:col-span-2" label="Paid by (cash / bank)" value={pay} onChange={setPay} />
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
                    <span className="inline-flex items-center gap-1.5 flex-wrap">
                      {fmtDate(p.date)} · <PayBadge mode={p.mode} accountId={p.bankAccountId} compact />
                      {p.note ? ` · ${p.note}` : ''}
                    </span>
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
  const [f, setF] = useState({ date: today(), amount: String(trade.balance), note: '' })
  const [pay, setPay] = useState<PayChoice>(CASH)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const amt = round2(Number(f.amount) || 0)
    if (amt <= 0) return setErr('Enter an amount more than 0')
    if (amt > trade.balance + 0.004) return setErr(`Amount cannot be more than the balance (${money(trade.balance)})`)
    setBusy(true)
    try {
      await mutate(() => api(`/trades/${kind}/${trade.id}/payments`, { body: { date: f.date, amount: amt, mode: pay.mode, bankAccountId: pay.bankAccountId ?? null, note: f.note.trim() } }))
      toast(`${money(amt)} ${kind === 'sales' ? 'received from' : 'paid to'} ${trade.partyName}`)
      onClose()
    } catch (e2) {
      setErr((e2 as Error).message)
      setBusy(false)
    }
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
          <button className="btn-primary" form="pay-form" disabled={busy}>
            {busy ? 'Saving…' : 'Save payment'}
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
        <PaySelect value={pay} onChange={setPay} label={kind === 'sales' ? 'Received in' : 'Paid from'} />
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
