import { useMemo, useState, type FormEvent } from 'react'
import { ArrowDownLeft, ArrowUpRight, Landmark, Lock, Pencil, PiggyBank, Plus, Trash2, Wallet } from 'lucide-react'
import type { CapitalEntry, CapitalType, PayMode } from '../lib/db'
import { api } from '../lib/api'
import { mutate } from '../lib/store'
import { CASH_KIND_LABELS, cashBook, cashSummary, matches, sum, useAllData, type CashKind, type CashRow } from '../lib/data'
import { CAPITAL_LABELS, fmtDate, inRange, MODE_LABELS, money, rangeLabel, round2, today } from '../lib/format'
import { useAuth } from '../lib/auth'
import { Badge, EmptyState, Field, Modal, PageHeader, Segmented, StatCard, useUi, type Tone } from '../components/ui'
import { DataTable, type Column } from '../components/DataTable'
import { DateRangePicker, SearchBox, Toolbar, useDateRange } from '../components/Filters'
import { ExportMenu } from '../components/ExportMenu'
import { SectionCard } from '../components/Layout'
import { PayBadge, PaySelect } from '../components/Bank'
import { CASH, payLabel, type PayChoice } from '../lib/banks'
import { BankAccountsSection } from './BankAccounts'

const KIND_TONE: Record<CashKind, Tone> = { capital: 'green', withdraw: 'violet', receipt: 'green', supplier: 'blue', lorry: 'amber', labour: 'amber', other: 'slate' }
const rs = (n: number) => money(n).replace('₹', 'Rs ')

type Filter = 'all' | 'in' | 'out' | 'capital'

export function CashPage() {
  const { isOwner } = useAuth()
  if (!isOwner)
    return <EmptyState icon={<Lock size={26} />} title="Only the owner can see this page" text="Capital and the cash balance are visible to the owner only." />
  return <CashBook />
}

function CashBook() {
  const data = useAllData()
  const { confirm, toast } = useUi()
  const [range, setRange] = useDateRange('month')
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [editing, setEditing] = useState<{ entry: CapitalEntry | null; type: CapitalType } | null>(null)

  const all = useMemo(() => (data ? cashBook(data) : []), [data])
  const total = useMemo(() => cashSummary(all), [all])
  const opening = data?.capital.find((c) => c.type === 'opening')

  // Balance carried in from before the chosen period.
  const before = range.from ? all.filter((r) => r.date < range.from) : []
  const broughtForward = before.length ? before[before.length - 1].balance : 0
  const inPeriod = all.filter((r) => inRange(r.date, range))
  const rows = inPeriod
    .filter(
      (r) =>
        matches(q, r.title, r.detail, CASH_KIND_LABELS[r.kind]) &&
        (filter === 'all' || (filter === 'in' ? r.amount > 0 : filter === 'out' ? r.amount < 0 : r.kind === 'capital' || r.kind === 'withdraw')),
    )
    .reverse()
  const moneyIn = sum(rows.filter((r) => r.amount > 0), (r) => r.amount)
  const moneyOut = sum(rows.filter((r) => r.amount < 0), (r) => -r.amount)
  const closing = inPeriod.length ? inPeriod[inPeriod.length - 1].balance : broughtForward

  const capitalRow = (r: CashRow) => (r.id.startsWith('c') ? data?.capital.find((c) => `c${c.id}` === r.id) : undefined)

  const remove = async (c: CapitalEntry) => {
    if (await confirm({ title: 'Delete capital entry?', message: `${CAPITAL_LABELS[c.type]} of ${money(c.amount)} on ${fmtDate(c.date)} will be deleted.`, confirmText: 'Delete', danger: true })) {
      try {
        await mutate(() => api(`/capital/${c.id}`, { method: 'DELETE' }))
        toast('Capital entry deleted')
      } catch (e) {
        toast((e as Error).message, 'error')
      }
    }
  }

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
      cell: (r) => <span className={`font-semibold ${r.amount < 0 ? 'text-red-600' : 'text-brand-700'}`}>{r.amount < 0 ? '−' : '+'}{money(Math.abs(r.amount))}</span>,
      align: 'right',
      mobile: 'value',
    },
    { key: 'balance', header: 'Balance', cell: (r) => <span className={`font-semibold ${r.balance < 0 ? 'text-red-600' : 'text-slate-900'}`}>{money(r.balance)}</span>, align: 'right', mobile: 'detail' },
  ]

  if (!data) return <div className="p-10 text-center text-slate-400">Loading…</div>

  return (
    <>
      <PageHeader
        title="Cash & Capital"
        subtitle="Money put in, money taken out and every payment, with the running cash balance"
        actions={
          <>
            <ExportMenu
              spec={() => ({
                title: 'Cash book',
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
            {opening ? (
              <button className="btn-secondary" onClick={() => setEditing({ entry: null, type: 'withdraw' })}>
                <ArrowUpRight size={16} /> Withdraw
              </button>
            ) : null}
            <button className="btn-primary" onClick={() => setEditing({ entry: null, type: opening ? 'add' : 'opening' })}>
              <Plus size={16} /> {opening ? 'Add capital' : 'Opening capital'}
            </button>
          </>
        }
      />

      {!opening && (
        <div className="card p-4 sm:p-5 mb-5 border-amber-200 bg-amber-50/60 flex flex-col sm:flex-row sm:items-center gap-3">
          <PiggyBank className="text-amber-600 shrink-0" size={28} />
          <div className="flex-1 text-sm text-amber-900">
            <div className="font-semibold">Start by entering your opening capital</div>
            The money you started with on a date, for example ₹10,00,000. The cash balance below counts from there.
          </div>
          <button className="btn-primary" onClick={() => setEditing({ entry: null, type: 'opening' })}>
            <Plus size={16} /> Opening capital
          </button>
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-4 sm:gap-5 mb-5">
        <div className="card p-5 sm:p-6 bg-gradient-to-br from-brand-900 to-brand-950 text-white lg:col-span-1">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-brand-200/80">
            <Wallet size={14} /> Current cash balance
          </div>
          <div className={`mt-2 text-3xl sm:text-4xl font-bold tabular-nums ${total.balance < 0 ? 'text-red-300' : ''}`}>{money(total.balance)}</div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-xs">
            {(Object.keys(MODE_LABELS) as PayMode[]).map((m) => (
              <div key={m} className="rounded-xl bg-white/8 px-2.5 py-2 min-w-0">
                <div className="text-brand-200/80">{MODE_LABELS[m]}</div>
                <div className={`font-semibold tabular-nums whitespace-nowrap text-[11px] sm:text-xs ${total.byMode[m] < 0 ? "text-red-300" : ""}`}>{money(total.byMode[m])}</div>
              </div>
            ))}
          </div>
          {opening && <div className="mt-3 text-xs text-brand-200/70">Since opening capital on {fmtDate(opening.date)}</div>}
        </div>
        <SectionCard title="How the balance is worked out" className="lg:col-span-2">
          <dl className="p-4 sm:p-5 grid sm:grid-cols-2 gap-x-8 gap-y-2 text-sm">
            <Line label="Capital added (incl. opening)" value={total.capitalAdded} sign="+" />
            <Line label="Customer receipts" value={total.receipts} sign="+" />
            <Line label="Capital withdrawn" value={total.capitalWithdrawn} sign="−" />
            <Line label="Supplier payments" value={total.supplierPayments} sign="−" />
            <Line label="Lorry charges" value={total.lorry} sign="−" />
            <Line label="Labour charges" value={total.labour} sign="−" />
            {total.other > 0 && <Line label="Other expenses" value={total.other} sign="−" />}
            <div className="sm:col-span-2 border-t border-slate-200 mt-1 pt-2 flex justify-between font-bold">
              <dt>Current balance</dt>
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

      <SectionCard>
        <Toolbar>
          <DateRangePicker value={range} onChange={setRange} />
          <SearchBox value={q} onChange={setQ} placeholder="Search name, bill no, note" />
          <Segmented value={filter} onChange={setFilter} options={[{ value: 'all', label: 'All' }, { value: 'in', label: 'Money in' }, { value: 'out', label: 'Money out' }, { value: 'capital', label: 'Capital' }]} />
        </Toolbar>
        <div className="hidden md:block">
          <DataTable
            // On wide screens "Money in" and "Money out" say it all; the signed amount is for the phone cards.
            columns={columns.filter((c) => c.key !== 'amount')}
            rows={rows}
            rowKey={(r) => r.id}
            onRowClick={(r) => {
              const c = capitalRow(r)
              if (c) setEditing({ entry: c, type: c.type })
            }}
            footer={rows.length ? { date: 'Total', in: money(moneyIn), out: money(moneyOut) } : undefined}
            actions={(r) => {
              const c = capitalRow(r)
              return c ? <CapitalActions onEdit={() => setEditing({ entry: c, type: c.type })} onDelete={() => remove(c)} /> : <span className="inline-block w-[72px]" />
            }}
            empty={<Empty />}
          />
        </div>
        <div className="md:hidden">
          <DataTable
            columns={columns.filter((c) => c.key !== 'in' && c.key !== 'out')}
            rows={rows}
            rowKey={(r) => r.id}
            onRowClick={(r) => {
              const c = capitalRow(r)
              if (c) setEditing({ entry: c, type: c.type })
            }}
            empty={<Empty />}
          />
        </div>
      </SectionCard>
      {editing && <CapitalForm entry={editing.entry} type={editing.type} hasOpening={!!opening && opening.id !== editing.entry?.id} onClose={() => setEditing(null)} />}
    </>
  )
}

function Empty() {
  return <EmptyState icon={<Wallet size={26} />} title="No money movements for this filter" text="Capital, customer receipts, supplier payments, lorry and labour charges all show here." />
}

function CapitalActions({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  return (
    <>
      <button className="icon-btn" onClick={onEdit} title="Edit" aria-label="Edit">
        <Pencil size={16} />
      </button>
      <button className="icon-btn hover:text-red-600 hover:bg-red-50" onClick={onDelete} title="Delete" aria-label="Delete">
        <Trash2 size={16} />
      </button>
    </>
  )
}

function Line({ label, value, sign }: { label: string; value: number; sign: '+' | '−' }) {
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

function CapitalForm({ entry, type, hasOpening, onClose }: { entry: CapitalEntry | null; type: CapitalType; hasOpening: boolean; onClose: () => void }) {
  const { toast } = useUi()
  const [f, setF] = useState({ date: entry?.date || today(), type: entry?.type || type, amount: entry ? String(entry.amount) : '', notes: entry?.notes || '' })
  const [pay, setPay] = useState<PayChoice>(entry ? { mode: entry.mode, bankAccountId: entry.bankAccountId } : CASH)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const types = (Object.keys(CAPITAL_LABELS) as CapitalType[]).filter((t) => t !== 'opening' || !hasOpening)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const amount = round2(Number(f.amount) || 0)
    if (amount <= 0) return setErr('Amount must be more than 0')
    setBusy(true)
    const body = { date: f.date, type: f.type, amount, mode: pay.mode, bankAccountId: pay.bankAccountId ?? null, notes: f.notes.trim() }
    try {
      await mutate(() => (entry?.id ? api(`/capital/${entry.id}`, { method: 'PUT', body }) : api('/capital', { body })))
      toast(entry?.id ? 'Capital entry updated' : `${CAPITAL_LABELS[f.type]}: ${money(amount)} saved`)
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
      title={entry ? 'Edit capital entry' : CAPITAL_LABELS[f.type]}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" form="capital-form" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      <form id="capital-form" onSubmit={submit} className="grid grid-cols-2 gap-4">
        <div className="col-span-2">
          <span className="label">Type</span>
          <div className={`grid gap-2 ${types.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {types.map((t) => (
              <button
                type="button"
                key={t}
                onClick={() => setF({ ...f, type: t })}
                className={`h-12 rounded-xl border text-sm font-semibold transition cursor-pointer ${f.type === t ? 'border-brand-700 bg-brand-50 text-brand-900 ring-4 ring-brand-700/10' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
              >
                {t === 'opening' ? 'Opening' : t === 'add' ? 'Add' : 'Withdraw'}
              </button>
            ))}
          </div>
        </div>
        <Field label="Date *">
          <input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required />
        </Field>
        <Field label="Amount (₹) *">
          <input type="number" inputMode="decimal" step="0.01" min="0" className="input" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="e.g. 1000000" required autoFocus={!entry} />
        </Field>
        {Number(f.amount) > 0 && <div className="col-span-2 -mt-2 text-sm font-semibold text-brand-800">{money(Number(f.amount))}</div>}
        <PaySelect className="col-span-2" label={f.type === 'withdraw' ? 'Taken from (cash / bank account)' : 'Put into (cash / bank account)'} value={pay} onChange={setPay} />
        <Field label="Note" className="col-span-2">
          <textarea className="input" rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder={f.type === 'withdraw' ? 'e.g. Owner drawings' : 'e.g. From savings, bank loan'} />
        </Field>
        {err && <div className="col-span-2 text-sm text-red-700 bg-red-50 rounded-xl px-3 py-2">{err}</div>}
      </form>
    </Modal>
  )
}
