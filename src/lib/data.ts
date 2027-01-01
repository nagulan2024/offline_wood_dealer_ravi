import type { CapitalEntry, PayMode, Party, PartyType, PersonalEntry, PersonalType, Unit } from './db'
import { inRange, monthKey, round2, round3, toTons } from './format'
import { useStore, type AllData } from './store'

export type { AllData }

/** All business data from the server (already sorted newest first). Updates after every change. */
export function useAllData(): AllData | undefined {
  return useStore().data
}

export const sum = <T,>(rows: T[], f: (r: T) => number) => round2(rows.reduce((a, r) => a + (Number(f(r)) || 0), 0))

/** Total weight in tons, to the kg (sum() rounds to 2 decimals, which is 10 kg). */
export const sumTons = (rows: { quantity: number; unit: Unit }[]) => round3(rows.reduce((a, r) => a + toTons(r.quantity, r.unit), 0))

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
    salesQty: sumTons(s),
    purchases,
    purchasesPaid: sum(p, (x) => x.paid),
    purchasesQty: sumTons(p),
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
  const byParty = new Map<number, typeof trades>()
  for (const t of trades) {
    const list = byParty.get(t.partyId)
    if (list) list.push(t)
    else byParty.set(t.partyId, [t])
  }
  return d.parties
    .filter((p) => p.type === type)
    .map((party) => {
      const t = byParty.get(party.id!) || []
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
      salesQty: round3(g.salesQty),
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

/** Wood in stock, in tons: everything bought minus everything sold, up to a date if given. */
export function stockTons(d: AllData, upTo?: string) {
  const ok = (x: { date: string }) => !upTo || x.date <= upTo
  return round3(sumTons(d.purchases.filter(ok)) - sumTons(d.sales.filter(ok)))
}

export type CashKind = 'receipt' | 'supplier' | 'lorry' | 'labour' | 'other'

export interface CashRow {
  id: string
  date: string
  at: number
  kind: CashKind
  title: string
  detail: string
  mode: PayMode
  bankAccountId?: number
  /** Money in (+) or out (−). */
  amount: number
  /** Balance after this row, from the very first entry. */
  balance: number
}

export const CASH_KIND_LABELS: Record<CashKind, string> = {
  receipt: 'Customer receipt',
  supplier: 'Supplier payment',
  lorry: 'Lorry charges',
  labour: 'Labour charges',
  other: 'Other expense',
}

/**
 * The business cash book: every business movement of money, oldest first, with a running balance:
 * customer receipts − supplier payments − lorry − labour − other expenses.
 * Capital and the owner's personal transactions are kept apart, in personalBook().
 * Payments come from each bill's payment history, so a later "Pay" or "Receive" counts on its own date.
 */
export function cashBook(d: AllData): CashRow[] {
  const rows: Omit<CashRow, 'balance'>[] = []
  const trades = (list: AllData['sales'], sign: 1 | -1) => {
    for (const t of list)
      t.payments.forEach((p, i) =>
        rows.push({ id: `${sign > 0 ? 's' : 'p'}${t.id}-${i}`, date: p.date, at: t.createdAt + i, kind: sign > 0 ? 'receipt' : 'supplier', title: t.partyName, detail: [t.billNo, p.note].filter(Boolean).join(' · '), mode: p.mode, bankAccountId: p.bankAccountId, amount: sign * p.amount }),
      )
  }
  trades(d.sales, 1)
  trades(d.purchases, -1)
  for (const e of d.expenses) rows.push({ id: `e${e.id}`, date: e.date, at: e.createdAt, kind: e.category, title: e.paidTo, detail: [e.vehicleNo, e.notes].filter(Boolean).join(' · '), mode: e.mode, bankAccountId: e.bankAccountId, amount: -e.amount })
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at || a.id.localeCompare(b.id))
  let bal = 0
  return rows.map((r) => ({ ...r, amount: round2(r.amount), balance: (bal = round2(bal + r.amount)) }))
}

export interface CashSummary {
  receipts: number
  supplierPayments: number
  lorry: number
  labour: number
  other: number
  balance: number
  byMode: Record<PayMode, number>
}

export function cashSummary(rows: CashRow[]): CashSummary {
  const of = (...k: CashKind[]) => round2(Math.abs(sum(rows.filter((r) => k.includes(r.kind)), (r) => r.amount)))
  const byMode = { cash: 0, bank: 0, upi: 0, cheque: 0 }
  for (const r of rows) byMode[r.mode] = round2(byMode[r.mode] + r.amount)
  return {
    receipts: of('receipt'),
    supplierPayments: of('supplier'),
    lorry: of('lorry'),
    labour: of('labour'),
    other: of('other'),
    balance: sum(rows, (r) => r.amount),
    byMode,
  }
}

/* ---------- Cash & Capital: the owner's personal account ---------- */

export type PersonalKind = 'opening' | 'add' | 'withdraw' | PersonalType

export const PERSONAL_KIND_LABELS: Record<PersonalKind, string> = {
  opening: 'Opening capital',
  add: 'Capital added',
  withdraw: 'Capital withdrawn',
  deposit: 'Deposit',
  credit: 'Credit',
  received: 'Received back',
}

/** +1 adds to the capital balance, −1 takes from it. */
/** Credit is money coming in (income credited to cash or a bank account); a deposit is money going out. */
export const PERSONAL_SIGN: Record<PersonalKind, 1 | -1> = { opening: 1, add: 1, credit: 1, received: 1, withdraw: -1, deposit: -1 }

export interface PersonalRow {
  id: string
  date: string
  at: number
  kind: PersonalKind
  person: string
  /** For a deposit: where it was put. */
  place: string
  notes: string
  mode: PayMode
  bankAccountId?: number
  /** Added (+) or taken (−). */
  amount: number
  /** Capital balance after this row. */
  balance: number
  capital?: CapitalEntry
  personal?: PersonalEntry
}

/**
 * The capital account, oldest first, with a running balance:
 * opening capital + capital added + credits (money in) + money received back − deposits − capital withdrawn.
 */
export function personalBook(d: AllData): PersonalRow[] {
  const rows: Omit<PersonalRow, 'balance'>[] = []
  for (const c of d.capital)
    rows.push({ id: `c${c.id}`, date: c.date, at: c.createdAt, kind: c.type, person: c.person || '', place: '', notes: c.notes || '', mode: c.mode, bankAccountId: c.bankAccountId, amount: PERSONAL_SIGN[c.type] * c.amount, capital: c })
  for (const p of d.personal || [])
    rows.push({ id: `p${p.id}`, date: p.date, at: p.createdAt, kind: p.type, person: p.person || '', place: p.place || '', notes: p.notes || '', mode: p.mode, bankAccountId: p.bankAccountId, amount: PERSONAL_SIGN[p.type] * p.amount, personal: p })
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.at - b.at || a.id.localeCompare(b.id))
  let bal = 0
  return rows.map((r) => ({ ...r, amount: round2(r.amount), balance: (bal = round2(bal + r.amount)) }))
}

export interface PersonalSummary {
  capital: number
  withdrawn: number
  deposits: number
  credits: number
  received: number
  balance: number
}

export function personalSummary(rows: PersonalRow[]): PersonalSummary {
  const of = (...k: PersonalKind[]) => round2(Math.abs(sum(rows.filter((r) => k.includes(r.kind)), (r) => r.amount)))
  const credits = of('credit')
  const received = of('received')
  return { capital: of('opening', 'add'), withdrawn: of('withdraw'), deposits: of('deposit'), credits, received, balance: sum(rows, (r) => r.amount) }
}
