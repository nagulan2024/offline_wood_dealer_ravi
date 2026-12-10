import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Building2, DatabaseBackup, Download, KeyRound, MonitorSmartphone, Plus, ShieldCheck, Trash2, Upload, UserCog, Sparkles } from 'lucide-react'
import { db, getSetting, setSetting, type BusinessProfile, type Role, type User } from '../lib/db'
import { checkPassword, createUser, setPassword, useAuth } from '../lib/auth'
import { makeBackup, restoreBackup, wipeBusinessData } from '../lib/backup'
import { loadSampleData } from '../lib/sample'
import { Badge, Field, Modal, PageHeader, useUi } from '../components/ui'
import { SectionCard } from '../components/Layout'

export function SettingsPage() {
  const { isOwner } = useAuth()
  return (
    <>
      <PageHeader title="Settings" subtitle={isOwner ? 'Business details, users, backup and security' : 'Your account'} />
      <div className="grid xl:grid-cols-2 gap-5 items-start">
        {isOwner && <BusinessCard />}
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
  const biz = useLiveQuery(() => getSetting<BusinessProfile>('business', { name: '' }), [])
  const [f, setF] = useState<BusinessProfile | null>(null)
  useEffect(() => {
    if (biz && !f) setF(biz)
  }, [biz, f])
  if (!f) return null
  const set = (k: keyof BusinessProfile) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!f.name.trim()) return toast('Business name is required', 'error')
    await setSetting('business', { ...f, name: f.name.trim() })
    toast('Business details saved')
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

function PasswordCard() {
  const { user } = useAuth()
  const { toast } = useUi()
  const [f, setF] = useState({ current: '', next: '', confirm: '' })
  const [err, setErr] = useState('')
  const save = async (e: FormEvent) => {
    e.preventDefault()
    setErr('')
    if (!(await checkPassword(user!.id!, f.current))) return setErr('Current password is wrong')
    if (f.next.length < 6) return setErr('New password must be at least 6 characters')
    if (f.next !== f.confirm) return setErr('New passwords do not match')
    await setPassword(user!.id!, f.next)
    setF({ current: '', next: '', confirm: '' })
    toast('Password changed')
  }
  return (
    <SectionCard>
      <CardHead icon={<KeyRound size={20} />} title="My account" text={`Signed in as ${user?.username} (${user?.role}). Change your password here.`} />
      <form onSubmit={save} className="px-4 sm:px-5 pb-5 grid sm:grid-cols-3 gap-4">
        <Field label="Current password">
          <input className="input" type="password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} autoComplete="current-password" required />
        </Field>
        <Field label="New password">
          <input className="input" type="password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} autoComplete="new-password" required />
        </Field>
        <Field label="Confirm new">
          <input className="input" type="password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} autoComplete="new-password" required />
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
  const users = useLiveQuery(() => db.users.toArray(), [])
  const [adding, setAdding] = useState(false)
  const [resetting, setResetting] = useState<User | null>(null)
  const owners = users?.filter((u) => u.role === 'owner' && u.active).length || 0
  const toggle = async (u: User) => {
    if (u.role === 'owner' && u.active && owners <= 1) return toast('At least one active owner is required', 'error')
    await db.users.update(u.id!, { active: !u.active })
    toast(u.active ? `${u.fullName} disabled` : `${u.fullName} enabled`)
  }
  const remove = async (u: User) => {
    if (u.id === user?.id) return toast('You cannot delete your own account', 'error')
    if (u.role === 'owner' && owners <= 1) return toast('At least one active owner is required', 'error')
    if (await confirm({ title: 'Delete user?', message: `${u.fullName} (${u.username}) will no longer be able to sign in.`, confirmText: 'Delete', danger: true })) {
      await db.users.delete(u.id!)
      toast('User deleted')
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
      {adding && <UserForm onClose={() => setAdding(false)} />}
      {resetting && <ResetForm user={resetting} onClose={() => setResetting(null)} />}
    </SectionCard>
  )
}

function UserForm({ onClose }: { onClose: () => void }) {
  const { toast } = useUi()
  const [f, setF] = useState({ fullName: '', username: '', password: '', role: 'staff' as Role })
  const [err, setErr] = useState('')
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!/^[a-z0-9._-]{3,}$/i.test(f.username)) return setErr('Username: at least 3 letters or numbers, no spaces')
    if (f.password.length < 6) return setErr('Password must be at least 6 characters')
    if (await db.users.where('username').equals(f.username.toLowerCase()).count()) return setErr('That username is already taken')
    await createUser(f)
    toast(`${f.fullName} can now sign in`)
    onClose()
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
        <Field label="Password">
          <input className="input" type="text" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required />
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
    if (pw.length < 6) return toast('Password must be at least 6 characters', 'error')
    await setPassword(user.id!, pw)
    toast(`Password reset for ${user.fullName}`)
    onClose()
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
        <Field label="New password" hint="Tell the user their new password. They can change it from Settings.">
          <input className="input" type="text" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus required />
        </Field>
      </form>
    </Modal>
  )
}

function BackupCard() {
  const { toast, confirm } = useUi()
  const { logout, user } = useAuth()
  const fileRef = useRef<HTMLInputElement>(null)
  const last = useLiveQuery(() => getSetting<number>('lastBackup', 0), [])
  const counts = useLiveQuery(async () => ({ sales: await db.sales.count(), purchases: await db.purchases.count(), expenses: await db.expenses.count(), parties: await db.parties.count() }), [])
  const [busy, setBusy] = useState(false)
  const empty = counts && counts.sales + counts.purchases + counts.expenses + counts.parties === 0
  const onRestore = async (file?: File) => {
    if (!file) return
    const ok = await confirm({
      title: 'Restore from backup?',
      message: 'All data now on this device (entries, users and settings) will be replaced with the backup file. You will be signed out and must sign in with the users from the backup.',
      confirmText: 'Replace and restore',
      danger: true,
    })
    if (fileRef.current) fileRef.current.value = ''
    if (!ok) return
    try {
      await restoreBackup(file)
      toast('Backup restored')
      logout()
      location.reload()
    } catch (e) {
      toast((e as Error).message, 'error')
    }
  }
  return (
    <SectionCard>
      <CardHead icon={<DatabaseBackup size={20} />} title="Backup & restore" text="Data is saved only on this device. Download a backup regularly and keep it safe (Google Drive, pen drive, WhatsApp to yourself)." />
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
              await makeBackup()
              toast('Backup file downloaded')
            }}
          >
            <Download size={16} /> Download backup
          </button>
          <button className="btn-secondary" onClick={() => fileRef.current?.click()}>
            <Upload size={16} /> Restore from file
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => onRestore(e.target.files?.[0])} />
        </div>
        <div className="border-t border-slate-100 pt-4 flex flex-wrap gap-2">
          {empty && (
            <button
              className="btn-secondary"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                await loadSampleData(user?.username || '')
                setBusy(false)
                toast('Sample data loaded. Explore the dashboard and reports.')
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
                    message: 'Every purchase, sale, payment, supplier and customer will be deleted from this device. Users and business details stay. Download a backup first if you may need this data.',
                    confirmText: 'Delete everything',
                    danger: true,
                  })
                ) {
                  await wipeBusinessData()
                  toast('All business data deleted')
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

type BIPEvent = Event & { prompt: () => Promise<void> }
let deferredPrompt: BIPEvent | null = null
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  deferredPrompt = e as BIPEvent
})

function InstallCard() {
  const standalone = window.matchMedia('(display-mode: standalone)').matches
  const [canInstall, setCanInstall] = useState(!!deferredPrompt)
  useEffect(() => {
    const h = () => setCanInstall(true)
    window.addEventListener('beforeinstallprompt', h)
    return () => window.removeEventListener('beforeinstallprompt', h)
  }, [])
  return (
    <SectionCard>
      <CardHead icon={<MonitorSmartphone size={20} />} title="Install as an app" text="Install once and open it like a normal app, with or without internet." />
      <div className="px-4 sm:px-5 pb-5 text-sm text-slate-600 space-y-3">
        {standalone ? (
          <div className="flex items-center gap-2 text-brand-800 font-semibold">
            <ShieldCheck size={18} /> Installed and running as an app on this device.
          </div>
        ) : (
          <>
            {canInstall && (
              <button
                className="btn-primary"
                onClick={async () => {
                  await deferredPrompt?.prompt()
                  deferredPrompt = null
                  setCanInstall(false)
                }}
              >
                <Download size={16} /> Install app
              </button>
            )}
            <ul className="space-y-1.5 list-disc pl-5">
              <li>
                <b>Android (Chrome):</b> menu ⋮ → <i>Install app</i> / <i>Add to Home screen</i>
              </li>
              <li>
                <b>iPhone / iPad (Safari):</b> Share button → <i>Add to Home Screen</i>
              </li>
              <li>
                <b>Windows / Mac (Chrome or Edge):</b> install icon at the right end of the address bar
              </li>
              <li>
                <b>Mac (Safari):</b> File → <i>Add to Dock</i>
              </li>
            </ul>
          </>
        )}
      </div>
    </SectionCard>
  )
}
