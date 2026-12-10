// Shared data types. All data lives in the SQLite database on the server (see server/).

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

export interface BusinessProfile {
  name: string
  owner?: string
  phone?: string
  address?: string
  gstin?: string
}
