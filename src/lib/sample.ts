import { db, nextBillNo, type ExpenseCategory, type PayMode, type Trade } from './db'
import { isoDate, round2 } from './format'

/** Fills the database with realistic demo entries for the last ~4 months so every screen can be tried out. */
export async function loadSampleData(username: string) {
  const suppliers = ['Murugan Estates', 'Salem Timber Depot', 'Green Valley Farms', 'Kaveri Wood Suppliers', 'Selvam Plantation']
  const customers = ['Sri Balaji Saw Mill', 'Annai Furniture Works', 'Kumar Paper Mills', 'Lakshmi Plywood', 'Vetri Construction', 'Raja Timber Mart']
  const items = ['Eucalyptus', 'Casuarina', 'Teak', 'Silver Oak', 'Mango wood']
  const sIds: number[] = []
  const cIds: number[] = []
  for (const name of suppliers) sIds.push(await db.parties.add({ type: 'supplier', name, phone: `98${Math.floor(10000000 + Math.random() * 89999999)}`, address: 'Tamil Nadu', openingBalance: 0, createdAt: Date.now() }) as number)
  for (const name of customers) cIds.push(await db.parties.add({ type: 'customer', name, phone: `94${Math.floor(10000000 + Math.random() * 89999999)}`, address: 'Tamil Nadu', openingBalance: 0, createdAt: Date.now() }) as number)
  const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
  const modes: PayMode[] = ['cash', 'bank', 'upi']
  const now = new Date()
  for (let d = 120; d >= 0; d--) {
    const day = new Date(now)
    day.setDate(day.getDate() - d)
    if (day.getDay() === 0) continue
    const date = isoDate(day)
    const mk = async (kind: 'purchases' | 'sales') => {
      const ids = kind === 'sales' ? cIds : sIds
      const names = kind === 'sales' ? customers : suppliers
      const i = Math.floor(Math.random() * ids.length)
      const item = pick(items)
      const unit = Math.random() < 0.85 ? 'ton' : 'kg'
      const quantity = unit === 'ton' ? round2(5 + Math.random() * 15) : Math.round(800 + Math.random() * 3000)
      const baseRate = item === 'Teak' ? 9000 : 2600
      const perTon = kind === 'sales' ? baseRate * (1.18 + Math.random() * 0.12) : baseRate
      const rate = round2(unit === 'ton' ? Math.round(perTon / 10) * 10 : perTon / 1000)
      const total = round2(quantity * rate)
      const paid = d > 20 && Math.random() < 0.75 ? total : round2(total * pick([0, 0.25, 0.5, 0.75, 1]))
      const mode = pick(modes)
      const t: Trade = {
        billNo: await nextBillNo(kind),
        date,
        partyId: ids[i],
        partyName: names[i],
        item,
        vehicleNo: `TN ${30 + Math.floor(Math.random() * 60)} ${pick(['AB', 'BC', 'CD', 'K', 'M'])} ${1000 + Math.floor(Math.random() * 8999)}`,
        quantity,
        unit,
        rate,
        total,
        paid,
        balance: round2(total - paid),
        mode,
        payments: paid ? [{ date, amount: paid, mode }] : [],
        createdAt: day.getTime(),
        createdBy: username,
      }
      await db[kind].add(t)
    }
    if (Math.random() < 0.6) await mk('purchases')
    if (Math.random() < 0.7) await mk('sales')
    if (Math.random() < 0.3) await mk('sales')
    const exp = async (category: ExpenseCategory, paidTo: string, amount: number, notes: string) =>
      db.expenses.add({ date, category, paidTo, amount, mode: pick(modes), notes, createdAt: day.getTime(), createdBy: username })
    if (Math.random() < 0.5) await exp('lorry', pick(['Senthil Transport', 'Mani Lorry Service', 'KPR Logistics']), Math.round(2500 + Math.random() * 4000), 'Load transport')
    if (Math.random() < 0.6) await exp('labour', pick(['Loading team - Raju', 'Cutting crew - Anbu', 'Daily labour']), Math.round(1200 + Math.random() * 2500), `${3 + Math.floor(Math.random() * 6)} workers`)
    if (Math.random() < 0.08) await exp('other', pick(['Diesel', 'Weighbridge', 'Tea & snacks']), Math.round(200 + Math.random() * 1500), '')
  }
}
