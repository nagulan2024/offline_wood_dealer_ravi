import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowDownLeft, ArrowUpRight, HandCoins, Landmark, Lock, Pencil, PiggyBank, Plus, Trash2, Undo2, Wallet } from 'lucide-react'
import type { CapitalEntry, CapitalType, PersonalEntry, PersonalType } from '../lib/db'
import { api } from '../lib/api'
import { mutate } from '../lib/store'
import { matches, PERSONAL_KIND_LABELS, PERSONAL_SIGN, personalBook, personalSummary, sum, useAllData, type PersonalKind, type PersonalRow } from '../lib/data'
import { fmtDate, inRange, isoDate, money, rangeLabel, round2, shortMonth, today } from '../lib/format'
import { useAuth } from '../lib/auth'
import { Badge, EmptyState, Field, Modal, PageHeader, Segmented, StatCard, useUi, type Tone } from '../components/ui'
import { DataTable, type Column } from '../components/DataTable'
import { DateRangePicker, SearchBox, Toolbar, useDateRange } from '../components/Filters'
import { ExportMenu } from '../components/ExportMenu'
import { SectionCard } from '../components/Layout'
import { BarChart } from '../components/BarChart'
import { PayBadge, PaySelect } from '../components/Bank'
import { CASH, payLabel, type PayChoice } from '../lib/banks'
import { Line } from './CashBook'
import { BankAccountsSection } from './BankAccounts'

const KIND_TONE: Record<PersonalKind, Tone> = { opening: 'green', add: 'green', received: 'green', withdraw: 'violet', deposit: 'blue', credit: 'amber' }
const rs = (n: number) => money(n).replace('₹', 'Rs ')

type Filter = 'all' | 'capital' | 'deposit' | 'credit' | 'received'
/** What the form is for: a capital entry or a personal transaction. */
type Editing = { kind: PersonalKind; capital?: CapitalEntry; personal?: PersonalEntry }

export function CashPage() {
  const { isOwner } = useAuth()
  if (!isOwner) return <EmptyState icon={<Lock size={26} />} title="Only the owner can see this page" text="Capital and personal transactions are visible to the owner only." />
  return <CapitalDashboard />
}

function CapitalDashboard() {
  const data = useAllData()
  const { confirm, toast } = useUi()
  const [range, setRange] = useDateRange('all')
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [editing, setEditing] = useState<Editing | null>(null)

  const all = useMemo(() => (data ? personalBook(data) : []), [data])
  const total = useMemo(() => personalSummary(all), [all])
  const opening = data?.capital.find((c) => c.type === 'opening')

  // What each person still owes the owner: credit given − received back.
  const people = useMemo(() => {
    const m = new Map<string, { name: string; given: number; back: number; last: string }>()
    for (const r of all) {
      if (r.kind !== 'credit' && r.kind !== 'received') continue
      const key = r.person.trim().toLowerCase() || '—'
      const x = m.get(key) || { name: r.person.trim() || 'No name', given: 0, back: 0, last: r.date }
      if (r.kind === 'credit') x.given += -r.amount
      else x.back += r.amount
      x.last = r.date
      m.set(key, x)
    }
    return [...m.values()].map((x) => ({ ...x, due: round2(x.given - x.back) })).filter((x) => Math.abs(x.due) > 0.004).sort((a, b) => b.due - a.due)
  }, [all])

  const chart = useMemo(() => {
    const now = new Date()
    return Array.from({ length: 6 }, (_, i) => {
      const s = isoDate(new Date(now.getFullYear(), now.getMonth() - 5 + i, 1))
      const e = isoDate(new Date(now.getFullYear(), now.getMonth() - 4 + i, 0))
      const rows = all.filter((r) => inRange(r.date, { from: s, to: e }))
      return { label: shortMonth(s), in: sum(rows.filter((r) => r.amount > 0), (r) => r.amount), out: sum(rows.filter((r) => r.amount < 0), (r) => -r.amount) }
    })
  }, [all])

  const before = range.from ? all.filter((r) => r.date < range.from) : []
  const broughtForward = before.length ? before[before.length - 1].balance : 0
  const inPeriod = all.filter((r) => inRange(r.date, range))
  const rows = inPeriod
    .filter(
      (r) =>
        matches(q, r.person, r.place, r.notes, PERSONAL_KIND_LABELS[r.kind]) &&
        (filter === 'all' || (filter === 'capital' ? r.kind === 'opening' || r.kind === 'add' || r.kind === 'withdraw' : r.kind === filter)),
    )
    .reverse()
  const added = sum(rows.filter((r) => r.amount > 0), (r) => r.amount)
  const taken = sum(rows.filter((r) => r.amount < 0), (r) => -r.amount)

  const edit = (r: PersonalRow) => setEditing({ kind: r.kind, capital: r.capital, personal: r.personal })
  const remove = async (r: PersonalRow) => {
    if (await confirm({ title: 'Delete entry?', message: `${PERSONAL_KIND_LABELS[r.kind]} of ${money(Math.abs(r.amount))} on ${fmtDate(r.date)} will be deleted.`, confirmText: 'Delete', danger: true })) {
      try {
        await mutate(() => api(r.capital ? `/capital/${r.capital.id}` : `/personal/${r.personal!.id}`, { method: 'DELETE' }))
        toast('Entry deleted')
      } catch (e) {
        toast((e as Error).message, 'error')
      }
    }
  }

  const columns: Column<PersonalRow>[] = [
    { key: 'date', header: 'Date', cell: (r) => fmtDate(r.date), mobile: 'subtitle' },
    { key: 'kind', header: 'Type', cell: (r) => <Badge tone={KIND_TONE[r.kind]}>{PERSONAL_KIND_LABELS[r.kind]}</Badge>, mobile: 'subtitle' },
    {
      key: 'person',
      header: 'Person name / details',
      cell: (r) => (
        <div className="min-w-0">
          <div className="font-semibold text-slate-900">{r.person || PERSONAL_KIND_LABELS[r.kind]}</div>
          {(r.place || r.notes) && <div className="text-xs text-slate-500 truncate max-w-[280px]">{[r.place, r.notes].filter(Boolean).join(' · ')}</div>}
        </div>
      ),
      mobile: 'title',
    },
    { key: 'mode', header: 'Cash / bank', cell: (r) => <PayBadge mode={r.mode} accountId={r.bankAccountId} />, mobile: 'detail' },
    { key: 'in', header: 'Added', cell: (r) => (r.amount > 0 ? <span className="text-brand-700 font-semibold">{money(r.amount)}</span> : ''), align: 'right', mobile: 'hide' },
    { key: 'out', header: 'Reduced', cell: (r) => (r.amount < 0 ? <span className="text-red-600 font-semibold">{money(-r.amount)}</span> : ''), align: 'right', mobile: 'hide' },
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

  if (!data) return <div className="p-10 text-center text-slate-400">Loading…</div>

  const empty = <EmptyState icon={<Wallet size={26} />} title="No entries for this filter" text="Capital, deposits, credits given and money received back show here." />
  return (
    <>
      <PageHeader
        title="Cash & Capital"
        subtitle="Your own money, kept apart from the business: capital, deposits, credits given and money received back"
        actions={
          <>
            <ExportMenu
              spec={() => ({
                title: 'Cash & Capital',
                subtitle: rangeLabel(range),
                filename: `capital-${range.from || 'all'}`,
                rows: [...rows].reverse(),
                columns: [
                  { header: 'Date', value: (r) => r.date, type: 'date' },
                  { header: 'Type', value: (r) => PERSONAL_KIND_LABELS[r.kind] },
                  { header: 'Person', value: (r) => r.person },
                  { header: 'Details', value: (r) => [r.place, r.notes].filter(Boolean).join(' - ') },
                  { header: 'Cash / bank', value: (r) => payLabel(r.mode, r.bankAccountId, data.bankAccounts) },
                  { header: 'Added', value: (r) => (r.amount > 0 ? r.amount : ''), type: 'money' },
                  { header: 'Reduced', value: (r) => (r.amount < 0 ? -r.amount : ''), type: 'money' },
                  { header: 'Balance', value: (r) => r.balance, type: 'money' },
                ],
                totals: { Date: 'Total', Added: added, Reduced: taken },
                summary: [
                  ['Opening balance', rs(broughtForward)],
                  ['Capital balance now', rs(total.balance)],
                ],
              })}
            />
            <button className="btn-primary" onClick={() => setEditing({ kind: opening ? 'add' : 'opening' })}>
              <Plus size={16} /> {opening ? 'Add capital' : 'Opening capital'}
            </button>
          </>
        }
      />

      {!opening && (
        <div className="card p-4 sm:p-5 mb-5 border-amber-200 bg-amber-50/60 flex flex-col sm:flex-row sm:items-center gap-3">
          <PiggyBank className="text-amber-600 shrink-0" size={28} />
          <div className="flex-1 text-sm text-amber-900">
            <div className="font-semibold">Start by entering your capital amount</div>
            The money you start with in cash and in each bank account, for example ₹5,00,000 in SBI. Add one opening capital for each account. Each deposit or credit you give reduces it; money received back adds to it.
          </div>
          <button className="btn-primary" onClick={() => setEditing({ kind: 'opening' })}>
            <Plus size={16} /> Opening capital
          </button>
        </div>
      )}

      {/* Quick entry: the four things the owner does most. */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <QuickButton icon={<Landmark size={20} />} label="Deposit" hint="Reduces capital" tone="bg-sky-50 text-sky-700" onClick={() => setEditing({ kind: 'deposit' })} />
        <QuickButton icon={<HandCoins size={20} />} label="Credit given" hint="Reduces capital" tone="bg-amber-50 text-amber-700" onClick={() => setEditing({ kind: 'credit' })} />
        <QuickButton icon={<Undo2 size={20} />} label="Received back" hint="Adds to capital" tone="bg-brand-50 text-brand-700" onClick={() => setEditing({ kind: 'received' })} />
        <QuickButton icon={<ArrowUpRight size={20} />} label="Withdraw" hint="Reduces capital" tone="bg-violet-50 text-violet-700" onClick={() => setEditing({ kind: 'withdraw' })} disabled={!opening} />
      </div>

      <div className="grid lg:grid-cols-3 gap-4 sm:gap-5 mb-5">
        <div className="card p-5 sm:p-6 bg-gradient-to-br from-brand-900 to-brand-950 text-white">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-brand-200/80">
            <Wallet size={14} /> Capital balance
          </div>
          <div className={`mt-2 text-3xl sm:text-4xl font-bold tabular-nums ${total.balance < 0 ? 'text-red-300' : ''}`}>{money(total.balance)}</div>
          <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-white/8 px-3 py-2">
              <div className="text-brand-200/80">Capital put in</div>
              <div className="font-semibold tabular-nums">{money(total.capital)}</div>
            </div>
            <div className="rounded-xl bg-white/8 px-3 py-2">
              <div className="text-brand-200/80">Others owe you</div>
              <div className="font-semibold tabular-nums">{money(total.creditOutstanding)}</div>
            </div>
          </div>
          {opening && <div className="mt-3 text-xs text-brand-200/70">Since opening capital on {fmtDate(opening.date)}</div>}
        </div>
        <SectionCard title="How the balance is worked out" className="lg:col-span-2">
          <dl className="p-4 sm:p-5 grid sm:grid-cols-2 gap-x-8 gap-y-2 text-sm">
            <Line label="Capital (opening + added)" value={total.capital} sign="+" />
            <Line label="Received back" value={total.received} sign="+" />
            <Line label="Deposits" value={total.deposits} sign="−" />
            <Line label="Credits given" value={total.credits} sign="−" />
            {total.withdrawn > 0 && <Line label="Capital withdrawn" value={total.withdrawn} sign="−" />}
            <div className="sm:col-span-2 border-t border-slate-200 mt-1 pt-2 flex justify-between font-bold">
              <dt>Capital balance</dt>
              <dd className={`tabular-nums ${total.balance < 0 ? 'text-red-600' : 'text-brand-700'}`}>{money(total.balance)}</dd>
            </div>
          </dl>
        </SectionCard>
      </div>

      <BankAccountsSection title="Capital by bank account" accounts={data.bankAccounts} rows={all} cash={sum(all.filter((r) => r.mode === 'cash'), (r) => r.amount)} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <StatCard label="Capital" value={money(total.capital)} sub="Opening + added" icon={<PiggyBank size={20} />} tone="green" />
        <StatCard label="Deposits" value={money(total.deposits)} sub={`${all.filter((r) => r.kind === 'deposit').length} entries`} icon={<Landmark size={20} />} tone="blue" />
        <StatCard label="Credits given" value={money(total.credits)} sub={`Received back ${money(total.received)}`} icon={<HandCoins size={20} />} tone="amber" />
        <StatCard label="Others owe you" value={<span className={total.creditOutstanding > 0 ? 'text-amber-700' : ''}>{money(total.creditOutstanding)}</span>} sub={`${people.length} people`} icon={<ArrowDownLeft size={20} />} tone="red" />
      </div>

      <div className="grid lg:grid-cols-3 gap-4 sm:gap-5 mb-5">
        <SectionCard title="Last 6 months" className="lg:col-span-2">
          <div className="p-4 sm:p-5">
            <BarChart
              data={chart}
              series={[
                { key: 'in', label: 'Added', color: '#15803d' },
                { key: 'out', label: 'Reduced', color: '#dc2626' },
              ]}
            />
          </div>
        </SectionCard>
        <SectionCard title="Credit to collect">
          {people.length ? (
            <ul className="divide-y divide-slate-100">
              {people.slice(0, 8).map((p) => (
                <li key={p.name} className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900 truncate">{p.name}</div>
                    <div className="text-xs text-slate-500">
                      Given {money(p.given)}
                      {p.back > 0 && ` · back ${money(p.back)}`}
                    </div>
                  </div>
                  <div className={`text-sm font-bold tabular-nums ${p.due > 0 ? 'text-amber-700' : 'text-brand-700'}`}>{money(p.due)}</div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-8 text-center text-sm text-slate-500">Nobody owes you money.</p>
          )}
        </SectionCard>
      </div>

      <SectionCard title="Personal transactions">
        <Toolbar>
          <DateRangePicker value={range} onChange={setRange} />
          <SearchBox value={q} onChange={setQ} placeholder="Search name or note" />
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'capital', label: 'Capital' },
              { value: 'deposit', label: 'Deposits' },
              { value: 'credit', label: 'Credits' },
              { value: 'received', label: 'Received' },
            ]}
          />
        </Toolbar>
        <div className="hidden md:block">
          <DataTable
            columns={columns.filter((c) => c.key !== 'amount')}
            rows={rows}
            rowKey={(r) => r.id}
            onRowClick={edit}
            footer={rows.length ? { date: 'Total', in: money(added), out: money(taken) } : undefined}
            actions={(r) => (
              <>
                <button className="icon-btn" onClick={() => edit(r)} title="Edit" aria-label="Edit">
                  <Pencil size={16} />
                </button>
                <button className="icon-btn hover:text-red-600 hover:bg-red-50" onClick={() => remove(r)} title="Delete" aria-label="Delete">
                  <Trash2 size={16} />
                </button>
              </>
            )}
            empty={empty}
          />
        </div>
        <div className="md:hidden">
          <DataTable columns={columns.filter((c) => c.key !== 'in' && c.key !== 'out')} rows={rows} rowKey={(r) => r.id} onRowClick={edit} empty={empty} />
        </div>
      </SectionCard>
      {editing && <EntryForm editing={editing} hasOpening={!!opening} onClose={() => setEditing(null)} />}
    </>
  )
}

function QuickButton({ icon, label, hint, tone, onClick, disabled }: { icon: ReactNode; label: string; hint: string; tone: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled} className="card p-3.5 sm:p-4 flex items-center gap-3 text-left cursor-pointer hover:ring-4 ring-brand-700/15 transition disabled:opacity-50 disabled:cursor-not-allowed">
      <div className={`size-10 shrink-0 rounded-xl grid place-items-center ${tone}`}>{icon}</div>
      <div className="min-w-0">
        <div className="font-semibold text-slate-900 flex items-center gap-1">
          <Plus size={14} /> {label}
        </div>
        <div className="text-xs text-slate-500">{hint}</div>
      </div>
    </button>
  )
}

const CAPITAL_KINDS: CapitalType[] = ['opening', 'add', 'withdraw']
const isCapital = (k: PersonalKind): k is CapitalType => (CAPITAL_KINDS as string[]).includes(k)
const SHORT: Record<PersonalKind, string> = { opening: 'Opening', add: 'Add capital', withdraw: 'Withdraw', deposit: 'Deposit', credit: 'Credit given', received: 'Received back' }
const PERSON_LABEL: Record<PersonalKind, string> = {
  opening: 'Person name (whose money)',
  add: 'Person name (whose money)',
  withdraw: 'Person name (taken by)',
  deposit: 'Person name (money sent to / deposited by)',
  credit: 'Person name (money given to)',
  received: 'Person name (received from)',
}
const PLACEHOLDER: Record<PersonalKind, string> = {
  opening: 'e.g. From savings',
  add: 'e.g. From savings, bank loan',
  withdraw: 'e.g. Home expenses',
  deposit: 'e.g. Fixed deposit, 1 year',
  credit: 'e.g. Hand loan, to return in 3 months',
  received: 'e.g. Part repayment',
}

function EntryForm({ editing, hasOpening, onClose }: { editing: Editing; hasOpening: boolean; onClose: () => void }) {
  const { toast } = useUi()
  const existing = editing.capital || editing.personal
  // An existing entry stays in its own table: capital types or personal types.
  // Opening capital can be entered once for cash and once for each bank account.
  const kinds: PersonalKind[] = editing.capital
    ? CAPITAL_KINDS
    : editing.personal
      ? ['deposit', 'credit', 'received']
      : (['opening', 'add', 'deposit', 'credit', 'received', 'withdraw'] as PersonalKind[]).filter((t) => (t === 'add' || t === 'withdraw' ? hasOpening : true))
  const [f, setF] = useState({ date: existing?.date || today(), kind: editing.kind, amount: existing ? String(existing.amount) : '', person: existing?.person || '', place: editing.personal?.place || '', notes: existing?.notes || '' })
  const [pay, setPay] = useState<PayChoice>(existing ? { mode: existing.mode, bankAccountId: existing.bankAccountId } : CASH)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const capital = isCapital(f.kind)
  const sign = PERSONAL_SIGN[f.kind]

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const amount = round2(Number(f.amount) || 0)
    if (amount <= 0) return setErr('Amount must be more than 0')
    if (!capital && !f.person.trim()) return setErr('Enter the person name')
    setBusy(true)
    const base = { date: f.date, type: f.kind, person: f.person.trim(), amount, mode: pay.mode, bankAccountId: pay.bankAccountId ?? null, notes: f.notes.trim() }
    try {
      await mutate(() => {
        if (capital) return editing.capital?.id ? api(`/capital/${editing.capital.id}`, { method: 'PUT', body: base }) : api('/capital', { body: base })
        const body = { ...base, type: f.kind as PersonalType, place: f.kind === 'deposit' ? f.place.trim() : '' }
        return editing.personal?.id ? api(`/personal/${editing.personal.id}`, { method: 'PUT', body }) : api('/personal', { body })
      })
      toast(existing ? 'Entry updated' : `${PERSONAL_KIND_LABELS[f.kind]}: ${money(amount)} saved`)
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
      title={existing ? 'Edit entry' : PERSONAL_KIND_LABELS[f.kind]}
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
          <div className="grid grid-cols-3 gap-2">
            {kinds.map((t) => (
              <button
                type="button"
                key={t}
                onClick={() => setF({ ...f, kind: t })}
                className={`h-11 rounded-xl border text-sm font-semibold transition cursor-pointer ${f.kind === t ? 'border-brand-700 bg-brand-50 text-brand-900 ring-4 ring-brand-700/10' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
              >
                {SHORT[t]}
              </button>
            ))}
          </div>
          <p className={`mt-2 text-xs font-semibold ${sign > 0 ? 'text-brand-700' : 'text-red-600'}`}>{sign > 0 ? 'Adds to your capital balance' : 'Reduces your capital balance'}</p>
        </div>
        <Field label={`${PERSON_LABEL[f.kind]}${capital ? '' : ' *'}`} className="col-span-2">
          <input className="input" value={f.person} onChange={(e) => setF({ ...f, person: e.target.value })} placeholder="Person name" list="personal-people" required={!capital} />
        </Field>
        {f.kind === 'deposit' && (
          <Field label="Deposited at (bank, FD, chit, post office)" className="col-span-2">
            <input className="input" value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} placeholder="e.g. Indian Bank FD" />
          </Field>
        )}
        <Field label="Date *">
          <input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} required />
        </Field>
        <Field label="Amount (₹) *">
          <input type="number" inputMode="decimal" step="0.01" min="0" className="input" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} placeholder="e.g. 50000" required autoFocus={!existing} />
        </Field>
        {Number(f.amount) > 0 && <div className="col-span-2 -mt-2 text-sm font-semibold text-brand-800">{money(Number(f.amount))}</div>}
        <PaySelect className="col-span-2" label={sign > 0 ? 'Put into (cash / bank account)' : 'Taken from (cash / bank account)'} value={pay} onChange={setPay} />
        <Field label="Note" className="col-span-2">
          <textarea className="input" rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder={PLACEHOLDER[f.kind]} />
        </Field>
        {err && <div className="col-span-2 text-sm text-red-700 bg-red-50 rounded-xl px-3 py-2">{err}</div>}
        <PeopleList />
      </form>
    </Modal>
  )
}

/** Names used before, offered while typing. */
function PeopleList() {
  const data = useAllData()
  const names = [...new Set([...(data?.personal || []), ...(data?.capital || [])].map((p) => p.person?.trim()).filter(Boolean))]
  return (
    <datalist id="personal-people">
      {names.map((n) => (
        <option key={n} value={n} />
      ))}
    </datalist>
  )
}
