import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Expense, type Party, type PartyType, type Trade } from './db'
import { inRange, monthKey, round2, toTons } from './format'

export interface AllData {
  parties: Party[]
  purchases: Trade[]
  sales: Trade[]
  expenses: Expense[]
}

const byDateDesc = <T extends { date: string; createdAt: number }>(a: T, b: T) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt

/** Live snapshot of all business data. Small dealers have thousands of rows at most, so in-memory is fine. */
export function useAllData(): AllData | undefined {
  return useLiveQuery(async () => {
    const [parties, purchases, sales, expenses] = await Promise.all([db.parties.toArray(), db.purchases.toArray(), db.sales.toArray(), db.expenses.toArray()])
    return {
      parties: parties.sort((a, b) => a.name.localeCompare(b.name)),
      purchases: purchases.sort(byDateDesc),
      sales: sales.sort(byDateDesc),
      expenses: expenses.sort(byDateDesc),
    }
  }, [])
}

export const sum = <T,>(rows: T[], f: (r: T) => number) => round2(rows.reduce((a, r) => a + (Number(f(r)) || 0), 0))

export interface Totals {
  sales: number
  salesReceived: number
  salesQty: number
  purchases: number
  purchasesPaid: number
  purchasesQty: number
  lorry: number
  labour: number
  other: number
  expenses: number
  profit: number
}

export function totalsFor(d: AllData, r: { from: string; to: string }): Totals {
  const s = d.sales.filter((x) => inRange(x.date, r))
  const p = d.purchases.filter((x) => inRange(x.date, r))
  const e = d.expenses.filter((x) => inRange(x.date, r))
  const lorry = sum(e.filter((x) => x.category === 'lorry'), (x) => x.amount)
  const labour = sum(e.filter((x) => x.category === 'labour'), (x) => x.amount)
  const other = sum(e.filter((x) => x.category === 'other'), (x) => x.amount)
  const sales = sum(s, (x) => x.total)
  const purchases = sum(p, (x) => x.total)
  const expenses = round2(lorry + labour + other)
  return {
    sales,
    salesReceived: sum(s, (x) => x.paid),
    salesQty: sum(s, (x) => toTons(x.quantity, x.unit)),
    purchases,
    purchasesPaid: sum(p, (x) => x.paid),
    purchasesQty: sum(p, (x) => toTons(x.quantity, x.unit)),
    lorry,
    labour,
    other,
    expenses,
    profit: round2(sales - purchases - expenses),
  }
}

export interface PartyOutstanding {
  party: Party
  opening: number
  billed: number
  paid: number
  balance: number
  count: number
  lastDate?: string
}

/** Outstanding per party: opening balance + bill totals − amounts paid/received. */
export function outstanding(d: AllData, type: PartyType): PartyOutstanding[] {
  const trades = type === 'customer' ? d.sales : d.purchases
  return d.parties
    .filter((p) => p.type === type)
    .map((party) => {
      const t = trades.filter((x) => x.partyId === party.id)
      const billed = sum(t, (x) => x.total)
      const paid = sum(t, (x) => x.paid)
      return {
        party,
        opening: party.openingBalance || 0,
        billed,
        paid,
        balance: round2((party.openingBalance || 0) + billed - paid),
        count: t.length,
        lastDate: t[0]?.date,
      }
    })
}

export interface PeriodRow {
  key: string
  sales: number
  received: number
  salesQty: number
  salesCount: number
  purchases: number
  purchasesPaid: number
  lorry: number
  labour: number
  other: number
  profit: number
}

/** Group activity by day (yyyy-mm-dd) or month (yyyy-mm). */
export function groupByPeriod(d: AllData, r: { from: string; to: string }, period: 'day' | 'month'): PeriodRow[] {
  const keyOf = (iso: string) => (period === 'day' ? iso : monthKey(iso))
  const map = new Map<string, PeriodRow>()
  const row = (k: string) => {
    let x = map.get(k)
    if (!x) {
      x = { key: k, sales: 0, received: 0, salesQty: 0, salesCount: 0, purchases: 0, purchasesPaid: 0, lorry: 0, labour: 0, other: 0, profit: 0 }
      map.set(k, x)
    }
    return x
  }
  d.sales.filter((x) => inRange(x.date, r)).forEach((x) => {
    const g = row(keyOf(x.date))
    g.sales += x.total
    g.received += x.paid
    g.salesQty += toTons(x.quantity, x.unit)
    g.salesCount++
  })
  d.purchases.filter((x) => inRange(x.date, r)).forEach((x) => {
    const g = row(keyOf(x.date))
    g.purchases += x.total
    g.purchasesPaid += x.paid
  })
  d.expenses.filter((x) => inRange(x.date, r)).forEach((x) => {
    const g = row(keyOf(x.date))
    g[x.category] += x.amount
  })
  return [...map.values()]
    .map((g) => ({
      ...g,
      sales: round2(g.sales),
      received: round2(g.received),
      purchases: round2(g.purchases),
      purchasesPaid: round2(g.purchasesPaid),
      lorry: round2(g.lorry),
      labour: round2(g.labour),
      other: round2(g.other),
      profit: round2(g.sales - g.purchases - g.lorry - g.labour - g.other),
    }))
    .sort((a, b) => b.key.localeCompare(a.key))
}

export const matches = (q: string, ...fields: (string | number | undefined)[]) => {
  const s = q.trim().toLowerCase()
  if (!s) return true
  return fields.some((f) => String(f ?? '').toLowerCase().includes(s))
}
