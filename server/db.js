// SQLite database (Node's built-in node:sqlite, no native install needed).
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true })
  const db = new DatabaseSync(file)
  try {
    prepare(db)
  } catch (e) {
    db.close() // or Windows keeps the file locked
    throw e
  }
  return db
}

function prepare(db) {
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('owner','staff')),
      salt TEXT NOT NULL,
      hash TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      remember INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS parties (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL CHECK (type IN ('supplier','customer')),
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      opening_balance REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      UNIQUE (type, name COLLATE NOCASE)
    );

    -- purchases and sales share one shape; kind says which
    CREATE TABLE IF NOT EXISTS trades (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL CHECK (kind IN ('purchases','sales')),
      bill_no TEXT NOT NULL,
      date TEXT NOT NULL,
      party_id INTEGER NOT NULL REFERENCES parties(id),
      item TEXT NOT NULL DEFAULT '',
      vehicle_no TEXT NOT NULL DEFAULT '',
      quantity REAL NOT NULL,
      unit TEXT NOT NULL CHECK (unit IN ('ton','kg')),
      rate REAL NOT NULL,
      total REAL NOT NULL,
      paid REAL NOT NULL DEFAULT 0,
      balance REAL NOT NULL,
      mode TEXT NOT NULL DEFAULT 'cash',
      notes TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      created_by TEXT NOT NULL DEFAULT '',
      updated_at INTEGER,
      UNIQUE (kind, bill_no)
    );
    CREATE INDEX IF NOT EXISTS trades_kind_date ON trades(kind, date);
    CREATE INDEX IF NOT EXISTS trades_party ON trades(party_id);

    CREATE TABLE IF NOT EXISTS trade_payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      trade_id INTEGER NOT NULL REFERENCES trades(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      amount REAL NOT NULL,
      mode TEXT NOT NULL DEFAULT 'cash',
      note TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS trade_payments_trade ON trade_payments(trade_id);

    CREATE TABLE IF NOT EXISTS expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('lorry','labour','other')),
      paid_to TEXT NOT NULL,
      amount REAL NOT NULL,
      mode TEXT NOT NULL DEFAULT 'cash',
      vehicle_no TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      created_by TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS expenses_date ON expenses(date);

    -- owner's money put into or taken out of the business; 'opening' is the starting capital
    CREATE TABLE IF NOT EXISTS capital (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('opening','add','withdraw')),
      amount REAL NOT NULL,
      mode TEXT NOT NULL DEFAULT 'cash',
      notes TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      created_by TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS capital_date ON capital(date);

    -- the owner's personal transactions, kept apart from the business:
    -- credits (money coming in) add to the capital balance, deposits (money going out) reduce it
    CREATE TABLE IF NOT EXISTS personal (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('deposit','credit','received')),
      person TEXT NOT NULL DEFAULT '',
      amount REAL NOT NULL,
      mode TEXT NOT NULL DEFAULT 'cash',
      bank_account_id INTEGER,
      notes TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      created_by TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS personal_date ON personal(date);

    -- the dealer's own bank accounts; bank, UPI and capital entries can name one
    CREATE TABLE IF NOT EXISTS bank_accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      bank TEXT NOT NULL DEFAULT 'other',
      bank_name TEXT NOT NULL,
      holder TEXT NOT NULL DEFAULT '',
      account_no TEXT NOT NULL DEFAULT '',
      ifsc TEXT NOT NULL DEFAULT '',
      branch TEXT NOT NULL DEFAULT '',
      upi_id TEXT NOT NULL DEFAULT '',
      logo TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL
    );

    -- weighbridge slip photos, kept apart so the main data stays small
    CREATE TABLE IF NOT EXISTS trade_photos (
      trade_id INTEGER PRIMARY KEY REFERENCES trades(id) ON DELETE CASCADE,
      data TEXT NOT NULL
    );
  `)
  // Columns added after the first release: add them to older databases.
  addColumns(db, 'trades', {
    gross_weight: 'REAL',
    tare_weight: 'REAL',
    slip_no: "TEXT NOT NULL DEFAULT ''",
    bank_account_id: 'INTEGER',
  })
  for (const t of ['trade_payments', 'expenses', 'capital']) addColumns(db, t, { bank_account_id: 'INTEGER' })
  // Who the money went to or came from, and for a deposit where it was put.
  addColumns(db, 'capital', { person: "TEXT NOT NULL DEFAULT ''" })
  addColumns(db, 'personal', { place: "TEXT NOT NULL DEFAULT ''" })
  // When an unpaid balance is promised (yyyy-mm-dd).
  addColumns(db, 'trades', { due_date: 'TEXT' })
  // Extra lines on a bill, such as driver charges: JSON list of { label, amount, sign }.
  addColumns(db, 'trades', { charges: "TEXT NOT NULL DEFAULT '[]'" })
  return db
}

function addColumns(db, table, cols) {
  const have = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name))
  for (const [name, type] of Object.entries(cols)) {
    if (!have.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`)
  }
}

/** Runs fn inside a transaction; rolls back on error. */
export function tx(db, fn) {
  db.exec('BEGIN')
  try {
    const r = fn()
    db.exec('COMMIT')
    return r
  } catch (e) {
    try {
      db.exec('ROLLBACK')
    } catch {
      // SQLite already undid it, for example when the disk is full.
    }
    throw e
  }
}

export function getSetting(db, key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key)
  try {
    return row ? (JSON.parse(row.value) ?? fallback) : fallback
  } catch {
    return fallback // a damaged setting must not stop the app
  }
}

export function setSetting(db, key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value))
}

export function nextBillNo(db, kind) {
  const key = `counter:${kind}`
  const n = (getSetting(db, key, 0) || 0) + 1
  setSetting(db, key, n)
  return `${kind === 'sales' ? 'S' : 'P'}-${String(n).padStart(4, '0')}`
}

/* Row mappers: database columns (snake_case) to the API's shape (camelCase). */
export const toUser = (u) => u && { id: u.id, username: u.username, fullName: u.full_name, role: u.role, active: !!u.active, createdAt: u.created_at }
export const toParty = (p) => ({ id: p.id, type: p.type, name: p.name, phone: p.phone, address: p.address, openingBalance: p.opening_balance, notes: p.notes, createdAt: p.created_at })
export const toExpense = (e) => ({ id: e.id, date: e.date, category: e.category, paidTo: e.paid_to, amount: e.amount, mode: e.mode, bankAccountId: e.bank_account_id ?? undefined, vehicleNo: e.vehicle_no, notes: e.notes, createdAt: e.created_at, createdBy: e.created_by })
export const toCapital = (c) => ({ id: c.id, date: c.date, type: c.type, person: c.person || '', amount: c.amount, mode: c.mode, bankAccountId: c.bank_account_id ?? undefined, notes: c.notes, createdAt: c.created_at, createdBy: c.created_by })
export const toPersonal = (p) => ({ id: p.id, date: p.date, type: p.type, person: p.person, place: p.place || '', amount: p.amount, mode: p.mode, bankAccountId: p.bank_account_id ?? undefined, notes: p.notes, createdAt: p.created_at, createdBy: p.created_by })
export const toBankAccount = (a) => ({ id: a.id, bank: a.bank, bankName: a.bank_name, holder: a.holder, accountNo: a.account_no, ifsc: a.ifsc, branch: a.branch, upiId: a.upi_id, logo: a.logo || undefined, active: !!a.active, createdAt: a.created_at })
const parseCharges = (v) => {
  try {
    const a = JSON.parse(v || '[]')
    return Array.isArray(a) ? a : []
  } catch {
    return []
  }
}

export const toTrade = (t, payments = []) => ({
  id: t.id,
  billNo: t.bill_no,
  date: t.date,
  dueDate: t.due_date ?? undefined,
  partyId: t.party_id,
  partyName: t.party_name,
  item: t.item,
  vehicleNo: t.vehicle_no,
  quantity: t.quantity,
  unit: t.unit,
  rate: t.rate,
  charges: parseCharges(t.charges),
  total: t.total,
  paid: t.paid,
  balance: t.balance,
  mode: t.mode,
  bankAccountId: t.bank_account_id ?? undefined,
  notes: t.notes,
  grossWeight: t.gross_weight ?? undefined,
  tareWeight: t.tare_weight ?? undefined,
  slipNo: t.slip_no || undefined,
  hasPhoto: !!t.has_photo,
  payments,
  createdAt: t.created_at,
  createdBy: t.created_by,
  updatedAt: t.updated_at ?? undefined,
})
