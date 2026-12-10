import Dexie, { type EntityTable } from 'dexie'

export type Role = 'owner' | 'staff'
export type Unit = 'ton' | 'kg'
export type PayMode = 'cash' | 'bank' | 'upi'
export type PartyType = 'supplier' | 'customer'
export type ExpenseCategory = 'lorry' | 'labour' | 'other'

export interface User {
  id?: number
  username: string
  fullName: string
  role: Role
  salt: string
  hash: string
  active: boolean
  createdAt: number
}

export interface Party {
  id?: number
  type: PartyType
  name: string
  phone?: string
  address?: string
  openingBalance: number
  notes?: string
  createdAt: number
}

export interface PaymentEntry {
  date: string
  amount: number
  mode: PayMode
  note?: string
}

/** Shared shape for purchases and sales. `paid` = amount paid (purchase) or received (sale). */
export interface Trade {
  id?: number
  billNo: string
  date: string // yyyy-mm-dd
  partyId: number
  partyName: string
  item?: string
  vehicleNo?: string
  quantity: number
  unit: Unit
  rate: number
  total: number
  paid: number
  balance: number
  mode: PayMode
  notes?: string
  payments: PaymentEntry[]
  createdAt: number
  createdBy: string
  updatedAt?: number
}

export interface Expense {
  id?: number
  date: string
  category: ExpenseCategory
  paidTo: string
  amount: number
  mode: PayMode
  vehicleNo?: string
  notes?: string
  createdAt: number
  createdBy: string
}

export interface Setting {
  key: string
  value: unknown
}

export const db = new Dexie('wood-dealer-db') as Dexie & {
  users: EntityTable<User, 'id'>
  parties: EntityTable<Party, 'id'>
  purchases: EntityTable<Trade, 'id'>
  sales: EntityTable<Trade, 'id'>
  expenses: EntityTable<Expense, 'id'>
  settings: EntityTable<Setting, 'key'>
}

db.version(1).stores({
  users: '++id, &username',
  parties: '++id, type, name, [type+name]',
  purchases: '++id, date, partyId, billNo',
  sales: '++id, date, partyId, billNo',
  expenses: '++id, date, category',
  settings: 'key',
})

export const TABLES = ['users', 'parties', 'purchases', 'sales', 'expenses', 'settings'] as const

export interface BusinessProfile {
  name: string
  owner?: string
  phone?: string
  address?: string
  gstin?: string
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const row = await db.settings.get(key)
  return row ? (row.value as T) : fallback
}

export async function setSetting(key: string, value: unknown) {
  await db.settings.put({ key, value })
}

/** Next bill number like S-0007 for the given table. */
export async function nextBillNo(kind: 'purchases' | 'sales'): Promise<string> {
  const prefix = kind === 'sales' ? 'S' : 'P'
  const key = `counter:${kind}`
  return db.transaction('rw', db.settings, async () => {
    const n = ((await getSetting<number>(key, 0)) || 0) + 1
    await setSetting(key, n)
    return `${prefix}-${String(n).padStart(4, '0')}`
  })
}
