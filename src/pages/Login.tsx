import { useState, type FormEvent, type ReactNode } from 'react'
import { Eye, EyeOff, Lock, ShieldCheck, User, WifiOff } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { DEMO, DEMO_EMPTY } from '../lib/api'
import { useBusiness } from '../lib/store'
import { isPin, PIN_MSG, pinDigits } from '../lib/format'

function AuthShell({ children, title, subtitle }: { children: ReactNode; title: string; subtitle: string }) {
  const biz = useBusiness()
  return (
    <div className="min-h-dvh grid lg:grid-cols-2">
      <div className="hidden lg:flex flex-col justify-between p-12 bg-gradient-to-br from-brand-900 via-brand-900 to-brand-950 text-white relative overflow-hidden">
        <div className="absolute -right-24 -top-24 size-96 rounded-full bg-amber-400/10" />
        <div className="absolute -left-20 bottom-10 size-72 rounded-full bg-white/5" />
        <div className="flex items-center gap-3 relative">
          <img src="./favicon.svg" className="size-12 rounded-xl" alt="" />
          <div>
            <div className="font-bold text-lg">{biz?.name || 'Wood Dealer Manager'}</div>
            <div className="text-sm text-brand-200/70">Purchases · Sales · Payments · Accounts</div>
          </div>
        </div>
        <div className="relative max-w-md">
          <h2 className="text-4xl font-bold leading-tight">Your timber business, in one simple place.</h2>
          <p className="mt-4 text-brand-100/80 leading-relaxed">Record purchases and sales by ton or kg, track who owes you and whom you owe, and see daily and monthly profit at a glance.</p>
          <div className="mt-8 grid gap-3 text-sm">
            <div className="flex items-center gap-3"><WifiOff size={18} className="text-amber-300" /> Works fully offline. Data is saved in a database on your computer.</div>
            <div className="flex items-center gap-3"><ShieldCheck size={18} className="text-amber-300" /> Password login for owner and staff.</div>
          </div>
        </div>
        <div className="text-xs text-brand-200/50 relative">© {new Date().getFullYear()} Wood Dealer Manager</div>
      </div>
      <div className="flex items-center justify-center p-6 sm:p-10 bg-slate-50">
        <div className="w-full max-w-sm">
          <div className="lg:hidden flex flex-col items-center text-center mb-8">
            <img src="./favicon.svg" className="size-16 rounded-2xl shadow-lg mb-3" alt="" />
            <div className="font-bold text-lg text-slate-900">{biz?.name || 'Wood Dealer Manager'}</div>
          </div>
          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
          <p className="text-sm text-slate-500 mt-1 mb-6">{subtitle}</p>
          {children}
        </div>
      </div>
    </div>
  )
}

/** pin: exactly 4 digits are typed. The sign-in box only opens the number keypad, so an older password still works. */
function PasswordInput({ value, onChange, placeholder, autoComplete, id, pin = false }: { value: string; onChange: (v: string) => void; placeholder?: string; autoComplete?: string; id?: string; pin?: boolean }) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <Lock size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
      <input id={id} className="input pl-10 pr-11" type={show ? 'text' : 'password'} inputMode="numeric" value={value} onChange={(e) => onChange(pin ? pinDigits(e.target.value) : e.target.value)} placeholder={placeholder} autoComplete={autoComplete} maxLength={pin ? 4 : undefined} pattern={pin ? '\\d{4}' : undefined} title={pin ? '4-digit number' : undefined} required />
      <button type="button" className="absolute right-1.5 top-1/2 -translate-y-1/2 icon-btn" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'}>
        {show ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  )
}

export function LoginPage() {
  const { login } = useAuth()
  const [username, setUsername] = useState(DEMO && !DEMO_EMPTY ? 'ravi' : '')
  const [password, setPassword] = useState(DEMO && !DEMO_EMPTY ? '1234' : '')
  const [remember, setRemember] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    const err = await login(username, password, remember)
    setBusy(false)
    if (err) setError(err)
  }
  return (
    <AuthShell title="Welcome back" subtitle="Sign in to continue to your accounts.">
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="label">Username</span>
          <div className="relative">
            <User size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input className="input pl-10" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="e.g. ravi" autoComplete="username" autoCapitalize="none" required autoFocus />
          </div>
        </label>
        <label className="block">
          <span className="label">Password (4-digit PIN)</span>
          <PasswordInput value={password} onChange={setPassword} placeholder="••••" autoComplete="current-password" />
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-600 select-none">
          <input type="checkbox" className="size-4 accent-brand-800" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          Keep me signed in on this device
        </label>
        {error && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5">{error}</div>}
        <button className="btn-primary w-full h-12 text-base" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        {DEMO && !DEMO_EMPTY && <p className="text-sm text-brand-800 bg-brand-50 rounded-xl px-3 py-2 text-center">Demo with sample data: username <b>ravi</b>, password <b>1234</b>. Just press Sign in.</p>}
        <p className="text-xs text-slate-500 text-center pt-2">Forgot the password? The owner can reset staff passwords from Settings.</p>
      </form>
    </AuthShell>
  )
}

export function SetupPage() {
  const { setupOwner } = useAuth()
  const [f, setF] = useState({ business: '', fullName: '', username: '', password: '', confirm: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!isPin(f.password)) return setError(`${PIN_MSG}.`)
    if (f.password !== f.confirm) return setError('The two passwords do not match.')
    if (!/^[a-z0-9._-]{3,}$/i.test(f.username)) return setError('Username: at least 3 letters or numbers, no spaces.')
    setBusy(true)
    try {
      await setupOwner(f)
    } catch (err) {
      setError(String(err))
      setBusy(false)
    }
  }
  return (
    <AuthShell title="Set up your business" subtitle="First-time setup. Create the owner account that has full access.">
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="label">Business name</span>
          <input className="input" value={f.business} onChange={set('business')} placeholder="e.g. Ravi Timber Traders" required autoFocus />
        </label>
        <label className="block">
          <span className="label">Owner full name</span>
          <input className="input" value={f.fullName} onChange={set('fullName')} placeholder="e.g. Ravi Kumar" required />
        </label>
        <label className="block">
          <span className="label">Username</span>
          <input className="input" value={f.username} onChange={set('username')} placeholder="e.g. ravi" autoCapitalize="none" autoComplete="username" required />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="label">4-digit password</span>
            <PasswordInput pin value={f.password} onChange={(v) => setF({ ...f, password: v })} placeholder="e.g. 4821" autoComplete="new-password" />
          </label>
          <label className="block">
            <span className="label">Confirm password</span>
            <PasswordInput pin placeholder="Same 4 digits" value={f.confirm} onChange={(v) => setF({ ...f, confirm: v })} autoComplete="new-password" />
          </label>
        </div>
        {error && <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5">{error}</div>}
        <button className="btn-primary w-full h-12 text-base" disabled={busy}>
          {busy ? 'Creating…' : 'Create account and start'}
        </button>
        <p className="text-xs text-slate-500 text-center">Remember this 4-digit password. It is stored (encrypted) in the database on this computer.</p>
      </form>
    </AuthShell>
  )
}
