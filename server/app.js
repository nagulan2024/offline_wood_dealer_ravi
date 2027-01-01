import os from 'node:os'
import express from 'express'
import { getSetting, nextBillNo, setSetting, toBankAccount, toCapital, toExpense, toParty, toPersonal, toTrade, toUser, tx } from './db.js'
import { authenticate, createSession, hashPassword, ownerOnly, verifyPassword } from './auth.js'
import { round2, round3 } from './round.js'
import { copyBeforeChange } from './safety.js'
import { loadSampleData } from './sample.js'
import { APP, backupFromSheets, buildBackup, buildBackupXlsx, checkFolder, defaultFolder, runBackup, SCHEDULES, status as autoStatus, TABLES } from './autobackup.js'

const KINDS = ['purchases', 'sales']
const MODES = ['cash', 'bank', 'upi', 'cheque']
const CATEGORIES = ['lorry', 'labour', 'other']
const CAPITAL_TYPES = ['opening', 'add', 'withdraw']
const PERSONAL_TYPES = ['deposit', 'credit', 'received']
const MAX_PHOTO = 3 * 1024 * 1024 // characters of the data URL
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max)
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : NaN)
// Rs 1,000 crore. More than this is a typing mistake, and would spoil every total in the app.
const MAX_AMOUNT = 1e10
const checkMax = (amount) => {
  if (Math.abs(amount) > MAX_AMOUNT) bad('This amount is too large. Check the numbers.')
}
// A real calendar date: 2026-99-99 and 2026-02-30 are refused.
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toJSON()?.slice(0, 10) === v
const USERNAME = /^[a-z0-9._-]{3,40}$/
/** Passwords are a 4-digit number (PIN). */
const PIN = /^\d{4}$/
const PIN_MSG = 'Password must be a 4-digit number'
// A 4-digit PIN is easy to guess, so a username is locked for a while after a few wrong tries.
const MAX_TRIES = 5
const LOCK_MS = 5 * 60 * 1000
// Just under the longest text Node.js can hold.
const RESTORE_LIMIT = '500mb'

const toPayment = (p) => ({ date: p.date, amount: p.amount, mode: p.mode, bankAccountId: p.bank_account_id ?? undefined, note: p.note || undefined })

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}
const bad = (msg) => {
  throw new HttpError(400, msg)
}

export function createApp(db, { dbFile = '' } = {}) {
  const app = express()
  const json = express.json({ limit: '50mb' })
  // A backup with many slip photos is large, so restore reads its own body, after the owner check.
  app.use((req, res, next) => (req.path === '/api/restore' ? next() : json(req, res, next)))
  const auth = authenticate(db)
  const q = (sql) => db.prepare(sql)

  /* ---------- setup + login ---------- */
  app.get('/api/status', (_req, res) => {
    const users = q('SELECT COUNT(*) n FROM users').get().n
    res.json({ needsSetup: users === 0, business: getSetting(db, 'business', null) })
  })

  app.post('/api/setup', (req, res) => {
    if (q('SELECT COUNT(*) n FROM users').get().n > 0) throw new HttpError(409, 'Setup is already done')
    const { business, fullName, username, password } = req.body || {}
    if (!str(business)) bad('Business name is required')
    const u = checkNewUser({ fullName, username, password })
    const id = tx(db, () => {
      const r = insertUser({ ...u, role: 'owner' })
      setSetting(db, 'business', { name: str(business, 120), owner: str(fullName, 120) })
      return Number(r.lastInsertRowid)
    })
    res.json({ token: createSession(db, id, false), user: toUser(q('SELECT * FROM users WHERE id = ?').get(id)) })
  })

  const failed = new Map() // username -> { count, until }
  app.post('/api/login', (req, res) => {
    const { username, password, remember } = req.body || {}
    const name = str(username).toLowerCase()
    const f = failed.get(name)
    if (f && f.until > Date.now()) throw new HttpError(429, `Too many wrong tries. Try again in ${Math.ceil((f.until - Date.now()) / 60000)} minutes.`)
    const u = q('SELECT * FROM users WHERE username = ?').get(name)
    if (!u || !verifyPassword(String(password || ''), u.salt, u.hash)) {
      const count = (f && f.until > 0 && f.until <= Date.now() ? 0 : f?.count || 0) + 1
      failed.set(name, { count: count >= MAX_TRIES ? 0 : count, until: count >= MAX_TRIES ? Date.now() + LOCK_MS : 0 })
      throw new HttpError(401, count >= MAX_TRIES ? 'Too many wrong tries. Try again in 5 minutes.' : 'Wrong username or password')
    }
    failed.delete(name)
    if (!u.active) throw new HttpError(403, 'This account is disabled. Ask the owner to enable it.')
    q('DELETE FROM sessions WHERE expires_at < ?').run(Date.now())
    res.json({ token: createSession(db, u.id, !!remember), user: toUser(u) })
  })

  app.use('/api', auth)

  app.post('/api/logout', (req, res) => {
    q('DELETE FROM sessions WHERE token = ?').run(req.token)
    res.json({ ok: true })
  })
  app.get('/api/me', (req, res) => res.json({ user: req.user }))
  app.post('/api/me/password', (req, res) => {
    const { current, next } = req.body || {}
    const u = q('SELECT * FROM users WHERE id = ?').get(req.user.id)
    if (!verifyPassword(String(current || ''), u.salt, u.hash)) bad('Current password is wrong')
    if (!PIN.test(String(next ?? ''))) bad(`New ${PIN_MSG.toLowerCase()}`)
    const { salt, hash } = hashPassword(String(next))
    q('UPDATE users SET salt = ?, hash = ? WHERE id = ?').run(salt, hash, u.id)
    q('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(u.id, req.token)
    res.json({ ok: true })
  })

  /* ---------- all business data in one call ---------- */
  app.get('/api/data', (req, res) => res.json(allData(req.user.role === 'owner')))

  const TRADE_SELECT = 'SELECT t.*, p.name party_name, EXISTS (SELECT 1 FROM trade_photos f WHERE f.trade_id = t.id) has_photo FROM trades t JOIN parties p ON p.id = t.party_id'

  function allData(isOwner) {
    const payments = new Map()
    for (const p of q('SELECT * FROM trade_payments ORDER BY id').all()) {
      if (!payments.has(p.trade_id)) payments.set(p.trade_id, [])
      payments.get(p.trade_id).push(toPayment(p))
    }
    const trades = (kind) =>
      q(`${TRADE_SELECT} WHERE t.kind = ? ORDER BY t.date DESC, t.created_at DESC, t.id DESC`)
        .all(kind)
        .map((t) => toTrade(t, payments.get(t.id) || []))
    return {
      parties: q('SELECT * FROM parties ORDER BY name COLLATE NOCASE').all().map(toParty),
      purchases: trades('purchases'),
      sales: trades('sales'),
      expenses: q('SELECT * FROM expenses ORDER BY date DESC, created_at DESC, id DESC').all().map(toExpense),
      // Capital is the owner's private money: staff do not get it, so they cannot see the cash balance.
      bankAccounts: q('SELECT * FROM bank_accounts ORDER BY active DESC, id').all().map(toBankAccount),
      capital: isOwner ? q('SELECT * FROM capital ORDER BY date DESC, created_at DESC, id DESC').all().map(toCapital) : [],
      personal: isOwner ? q('SELECT * FROM personal ORDER BY date DESC, created_at DESC, id DESC').all().map(toPersonal) : [],
    }
  }

  /* ---------- settings ---------- */
  app.get('/api/settings/business', (_req, res) => res.json(getSetting(db, 'business', { name: 'Wood Dealer' })))
  app.put('/api/settings/business', ownerOnly, (req, res) => {
    const b = req.body || {}
    if (!str(b.name)) bad('Business name is required')
    const v = { name: str(b.name, 120), owner: str(b.owner, 120), phone: str(b.phone, 40), address: str(b.address, 300), gstin: str(b.gstin, 30).toUpperCase() }
    setSetting(db, 'business', v)
    res.json(v)
  })

  // Charges filled in on every new bill; the owner sets them in Settings.
  const DEFAULT_CHARGES = {
    sales: [{ label: 'Driver charges', amount: 0, sign: 1 }],
    purchases: [{ label: 'Driver charges', amount: 0, sign: -1 }],
  }
  app.get('/api/settings/charges', (_req, res) => res.json(getSetting(db, 'defaultCharges', DEFAULT_CHARGES)))
  app.put('/api/settings/charges', ownerOnly, (req, res) => {
    const b = req.body || {}
    const list = (v) => {
      if (!Array.isArray(v)) bad('Charges must be a list')
      if (v.length > 10) bad('At most 10 default charges')
      return v
        .map((c) => ({ label: str(c?.label, 60), amount: Math.max(0, round2(num(c?.amount || 0)) || 0), sign: Number(c?.sign) === -1 ? -1 : 1 }))
        .filter((c) => c.label)
    }
    const v = { sales: list(b.sales ?? []), purchases: list(b.purchases ?? []) }
    setSetting(db, 'defaultCharges', v)
    res.json(v)
  })

  /* ---------- suppliers / customers ---------- */
  const partyInput = (b) => {
    const name = str(b.name, 120)
    if (!name) bad('Name is required')
    const opening = num(b.openingBalance || 0)
    if (Number.isNaN(opening)) bad('Opening balance must be a number')
    checkMax(opening)
    return { name, phone: str(b.phone, 40), address: str(b.address, 300), opening_balance: round2(opening), notes: str(b.notes, 1000) }
  }
  const dupParty = (type, name, id = 0) => q('SELECT id FROM parties WHERE type = ? AND name = ? COLLATE NOCASE AND id != ?').get(type, name, id)

  app.post('/api/parties', (req, res) => {
    const type = req.body?.type
    if (!['supplier', 'customer'].includes(type)) bad('Unknown party type')
    const p = partyInput(req.body)
    if (dupParty(type, p.name)) bad(`A ${type} named "${p.name}" already exists`)
    const r = q('INSERT INTO parties (type, name, phone, address, opening_balance, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(type, p.name, p.phone, p.address, p.opening_balance, p.notes, Date.now())
    res.json(toParty(q('SELECT * FROM parties WHERE id = ?').get(r.lastInsertRowid)))
  })

  app.put('/api/parties/:id', (req, res) => {
    const cur = q('SELECT * FROM parties WHERE id = ?').get(Number(req.params.id))
    if (!cur) throw new HttpError(404, 'Not found')
    const p = partyInput(req.body)
    if (dupParty(cur.type, p.name, cur.id)) bad(`A ${cur.type} named "${p.name}" already exists`)
    q('UPDATE parties SET name = ?, phone = ?, address = ?, opening_balance = ?, notes = ? WHERE id = ?').run(p.name, p.phone, p.address, p.opening_balance, p.notes, cur.id)
    res.json(toParty(q('SELECT * FROM parties WHERE id = ?').get(cur.id)))
  })

  app.delete('/api/parties/:id', ownerOnly, (req, res) => {
    const id = Number(req.params.id)
    const used = q('SELECT COUNT(*) n FROM trades WHERE party_id = ?').get(id).n
    if (used) bad(`Cannot delete: this party has ${used} entries`)
    q('DELETE FROM parties WHERE id = ?').run(id)
    res.json({ ok: true })
  })

  /* ---------- purchases / sales ---------- */
  const kindParam = (req) => {
    if (!KINDS.includes(req.params.kind)) throw new HttpError(404, 'Not found')
    return req.params.kind
  }
  // Future dates are allowed, so a payment can be entered ahead of the day it is made.
  const checkPaymentDate = (v) => {
    if (!isDate(v)) bad('Payment date is not a valid date')
  }
  const tradeInput = (kind, b) => {
    if (!isDate(b.date)) bad('Date is required')
    const paymentDate = b.paymentDate || undefined
    if (paymentDate) checkPaymentDate(paymentDate)
    // undefined keeps the saved due date, '' or null removes it.
    const dueDate = b.dueDate === undefined ? undefined : b.dueDate || null
    if (dueDate && !isDate(dueDate)) bad('Payment date is not a valid date')
    if (dueDate && dueDate < b.date) bad('Payment date cannot be before the bill date')
    const partyName = str(b.partyName, 120)
    if (!partyName) bad(kind === 'sales' ? 'Customer name is required' : 'Supplier name is required')
    const w = weighbridgeInput(b)
    // With weighbridge weights the quantity is the net weight (kg), in the bill's unit.
    const quantity = w.net !== null ? round3(b.unit === 'ton' ? w.net / 1000 : w.net) : num(b.quantity)
    const rate = num(b.rate)
    const paid = round2(num(b.paid || 0))
    if (!(quantity > 0)) bad('Quantity must be more than 0')
    if (!(rate > 0)) bad('Rate must be more than 0')
    if (!['ton', 'kg'].includes(b.unit)) bad('Unit must be ton or kg')
    const charges = chargesInput(b.charges)
    const total = round2(quantity * rate + charges.reduce((a, c) => a + c.sign * c.amount, 0))
    if (!(total > 0)) bad('The bill total must be more than 0. Check the deductions.')
    checkMax(total)
    if (Number.isNaN(paid) || paid < 0) bad('Amount paid cannot be negative')
    if (paid > total + 0.004) bad('Amount paid cannot be more than the total')
    return {
      date: b.date,
      paymentDate,
      dueDate,
      partyName,
      item: str(b.item, 120),
      vehicle_no: str(b.vehicleNo, 30).toUpperCase(),
      quantity,
      unit: b.unit,
      rate,
      charges,
      total,
      paid,
      balance: round2(total - paid),
      mode: MODES.includes(b.mode) ? b.mode : 'cash',
      bank_account_id: bankFor(b),
      notes: str(b.notes, 1000),
      gross_weight: w.gross,
      tare_weight: w.tare,
      slip_no: str(b.slipNo, 40),
      photo: photoInput(b.slipPhoto),
    }
  }
  /** Bill charges: each line adds to (+1) or is deducted from (-1) the bill. Empty lines are dropped. */
  const chargesInput = (v) => {
    if (v === undefined || v === null) return []
    if (!Array.isArray(v)) bad('Charges must be a list')
    if (v.length > 20) bad('A bill can have at most 20 charges')
    const out = []
    for (const c of v) {
      const amount = round2(num(c?.amount || 0))
      const label = str(c?.label, 60)
      if (!amount && !label) continue
      if (Number.isNaN(amount) || amount < 0) bad('A charge amount cannot be negative')
      if (!amount) continue
      if (!label) bad('Give each charge a name, like Driver charges')
      out.push({ label, amount, sign: Number(c.sign) === -1 ? -1 : 1 })
    }
    return out
  }
  /** Gross and tare are in kg. Both empty means no weighbridge entry. */
  const weighbridgeInput = (b) => {
    const empty = (v) => v === undefined || v === null || v === ''
    if (empty(b.grossWeight) && empty(b.tareWeight)) return { gross: null, tare: null, net: null }
    const gross = num(b.grossWeight)
    const tare = num(b.tareWeight)
    if (!(gross > 0)) bad('Enter the gross weight (lorry + wood)')
    if (Number.isNaN(tare) || tare < 0 || empty(b.tareWeight)) bad('Enter the tare weight (empty lorry)')
    if (gross < tare) bad('Gross weight cannot be less than tare weight')
    if (gross === tare) bad('Net weight is 0: gross and tare weight are the same')
    return { gross, tare, net: gross - tare }
  }
  /** undefined keeps the current photo, null or '' removes it, a data URL replaces it. */
  const photoInput = (v) => {
    if (v === undefined) return undefined
    if (v === null || v === '') return null
    if (typeof v !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) bad('The slip photo must be a JPEG, PNG or WebP image')
    if (v.length > MAX_PHOTO) bad('The slip photo is too large')
    return v
  }
  const savePhoto = (tradeId, photo) => {
    if (photo === undefined) return
    q('DELETE FROM trade_photos WHERE trade_id = ?').run(tradeId)
    if (photo) q('INSERT INTO trade_photos (trade_id, data) VALUES (?, ?)').run(tradeId, photo)
  }
  /** Bank account for a bank or UPI entry; none for cash. Must be a saved account. */
  function bankFor(b) {
    if (!['bank', 'upi', 'cheque'].includes(b.mode) || b.bankAccountId === undefined || b.bankAccountId === null || b.bankAccountId === '') return null
    const id = Number(b.bankAccountId)
    if (!q('SELECT id FROM bank_accounts WHERE id = ?').get(id)) bad('That bank account no longer exists. Pick another one.')
    return id
  }
  const partyFor = (kind, name) => {
    const type = kind === 'sales' ? 'customer' : 'supplier'
    const found = q('SELECT id FROM parties WHERE type = ? AND name = ? COLLATE NOCASE').get(type, name)
    if (found) return found.id
    return Number(q('INSERT INTO parties (type, name, created_at) VALUES (?, ?, ?)').run(type, name, Date.now()).lastInsertRowid)
  }
  const addPayment = (tradeId, p) => q('INSERT INTO trade_payments (trade_id, date, amount, mode, bank_account_id, note) VALUES (?, ?, ?, ?, ?, ?)').run(tradeId, p.date, p.amount, p.mode, p.bank_account_id ?? null, p.note || '')
  const oneTrade = (id) => {
    const t = q(`${TRADE_SELECT} WHERE t.id = ?`).get(id)
    const pays = q('SELECT * FROM trade_payments WHERE trade_id = ? ORDER BY id').all(id).map(toPayment)
    return toTrade(t, pays)
  }

  app.post('/api/trades/:kind', (req, res) => {
    const kind = kindParam(req)
    const t = tradeInput(kind, req.body || {})
    const id = tx(db, () => {
      const partyId = partyFor(kind, t.partyName)
      const billNo = nextBillNo(db, kind)
      const r = q(
        `INSERT INTO trades (kind, bill_no, date, party_id, item, vehicle_no, quantity, unit, rate, charges, total, paid, balance, mode, bank_account_id, notes, gross_weight, tare_weight, slip_no, due_date, created_at, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(kind, billNo, t.date, partyId, t.item, t.vehicle_no, t.quantity, t.unit, t.rate, JSON.stringify(t.charges), t.total, t.paid, t.balance, t.mode, t.bank_account_id, t.notes, t.gross_weight, t.tare_weight, t.slip_no, t.dueDate ?? null, Date.now(), req.user.username)
      const id = Number(r.lastInsertRowid)
      savePhoto(id, t.photo)
      if (t.paid > 0) addPayment(id, { date: t.paymentDate || t.date, amount: t.paid, mode: t.mode, bank_account_id: t.bank_account_id })
      return id
    })
    res.json(oneTrade(id))
  })

  app.put('/api/trades/:kind/:id', (req, res) => {
    const kind = kindParam(req)
    const cur = q('SELECT * FROM trades WHERE id = ? AND kind = ?').get(Number(req.params.id), kind)
    if (!cur) throw new HttpError(404, 'Not found')
    // The form sends the version it opened; refuse to overwrite a payment or edit saved since then.
    const base = req.body?.baseUpdatedAt
    if (base !== undefined && base !== (cur.updated_at ?? null)) throw new HttpError(409, 'This bill was changed by someone else while you had it open. Close it and open it again to see the latest.')
    const t = tradeInput(kind, req.body || {})
    tx(db, () => {
      const partyId = partyFor(kind, t.partyName)
      q(
        `UPDATE trades SET date = ?, party_id = ?, item = ?, vehicle_no = ?, quantity = ?, unit = ?, rate = ?, charges = ?, total = ?, paid = ?, balance = ?, mode = ?, bank_account_id = ?, notes = ?, gross_weight = ?, tare_weight = ?, slip_no = ?, updated_at = ? WHERE id = ?`,
      ).run(t.date, partyId, t.item, t.vehicle_no, t.quantity, t.unit, t.rate, JSON.stringify(t.charges), t.total, t.paid, t.balance, t.mode, t.bank_account_id, t.notes, t.gross_weight, t.tare_weight, t.slip_no, Date.now(), cur.id)
      if (t.dueDate !== undefined) q('UPDATE trades SET due_date = ? WHERE id = ?').run(t.dueDate, cur.id)
      savePhoto(cur.id, t.photo)
      // Keep the payment history adding up to the paid amount.
      const before = q('SELECT id, amount FROM trade_payments WHERE trade_id = ?').all(cur.id)
      const diff = round2(t.paid - before.reduce((a, p) => a + p.amount, 0))
      // Lowering the only payment corrects that payment. A minus line beside it would put the wrong
      // amounts in the cash book when the date, mode or bank changes too.
      if (diff < -0.004 && before.length === 1) {
        if (t.paid > 0) q('UPDATE trade_payments SET amount = ? WHERE id = ?').run(t.paid, before[0].id)
        else q('DELETE FROM trade_payments WHERE id = ?').run(before[0].id)
      } else if (Math.abs(diff) > 0.004) addPayment(cur.id, { date: t.paymentDate || today(), amount: diff, mode: t.mode, bank_account_id: t.bank_account_id, note: 'Adjusted on edit' })
      // With a single payment, the form shows that payment's date, mode and bank, so it can be corrected here.
      const pays = q('SELECT * FROM trade_payments WHERE trade_id = ?').all(cur.id)
      if (pays.length === 1) q('UPDATE trade_payments SET date = ?, mode = ?, bank_account_id = ? WHERE id = ?').run(t.paymentDate || pays[0].date, t.mode, t.bank_account_id, pays[0].id)
    })
    res.json(oneTrade(cur.id))
  })

  app.post('/api/trades/:kind/:id/payments', (req, res) => {
    const kind = kindParam(req)
    const cur = q('SELECT * FROM trades WHERE id = ? AND kind = ?').get(Number(req.params.id), kind)
    if (!cur) throw new HttpError(404, 'Not found')
    const b = req.body || {}
    const amount = round2(num(b.amount))
    checkPaymentDate(b.date)
    if (!(amount > 0)) bad('Enter an amount more than 0')
    if (amount > cur.balance + 0.004) bad('Amount cannot be more than the balance')
    tx(db, () => {
      const paid = round2(cur.paid + amount)
      q('UPDATE trades SET paid = ?, balance = ?, updated_at = ? WHERE id = ?').run(paid, round2(cur.total - paid), Date.now(), cur.id)
      const mode = MODES.includes(b.mode) ? b.mode : 'cash'
      const bank = bankFor({ ...b, mode })
      // The first payment on a bill also sets the bill's own mode and bank.
      if (!q('SELECT id FROM trade_payments WHERE trade_id = ?').get(cur.id)) q('UPDATE trades SET mode = ?, bank_account_id = ? WHERE id = ?').run(mode, bank, cur.id)
      addPayment(cur.id, { date: b.date, amount, mode, bank_account_id: bank, note: str(b.note, 300) })
    })
    res.json(oneTrade(cur.id))
  })

  app.get('/api/trades/:kind/:id/photo', (req, res) => {
    const kind = kindParam(req)
    const row = q('SELECT f.data FROM trade_photos f JOIN trades t ON t.id = f.trade_id WHERE t.id = ? AND t.kind = ?').get(Number(req.params.id), kind)
    if (!row) throw new HttpError(404, 'No slip photo')
    res.json({ data: row.data })
  })

  app.delete('/api/trades/:kind/:id', ownerOnly, (req, res) => {
    const kind = kindParam(req)
    q('DELETE FROM trades WHERE id = ? AND kind = ?').run(Number(req.params.id), kind)
    res.json({ ok: true })
  })

  /* ---------- outgoing payments ---------- */
  const expenseInput = (b) => {
    if (!isDate(b.date)) bad('Date is required')
    if (!CATEGORIES.includes(b.category)) bad('Choose lorry, labour or other')
    const paidTo = str(b.paidTo, 120)
    if (!paidTo) bad('Enter who was paid')
    const amount = round2(num(b.amount))
    if (!(amount > 0)) bad('Amount must be more than 0')
    checkMax(amount)
    return { date: b.date, category: b.category, paid_to: paidTo, amount, mode: MODES.includes(b.mode) ? b.mode : 'cash', bank_account_id: bankFor(b), vehicle_no: str(b.vehicleNo, 30).toUpperCase(), notes: str(b.notes, 1000) }
  }
  app.post('/api/expenses', (req, res) => {
    const e = expenseInput(req.body || {})
    const r = q('INSERT INTO expenses (date, category, paid_to, amount, mode, bank_account_id, vehicle_no, notes, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(e.date, e.category, e.paid_to, e.amount, e.mode, e.bank_account_id, e.vehicle_no, e.notes, Date.now(), req.user.username)
    res.json(toExpense(q('SELECT * FROM expenses WHERE id = ?').get(r.lastInsertRowid)))
  })
  app.put('/api/expenses/:id', (req, res) => {
    const id = Number(req.params.id)
    if (!q('SELECT id FROM expenses WHERE id = ?').get(id)) throw new HttpError(404, 'Not found')
    const e = expenseInput(req.body || {})
    q('UPDATE expenses SET date = ?, category = ?, paid_to = ?, amount = ?, mode = ?, bank_account_id = ?, vehicle_no = ?, notes = ? WHERE id = ?').run(e.date, e.category, e.paid_to, e.amount, e.mode, e.bank_account_id, e.vehicle_no, e.notes, id)
    res.json(toExpense(q('SELECT * FROM expenses WHERE id = ?').get(id)))
  })
  app.delete('/api/expenses/:id', ownerOnly, (req, res) => {
    q('DELETE FROM expenses WHERE id = ?').run(Number(req.params.id))
    res.json({ ok: true })
  })

  /* ---------- personal transactions (owner) ---------- */
  const personalInput = (b) => {
    if (!isDate(b.date)) bad('Date is required')
    if (!PERSONAL_TYPES.includes(b.type)) bad('Choose deposit, credit or money received')
    const amount = round2(num(b.amount))
    if (!(amount > 0)) bad('Amount must be more than 0')
    checkMax(amount)
    const person = str(b.person, 120)
    if (!person) bad('Enter the person name')
    return { date: b.date, type: b.type, person, place: str(b.place, 120), amount, mode: MODES.includes(b.mode) ? b.mode : 'cash', bank_account_id: bankFor(b), notes: str(b.notes, 1000) }
  }
  app.post('/api/personal', ownerOnly, (req, res) => {
    const p = personalInput(req.body || {})
    const r = q('INSERT INTO personal (date, type, person, place, amount, mode, bank_account_id, notes, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(p.date, p.type, p.person, p.place, p.amount, p.mode, p.bank_account_id, p.notes, Date.now(), req.user.username)
    res.json(toPersonal(q('SELECT * FROM personal WHERE id = ?').get(r.lastInsertRowid)))
  })
  app.put('/api/personal/:id', ownerOnly, (req, res) => {
    const id = Number(req.params.id)
    if (!q('SELECT id FROM personal WHERE id = ?').get(id)) throw new HttpError(404, 'Not found')
    const p = personalInput(req.body || {})
    q('UPDATE personal SET date = ?, type = ?, person = ?, place = ?, amount = ?, mode = ?, bank_account_id = ?, notes = ? WHERE id = ?').run(p.date, p.type, p.person, p.place, p.amount, p.mode, p.bank_account_id, p.notes, id)
    res.json(toPersonal(q('SELECT * FROM personal WHERE id = ?').get(id)))
  })
  app.delete('/api/personal/:id', ownerOnly, (req, res) => {
    q('DELETE FROM personal WHERE id = ?').run(Number(req.params.id))
    res.json({ ok: true })
  })

  /* ---------- capital (owner) ---------- */
  const capitalInput = (b, id = 0) => {
    if (!isDate(b.date)) bad('Date is required')
    if (!CAPITAL_TYPES.includes(b.type)) bad('Choose opening capital, add capital or withdraw capital')
    const amount = round2(num(b.amount))
    if (!(amount > 0)) bad('Amount must be more than 0')
    checkMax(amount)
    const mode = MODES.includes(b.mode) ? b.mode : 'cash'
    const bank = mode === 'cash' ? null : bankFor(b)
    // One opening capital for cash and one for each bank account, so each shows its own starting amount.
    if (b.type === 'opening' && q("SELECT id FROM capital WHERE type = 'opening' AND id != ? AND (CASE WHEN mode = 'cash' THEN 0 ELSE IFNULL(bank_account_id, -1) END) = ?").get(id, mode === 'cash' ? 0 : (bank ?? -1)))
      bad(mode === 'cash' ? 'Opening capital in cash is already entered. Edit it, or use Add capital.' : 'Opening capital for this account is already entered. Edit it, or use Add capital.')
    return { date: b.date, type: b.type, person: str(b.person, 120), amount, mode, bank_account_id: bank, notes: str(b.notes, 1000) }
  }
  app.post('/api/capital', ownerOnly, (req, res) => {
    const c = capitalInput(req.body || {})
    const r = q('INSERT INTO capital (date, type, person, amount, mode, bank_account_id, notes, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(c.date, c.type, c.person, c.amount, c.mode, c.bank_account_id, c.notes, Date.now(), req.user.username)
    res.json(toCapital(q('SELECT * FROM capital WHERE id = ?').get(r.lastInsertRowid)))
  })
  app.put('/api/capital/:id', ownerOnly, (req, res) => {
    const id = Number(req.params.id)
    if (!q('SELECT id FROM capital WHERE id = ?').get(id)) throw new HttpError(404, 'Not found')
    const c = capitalInput(req.body || {}, id)
    q('UPDATE capital SET date = ?, type = ?, person = ?, amount = ?, mode = ?, bank_account_id = ?, notes = ? WHERE id = ?').run(c.date, c.type, c.person, c.amount, c.mode, c.bank_account_id, c.notes, id)
    res.json(toCapital(q('SELECT * FROM capital WHERE id = ?').get(id)))
  })
  app.delete('/api/capital/:id', ownerOnly, (req, res) => {
    q('DELETE FROM capital WHERE id = ?').run(Number(req.params.id))
    res.json({ ok: true })
  })

  /* ---------- bank accounts ---------- */
  const bankInput = (b) => {
    const bankName = str(b.bankName, 80)
    if (!bankName) bad('Bank name is required')
    const ifsc = str(b.ifsc, 30).toUpperCase().replace(/\s/g, '')
    if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) bad('IFSC should look like SBIN0001234 (11 letters and numbers)')
    const logo = b.logo ? String(b.logo) : ''
    if (logo && (!/^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(logo) || logo.length > 400000)) bad('The logo must be a small PNG, JPEG, WebP or SVG image')
    return {
      bank: /^[a-z0-9]{1,20}$/.test(b.bank || '') ? b.bank : 'other',
      bank_name: bankName,
      holder: str(b.holder, 120),
      account_no: str(b.accountNo, 30).replace(/\s/g, ''),
      ifsc,
      branch: str(b.branch, 120),
      upi_id: str(b.upiId, 80),
      logo,
      active: b.active === false ? 0 : 1,
    }
  }
  app.post('/api/bank-accounts', ownerOnly, (req, res) => {
    const a = bankInput(req.body || {})
    const r = q('INSERT INTO bank_accounts (bank, bank_name, holder, account_no, ifsc, branch, upi_id, logo, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(a.bank, a.bank_name, a.holder, a.account_no, a.ifsc, a.branch, a.upi_id, a.logo, a.active, Date.now())
    res.json(toBankAccount(q('SELECT * FROM bank_accounts WHERE id = ?').get(r.lastInsertRowid)))
  })
  app.put('/api/bank-accounts/:id', ownerOnly, (req, res) => {
    const id = Number(req.params.id)
    if (!q('SELECT id FROM bank_accounts WHERE id = ?').get(id)) throw new HttpError(404, 'Not found')
    const a = bankInput(req.body || {})
    q('UPDATE bank_accounts SET bank = ?, bank_name = ?, holder = ?, account_no = ?, ifsc = ?, branch = ?, upi_id = ?, logo = ?, active = ? WHERE id = ?').run(a.bank, a.bank_name, a.holder, a.account_no, a.ifsc, a.branch, a.upi_id, a.logo, a.active, id)
    res.json(toBankAccount(q('SELECT * FROM bank_accounts WHERE id = ?').get(id)))
  })
  app.delete('/api/bank-accounts/:id', ownerOnly, (req, res) => {
    const id = Number(req.params.id)
    const used = ['trades', 'trade_payments', 'expenses', 'capital', 'personal'].reduce((n, t) => n + q(`SELECT COUNT(*) n FROM ${t} WHERE bank_account_id = ?`).get(id).n, 0)
    if (used) bad(`This account is used in ${used} entries. Untick "In use" instead of deleting it.`)
    q('DELETE FROM bank_accounts WHERE id = ?').run(id)
    res.json({ ok: true })
  })

  /* ---------- users (owner) ---------- */
  function checkNewUser({ fullName, username, password }) {
    const u = { fullName: str(fullName, 120), username: str(username, 40).toLowerCase(), password: String(password || '') }
    if (!u.fullName) bad('Full name is required')
    if (!USERNAME.test(u.username)) bad('Username: at least 3 letters or numbers, no spaces')
    if (!PIN.test(u.password)) bad(PIN_MSG)
    if (q('SELECT id FROM users WHERE username = ?').get(u.username)) bad('That username is already taken')
    return u
  }
  function insertUser(u) {
    const { salt, hash } = hashPassword(u.password)
    return q('INSERT INTO users (username, full_name, role, salt, hash, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)').run(u.username, u.fullName, u.role, salt, hash, Date.now())
  }
  const activeOwners = () => q("SELECT COUNT(*) n FROM users WHERE role = 'owner' AND active = 1").get().n

  app.get('/api/users', ownerOnly, (_req, res) => res.json(q('SELECT * FROM users ORDER BY id').all().map(toUser)))
  app.post('/api/users', ownerOnly, (req, res) => {
    const role = req.body?.role === 'owner' ? 'owner' : 'staff'
    const u = checkNewUser(req.body || {})
    const r = insertUser({ ...u, role })
    res.json(toUser(q('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid)))
  })
  app.put('/api/users/:id', ownerOnly, (req, res) => {
    const u = q('SELECT * FROM users WHERE id = ?').get(Number(req.params.id))
    if (!u) throw new HttpError(404, 'Not found')
    const b = req.body || {}
    // Checked first, so a wrong PIN changes nothing.
    if (b.password !== undefined && !PIN.test(String(b.password))) bad(PIN_MSG)
    if (typeof b.active === 'boolean' && b.active !== !!u.active) {
      if (u.id === req.user.id) bad('You cannot disable your own account')
      if (!b.active && u.role === 'owner' && activeOwners() <= 1) bad('At least one active owner is required')
      q('UPDATE users SET active = ? WHERE id = ?').run(b.active ? 1 : 0, u.id)
      if (!b.active) q('DELETE FROM sessions WHERE user_id = ?').run(u.id)
    }
    if (b.password !== undefined) {
      const { salt, hash } = hashPassword(String(b.password))
      q('UPDATE users SET salt = ?, hash = ? WHERE id = ?').run(salt, hash, u.id)
      // Sign that user out everywhere (but not the owner doing this, if it is their own).
      q('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(u.id, req.token)
    }
    res.json(toUser(q('SELECT * FROM users WHERE id = ?').get(u.id)))
  })
  app.delete('/api/users/:id', ownerOnly, (req, res) => {
    const u = q('SELECT * FROM users WHERE id = ?').get(Number(req.params.id))
    if (!u) return res.json({ ok: true })
    if (u.id === req.user.id) bad('You cannot delete your own account')
    if (u.role === 'owner' && u.active && activeOwners() <= 1) bad('At least one active owner is required')
    q('DELETE FROM users WHERE id = ?').run(u.id)
    res.json({ ok: true })
  })

  app.get('/api/server-info', (req, res) => {
    const port = req.socket.localPort
    const urls = Object.values(os.networkInterfaces())
      .flat()
      .filter((i) => i && i.family === 'IPv4' && !i.internal)
      .map((i) => `http://${i.address}:${port}`)
    res.json({ urls, dbFile: req.user.role === 'owner' ? dbFile : '' })
  })

  /* ---------- backup, restore, sample data (owner) ---------- */
  app.get('/api/meta', ownerOnly, (_req, res) => {
    const n = (sql) => q(sql).get().n
    res.json({
      lastBackup: getSetting(db, 'lastBackup', 0),
      counts: {
        sales: n("SELECT COUNT(*) n FROM trades WHERE kind = 'sales'"),
        purchases: n("SELECT COUNT(*) n FROM trades WHERE kind = 'purchases'"),
        expenses: n('SELECT COUNT(*) n FROM expenses'),
        capital: n('SELECT COUNT(*) n FROM capital'),
        personal: n('SELECT COUNT(*) n FROM personal'),
        bankAccounts: n('SELECT COUNT(*) n FROM bank_accounts'),
        parties: n('SELECT COUNT(*) n FROM parties'),
      },
    })
  })

  app.get('/api/backup', ownerOnly, (req, res) => {
    setSetting(db, 'lastBackup', Date.now())
    // Excel by default (opens in Excel and restores); ?format=json gives the older JSON file.
    if (req.query.format === 'json') {
      res.setHeader('Content-Disposition', `attachment; filename="wood-dealer-backup-${today()}.json"`)
      return res.json(buildBackup(db))
    }
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    res.setHeader('Content-Disposition', `attachment; filename="wood-dealer-backup-${today()}.xlsx"`)
    res.send(buildBackupXlsx(db))
  })

  /* ---------- automatic backup (owner) ---------- */
  app.get('/api/auto-backup', ownerOnly, (_req, res) => res.json(autoStatus(db, dbFile)))
  app.put('/api/auto-backup', ownerOnly, (req, res) => {
    const b = req.body || {}
    if (!(b.every in SCHEDULES)) bad('Choose how often to back up')
    const keep = Number(b.keep)
    if (!Number.isInteger(keep) || keep < 1 || keep > 365) bad('Keep between 1 and 365 copies')
    // Empty means the default folder. It is saved as empty, so it follows the app when the data is moved.
    const typed = str(b.folder, 400)
    const folder = typed === defaultFolder(dbFile) ? '' : typed
    try {
      if (b.every !== 'off') checkFolder(folder || defaultFolder(dbFile))
    } catch (e) {
      bad(e.message)
    }
    setSetting(db, 'autoBackup', { every: b.every, folder, keep })
    res.json(autoStatus(db, dbFile))
  })
  app.post('/api/auto-backup/run', ownerOnly, (_req, res) => {
    try {
      runBackup(db, dbFile, 'manual')
    } catch (e) {
      bad(e.message)
    }
    res.json(autoStatus(db, dbFile))
  })

  /** Kept in the "safety" folder next to the database, so a mistake can be undone. */
  const safetyCopy = () => {
    try {
      copyBeforeChange(db, dbFile)
    } catch (e) {
      console.error(e)
      bad('Could not save a safety copy first, so nothing was changed. Check that the disk is not full.')
    }
  }
  app.post('/api/restore', ownerOnly, express.json({ limit: RESTORE_LIMIT }), (req, res) => {
    // An Excel backup arrives as its sheets (read in the browser); a JSON backup as it is.
    const data = req.body?.format === 'sheets' ? backupFromSheets(req.body.sheets) : req.body || {}
    if (data.app !== APP || data.format !== 'sqlite' || !Array.isArray(data.users) || !data.users.length) bad('This file is not a Wood Dealer backup')
    if (!TABLES.every((t) => !data[t] || (Array.isArray(data[t]) && data[t].every((r) => r && typeof r === 'object')))) bad('This backup file is damaged. Nothing was changed.')
    if (!data.users.some((u) => u.role === 'owner' && Number(u.active) === 1)) bad('This backup has no active owner, so nobody could sign in. Nothing was changed.')
    safetyCopy()
    // This computer's automatic backup setup stays as it is; it is not taken from the file.
    const keepLocal = ['autoBackup', 'autoBackupLast'].map((k) => [k, getSetting(db, k, null)])
    tx(db, () => {
      for (const t of [...TABLES].reverse()) q(`DELETE FROM ${t}`).run()
      q('DELETE FROM sessions').run()
      for (const t of TABLES) {
        for (const row of data[t] || []) {
          const cols = Object.keys(row)
          if (!cols.every((c) => /^[a-z_]+$/.test(c))) bad('This backup file is damaged. Nothing was changed.')
          try {
            q(`INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...cols.map((c) => row[c]))
          } catch (e) {
            console.error(e)
            bad('This backup file is damaged. Nothing was changed.')
          }
        }
      }
      q("DELETE FROM settings WHERE key IN ('autoBackup', 'autoBackupLast')").run()
      for (const [k, v] of keepLocal) if (v) setSetting(db, k, v)
    })
    res.json({ ok: true, exportedAt: data.exportedAt })
  })

  app.post('/api/wipe', ownerOnly, (_req, res) => {
    safetyCopy()
    tx(db, () => {
      q('DELETE FROM trade_payments').run()
      q('DELETE FROM trade_photos').run()
      q('DELETE FROM trades').run()
      q('DELETE FROM capital').run()
      q('DELETE FROM personal').run()
      q('DELETE FROM bank_accounts').run()
      q('DELETE FROM expenses').run()
      q('DELETE FROM parties').run()
      q("DELETE FROM settings WHERE key LIKE 'counter:%'").run()
    })
    res.json({ ok: true })
  })

  app.post('/api/sample', ownerOnly, (req, res) => {
    if (['parties', 'expenses', 'capital', 'personal', 'bank_accounts'].some((t) => q(`SELECT COUNT(*) n FROM ${t}`).get().n)) bad('Sample data can only be loaded when there are no entries')
    tx(db, () => loadSampleData(db, req.user.username))
    res.json({ ok: true })
  })

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }))

  // Errors become JSON with a friendly message.
  app.use((err, _req, res, _next) => {
    if ((err.errcode & 0xff) === 13) {
      console.error(err)
      return res.status(507).json({ error: 'The disk is full, so this was not saved. Free some space on the main computer and try again.' })
    }
    const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500)
    if (status >= 500) console.error(err)
    res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server' : status === 413 ? 'This file is too large' : err.message })
  })

  return app
}

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
