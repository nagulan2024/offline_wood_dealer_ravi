// Demo build only (npm run build:demo): answers the app's API calls in the browser, from sample data,
// so the app can be tried without the Node.js server. Changes last until the page is reloaded.
import sample from './sample.json'
import type { AllData } from '../lib/store'
import type { BillCharge, DefaultCharges, Trade } from '../lib/db'
import { round2 as r2 } from '../lib/format'

class DemoError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v))
/** The empty demo (npm run build:demo-empty) starts like a fresh install: setup first, no entries. */
export const EMPTY = !!import.meta.env.VITE_DEMO_EMPTY
const db: AllData = EMPTY ? { parties: [], purchases: [], sales: [], expenses: [], capital: [], personal: [], bankAccounts: [] } : clone(sample as unknown as AllData)
let business = { name: EMPTY ? '' : 'Firewood', owner: 'Ravichandran', phone: '', address: '', gstin: '' }
const owner = { id: 1, username: 'ravi', fullName: 'Ravichandran', role: 'owner' as const, active: true, createdAt: Date.now() }
let needsSetup = EMPTY
let pin = '1234'
let defaultCharges: DefaultCharges = {
  sales: [{ label: 'Driver charges', amount: 0, sign: 1 }],
  purchases: [{ label: 'Driver charges', amount: 0, sign: -1 }],
}
let nextId = 100000
const counters = { sales: db.sales.length + 1, purchases: db.purchases.length + 1 }
const byDate = <T extends { date: string; createdAt: number }>(a: T, b: T) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt

const LISTS = { personal: 'personal', capital: 'capital', expenses: 'expenses', 'bank-accounts': 'bankAccounts', parties: 'parties' } as const

function trade(kind: 'sales' | 'purchases', b: Record<string, unknown>, cur?: Trade): Trade {
  const partyName = String(b.partyName || '').trim()
  if (!partyName) throw new DemoError(400, kind === 'sales' ? 'Customer name is required' : 'Supplier name is required')
  const type = kind === 'sales' ? 'customer' : 'supplier'
  let party = db.parties.find((p) => p.type === type && p.name.toLowerCase() === partyName.toLowerCase())
  if (!party) {
    party = { id: nextId++, type, name: partyName, openingBalance: 0, createdAt: Date.now() }
    db.parties.push(party)
  }
  const gross = Number(b.grossWeight) || 0
  const tare = Number(b.tareWeight) || 0
  const unit = b.unit === 'kg' ? 'kg' : 'ton'
  const quantity = gross > 0 ? (unit === 'ton' ? (gross - tare) / 1000 : gross - tare) : Number(b.quantity)
  const rate = Number(b.rate)
  if (!(quantity > 0)) throw new DemoError(400, 'Quantity must be more than 0')
  if (!(rate > 0)) throw new DemoError(400, 'Rate must be more than 0')
  const charges = ((Array.isArray(b.charges) ? b.charges : []) as BillCharge[])
    .map((c) => ({ label: String(c.label || '').trim().slice(0, 60), amount: r2(Number(c.amount) || 0), sign: (Number(c.sign) === -1 ? -1 : 1) as 1 | -1 }))
    .filter((c) => c.amount > 0)
  if (charges.some((c) => !c.label)) throw new DemoError(400, 'Give each charge a name, like Driver charges')
  const total = r2(quantity * rate + charges.reduce((a, c) => a + c.sign * c.amount, 0))
  if (!(total > 0)) throw new DemoError(400, 'The bill total must be more than 0. Check the deductions.')
  const paid = r2(Number(b.paid) || 0)
  if (paid > total + 0.004) throw new DemoError(400, 'Amount paid cannot be more than the total')
  const mode = (b.mode as Trade['mode']) || 'cash'
  const bankAccountId = mode === 'cash' || b.bankAccountId == null ? undefined : Number(b.bankAccountId)
  const paymentDate = String(b.paymentDate || '')
  let payments = paid ? [{ date: paymentDate || String(b.date), amount: paid, mode, bankAccountId }] : []
  if (cur) {
    // Keep the history, as the server does.
    payments = cur.payments.map((p) => ({ ...p })) as typeof payments
    const diff = r2(paid - payments.reduce((a, p) => a + p.amount, 0))
    // Lowering the only payment corrects it, as the server does.
    if (diff < 0 && payments.length === 1) payments = paid > 0 ? [{ ...payments[0], amount: paid }] : []
    else if (diff) payments.push({ date: paymentDate || new Date().toLocaleDateString('en-CA'), amount: diff, mode, bankAccountId })
    if (payments.length === 1) payments[0] = { ...payments[0], date: paymentDate || payments[0].date, mode, bankAccountId }
  }
  return {
    id: cur?.id ?? nextId++,
    billNo: cur?.billNo ?? `${kind === 'sales' ? 'S' : 'P'}-${String(counters[kind]++).padStart(4, '0')}`,
    date: String(b.date),
    dueDate: b.dueDate === undefined ? cur?.dueDate : String(b.dueDate || '') || undefined,
    partyId: party.id!,
    partyName: party.name,
    item: String(b.item || ''),
    vehicleNo: String(b.vehicleNo || '').toUpperCase(),
    quantity: Math.round(quantity * 1000) / 1000,
    unit,
    rate,
    charges,
    total,
    paid,
    balance: r2(total - paid),
    mode,
    bankAccountId,
    notes: String(b.notes || ''),
    grossWeight: gross || undefined,
    tareWeight: gross ? tare : undefined,
    slipNo: String(b.slipNo || '') || undefined,
    hasPhoto: false,
    payments,
    createdAt: cur?.createdAt ?? Date.now(),
    createdBy: 'ravi',
  }
}

export async function demoApi<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method || (opts.body !== undefined ? 'POST' : 'GET')
  const b = (opts.body || {}) as Record<string, unknown>
  const parts = path.split('?')[0].split('/').filter(Boolean)
  const ok = (v: unknown) => clone(v) as T

  if (path === '/status') return ok({ needsSetup, business: needsSetup ? null : business })
  if (path === '/setup') {
    if (!String(b.business || '').trim()) throw new DemoError(400, 'Business name is required')
    if (!/^\d{4}$/.test(String(b.password))) throw new DemoError(400, 'Password must be a 4-digit number')
    business = { ...business, name: String(b.business).trim(), owner: String(b.fullName || '').trim() }
    owner.fullName = String(b.fullName || 'Owner').trim()
    owner.username = String(b.username || 'owner').trim().toLowerCase()
    pin = String(b.password)
    needsSetup = false
    return ok({ token: 'demo', user: owner })
  }
  if (path === '/login') {
    if (String(b.username).toLowerCase() !== owner.username || String(b.password) !== pin) throw new DemoError(401, EMPTY ? 'Wrong username or password' : 'Wrong username or password. In the demo use ravi and 1234.')
    return ok({ token: 'demo', user: owner })
  }
  if (path === '/me') return ok({ user: owner })
  if (path === '/logout') return ok({ ok: true })
  if (path === '/data') return ok(db)
  if (path === '/sample') throw new DemoError(400, 'Sample data is not part of this demo. Add your own entries.')
  if (path === '/settings/business') {
    if (method === 'PUT') business = { ...business, ...(b as typeof business) }
    return ok(business)
  }
  if (path === '/settings/charges') {
    if (method === 'PUT') {
      const clean = (v: unknown) => ((Array.isArray(v) ? v : []) as BillCharge[]).map((c) => ({ label: String(c.label || '').trim(), amount: r2(Number(c.amount) || 0), sign: (Number(c.sign) === -1 ? -1 : 1) as 1 | -1 })).filter((c) => c.label)
      defaultCharges = { sales: clean(b.sales), purchases: clean(b.purchases) }
    }
    return ok(defaultCharges)
  }
  if (path === '/meta') return ok({ lastBackup: Date.now(), counts: { sales: db.sales.length, purchases: db.purchases.length, expenses: db.expenses.length, capital: db.capital.length, parties: db.parties.length } })
  if (path === '/server-info') return ok({ urls: ['http://192.168.1.5:3000'], dbFile: 'data/wood-dealer.db' })
  if (path === '/users') return ok([owner])
  if (path.startsWith('/auto-backup')) return ok({ every: 'off', folder: '', keep: 10, defaultFolder: 'backups', last: null, next: null, files: [] })

  // Simple lists: capital, personal, expenses, bank accounts, parties.
  const list = LISTS[parts[0] as keyof typeof LISTS]
  if (list) {
    const arr = db[list] as unknown as { id?: number; date?: string; createdAt: number }[]
    const id = Number(parts[1])
    if (method === 'DELETE') {
      db[list] = arr.filter((x) => x.id !== id) as never
      return ok({ ok: true })
    }
    if (!(Number(b.amount) > 0) && ['personal', 'capital', 'expenses'].includes(list)) throw new DemoError(400, 'Amount must be more than 0')
    if (list === 'personal' && !String(b.person || '').trim()) throw new DemoError(400, 'Enter the person name')
    const clean = { ...b, bankAccountId: b.mode === 'cash' || b.bankAccountId == null ? undefined : Number(b.bankAccountId) }
    let row
    if (method === 'PUT') {
      row = arr.find((x) => x.id === id)
      if (!row) throw new DemoError(404, 'Not found')
      Object.assign(row, clean)
    } else {
      row = { active: true, openingBalance: 0, ...clean, id: nextId++, createdAt: Date.now(), createdBy: 'ravi' }
      arr.push(row as never)
    }
    if (arr[0]?.date) arr.sort(byDate as never)
    return ok(row)
  }

  if (parts[0] === 'trades' && (parts[1] === 'sales' || parts[1] === 'purchases')) {
    const kind = parts[1]
    const arr = db[kind]
    const id = Number(parts[2])
    if (parts[3] === 'photo') return ok({ data: '' })
    if (parts[3] === 'payments') {
      const t = arr.find((x) => x.id === id)!
      const amount = r2(Number(b.amount) || 0)
      if (!(amount > 0) || amount > t.balance + 0.004) throw new DemoError(400, `Amount must be between 0 and ${t.balance}`)
      t.payments.push({ date: String(b.date), amount, mode: b.mode as Trade['mode'], bankAccountId: b.bankAccountId == null ? undefined : Number(b.bankAccountId), note: String(b.note || '') || undefined })
      if (t.payments.length === 1) Object.assign(t, { mode: t.payments[0].mode, bankAccountId: t.payments[0].bankAccountId })
      t.paid = r2(t.paid + amount)
      t.balance = r2(t.total - t.paid)
      return ok(t)
    }
    if (method === 'DELETE') {
      db[kind] = arr.filter((x) => x.id !== id)
      return ok({ ok: true })
    }
    if (method === 'PUT') {
      const i = arr.findIndex((x) => x.id === id)
      arr[i] = trade(kind, b, arr[i])
      arr.sort(byDate)
      return ok(arr[i])
    }
    const t = trade(kind, b)
    arr.push(t)
    arr.sort(byDate)
    return ok(t)
  }
  throw new DemoError(400, 'This works in the installed app. It is not part of the online demo.')
}
