import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { HandCoins, Pencil, Plus, Trash2, Truck, Users, Receipt } from 'lucide-react'
import type { Expense, ExpenseCategory } from '../lib/db'
import { api } from '../lib/api'
import { mutate } from '../lib/store'
import { matches, sum, useAllData } from '../lib/data'
import { CATEGORY_LABELS, fmtDate, inRange, money, rangeLabel, round2, today } from '../lib/format'
import { useAuth } from '../lib/auth'
import { Badge, EmptyState, Field, Modal, PageHeader, Segmented, StatCard, useUi, type Tone } from '../components/ui'
import { DataTable, type Column } from '../components/DataTable'
import { DateRangePicker, SearchBox, Toolbar, useDateRange } from '../components/Filters'
import { ExportMenu } from '../components/ExportMenu'
import { SectionCard } from '../components/Layout'
import { PayBadge, PaySelect } from '../components/Bank'
import { CASH, payLabel, type PayChoice } from '../lib/banks'

const CAT_TONE: Record<ExpenseCategory, Tone> = { lorry: 'blue', labour: 'amber', other: 'violet' }

export function PaymentsPage() {
  const data = useAllData()
  const { isOwner } = useAuth()
  const { confirm, toast } = useUi()
  const [range, setRange] = useDateRange('month')
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<'all' | ExpenseCategory>('all')
  const [params, setParams] = useSearchParams()
  // "+ Payment" on the dashboards opens the form straight away.
  const [editing, setEditing] = useState<Expense | null | undefined>(() => (params.get('new') ? null : undefined))
  useEffect(() => {
    if (params.get('new')) setParams({}, { replace: true })
  }, [params, setParams])

  const inPeriod = useMemo(() => (data?.expenses || []).filter((e) => inRange(e.date, range) && matches(q, e.paidTo, e.notes, e.vehicleNo)), [data, range, q])
  const rows = cat === 'all' ? inPeriod : inPeriod.filter((e) => e.category === cat)
  const by = (c: ExpenseCategory) => sum(inPeriod.filter((e) => e.category === c), (e) => e.amount)
  const total = sum(rows, (e) => e.amount)

  const remove = async (e: Expense) => {
    if (await confirm({ title: 'Delete payment?', message: `${CATEGORY_LABELS[e.category]} of ${money(e.amount)} to ${e.paidTo} will be deleted.`, confirmText: 'Delete', danger: true })) {
      try {
        await mutate(() => api(`/expenses/${e.id}`, { method: 'DELETE' }))
        toast('Payment deleted')
      } catch (err) {
        toast((err as Error).message, 'error')
      }
    }
  }

  const columns: Column<Expense>[] = [
    { key: 'date', header: 'Date', cell: (r) => fmtDate(r.date), mobile: 'subtitle' },
    { key: 'cat', header: 'Type', cell: (r) => <Badge tone={CAT_TONE[r.category]}>{CATEGORY_LABELS[r.category]}</Badge>, mobile: 'subtitle' },
    { key: 'to', header: 'Paid to', cell: (r) => <span className="font-semibold text-slate-900">{r.paidTo}</span>, mobile: 'title' },
    { key: 'mode', header: 'Paid by', cell: (r) => <PayBadge mode={r.mode} accountId={r.bankAccountId} />, mobile: 'detail' },
    { key: 'vehicle', header: 'Vehicle', cell: (r) => r.vehicleNo || '—', mobile: 'detail' },
    { key: 'notes', header: 'Note', cell: (r) => <span className="text-slate-500 max-w-[240px] truncate inline-block align-bottom">{r.notes || '—'}</span>, mobile: 'detail' },
    { key: 'amount', header: 'Amount', cell: (r) => <span className="font-semibold">{money(r.amount)}</span>, align: 'right', mobile: 'value' },
  ]

  return (
    <>
      <PageHeader
        title="Outgoing Payments"
        subtitle={`Lorry, labour and other expenses · ${rangeLabel(range)}`}
        actions={
          <>
            <ExportMenu
              spec={() => ({
                title: 'Outgoing payments',
                subtitle: rangeLabel(range),
                filename: `payments-${range.from || 'all'}`,
                rows,
                columns: [
                  { header: 'Date', value: (r) => r.date, type: 'date' },
                  { header: 'Type', value: (r) => CATEGORY_LABELS[r.category] },
                  { header: 'Paid to', value: (r) => r.paidTo },
                  { header: 'Paid by', value: (r) => payLabel(r.mode, r.bankAccountId, data?.bankAccounts) },
                  { header: 'Vehicle', value: (r) => r.vehicleNo || '' },
                  { header: 'Note', value: (r) => r.notes || '' },
                  { header: 'Amount', value: (r) => r.amount, type: 'money' },
                ],
                totals: { Date: 'Total', Amount: total },
                summary: [
                  ['Lorry', money(by('lorry')).replace('₹', 'Rs ')],
                  ['Labour', money(by('labour')).replace('₹', 'Rs ')],
                  ['Other', money(by('other')).replace('₹', 'Rs ')],
                ],
              })}
            />
            <button className="btn-primary" onClick={() => setEditing(null)}>
              <Plus size={16} /> New payment
            </button>
          </>
        }
      />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <StatCard label="Total paid out" value={money(sum(inPeriod, (e) => e.amount))} icon={<HandCoins size={20} />} tone="red" />
        <StatCard label="Lorry charges" value={money(by('lorry'))} icon={<Truck size={20} />} tone="blue" />
        <StatCard label="Labour charges" value={money(by('labour'))} icon={<Users size={20} />} tone="amber" />
        <StatCard label="Other" value={money(by('other'))} icon={<Receipt size={20} />} tone="violet" />
      </div>
      <SectionCard>
        <Toolbar>
          <DateRangePicker value={range} onChange={setRange} />
          <SearchBox value={q} onChange={setQ} placeholder="Search who was paid, vehicle, note" />
          <Segmented value={cat} onChange={setCat} options={[{ value: 'all', label: 'All' }, { value: 'lorry', label: 'Lorry' }, { value: 'labour', label: 'Labour' }, { value: 'other', label: 'Other' }]} />
        </Toolbar>
        {!data ? (
          <div className="p-10 text-center text-slate-400">Loading…</div>
        ) : (
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(r) => r.id!}
            onRowClick={(r) => setEditing(r)}
            footer={rows.length ? { date: 'Total', amount: money(total) } : undefined}
            actions={(r) => (
              <>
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
            empty={<EmptyState icon={<HandCoins size={26} />} title="No payments for this filter" text="Record lorry hire, labour wages and other expenses here." action={<button className="btn-primary" onClick={() => setEditing(null)}><Plus size={16} /> New payment</button>} />}
          />
        )}
      </SectionCard>
      {editing !== undefined && <ExpenseForm expense={editing} onClose={() => setEditing(undefined)} defaultCategory={cat === 'all' ? 'lorry' : cat} />}
    </>
  )
}

function ExpenseForm({ expense, onClose, defaultCategory }: { expense: Expense | null; onClose: () => void; defaultCategory: ExpenseCategory }) {
  const data = useAllData()
  const { toast } = useUi()
  const [f, setF] = useState({
    date: expense?.date || today(),
    category: expense?.category || defaultCategory,
    paidTo: expense?.paidTo || '',
    amount: expense ? String(expense.amount) : '',
    vehicleNo: expense?.vehicleNo || '',
    notes: expense?.notes || '',
  })
  const [pay, setPay] = useState<PayChoice>(expense ? { mode: expense.mode, bankAccountId: expense.bankAccountId } : CASH)
  const [err, setErr] = useState('')
  const names = [...new Set((data?.expenses || []).map((e) => e.paidTo))]
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value })
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const amount = round2(Number(f.amount) || 0)
    if (!f.paidTo.trim()) return setErr('Enter who was paid')
    if (amount <= 0) return setErr('Amount must be more than 0')
    const row = { date: f.date, category: f.category, paidTo: f.paidTo.trim(), amount, mode: pay.mode, bankAccountId: pay.bankAccountId ?? null, vehicleNo: f.vehicleNo.trim().toUpperCase(), notes: f.notes.trim() }
    setBusy(true)
    try {
      await mutate(() => (expense?.id ? api(`/expenses/${expense.id}`, { method: 'PUT', body: row }) : api('/expenses', { body: row })))
      toast(expense?.id ? 'Payment updated' : 'Payment saved')
      onClose()
    } catch (err) {
      setErr((err as Error).message)
      setBusy(false)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={expense ? 'Edit payment' : 'New outgoing payment'}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" form="exp-form" disabled={busy}>
            {busy ? 'Saving…' : 'Save payment'}
          </button>
        </>
      }
    >
      <form id="exp-form" onSubmit={submit} className="grid grid-cols-2 gap-4">
        <div className="col-span-2">
          <span className="label">Payment type</span>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(CATEGORY_LABELS) as ExpenseCategory[]).map((c) => (
              <button
                type="button"
                key={c}
                onClick={() => setF({ ...f, category: c })}
                className={`h-12 rounded-xl border text-sm font-semibold transition cursor-pointer ${f.category === c ? 'border-brand-700 bg-brand-50 text-brand-900 ring-4 ring-brand-700/10' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
              >
                {c === 'lorry' ? 'Lorry' : c === 'labour' ? 'Labour' : 'Other'}
              </button>
            ))}
          </div>
        </div>
        <Field label="Date *">
          <input type="date" className="input" value={f.date} onChange={set('date')} required />
        </Field>
        <Field label="Amount (₹) *">
          <input type="number" inputMode="decimal" step="0.01" min="0" className="input" value={f.amount} onChange={set('amount')} placeholder="0.00" required autoFocus={!expense} />
        </Field>
        <Field label="Paid to (who) *" className="col-span-2">
          <input className="input" list="paid-to" value={f.paidTo} onChange={set('paidTo')} placeholder={f.category === 'lorry' ? 'Lorry owner / driver' : f.category === 'labour' ? 'Labour name or team' : 'Name'} required />
          <datalist id="paid-to">
            {names.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </Field>
        <Field label="Vehicle no" className="col-span-2">
          <input className="input uppercase" value={f.vehicleNo} onChange={set('vehicleNo')} placeholder="Optional" />
        </Field>
        <PaySelect className="col-span-2" label="Paid from (cash / bank)" value={pay} onChange={setPay} />
        <Field label="Note / details" className="col-span-2">
          <textarea className="input" rows={2} value={f.notes} onChange={set('notes')} placeholder="e.g. Trip from Salem, 6 workers loading" />
        </Field>
        {err && <div className="col-span-2 text-sm text-red-700 bg-red-50 rounded-xl px-3 py-2">{err}</div>}
      </form>
    </Modal>
  )
}
