import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Building2, CalendarClock, CheckCircle2, DatabaseBackup, Download, AlertTriangle, FileSpreadsheet, FileText, KeyRound, Printer, MonitorSmartphone, Receipt, Plus, Trash2, Upload, UserCog, Sparkles } from 'lucide-react'
import type { BusinessProfile, DefaultCharges, Role, User } from '../lib/db'
import { ChargesEditor, chargesError, toLines, type ChargeLine } from '../components/Charges'
import { useAuth } from '../lib/auth'
import { api, getToken } from '../lib/api'
import { mutate, refresh, setBusiness, useBusiness, useStore } from '../lib/store'
import { downloadBlob, exportBookExcel, exportBookPDF, printBook } from '../lib/export'
import { fullReport } from '../lib/fullReport'
import { readXlsxSheets } from '../lib/readXlsx'
import { useAllData } from '../lib/data'
import { isPin, PIN_MSG, pinDigits, rangeLabel, round2, today } from '../lib/format'
import { DateRangePicker, useDateRange } from '../components/Filters'
import { Badge, Field, Modal, PageHeader, Segmented, useUi } from '../components/ui'
import { SectionCard } from '../components/Layout'

export function SettingsPage() {
  const { isOwner } = useAuth()
  return (
    <>
      <PageHeader title="Settings" subtitle={isOwner ? 'Business details, users, backup and security' : 'Your account'} />
      <div className="grid xl:grid-cols-2 gap-5 items-start">
        {isOwner && <BusinessCard />}
        {isOwner && <ChargesCard />}
        <PasswordCard />
        {isOwner && <UsersCard />}
        {isOwner && <BackupCard />}
        <InstallCard />
      </div>
    </>
  )
}

function CardHead({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="flex items-start gap-3 px-4 sm:px-5 pt-5 pb-4">
      <div className="size-10 shrink-0 rounded-xl bg-brand-50 text-brand-800 grid place-items-center">{icon}</div>
      <div>
        <h2 className="font-semibold text-slate-900">{title}</h2>
        <p className="text-sm text-slate-500">{text}</p>
      </div>
    </div>
  )
}

function BusinessCard() {
  const { toast } = useUi()
  const biz = useBusiness()
  const [f, setF] = useState<BusinessProfile | null>(null)
  useEffect(() => {
    if (biz && !f) setF(biz)
  }, [biz, f])
  if (!f) return null
  const set = (k: keyof BusinessProfile) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!f.name.trim()) return toast('Business name is required', 'error')
    try {
      setBusiness(await api<BusinessProfile>('/settings/business', { method: 'PUT', body: f }))
      toast('Business details saved')
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }
  return (
    <SectionCard>
      <CardHead icon={<Building2 size={20} />} title="Business details" text="Shown on bills, reports and exports." />
      <form onSubmit={save} className="px-4 sm:px-5 pb-5 grid sm:grid-cols-2 gap-4">
        <Field label="Business name *" className="sm:col-span-2">
          <input className="input" value={f.name} onChange={set('name')} required />
        </Field>
        <Field label="Owner name">
          <input className="input" value={f.owner || ''} onChange={set('owner')} />
        </Field>
        <Field label="Phone">
          <input className="input" type="tel" value={f.phone || ''} onChange={set('phone')} />
        </Field>
        <Field label="Address" className="sm:col-span-2">
          <input className="input" value={f.address || ''} onChange={set('address')} />
        </Field>
        <Field label="GSTIN (optional)">
          <input className="input uppercase" value={f.gstin || ''} onChange={set('gstin')} />
        </Field>
        <div className="sm:col-span-2 flex justify-end">
          <button className="btn-primary">Save details</button>
        </div>
      </form>
    </SectionCard>
  )
}

/** Charges filled in on every new sale and purchase bill. The amount can be left empty and typed on the bill. */
function ChargesCard() {
  const { toast } = useUi()
  const [f, setF] = useState<{ sales: ChargeLine[]; purchases: ChargeLine[] } | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    api<DefaultCharges>('/settings/charges')
      .then((d) => setF({ sales: toLines(d.sales), purchases: toLines(d.purchases) }))
      .catch(() => {})
  }, [])
  if (!f) return null
  const out = (l: ChargeLine[]) => l.filter((c) => c.label.trim()).map((c) => ({ label: c.label.trim(), amount: round2(Number(c.amount) || 0), sign: c.sign }))
  const save = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    const problem = chargesError(f.sales) || chargesError(f.purchases)
    if (problem) return setErr(problem)
    try {
      const d = await api<DefaultCharges>('/settings/charges', { method: 'PUT', body: { sales: out(f.sales), purchases: out(f.purchases) } })
      setF({ sales: toLines(d.sales), purchases: toLines(d.purchases) })
      toast('Default charges saved')
    } catch (e2) {
      setErr((e2 as Error).message)
    }
  }
  return (
    <SectionCard>
      <CardHead icon={<Receipt size={20} />} title="Default charges" text="Filled in on every new bill. Add puts the amount on the bill, Deduct takes it off. Leave the amount empty to type it on each bill." />
      <form onSubmit={save} className="px-4 sm:px-5 pb-5 space-y-4">
        <div>
          <div className="label">Sales bills</div>
          <ChargesEditor lines={f.sales} onChange={(sales) => setF({ ...f, sales })} idPrefix="def-sales" />
        </div>
        <div>
          <div className="label">Purchase bills</div>
          <ChargesEditor lines={f.purchases} onChange={(purchases) => setF({ ...f, purchases })} idPrefix="def-purchases" />
        </div>
        {err && <div className="text-sm text-red-700 bg-red-50 rounded-xl px-3 py-2">{err}</div>}
        <div className="flex justify-end">
          <button className="btn-primary">Save default charges</button>
        </div>
      </form>
    </SectionCard>
  )
}

function PasswordCard() {
  const { user } = useAuth()
  const { toast } = useUi()
  const [f, setF] = useState({ current: '', next: '', confirm: '' })
  const [err, setErr] = useState('')
  const save = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    if (!isPin(f.next)) return setErr(`New ${PIN_MSG.toLowerCase()}`)
    if (f.next !== f.confirm) return setErr('New passwords do not match')
    try {
      await api('/me/password', { body: { current: f.current, next: f.next } })
      setF({ current: '', next: '', confirm: '' })
      toast('Password changed')
    } catch (err) {
      setErr((err as Error).message)
    }
  }
  return (
    <SectionCard>
      <CardHead icon={<KeyRound size={20} />} title="My account" text={`Signed in as ${user?.username} (${user?.role}). Change your password here.`} />
      <form onSubmit={save} className="px-4 sm:px-5 pb-5 grid sm:grid-cols-3 gap-4">
        <Field label="Current password">
          <input className="input" type="password" inputMode="numeric" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} autoComplete="current-password" required />
        </Field>
        <Field label="New password (4 digits)">
          <input className="input" type="password" inputMode="numeric" maxLength={4} pattern="\d{4}" title="4-digit number" placeholder="4 digits" value={f.next} onChange={(e) => setF({ ...f, next: pinDigits(e.target.value) })} autoComplete="new-password" required />
        </Field>
        <Field label="Confirm new">
          <input className="input" type="password" inputMode="numeric" maxLength={4} pattern="\d{4}" title="4-digit number" placeholder="4 digits" value={f.confirm} onChange={(e) => setF({ ...f, confirm: pinDigits(e.target.value) })} autoComplete="new-password" required />
        </Field>
        {err && <div className="sm:col-span-3 text-sm text-red-700 bg-red-50 rounded-xl px-3 py-2">{err}</div>}
        <div className="sm:col-span-3 flex justify-end">
          <button className="btn-primary">Change password</button>
        </div>
      </form>
    </SectionCard>
  )
}

function UsersCard() {
  const { user } = useAuth()
  const { toast, confirm } = useUi()
  const [users, setUsers] = useState<User[]>()
  const load = () => api<User[]>('/users').then(setUsers).catch(() => {})
  useEffect(() => {
    load()
  }, [])
  const [adding, setAdding] = useState(false)
  const [resetting, setResetting] = useState<User | null>(null)
  const owners = users?.filter((u) => u.role === 'owner' && u.active).length || 0
  const toggle = async (u: User) => {
    if (u.role === 'owner' && u.active && owners <= 1) return toast('At least one active owner is required', 'error')
    try {
      await api(`/users/${u.id}`, { method: 'PUT', body: { active: !u.active } })
      toast(u.active ? `${u.fullName} disabled` : `${u.fullName} enabled`)
      load()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  const remove = async (u: User) => {
    if (u.id === user?.id) return toast('You cannot delete your own account', 'error')
    if (u.role === 'owner' && owners <= 1) return toast('At least one active owner is required', 'error')
    if (await confirm({ title: 'Delete user?', message: `${u.fullName} (${u.username}) will no longer be able to sign in.`, confirmText: 'Delete', danger: true })) {
      try {
        await api(`/users/${u.id}`, { method: 'DELETE' })
        toast('User deleted')
        load()
      } catch (e) {
        toast((e as Error).message, 'error')
      }
    }
  }
  return (
    <SectionCard>
      <div className="flex items-start justify-between gap-3 pr-4 sm:pr-5">
        <CardHead icon={<UserCog size={20} />} title="Users & access" text="Owner: full access. Staff: add and edit entries only." />
        <button className="btn-secondary btn-sm mt-5" onClick={() => setAdding(true)}>
          <Plus size={14} /> Add user
        </button>
      </div>
      <ul className="divide-y divide-slate-100 border-t border-slate-100">
        {users?.map((u) => (
          <li key={u.id} className="flex flex-wrap items-center gap-3 px-4 sm:px-5 py-3">
            <div className="size-9 rounded-full bg-slate-100 text-slate-700 font-bold grid place-items-center text-sm">{u.fullName[0]?.toUpperCase()}</div>
            <div className="flex-1 min-w-[140px]">
              <div className="font-semibold text-sm text-slate-900">
                {u.fullName} {u.id === user?.id && <span className="text-slate-400 font-normal">(you)</span>}
              </div>
              <div className="text-xs text-slate-500">@{u.username}</div>
            </div>
            <Badge tone={u.role === 'owner' ? 'violet' : 'blue'}>{u.role}</Badge>
            {!u.active && <Badge tone="red">disabled</Badge>}
            <div className="flex gap-1">
              <button className="btn-ghost btn-sm" onClick={() => setResetting(u)}>
                Reset password
              </button>
              {u.id !== user?.id && (
                <>
                  <button className="btn-ghost btn-sm" onClick={() => toggle(u)}>
                    {u.active ? 'Disable' : 'Enable'}
                  </button>
                  <button className="icon-btn size-8 hover:text-red-600 hover:bg-red-50" onClick={() => remove(u)} aria-label="Delete user">
                    <Trash2 size={15} />
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      {adding && <UserForm onClose={() => setAdding(false)} onSaved={load} />}
      {resetting && <ResetForm user={resetting} onClose={() => setResetting(null)} />}
    </SectionCard>
  )
}

function UserForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { toast } = useUi()
  const [f, setF] = useState({ fullName: '', username: '', password: '', role: 'staff' as Role })
  const [err, setErr] = useState('')
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!/^[a-z0-9._-]{3,}$/i.test(f.username)) return setErr('Username: at least 3 letters or numbers, no spaces')
    if (!isPin(f.password)) return setErr(PIN_MSG)
    try {
      await api('/users', { body: f })
      toast(`${f.fullName} can now sign in`)
      onSaved()
      onClose()
    } catch (err) {
      setErr((err as Error).message)
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Add user"
      size="sm"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" form="user-form">
            Add user
          </button>
        </>
      }
    >
      <form id="user-form" onSubmit={save} className="grid gap-4">
        <Field label="Full name">
          <input className="input" value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} required autoFocus />
        </Field>
        <Field label="Username">
          <input className="input" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} autoCapitalize="none" required />
        </Field>
        <Field label="Password (4 digits)">
          <input className="input" type="text" inputMode="numeric" maxLength={4} pattern="\d{4}" title="4-digit number" placeholder="4 digits" value={f.password} onChange={(e) => setF({ ...f, password: pinDigits(e.target.value) })} required />
        </Field>
        <Field label="Role">
          <select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
            <option value="staff">Staff (add/edit entries, no delete, no profit, no settings)</option>
            <option value="owner">Owner (full access)</option>
          </select>
        </Field>
        {err && <div className="text-sm text-red-700 bg-red-50 rounded-xl px-3 py-2">{err}</div>}
      </form>
    </Modal>
  )
}

function ResetForm({ user, onClose }: { user: User; onClose: () => void }) {
  const { toast } = useUi()
  const [pw, setPw] = useState('')
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!isPin(pw)) return toast(PIN_MSG, 'error')
    try {
      await api(`/users/${user.id}`, { method: 'PUT', body: { password: pw } })
      toast(`Password reset for ${user.fullName}`)
      onClose()
    } catch (err) {
      toast((err as Error).message, 'error')
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={`Reset password · ${user.fullName}`}
      size="sm"
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" form="reset-form">
            Set password
          </button>
        </>
      }
    >
      <form id="reset-form" onSubmit={save}>
        <Field label="New password (4 digits)" hint="Tell the user their new password. They can change it from Settings.">
          <input className="input" type="text" inputMode="numeric" maxLength={4} pattern="\d{4}" title="4-digit number" placeholder="4 digits" value={pw} onChange={(e) => setPw(pinDigits(e.target.value))} autoFocus required />
        </Field>
      </form>
    </Modal>
  )
}

function BackupCard() {
  const { toast, confirm } = useUi()
  const { logout } = useAuth()
  const fileRef = useRef<HTMLInputElement>(null)
  const { version } = useStore()
  const [meta, setMeta] = useState<{ lastBackup: number; counts: Record<'sales' | 'purchases' | 'expenses' | 'parties' | 'capital' | 'personal' | 'bankAccounts', number> }>()
  useEffect(() => {
    api<typeof meta>('/meta').then(setMeta).catch(() => {})
  }, [version])
  const last = meta?.lastBackup
  const counts = meta?.counts
  const [busy, setBusy] = useState(false)
  const empty = counts && Object.values(counts).every((n) => !n)
  const onRestore = async (file?: File) => {
    if (!file) return
    const ok = await confirm({
      title: 'Restore from backup?',
      message: 'All data in the database (entries, users and settings) will be replaced with the backup file. Everyone will be signed out and must sign in with the users from the backup.',
      confirmText: 'Replace and restore',
      danger: true,
    })
    if (fileRef.current) fileRef.current.value = ''
    if (!ok) return
    try {
      let data: unknown
      try {
        // Excel backups (.xlsx) are read here and sent as their sheets; older backups are JSON.
        data = /\.xlsx$/i.test(file.name) ? { format: 'sheets', sheets: await readXlsxSheets(file) } : JSON.parse(await file.text())
      } catch {
        throw new Error('This file is not a valid backup.')
      }
      await api('/restore', { body: data })
      toast('Backup restored')
      logout()
      setTimeout(() => location.reload(), 300)
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  return (
    <SectionCard>
      <CardHead icon={<DatabaseBackup size={20} />} title="Backup & restore" text="All data is in the SQLite database file on the main computer. Download a backup regularly and keep it safe (Google Drive, pen drive, WhatsApp to yourself)." />
      <div className="px-4 sm:px-5 pb-5 space-y-4">
        <div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600 flex flex-wrap gap-x-6 gap-y-1">
          <span>
            Last backup: <b className="text-slate-900">{last ? new Date(last).toLocaleString('en-IN') : 'Never'}</b>
          </span>
          {counts && (
            <span>
              {counts.sales} sales · {counts.purchases} purchases · {counts.expenses} payments · {counts.parties} parties
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="btn-primary"
            onClick={async () => {
              try {
                const res = await fetch('./api/backup', { headers: { Authorization: `Bearer ${getToken()}` } })
                if (!res.ok) throw new Error('Backup failed')
                downloadBlob(await res.blob(), `wood-dealer-backup-${today()}.xlsx`)
                toast('Backup downloaded as an Excel file')
                refresh()
              } catch (e) {
                toast((e as Error).message, 'error')
              }
            }}
          >
            <Download size={16} /> Download backup (Excel)
          </button>
          <button className="btn-secondary" onClick={() => fileRef.current?.click()}>
            <Upload size={16} /> Restore from file
          </button>
          <input ref={fileRef} type="file" accept=".xlsx,.json,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => onRestore(e.target.files?.[0])} />
        </div>
        <AutoBackup />
        <FullReport />
        <div className="border-t border-slate-100 pt-4 flex flex-wrap gap-2">
          {empty && (
            <button
              className="btn-secondary"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await mutate(() => api('/sample', { body: {} }))
                  toast('Sample data loaded. Explore the dashboard and reports.')
                } catch (e) {
                  toast((e as Error).message, 'error')
                }
                setBusy(false)
              }}
            >
              <Sparkles size={16} /> {busy ? 'Loading…' : 'Load sample data to try the app'}
            </button>
          )}
          {!empty && (
            <button
              className="btn-ghost text-red-600 hover:bg-red-50"
              onClick={async () => {
                if (
                  await confirm({
                    title: 'Delete all business data?',
                    message: 'Every purchase, sale, payment, supplier, customer, bank account and capital entry will be deleted from the database. Users and business details stay. Download a backup first if you may need this data.',
                    confirmText: 'Delete everything',
                    danger: true,
                  })
                ) {
                  try {
                    await mutate(() => api('/wipe', { body: {} }))
                    toast('All business data deleted')
                  } catch (e) {
                    toast((e as Error).message, 'error')
                  }
                }
              }}
            >
              <Trash2 size={16} /> Delete all business data
            </button>
          )}
        </div>
      </div>
    </SectionCard>
  )
}

type Every = 'off' | 'daily' | 'weekly' | '2weeks' | '4weeks'
interface AutoStatus {
  every: Every
  folder: string
  keep: number
  defaultFolder: string
  nextAt: number | null
  last: { at?: number; file?: string; reason?: string; size?: number; error?: string; errorAt?: number } | null
}
const EVERY: { value: Every; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: '1 week' },
  { value: '2weeks', label: '2 weeks' },
  { value: '4weeks', label: '4 weeks' },
]
const when = (ms?: number | null) => (ms ? new Date(ms).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '')

/** Automatic backup to a folder on the main computer (pen drive, Google Drive or OneDrive folder) on a schedule. */
function AutoBackup() {
  const { toast } = useUi()
  const [s, setS] = useState<AutoStatus>()
  const [f, setF] = useState({ every: 'off' as Every, folder: '', keep: 10 })
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const load = (x: AutoStatus) => {
    setS(x)
    setF({ every: x.every, folder: x.folder, keep: x.keep })
  }
  useEffect(() => {
    api<AutoStatus>('/auto-backup').then(load).catch(() => {})
  }, [])
  const dirty = !!s && (f.every !== s.every || f.folder !== s.folder || f.keep !== s.keep)
  const save = async () => {
    setBusy('save')
    setErr('')
    try {
      load(await api<AutoStatus>('/auto-backup', { method: 'PUT', body: f }))
      toast(f.every === 'off' ? 'Automatic backup turned off' : `Automatic backup: ${f.every === 'daily' ? 'every day' : `every ${EVERY.find((e) => e.value === f.every)!.label}`}`)
    } catch (e) {
      setErr((e as Error).message)
    }
    setBusy('')
  }
  const runNow = async () => {
    setBusy('run')
    setErr('')
    try {
      if (dirty) await api('/auto-backup', { method: 'PUT', body: f })
      load(await api<AutoStatus>('/auto-backup/run', { body: {} }))
      toast('Backup saved in the folder')
      refresh()
    } catch (e) {
      setErr((e as Error).message)
      api<AutoStatus>('/auto-backup').then(setS).catch(() => {})
    }
    setBusy('')
  }
  if (!s) return null
  const last = s.last
  const failed = last?.error && (!last.at || (last.errorAt || 0) > last.at)
  return (
    <div className="rounded-2xl border border-slate-200 p-3 sm:p-4">
      <div className="flex items-center gap-2 font-semibold text-slate-900">
        <CalendarClock size={18} className="text-brand-700" /> Automatic backup
      </div>
      <p className="text-xs text-slate-500 mt-0.5 mb-3">
        Saves a backup Excel file (.xlsx) to a folder on this computer by itself. Use a pen drive, or your Google Drive or OneDrive folder so a copy also goes online. It runs when the app starts and while it is open whenever a backup is due.
      </p>
      <div className="grid sm:grid-cols-6 gap-3">
        <div className="sm:col-span-6">
          <span className="label">How often</span>
          <Segmented value={f.every} onChange={(every) => setF({ ...f, every })} options={EVERY} />
        </div>
        <Field label="Save in folder" className="sm:col-span-4" hint={<>For example E:\WoodBackup (pen drive) or C:\Users\Ravi\Google Drive\WoodBackup. Leave as it is to use {s.defaultFolder || 'the backups folder'}.</>}>
          <input className="input font-mono text-sm" value={f.folder} onChange={(e) => setF({ ...f, folder: e.target.value })} placeholder={s.defaultFolder} spellCheck={false} />
        </Field>
        <Field label="Keep the last" className="sm:col-span-2">
          <select className="input" value={f.keep} onChange={(e) => setF({ ...f, keep: Number(e.target.value) })}>
            {[3, 5, 10, 20, 30, 52, 100].map((n) => (
              <option key={n} value={n}>
                {n} backups
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-600 space-y-1">
        {failed ? (
          <div className="flex items-start gap-2 text-red-700">
            <AlertTriangle size={16} className="shrink-0 mt-0.5" /> Last try failed on {when(last!.errorAt)}: {last!.error}
          </div>
        ) : last?.at ? (
          <div className="flex items-start gap-2">
            <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-brand-700" />
            <span>
              Last backup <b className="text-slate-900">{when(last.at)}</b>
              <span className="block text-xs text-slate-500 break-all">{last.file}</span>
            </span>
          </div>
        ) : (
          <div>No automatic backup yet.</div>
        )}
        <div>
          Next backup: <b className="text-slate-900">{s.every === 'off' ? 'Off' : s.nextAt && s.nextAt > Date.now() ? when(s.nextAt) : 'Within a few minutes'}</b>
        </div>
      </div>
      {err && <div className="mt-3 text-sm text-red-700 bg-red-50 rounded-xl px-3 py-2">{err}</div>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn-primary" disabled={!dirty || !!busy} onClick={save}>
          {busy === 'save' ? 'Saving…' : 'Save setting'}
        </button>
        <button className="btn-secondary" disabled={!!busy} onClick={runNow}>
          <DatabaseBackup size={16} /> {busy === 'run' ? 'Backing up…' : 'Back up now'}
        </button>
      </div>
    </div>
  )
}

/** The whole accounts book (summary, purchases, sales, payments, capital, cash book, parties, banks) as PDF, Excel or print. */
function FullReport() {
  const data = useAllData()
  const { toast } = useUi()
  const [range, setRange] = useDateRange('all')
  const [busy, setBusy] = useState('')
  const run = async (kind: 'pdf' | 'excel' | 'print') => {
    if (!data) return
    setBusy(kind)
    try {
      const label = rangeLabel(range)
      const specs = fullReport(data, range, label)
      const file = `wood-dealer-full-backup-${range.from || 'all'}${range.to ? `-to-${range.to}` : ''}`
      if (kind === 'pdf') await exportBookPDF(specs, file, 'Full backup report')
      else if (kind === 'excel') await exportBookExcel(specs, file)
      else await printBook(specs, 'Full backup report')
      if (kind !== 'print') toast(kind === 'pdf' ? 'Full backup PDF downloaded' : 'Full backup Excel downloaded')
    } catch (e) {
      console.error(e)
      toast('Could not make the report. Please try again.', 'error')
    }
    setBusy('')
  }
  return (
    <div className="rounded-2xl border border-slate-200 p-3 sm:p-4">
      <div className="font-semibold text-slate-900">Full backup as PDF, Excel or print</div>
      <p className="text-xs text-slate-500 mt-0.5 mb-3">
        Everything in one file to read or keep: summary, purchases, sales, bill payments, lorry and labour, capital, cash book, monthly accounts, customers, suppliers and bank accounts. To restore the app later, use the backup file above.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <DateRangePicker value={range} onChange={setRange} />
        <button className="btn-secondary" disabled={!data || !!busy} onClick={() => run('pdf')}>
          <FileText size={16} className="text-red-600" /> {busy === 'pdf' ? 'Preparing…' : 'PDF'}
        </button>
        <button className="btn-secondary" disabled={!data || !!busy} onClick={() => run('excel')}>
          <FileSpreadsheet size={16} className="text-brand-700" /> {busy === 'excel' ? 'Preparing…' : 'Excel'}
        </button>
        <button className="btn-secondary" disabled={!data || !!busy} onClick={() => run('print')}>
          <Printer size={16} /> Print
        </button>
      </div>
    </div>
  )
}

function InstallCard() {
  const [info, setInfo] = useState<{ urls: string[]; dbFile: string }>()
  useEffect(() => {
    api<{ urls: string[]; dbFile: string }>('/server-info').then(setInfo).catch(() => {})
  }, [])
  return (
    <SectionCard>
      <CardHead icon={<MonitorSmartphone size={20} />} title="Open on phones and other computers" text="The app runs on the main computer. Other devices on the same Wi-Fi can use it too. No internet is needed." />
      <div className="px-4 sm:px-5 pb-5 text-sm text-slate-600 space-y-3">
        {info?.urls.length ? (
          <div>
            <div className="label">Type this address in the phone's browser (Chrome or Safari)</div>
            <div className="flex flex-wrap gap-2">
              {info.urls.map((u) => (
                <code key={u} className="rounded-lg bg-brand-50 text-brand-900 font-semibold px-3 py-1.5">
                  {u}
                </code>
              ))}
            </div>
          </div>
        ) : (
          <p>Connect this computer to Wi-Fi to see the address for phones.</p>
        )}
        <ul className="space-y-1.5 list-disc pl-5">
          <li>Keep the Wood Dealer window open on the main computer while others use the app.</li>
          <li>On a phone, add the page to the Home screen for one-tap access (Chrome menu ⋮ → Add to Home screen, or Safari Share → Add to Home Screen).</li>
          <li>If the phone cannot connect, allow Node.js through the computer's firewall when Windows asks.</li>
        </ul>
        {info?.dbFile && (
          <p className="text-xs text-slate-500">
            Database file: <code className="break-all">{info.dbFile}</code>
          </p>
        )}
      </div>
    </SectionCard>
  )
}
