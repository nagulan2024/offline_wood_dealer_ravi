import { nextBillNo } from './db.js'

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const pick = (a) => a[Math.floor(Math.random() * a.length)]

/** Demo entries for the last ~4 months so every screen can be tried out. Call inside a transaction. */
export function loadSampleData(db, username) {
  const suppliers = ['Murugan Estates', 'Salem Timber Depot', 'Green Valley Farms', 'Kaveri Wood Suppliers', 'Selvam Plantation']
  const customers = ['Sri Balaji Saw Mill', 'Annai Furniture Works', 'Kumar Paper Mills', 'Lakshmi Plywood', 'Vetri Construction', 'Raja Timber Mart']
  const items = ['Eucalyptus', 'Casuarina', 'Teak', 'Silver Oak', 'Mango wood']
  const modes = ['cash', 'bank', 'upi']
  const addParty = db.prepare('INSERT INTO parties (type, name, phone, address, created_at) VALUES (?, ?, ?, ?, ?)')
  const phone = (p) => `${p}${Math.floor(10000000 + Math.random() * 89999999)}`
  const sIds = suppliers.map((n) => Number(addParty.run('supplier', n, phone(98), 'Tamil Nadu', Date.now()).lastInsertRowid))
  const cIds = customers.map((n) => Number(addParty.run('customer', n, phone(94), 'Tamil Nadu', Date.now()).lastInsertRowid))
  const addTrade = db.prepare(
    `INSERT INTO trades (kind, bill_no, date, party_id, item, vehicle_no, quantity, unit, rate, charges, total, paid, balance, mode, notes, gross_weight, tare_weight, slip_no, created_at, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?)`,
  )
  const addPay = db.prepare('INSERT INTO trade_payments (trade_id, date, amount, mode) VALUES (?, ?, ?, ?)')
  const addExp = db.prepare('INSERT INTO expenses (date, category, paid_to, amount, mode, notes, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  const addBank = db.prepare('INSERT INTO bank_accounts (bank, bank_name, holder, account_no, ifsc, branch, upi_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  const sbi = Number(addBank.run('sbi', 'State Bank of India', 'Ravi Timber Traders', '30123456789', 'SBIN0000941', 'Salem Main', 'ravitimber@sbi', Date.now()).lastInsertRowid)
  const kvb = Number(addBank.run('kvb', 'Karur Vysya Bank', 'Ravi Timber Traders', '1104135000012345', 'KVBL0001104', 'Attur', 'ravitimber@kvb', Date.now()).lastInsertRowid)
  const addCapital = db.prepare('INSERT INTO capital (date, type, amount, mode, notes, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)')
  const now = new Date()
  const start = new Date(now)
  start.setDate(start.getDate() - 121)
  addCapital.run(iso(start), 'opening', 1000000, 'bank', 'Starting capital', start.getTime(), username)
  let slip = 1000
  for (let back = 120; back >= 0; back--) {
    const day = new Date(now)
    day.setDate(day.getDate() - back)
    if (day.getDay() === 0) continue
    const date = iso(day)
    const trade = (kind) => {
      const ids = kind === 'sales' ? cIds : sIds
      const item = pick(items)
      const unit = Math.random() < 0.85 ? 'ton' : 'kg'
      // Most loads are weighed at the weighbridge: net = gross - tare, in kg.
      const weighed = unit === 'ton' && Math.random() < 0.8
      const tare = weighed ? 5000 + Math.round(Math.random() * 40) * 100 : null
      const net = weighed ? 5000 + Math.round(Math.random() * 150) * 100 : null
      const quantity = weighed ? net / 1000 : unit === 'ton' ? round2(5 + Math.random() * 15) : Math.round(800 + Math.random() * 3000)
      const base = item === 'Teak' ? 9000 : 2600
      const perTon = kind === 'sales' ? base * (1.18 + Math.random() * 0.12) : base
      const rate = round2(unit === 'ton' ? Math.round(perTon / 10) * 10 : perTon / 1000)
      // Driver charges: added to a sale, deducted from a purchase. Some bills also carry loading or commission.
      const sign = kind === 'sales' ? 1 : -1
      const charges = []
      if (Math.random() < 0.8) charges.push({ label: 'Driver charges', amount: pick([800, 1000, 1200, 1500, 2000]), sign })
      if (Math.random() < 0.3) charges.push(kind === 'sales' ? { label: 'Loading charges', amount: pick([300, 500, 750]), sign: 1 } : { label: 'Commission', amount: pick([500, 1000, 1500]), sign: -1 })
      const total = round2(quantity * rate + charges.reduce((a, c) => a + c.sign * c.amount, 0))
      const paid = back > 20 && Math.random() < 0.75 ? total : round2(total * pick([0, 0.25, 0.5, 0.75, 1]))
      const mode = pick(modes)
      const vehicle = `TN ${30 + Math.floor(Math.random() * 60)} ${pick(['AB', 'BC', 'CD', 'K', 'M'])} ${1000 + Math.floor(Math.random() * 8999)}`
      const r = addTrade.run(kind, nextBillNo(db, kind), date, pick(ids), item, vehicle, quantity, unit, rate, JSON.stringify(charges), total, paid, round2(total - paid), mode, weighed ? tare + net : null, tare, weighed ? `WB-${++slip}` : '', day.getTime(), username)
      if (paid) addPay.run(Number(r.lastInsertRowid), date, paid, mode)
    }
    // A dealer buys a little more than they sell, so there is wood in stock.
    if (Math.random() < 0.6) trade('purchases')
    if (Math.random() < 0.5) trade('purchases')
    if (Math.random() < 0.7) trade('sales')
    if (Math.random() < 0.3) trade('sales')
    const exp = (cat, to, amt, note) => addExp.run(date, cat, to, amt, pick(modes), note, day.getTime(), username)
    if (Math.random() < 0.5) exp('lorry', pick(['Senthil Transport', 'Mani Lorry Service', 'KPR Logistics']), Math.round(2500 + Math.random() * 4000), 'Load transport')
    if (Math.random() < 0.6) exp('labour', pick(['Loading team - Raju', 'Cutting crew - Anbu', 'Daily labour']), Math.round(1200 + Math.random() * 2500), `${3 + Math.floor(Math.random() * 6)} workers`)
    if (day.getDate() === 1) addCapital.run(date, 'withdraw', 50000, 'bank', 'Owner drawings', day.getTime(), username)
    if (Math.random() < 0.08) exp('other', pick(['Diesel', 'Weighbridge', 'Tea & snacks']), Math.round(200 + Math.random() * 1500), '')
  }
  // A few of the owner's personal transactions.
  const addPersonal = db.prepare('INSERT INTO personal (date, type, person, place, amount, mode, notes, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
  const ago = (n) => {
    const d = new Date(now)
    d.setDate(d.getDate() - n)
    return d
  }
  for (const [n, type, person, place, amount, mode, note] of [
    [100, 'deposit', 'Ravichandran', 'Indian Bank FD', 200000, 'bank', 'Fixed deposit, 1 year'],
    [75, 'credit', 'Murugan (tenant)', '', 15000, 'bank', 'Shop rent'],
    [40, 'credit', 'Selvi', '', 25000, 'upi', 'Hand loan returned'],
    [20, 'credit', 'Indian Bank', '', 8400, 'bank', 'FD interest'],
    [6, 'deposit', 'Lakshmi (wife)', 'Post office RD', 10000, 'cash', 'Monthly RD'],
  ])
    addPersonal.run(iso(ago(n)), type, person, place, amount, mode, note, ago(n).getTime(), username)
  // Bank and UPI entries go to one of the two sample accounts.
  for (const t of ['trades', 'trade_payments', 'expenses', 'capital', 'personal']) db.prepare(`UPDATE ${t} SET bank_account_id = CASE WHEN id % 3 = 0 THEN ? ELSE ? END WHERE mode != 'cash'`).run(kvb, sbi)
  db.prepare('UPDATE trade_payments SET bank_account_id = (SELECT t.bank_account_id FROM trades t WHERE t.id = trade_id)').run()
}
