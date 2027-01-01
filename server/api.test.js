import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from './db.js'
import { createApp } from './app.js'

let server, base_url, owner

/** Reads an .xlsx the way the browser does before a restore: { sheetName: rows of plain values }. */
async function readSheets(buf) {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buf)
  const out = {}
  wb.eachSheet((ws) => {
    const rows = []
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const vals = []
      row.eachCell({ includeEmpty: true }, (cell, c) => {
        const v = cell.value
        vals[c - 1] = v && typeof v === 'object' ? (v.richText ? v.richText.map((x) => x.text).join('') : (v.result ?? v.text ?? String(v))) : v
      })
      rows[n - 1] = vals
    })
    out[ws.name] = rows
  })
  return out
}
const call = async (path, { token, method, body } = {}) => {
  const res = await fetch(base_url + path, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: res.status, data: await res.json() }
}

before(async () => {
  const app = createApp(openDb(':memory:'))
  server = app.listen(0)
  await new Promise((r) => server.once('listening', r))
  base_url = `http://127.0.0.1:${server.address().port}/api`
})
after(() => {
  server.closeAllConnections()
  server.close()
})

test('first run setup creates the owner and signs in', async () => {
  assert.equal((await call('/status')).data.needsSetup, true)
  const r = await call('/setup', { body: { business: 'Ravi Timber', fullName: 'Ravi', username: 'Ravi', password: '1234' } })
  assert.equal(r.status, 200)
  assert.equal(r.data.user.role, 'owner')
  owner = r.data.token
  assert.equal((await call('/setup', { body: { business: 'X', fullName: 'X', username: 'xx1', password: '1234' } })).status, 409)
})

test('login checks the password and protects the API', async () => {
  assert.equal((await call('/login', { body: { username: 'ravi', password: 'wrong' } })).status, 401)
  assert.equal((await call('/login', { body: { username: 'ravi', password: '1234' } })).status, 200)
  assert.equal((await call('/data')).status, 401)
})

test('sale computes total and balance on the server and creates the customer', async () => {
  const r = await call('/trades/sales', { token: owner, body: { date: '2026-12-01', partyName: 'Kumar Mills', quantity: 2.5, unit: 'ton', rate: 3000, paid: 5000, total: 1 } })
  assert.equal(r.status, 200)
  assert.equal(r.data.billNo, 'S-0001')
  assert.equal(r.data.total, 7500)
  assert.equal(r.data.balance, 2500)
  const pay = await call(`/trades/sales/${r.data.id}/payments`, { token: owner, body: { date: '2026-12-02', amount: 2500, mode: 'upi' } })
  assert.equal(pay.data.balance, 0)
  assert.equal(pay.data.payments.length, 2)
  assert.equal((await call(`/trades/sales/${r.data.id}/payments`, { token: owner, body: { date: '2026-12-02', amount: 1 } })).status, 400)
  const all = (await call('/data', { token: owner })).data
  assert.equal(all.parties[0].name, 'Kumar Mills')
  assert.equal(all.sales[0].partyName, 'Kumar Mills')
})

test('paid more than total is refused', async () => {
  const r = await call('/trades/purchases', { token: owner, body: { date: '2026-12-01', partyName: 'Salem Depot', quantity: 1, unit: 'ton', rate: 100, paid: 200 } })
  assert.equal(r.status, 400)
})

test('staff can add entries but cannot delete, manage users or back up', async () => {
  assert.equal((await call('/users', { token: owner, body: { fullName: 'Staff', username: 'staff1', password: '5678', role: 'staff' } })).status, 200)
  const staff = (await call('/login', { body: { username: 'staff1', password: '5678' } })).data.token
  const e = await call('/expenses', { token: staff, body: { date: '2026-12-01', category: 'lorry', paidTo: 'Mani', amount: 3000 } })
  assert.equal(e.status, 200)
  assert.equal((await call(`/expenses/${e.data.id}`, { token: staff, method: 'DELETE' })).status, 403)
  assert.equal((await call('/users', { token: staff })).status, 403)
  assert.equal((await call('/backup', { token: staff })).status, 403)
  assert.equal((await call(`/expenses/${e.data.id}`, { token: owner, method: 'DELETE' })).status, 200)
})

test('backup and restore round trip', async () => {
  const backup = (await call('/backup?format=json', { token: owner })).data
  assert.equal(backup.format, 'sqlite')
  await call('/wipe', { token: owner, body: {} })
  assert.equal((await call('/data', { token: owner })).data.sales.length, 0)
  assert.equal((await call('/restore', { token: owner, body: backup })).status, 200)
  const t = (await call('/login', { body: { username: 'ravi', password: '1234' } })).data.token
  const all = (await call('/data', { token: t })).data
  assert.equal(all.sales.length, 1)
  assert.equal(all.sales[0].payments.length, 2)
})

test('sample data loads into an empty database', async () => {
  const t = (await call('/login', { body: { username: 'ravi', password: '1234' } })).data.token
  await call('/wipe', { token: t, body: {} })
  assert.equal((await call('/sample', { token: t, body: {} })).status, 200)
  const all = (await call('/data', { token: t })).data
  assert.ok(all.sales.length > 20 && all.purchases.length > 20 && all.expenses.length > 20)
})

test('weighbridge: net weight fills quantity and total = net x rate', async () => {
  const t = (await call('/login', { body: { username: 'ravi', password: '1234' } })).data.token
  // 15,000 kg - 6,000 kg = 9,000 kg = 9 ton; at Rs 5,000 per ton = Rs 45,000
  const r = await call('/trades/purchases', { token: t, body: { date: '2026-12-03', partyName: 'Weigh Test', quantity: 1, unit: 'ton', rate: 5000, grossWeight: 15000, tareWeight: 6000, slipNo: 'WB-77', vehicleNo: 'tn 01 ab 1234' } })
  assert.equal(r.status, 200)
  assert.equal(r.data.quantity, 9)
  assert.equal(r.data.total, 45000)
  assert.equal(r.data.grossWeight, 15000)
  assert.equal(r.data.tareWeight, 6000)
  assert.equal(r.data.slipNo, 'WB-77')
  assert.equal(r.data.vehicleNo, 'TN 01 AB 1234')
  assert.equal(r.data.hasPhoto, false)
  // Same load in kg
  const kg = await call('/trades/sales', { token: t, body: { date: '2026-12-03', partyName: 'Kg Buyer', unit: 'kg', rate: 6, grossWeight: 15000, tareWeight: 6000 } })
  assert.equal(kg.data.quantity, 9000)
  assert.equal(kg.data.total, 54000)
  // Gross less than tare is refused
  const bad = await call('/trades/purchases', { token: t, body: { date: '2026-12-03', partyName: 'Weigh Test', unit: 'ton', rate: 5000, grossWeight: 6000, tareWeight: 15000 } })
  assert.equal(bad.status, 400)
  assert.match(bad.data.error, /less than tare/)
  // Photo: add, read back, remove
  const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
  const withPhoto = await call(`/trades/purchases/${r.data.id}`, { token: t, method: 'PUT', body: { ...r.data, slipPhoto: photo } })
  assert.equal(withPhoto.status, 200)
  assert.equal(withPhoto.data.hasPhoto, true)
  assert.equal((await call(`/trades/purchases/${r.data.id}/photo`, { token: t })).data.data, photo)
  const kept = await call(`/trades/purchases/${r.data.id}`, { token: t, method: 'PUT', body: { ...r.data, notes: 'edited' } })
  assert.equal(kept.data.hasPhoto, true)
  const removed = await call(`/trades/purchases/${r.data.id}`, { token: t, method: 'PUT', body: { ...r.data, slipPhoto: null } })
  assert.equal(removed.data.hasPhoto, false)
  assert.equal((await call('/trades/purchases/1/photo', { token: t, body: undefined })).status, 404)
  assert.equal((await call(`/trades/purchases/${r.data.id}`, { token: t, method: 'PUT', body: { ...r.data, slipPhoto: 'javascript:alert(1)' } })).status, 400)
})

test('capital: owner only, one opening entry per account, hidden from staff', async () => {
  const t = (await call('/login', { body: { username: 'ravi', password: '1234' } })).data.token
  await call('/wipe', { token: t, body: {} })
  const open = await call('/capital', { token: t, body: { date: '2026-12-01', type: 'opening', amount: 1000000, mode: 'bank' } })
  assert.equal(open.status, 200)
  assert.equal((await call('/capital', { token: t, body: { date: '2026-12-02', type: 'opening', amount: 5, mode: 'bank' } })).status, 400)
  assert.equal((await call('/capital', { token: t, body: { date: '2026-12-02', type: 'withdraw', amount: 20000 } })).status, 200)
  assert.equal((await call(`/capital/${open.data.id}`, { token: t, method: 'PUT', body: { ...open.data, amount: 900000 } })).data.amount, 900000)
  assert.equal((await call('/data', { token: t })).data.capital.length, 2)
  const staff = (await call('/login', { body: { username: 'staff1', password: '5678' } })).data.token
  assert.equal((await call('/data', { token: staff })).data.capital.length, 0)
  assert.equal((await call('/capital', { token: staff, body: { date: '2026-12-02', type: 'add', amount: 1 } })).status, 403)
  const backup = (await call('/backup?format=json', { token: t })).data
  assert.equal(backup.capital.length, 2)
  await call('/wipe', { token: t, body: {} })
  assert.equal((await call('/data', { token: t })).data.capital.length, 0)
  assert.equal((await call('/restore', { token: t, body: backup })).status, 200)
  const t2 = (await call('/login', { body: { username: 'ravi', password: '1234' } })).data.token
  assert.equal((await call('/data', { token: t2 })).data.capital.length, 2)
})

test('personal transactions: owner only, kept in backups', async () => {
  const t = (await call('/login', { body: { username: 'ravi', password: '1234' } })).data.token
  await call('/wipe', { token: t, body: {} })
  const dep = await call('/personal', { token: t, body: { date: '2026-12-03', type: 'deposit', person: 'Ravi', place: 'Indian Bank FD', amount: 200000, mode: 'bank' } })
  assert.equal(dep.status, 200)
  assert.equal(dep.data.person, 'Ravi')
  assert.equal(dep.data.place, 'Indian Bank FD')
  // The person name is required.
  assert.equal((await call('/personal', { token: t, body: { date: '2026-12-04', type: 'credit', person: '  ', amount: 500 } })).status, 400)
  const cap = await call('/capital', { token: t, body: { date: '2026-12-01', type: 'opening', person: 'Ravi', amount: 1000 } })
  assert.equal(cap.data.person, 'Ravi')
  assert.equal((await call('/personal', { token: t, body: { date: '2026-12-04', type: 'credit', person: 'Murugan', amount: 5000 } })).status, 200)
  assert.equal((await call('/personal', { token: t, body: { date: '2026-12-04', type: 'gift', amount: 5 } })).status, 400)
  assert.equal((await call('/personal', { token: t, body: { date: '2026-12-04', type: 'credit', amount: 0 } })).status, 400)
  assert.equal((await call(`/personal/${dep.data.id}`, { token: t, method: 'PUT', body: { ...dep.data, amount: 150000 } })).data.amount, 150000)
  assert.equal((await call('/data', { token: t })).data.personal.length, 2)
  const staff = (await call('/login', { body: { username: 'staff1', password: '5678' } })).data.token
  assert.equal((await call('/data', { token: staff })).data.personal.length, 0)
  assert.equal((await call('/personal', { token: staff, body: { date: '2026-12-02', type: 'received', amount: 1 } })).status, 403)
  const sheets = await readSheets(Buffer.from(await (await fetch(base_url + '/backup', { headers: { Authorization: `Bearer ${t}` } })).arrayBuffer()))
  assert.ok(sheets['Personal transactions'])
  await call('/wipe', { token: t, body: {} })
  assert.equal((await call('/data', { token: t })).data.personal.length, 0)
  assert.equal((await call('/restore', { token: t, body: { format: 'sheets', sheets } })).status, 200)
  const t2 = (await call('/login', { body: { username: 'ravi', password: '1234' } })).data.token
  const back = (await call('/data', { token: t2 })).data.personal
  assert.equal(back.length, 2)
  assert.equal(back.find((p) => p.type === 'deposit').amount, 150000)
  assert.equal((await call(`/personal/${back[0].id}`, { token: t2, method: 'DELETE' })).status, 200)
  assert.equal((await call('/data', { token: t2 })).data.personal.length, 1)
})

test('older databases get the new weighbridge columns', async () => {
  const { DatabaseSync } = await import('node:sqlite')
  const fs = await import('node:fs')
  const os = await import('node:os')
  const path = await import('node:path')
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wd-')), 'old.db')
  const old = new DatabaseSync(file)
  old.exec(`CREATE TABLE trades (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, bill_no TEXT NOT NULL, date TEXT NOT NULL, party_id INTEGER NOT NULL, item TEXT NOT NULL DEFAULT '', vehicle_no TEXT NOT NULL DEFAULT '', quantity REAL NOT NULL, unit TEXT NOT NULL, rate REAL NOT NULL, total REAL NOT NULL, paid REAL NOT NULL DEFAULT 0, balance REAL NOT NULL, mode TEXT NOT NULL DEFAULT 'cash', notes TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL, created_by TEXT NOT NULL DEFAULT '', updated_at INTEGER)`)
  old.close()
  const db = openDb(file)
  const cols = db.prepare('PRAGMA table_info(trades)').all().map((c) => c.name)
  assert.ok(cols.includes('gross_weight') && cols.includes('tare_weight') && cols.includes('slip_no'))
  db.close()
})

test('bank accounts: saved by the owner, named on bank and UPI entries', async () => {
  const t = (await call('/login', { body: { username: 'ravi', password: '1234' } })).data.token
  const staff = (await call('/login', { body: { username: 'staff1', password: '5678' } })).data.token
  assert.equal((await call('/bank-accounts', { token: staff, body: { bankName: 'SBI' } })).status, 403)
  assert.equal((await call('/bank-accounts', { token: t, body: { bankName: 'SBI', ifsc: 'bad' } })).status, 400)
  const sbi = await call('/bank-accounts', { token: t, body: { bank: 'sbi', bankName: 'State Bank of India', accountNo: '3012 3456 789', ifsc: 'sbin0001234', branch: 'Salem', upiId: 'ravi@sbi' } })
  assert.equal(sbi.status, 200)
  assert.equal(sbi.data.ifsc, 'SBIN0001234')
  assert.equal(sbi.data.accountNo, '30123456789')
  const id = sbi.data.id
  const sale = await call('/trades/sales', { token: t, body: { date: '2026-12-05', partyName: 'Bank Buyer', quantity: 1, unit: 'ton', rate: 1000, paid: 400, mode: 'bank', bankAccountId: id } })
  assert.equal(sale.data.bankAccountId, id)
  assert.equal(sale.data.payments[0].bankAccountId, id)
  const pay = await call(`/trades/sales/${sale.data.id}/payments`, { token: staff, body: { date: '2026-12-06', amount: 600, mode: 'upi', bankAccountId: id } })
  assert.equal(pay.data.payments[1].bankAccountId, id)
  // Cash ignores the account
  const e = await call('/expenses', { token: t, body: { date: '2026-12-05', category: 'labour', paidTo: 'Crew', amount: 100, mode: 'cash', bankAccountId: id } })
  assert.equal(e.data.bankAccountId, undefined)
  const c = await call('/capital', { token: t, body: { date: '2026-12-05', type: 'add', amount: 5000, mode: 'bank', bankAccountId: id } })
  assert.equal(c.data.bankAccountId, id)
  assert.equal((await call('/expenses', { token: t, body: { date: '2026-12-05', category: 'lorry', paidTo: 'X', amount: 1, mode: 'bank', bankAccountId: 9999 } })).status, 400)
  // In use: cannot delete; staff still see the account list to pick from
  assert.equal((await call(`/bank-accounts/${id}`, { token: t, method: 'DELETE' })).status, 400)
  assert.equal((await call('/data', { token: staff })).data.bankAccounts[0].bankName, 'State Bank of India')
  const backup = (await call('/backup?format=json', { token: t })).data
  assert.equal(backup.bank_accounts.length, 1)
})

test('automatic backup: schedule, folder, keeps the last copies', async () => {
  const fs = await import('node:fs')
  const os = await import('node:os')
  const path = await import('node:path')
  const t = (await call('/login', { body: { username: 'ravi', password: '1234' } })).data.token
  const staff = (await call('/login', { body: { username: 'staff1', password: '5678' } })).data.token
  assert.equal((await call('/auto-backup', { token: staff })).status, 403)
  assert.equal((await call('/auto-backup', { token: t })).data.every, 'off')
  assert.equal((await call('/auto-backup', { token: t, method: 'PUT', body: { every: 'weekly', folder: 'relative/path', keep: 3 } })).status, 400)
  const folder = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wd-auto-')), 'pen drive', 'WoodBackup')
  const set = await call('/auto-backup', { token: t, method: 'PUT', body: { every: 'weekly', folder, keep: 2 } })
  assert.equal(set.status, 200)
  assert.equal(set.data.every, 'weekly')
  // Someone else's file in the folder is never removed
  fs.writeFileSync(path.join(folder, 'my-notes.txt'), 'keep me')
  for (let i = 0; i < 3; i++) {
    const r = await call('/auto-backup/run', { token: t, body: {} })
    assert.equal(r.status, 200)
    await new Promise((res) => setTimeout(res, 1100)) // file names carry the second
  }
  const files = fs.readdirSync(folder).sort()
  assert.equal(files.filter((f) => f.startsWith('wood-dealer-auto-backup-')).length, 2)
  assert.ok(files.includes('my-notes.txt'))
  const s = (await call('/auto-backup', { token: t })).data
  assert.ok(s.last.at > 0 && s.nextAt - s.last.at === 7 * 24 * 60 * 60 * 1000)
  // The file is a normal backup that restores
  assert.ok(s.last.file.endsWith('.xlsx'))
  const sheets = await readSheets(fs.readFileSync(s.last.file))
  assert.equal((await call('/restore', { token: t, body: { format: 'sheets', sheets } })).status, 200)
  const t2 = (await call('/login', { body: { username: 'ravi', password: '1234' } })).data.token
  assert.equal((await call('/auto-backup', { token: t2 })).data.folder, folder)
})

test('Excel backup: opens as a workbook and restores everything, photos included', async () => {
  const t = (await call('/login', { body: { username: 'ravi', password: '1234' } })).data.token
  await call('/wipe', { token: t, body: {} })
  await call('/sample', { token: t, body: {} })
  const p = (await call('/data', { token: t })).data.purchases[0]
  const bigPhoto = 'data:image/jpeg;base64,' + 'A'.repeat(70000) + '=='
  await call(`/trades/purchases/${p.id}`, { token: t, method: 'PUT', body: { ...p, slipPhoto: bigPhoto } })
  const before = (await call('/data', { token: t })).data
  const res = await fetch(base_url + '/backup', { headers: { Authorization: `Bearer ${t}` } })
  assert.match(res.headers.get('content-type'), /spreadsheetml/)
  const sheets = await readSheets(Buffer.from(await res.arrayBuffer()))
  assert.ok(sheets['Read me'] && sheets['Purchases & sales'] && sheets['Slip photos'])
  await call('/wipe', { token: t, body: {} })
  assert.equal((await call('/restore', { token: t, body: { format: 'sheets', sheets: { ...sheets, 'Read me': [['x', 'y']] } } })).status, 400)
  assert.equal((await call('/restore', { token: t, body: { format: 'sheets', sheets } })).status, 200)
  const t2 = (await call('/login', { body: { username: 'ravi', password: '1234' } })).data.token
  const after = (await call('/data', { token: t2 })).data
  assert.deepEqual(after, before)
  assert.equal((await call(`/trades/purchases/${p.id}/photo`, { token: t2 })).data.data, bigPhoto)
})

test('passwords are a 4-digit PIN, and a username locks after 5 wrong tries', async () => {
  const t = (await call('/login', { body: { username: 'ravi', password: '1234' } })).data.token
  for (const bad of ['123', '12345', 'abcd', '12a4', ''])
    assert.equal((await call('/users', { token: t, body: { fullName: 'Pin Test', username: 'pintest', password: bad } })).status, 400, bad)
  assert.equal((await call('/users', { token: t, body: { fullName: 'Pin Test', username: 'pintest', password: '0007' } })).status, 200)
  const p = (await call('/login', { body: { username: 'pintest', password: '0007' } })).data.token
  assert.equal((await call('/me/password', { token: p, body: { current: '0007', next: 'secret' } })).status, 400)
  assert.equal((await call('/me/password', { token: p, body: { current: '0007', next: '4321' } })).status, 200)
  for (let i = 0; i < 4; i++) assert.equal((await call('/login', { body: { username: 'pintest', password: '9999' } })).status, 401)
  assert.equal((await call('/login', { body: { username: 'pintest', password: '9999' } })).status, 401)
  // Locked now: even the right PIN is refused for a while.
  assert.equal((await call('/login', { body: { username: 'pintest', password: '4321' } })).status, 429)
  // Other users are not affected.
  assert.equal((await call('/login', { body: { username: 'ravi', password: '1234' } })).status, 200)
})

test('capital per bank account, and cheque as a payment mode', async () => {
  const t = (await call('/login', { body: { username: 'ravi', password: '1234' } })).data.token
  await call('/wipe', { token: t, body: {} })
  const sbi = (await call('/bank-accounts', { token: t, body: { bank: 'sbi', bankName: 'State Bank of India' } })).data.id
  const kvb = (await call('/bank-accounts', { token: t, body: { bank: 'kvb', bankName: 'Karur Vysya Bank' } })).data.id
  assert.equal((await call('/capital', { token: t, body: { date: '2026-12-01', type: 'opening', amount: 500000, mode: 'bank', bankAccountId: sbi } })).status, 200)
  assert.equal((await call('/capital', { token: t, body: { date: '2026-12-01', type: 'opening', amount: 300000, mode: 'bank', bankAccountId: kvb } })).status, 200)
  assert.equal((await call('/capital', { token: t, body: { date: '2026-12-01', type: 'opening', amount: 50000, mode: 'cash' } })).status, 200)
  // A second opening for the same account is refused, even by UPI on it.
  assert.equal((await call('/capital', { token: t, body: { date: '2026-12-02', type: 'opening', amount: 1, mode: 'upi', bankAccountId: sbi } })).status, 400)
  assert.equal((await call('/capital', { token: t, body: { date: '2026-12-02', type: 'opening', amount: 1, mode: 'cash' } })).status, 400)
  const chq = await call('/personal', { token: t, body: { date: '2026-12-03', type: 'deposit', person: 'Ravi', place: 'FD', amount: 100000, mode: 'cheque', bankAccountId: kvb } })
  assert.equal(chq.status, 200)
  assert.equal(chq.data.mode, 'cheque')
  assert.equal(chq.data.bankAccountId, kvb)
  const d = (await call('/data', { token: t })).data
  assert.equal(d.capital.length, 3)
  // The bank account is in use now, so it cannot be deleted.
  assert.equal((await call(`/bank-accounts/${kvb}`, { token: t, method: 'DELETE' })).status, 400)
})

test('bill charges: added to or deducted from the total, with default charges per bill type', async () => {
  const owner = (await call('/login', { body: { username: 'ravi', password: '1234' } })).data.token
  const d = await call('/settings/charges', { token: owner })
  assert.deepEqual(d.data.sales, [{ label: 'Driver charges', amount: 0, sign: 1 }])
  assert.equal(d.data.purchases[0].sign, -1)
  const set = await call('/settings/charges', { token: owner, method: 'PUT', body: { sales: [{ label: 'Driver charges', amount: 1500, sign: 1 }, { label: '', amount: 5 }], purchases: [{ label: 'Commission', amount: 500, sign: -1 }] } })
  assert.equal(set.status, 200)
  assert.deepEqual(set.data.sales, [{ label: 'Driver charges', amount: 1500, sign: 1 }])
  assert.deepEqual((await call('/settings/charges', { token: owner })).data.purchases, [{ label: 'Commission', amount: 500, sign: -1 }])

  const sale = await call('/trades/sales', { token: owner, body: { date: '2026-12-01', partyName: 'Broker Buyer', quantity: 10, unit: 'ton', rate: 3000, paid: 31000, charges: [{ label: 'Driver charges', amount: 1500, sign: 1 }, { label: 'Discount', amount: 500, sign: -1 }, { label: 'Loading', amount: 0, sign: 1 }] } })
  assert.equal(sale.status, 200)
  assert.equal(sale.data.total, 31000)
  assert.equal(sale.data.balance, 0)
  assert.equal(sale.data.charges.length, 2)

  const buy = await call('/trades/purchases', { token: owner, body: { date: '2026-12-01', partyName: 'Broker Seller', quantity: 10, unit: 'ton', rate: 2000, paid: 0, charges: [{ label: 'Driver charges', amount: 1200, sign: -1 }] } })
  assert.equal(buy.data.total, 18800)
  // Edit: change the charge, the total follows.
  const ed = await call(`/trades/purchases/${buy.data.id}`, { token: owner, method: 'PUT', body: { date: '2026-12-01', partyName: 'Broker Seller', quantity: 10, unit: 'ton', rate: 2000, paid: 0, charges: [] } })
  assert.equal(ed.data.total, 20000)
  assert.deepEqual(ed.data.charges, [])

  assert.equal((await call('/trades/sales', { token: owner, body: { date: '2026-12-01', partyName: 'X', quantity: 1, unit: 'ton', rate: 100, charges: [{ label: 'Discount', amount: 200, sign: -1 }] } })).status, 400)
  assert.equal((await call('/trades/sales', { token: owner, body: { date: '2026-12-01', partyName: 'X', quantity: 1, unit: 'ton', rate: 100, charges: [{ label: '', amount: 20, sign: 1 }] } })).status, 400)
})

test('payment date and due date are saved, and editing a bill keeps the payment mode', async () => {
  const sample = { date: '2025-01-26', dueDate: '2025-02-01', partyName: 'Dates Supplier', quantity: 1, unit: 'ton', rate: 1000, paid: 0, mode: 'cash' }
  // Its own server and sign-in, so earlier tests cannot affect it.
  const own = createApp(openDb(':memory:')).listen(0)
  await new Promise((r) => own.once('listening', r))
  const main = base_url
  base_url = `http://127.0.0.1:${own.address().port}/api`
  const token = (await call('/setup', { body: { business: 'B', fullName: 'O', username: 'own', password: '1234' } })).data.token
  const send = (path, body, method) => call(path, { token, body, method })
  const bill = (await send('/trades/purchases', sample)).data
  assert.equal(bill.dueDate, '2025-02-01')
  const paid = (await send(`/trades/purchases/${bill.id}/payments`, { date: '2025-02-01', amount: 400, mode: 'upi' })).data
  assert.equal(paid.mode, 'upi')
  // Editing only the note, as the form sends it, changes neither the mode nor the date.
  const edited = (await send(`/trades/purchases/${bill.id}`, { ...sample, paid: 400, mode: 'upi', notes: 'x' }, 'PUT')).data
  assert.deepEqual(edited.payments.map((p) => [p.date, p.mode, p.amount]), [['2025-02-01', 'upi', 400]])
  const withDate = (await send('/trades/purchases', { ...sample, paid: 500, paymentDate: '2025-02-01' })).data
  assert.equal(withDate.date, '2025-01-26')
  assert.equal(withDate.payments[0].date, '2025-02-01')
  for (const wrong of [{ date: '2025-99-99' }, { dueDate: '2025-02-30' }, { dueDate: '2025-01-01' }])
    assert.equal((await send('/trades/purchases', { ...sample, ...wrong })).status, 400)
  const ahead = await send(`/trades/purchases/${bill.id}/payments`, { date: '2999-01-01', amount: 100, mode: 'cash' })
  assert.equal(ahead.status, 200)
  base_url = main
  own.closeAllConnections()
  own.close()
})

test('a bill changed since it was opened is not overwritten', async () => {
  const own = createApp(openDb(':memory:')).listen(0)
  await new Promise((r) => own.once('listening', r))
  const main = base_url
  base_url = `http://127.0.0.1:${own.address().port}/api`
  try {
    const token = (await call('/setup', { body: { business: 'B', fullName: 'O', username: 'own', password: '1234' } })).data.token
    const send = (path, body, method) => call(path, { token, body, method })
    const bill = { date: '2026-01-10', partyName: 'Stale', quantity: 1, unit: 'ton', rate: 1000, paid: 0, mode: 'cash' }
    const opened = (await send('/trades/sales', bill)).data
    const path = `/trades/sales/${opened.id}`
    const paid = (await send(`${path}/payments`, { date: '2026-01-11', amount: 400, mode: 'cash' })).data
    assert.equal((await send(path, { ...bill, baseUpdatedAt: opened.updatedAt ?? null }, 'PUT')).status, 409)
    const ok = await send(path, { ...bill, paid: 400, notes: 'x', baseUpdatedAt: paid.updatedAt }, 'PUT')
    assert.equal(ok.status, 200)
    assert.deepEqual(ok.data.payments.map((p) => [p.date, p.amount]), [['2026-01-11', 400]])
  } finally {
    base_url = main
    own.closeAllConnections()
    own.close()
  }
})

test('resetting a password signs that user out; large backups restore, for the owner only', async () => {
  const own = createApp(openDb(':memory:')).listen(0)
  await new Promise((r) => own.once('listening', r))
  const main = base_url
  base_url = `http://127.0.0.1:${own.address().port}/api`
  try {
    const token = (await call('/setup', { body: { business: 'B', fullName: 'O', username: 'own', password: '1234' } })).data.token
    const staff = (await call('/users', { token, body: { fullName: 'S', username: 'staff', password: '1111', role: 'staff' } })).data
    const st = (await call('/login', { body: { username: 'staff', password: '1111' } })).data.token
    await call(`/users/${staff.id}`, { token, method: 'PUT', body: { password: '2222' } })
    assert.equal((await call('/me', { token: st })).status, 401)
    assert.equal((await call('/me', { token })).status, 200)
    const st2 = (await call('/login', { body: { username: 'staff', password: '2222' } })).data.token
    const backup = (await call('/backup?format=json', { token })).data
    assert.equal((await call('/restore', { token: st2, body: backup })).status, 403)
    assert.equal((await call('/restore', { token, body: { ...backup, padding: 'x'.repeat(60 * 1024 * 1024) } })).status, 200)
  } finally {
    base_url = main
    own.closeAllConnections()
    own.close()
  }
})

/** Runs fn against its own new database and server, signed in as the owner. */
async function withOwnServer(fn, opts) {
  const own = createApp(openDb(':memory:'), opts).listen(0)
  await new Promise((r) => own.once('listening', r))
  const main = base_url
  base_url = `http://127.0.0.1:${own.address().port}/api`
  try {
    const token = (await call('/setup', { body: { business: 'B', fullName: 'O', username: 'own', password: '1234' } })).data.token
    await fn((path, body, method) => call(path, { token, body, method }))
  } finally {
    base_url = main
    own.closeAllConnections()
    own.close()
  }
}

test('lowering the only payment on a bill corrects it, without a minus line', () =>
  withOwnServer(async (send) => {
    const bill = { date: '2026-12-01', partyName: 'Typo', quantity: 1, unit: 'ton', rate: 5000, paid: 5000, mode: 'cash' }
    const made = (await send('/trades/sales', bill)).data
    const path = `/trades/sales/${made.id}`
    const lines = (r) => r.data.payments.map((p) => [p.date, p.mode, p.amount])
    const fixed = await send(path, { ...bill, paid: 500, mode: 'bank', paymentDate: '2026-12-02' }, 'PUT')
    assert.deepEqual(lines(fixed), [['2026-12-02', 'bank', 500]])
    assert.equal(fixed.data.balance, 4500)
    assert.deepEqual(lines(await send(path, { ...bill, paid: 0 }, 'PUT')), [])
    // A raised amount is still a second payment, and with two payments a lower amount is still an adjustment.
    await send(path, { ...bill, paid: 1000 }, 'PUT')
    assert.deepEqual(lines(await send(path, { ...bill, paid: 3000, mode: 'upi', paymentDate: '2026-12-05' }, 'PUT')).map((l) => l[2]), [1000, 2000])
    assert.deepEqual(lines(await send(path, { ...bill, paid: 2500, paymentDate: '2026-12-06' }, 'PUT')).map((l) => l[2]), [1000, 2000, -500])
  }))

test('half a paisa rounds up, and an IFSC typed with a space is accepted', () =>
  withOwnServer(async (send) => {
    const sale = await send('/trades/sales', { date: '2026-12-01', partyName: 'Round', quantity: 0.5, unit: 'ton', rate: 20.15, paid: 0 })
    assert.equal(sale.data.total, 10.08)
    assert.equal((await send('/bank-accounts', { bankName: 'SBI', ifsc: 'sbin 0001234' })).data.ifsc, 'SBIN0001234')
  }))

test('sample data is refused when only capital is entered', () =>
  withOwnServer(async (send) => {
    await send('/capital', { date: '2026-12-01', type: 'opening', amount: 100, mode: 'cash' })
    assert.equal((await send('/sample', {})).status, 400)
  }))

test('automatic backup: an empty folder means the default one, which follows the database', async () => {
  const fs = await import('node:fs')
  const os = await import('node:os')
  const path = await import('node:path')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wd-default-'))
  const folder = path.join(dir, 'backups')
  const db = openDb(':memory:')
  const own = createApp(db, { dbFile: path.join(dir, 'x.db') }).listen(0)
  await new Promise((r) => own.once('listening', r))
  const main = base_url
  base_url = `http://127.0.0.1:${own.address().port}/api`
  try {
    const token = (await call('/setup', { body: { business: 'B', fullName: 'O', username: 'own', password: '1234' } })).data.token
    for (const typed of ['', folder]) {
      const r = await call('/auto-backup', { token, method: 'PUT', body: { every: 'daily', folder: typed, keep: 5 } })
      assert.equal(r.status, 200)
      assert.equal(r.data.folder, folder)
      assert.equal(JSON.parse(db.prepare("SELECT value FROM settings WHERE key = 'autoBackup'").get().value).folder, '')
    }
  } finally {
    base_url = main
    own.closeAllConnections()
    own.close()
    fs.rmSync(dir, { recursive: true })
  }
})

test('a wrong PIN changes nothing on the user, and impossible amounts are refused', () =>
  withOwnServer(async (send) => {
    const u = (await send('/users', { fullName: 'Staff', username: 'stf', password: '5678', role: 'staff' })).data
    assert.equal((await send(`/users/${u.id}`, { active: false, password: '12' }, 'PUT')).status, 400)
    assert.equal((await send('/users')).data.find((x) => x.id === u.id).active, true)
    const bill = { date: '2026-12-01', partyName: 'Big', quantity: 1, unit: 'ton', paid: 0 }
    assert.equal((await send('/trades/sales', { ...bill, rate: 1e300 })).status, 400)
    assert.equal((await send('/trades/sales', { ...bill, rate: 9_99_99_999 })).status, 200)
    assert.equal((await send('/expenses', { date: '2026-12-01', category: 'other', paidTo: 'x', amount: 1e12, mode: 'cash' })).status, 400)
  }))
