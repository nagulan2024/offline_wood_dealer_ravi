import { useMemo, useState, type FormEvent } from 'react'
import { Building2, Pencil, Phone, Plus, Trash2, Users } from 'lucide-react'
import { db, type Party, type PartyType } from '../lib/db'
import { matches, outstanding, useAllData, sum, type PartyOutstanding } from '../lib/data'
import { fmtDate, money } from '../lib/format'
import { useAuth } from '../lib/auth'
import { Badge, EmptyState, Field, Modal, PageHeader, StatCard, useUi } from '../components/ui'
import { DataTable, type Column } from '../components/DataTable'
import { SearchBox, Toolbar } from '../components/Filters'
import { ExportMenu } from '../components/ExportMenu'
import { SectionCard } from '../components/Layout'

export function PartyForm({ type, party, open, onClose, onSaved }: { type: PartyType; party?: Party | null; open: boolean; onClose: () => void; onSaved?: (p: Party) => void }) {
  const { toast } = useUi()
  const [f, setF] = useState(() => ({ name: party?.name || '', phone: party?.phone || '', address: party?.address || '', openingBalance: String(party?.openingBalance || ''), notes: party?.notes || '' }))
  const [err, setErr] = useState('')
  const label = type === 'supplier' ? 'Supplier' : 'Customer'
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const name = f.name.trim()
    if (!name) return setErr('Name is required')
    const dup = await db.parties.where('[type+name]').equals([type, name]).first()
    if (dup && dup.id !== party?.id) return setErr(`A ${label.toLowerCase()} named "${name}" already exists`)
    const data = { type, name, phone: f.phone.trim(), address: f.address.trim(), openingBalance: Number(f.openingBalance) || 0, notes: f.notes.trim() }
    let saved: Party
    if (party?.id) {
      await db.transaction('rw', db.parties, db.purchases, db.sales, async () => {
        await db.parties.update(party.id!, data)
        if (party.name !== name) {
          const t = type === 'supplier' ? db.purchases : db.sales
          await t.where('partyId').equals(party.id!).modify({ partyName: name })
        }
      })
      saved = { ...party, ...data }
      toast(`${label} updated`)
    } else {
      const id = await db.parties.add({ ...data, createdAt: Date.now() })
      saved = { ...data, id, createdAt: Date.now() }
      toast(`${label} added`)
    }
    onSaved?.(saved)
    onClose()
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={party ? `Edit ${label.toLowerCase()}` : `New ${label.toLowerCase()}`}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose} type="button">
            Cancel
          </button>
          <button className="btn-primary" form="party-form">
            Save {label.toLowerCase()}
          </button>
        </>
      }
    >
      <form id="party-form" onSubmit={submit} className="grid sm:grid-cols-2 gap-4">
        <Field label={`${label} name *`} className="sm:col-span-2">
          <input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus required />
        </Field>
        <Field label="Phone">
          <input className="input" type="tel" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
        </Field>
        <Field label="Opening balance (₹)" hint={type === 'customer' ? 'Amount this customer already owed you' : 'Amount you already owed this supplier'}>
          <input className="input" type="number" inputMode="decimal" step="0.01" value={f.openingBalance} onChange={(e) => setF({ ...f, openingBalance: e.target.value })} placeholder="0" />
        </Field>
        <Field label="Address" className="sm:col-span-2">
          <input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <textarea className="input" rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        </Field>
        {err && <div className="sm:col-span-2 text-sm text-red-700 bg-red-50 rounded-xl px-3 py-2">{err}</div>}
      </form>
    </Modal>
  )
}

export function PartiesPage({ type }: { type: PartyType }) {
  const data = useAllData()
  const { isOwner } = useAuth()
  const { confirm, toast } = useUi()
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<Party | null | undefined>(undefined)
  const [view, setView] = useState<PartyOutstanding | null>(null)
  const label = type === 'supplier' ? 'Supplier' : 'Customer'
  const rows = useMemo(() => (data ? outstanding(data, type).filter((r) => matches(q, r.party.name, r.party.phone, r.party.address)) : []), [data, type, q])
  const totalDue = sum(rows, (r) => r.balance)

  const remove = async (p: Party) => {
    const used = await (type === 'supplier' ? db.purchases : db.sales).where('partyId').equals(p.id!).count()
    if (used) return toast(`Cannot delete: ${p.name} has ${used} ${type === 'supplier' ? 'purchase' : 'sale'} entries`, 'error')
    if (await confirm({ title: `Delete ${label.toLowerCase()}?`, message: `${p.name} will be removed permanently.`, confirmText: 'Delete', danger: true })) {
      await db.parties.delete(p.id!)
      toast(`${label} deleted`)
    }
  }

  const columns: Column<PartyOutstanding>[] = [
    { key: 'name', header: 'Name', cell: (r) => <span className="font-semibold text-slate-900">{r.party.name}</span>, mobile: 'title' },
    { key: 'phone', header: 'Phone', cell: (r) => r.party.phone || '—', mobile: 'subtitle' },
    { key: 'count', header: 'Entries', cell: (r) => r.count, align: 'right', mobile: 'detail' },
    { key: 'billed', header: type === 'supplier' ? 'Purchased' : 'Sold', cell: (r) => money(r.billed), align: 'right', mobile: 'detail' },
    { key: 'paid', header: type === 'supplier' ? 'Paid' : 'Received', cell: (r) => money(r.paid), align: 'right', mobile: 'detail' },
    {
      key: 'balance',
      header: 'Balance due',
      cell: (r) => <span className={r.balance > 0 ? 'text-red-600 font-semibold' : r.balance < 0 ? 'text-sky-700 font-semibold' : 'text-slate-400'}>{money(r.balance)}</span>,
      align: 'right',
      mobile: 'value',
    },
  ]

  return (
    <>
      <PageHeader
        title={`${label}s`}
        subtitle={`Master list of ${label.toLowerCase()}s with their outstanding balance`}
        actions={
          <>
            <ExportMenu
              spec={() => ({
                title: `${label} list`,
                filename: `${type}s`,
                rows,
                columns: [
                  { header: 'Name', value: (r) => r.party.name },
                  { header: 'Phone', value: (r) => r.party.phone || '' },
                  { header: 'Address', value: (r) => r.party.address || '' },
                  { header: 'Opening', value: (r) => r.opening, type: 'money' },
                  { header: type === 'supplier' ? 'Purchased' : 'Sold', value: (r) => r.billed, type: 'money' },
                  { header: type === 'supplier' ? 'Paid' : 'Received', value: (r) => r.paid, type: 'money' },
                  { header: 'Balance', value: (r) => r.balance, type: 'money' },
                ],
                totals: { Name: 'Total', Balance: totalDue },
              })}
            />
            <button className="btn-primary" onClick={() => setEditing(null)}>
              <Plus size={16} /> Add {label.toLowerCase()}
            </button>
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 mb-5">
        <StatCard label={`Total ${label.toLowerCase()}s`} value={rows.length} icon={type === 'supplier' ? <Building2 size={20} /> : <Users size={20} />} />
        <StatCard
          label={type === 'supplier' ? 'You owe suppliers' : 'Customers owe you'}
          value={money(totalDue)}
          tone={type === 'supplier' ? 'amber' : 'red'}
          icon={<span className="font-bold">₹</span>}
        />
      </div>
      <SectionCard>
        <Toolbar>
          <SearchBox value={q} onChange={setQ} placeholder={`Search ${label.toLowerCase()} by name, phone or place`} />
        </Toolbar>
        {!data ? (
          <div className="p-10 text-center text-slate-400">Loading…</div>
        ) : (
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(r) => r.party.id!}
            onRowClick={(r) => setView(r)}
            actions={(r) => (
              <>
                {r.party.phone && (
                  <a className="icon-btn" href={`tel:${r.party.phone}`} title="Call" aria-label="Call">
                    <Phone size={16} />
                  </a>
                )}
                <button className="icon-btn" onClick={() => setEditing(r.party)} title="Edit" aria-label="Edit">
                  <Pencil size={16} />
                </button>
                {isOwner && (
                  <button className="icon-btn hover:text-red-600 hover:bg-red-50" onClick={() => remove(r.party)} title="Delete" aria-label="Delete">
                    <Trash2 size={16} />
                  </button>
                )}
              </>
            )}
            empty={
              <EmptyState
                icon={type === 'supplier' ? <Building2 size={26} /> : <Users size={26} />}
                title={q ? 'No match found' : `No ${label.toLowerCase()}s yet`}
                text={q ? 'Try a different name or phone number.' : `Add your ${label.toLowerCase()}s here, or add them while entering a ${type === 'supplier' ? 'purchase' : 'sale'}.`}
                action={!q && <button className="btn-primary" onClick={() => setEditing(null)}><Plus size={16} /> Add {label.toLowerCase()}</button>}
              />
            }
          />
        )}
      </SectionCard>
      {editing !== undefined && <PartyForm type={type} party={editing} open onClose={() => setEditing(undefined)} />}
      {view && data && <PartyLedger row={view} type={type} onClose={() => setView(null)} />}
    </>
  )
}

function PartyLedger({ row, type, onClose }: { row: PartyOutstanding; type: PartyType; onClose: () => void }) {
  const data = useAllData()
  const trades = (type === 'supplier' ? data?.purchases : data?.sales)?.filter((t) => t.partyId === row.party.id) || []
  return (
    <Modal open onClose={onClose} title={row.party.name} size="lg">
      <div className="flex flex-wrap gap-2 mb-4 text-sm text-slate-600">
        {row.party.phone && <Badge tone="slate"><Phone size={12} /> {row.party.phone}</Badge>}
        {row.party.address && <Badge tone="slate">{row.party.address}</Badge>}
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        {[
          ['Opening', row.opening],
          [type === 'supplier' ? 'Purchased' : 'Sold', row.billed],
          [type === 'supplier' ? 'Paid' : 'Received', row.paid],
          ['Balance', row.balance],
        ].map(([k, v]) => (
          <div key={k as string} className="rounded-xl bg-slate-50 p-3">
            <div className="text-[11px] uppercase font-semibold text-slate-500">{k}</div>
            <div className={`font-bold tabular-nums ${k === 'Balance' && (v as number) > 0 ? 'text-red-600' : 'text-slate-900'}`}>{money(v as number)}</div>
          </div>
        ))}
      </div>
      {trades.length ? (
        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="th">Date</th>
                <th className="th">Bill</th>
                <th className="th text-right">Total</th>
                <th className="th text-right">Paid</th>
                <th className="th text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {trades.map((t) => (
                <tr key={t.id}>
                  <td className="td">{fmtDate(t.date)}</td>
                  <td className="td">{t.billNo}</td>
                  <td className="td num">{money(t.total)}</td>
                  <td className="td num">{money(t.paid)}</td>
                  <td className={`td num ${t.balance > 0 ? 'text-red-600 font-semibold' : ''}`}>{money(t.balance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-slate-500 text-center py-6">No {type === 'supplier' ? 'purchases' : 'sales'} yet.</p>
      )}
    </Modal>
  )
}
