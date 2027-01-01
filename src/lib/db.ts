// Shared data types. All data lives in the SQLite database on the server (see server/).

export type Role = 'owner' | 'staff'
export type Unit = 'ton' | 'kg'
export type PayMode = 'cash' | 'bank' | 'upi' | 'cheque'
export type PartyType = 'supplier' | 'customer'
export type ExpenseCategory = 'lorry' | 'labour' | 'other'
export type CapitalType = 'opening' | 'add' | 'withdraw'
export type PersonalType = 'deposit' | 'credit' | 'received'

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
  bankAccountId?: number
  note?: string
}

/** Shared shape for purchases and sales. `paid` = amount paid (purchase) or received (sale). */
export interface BillCharge {
  label: string
  amount: number
  /** 1 adds to the bill, −1 is deducted from it. */
  sign: 1 | -1
}

export interface DefaultCharges {
  sales: BillCharge[]
  purchases: BillCharge[]
}

export interface Trade {
  id?: number
  billNo: string
  date: string // yyyy-mm-dd
  /** When an unpaid balance is promised. */
  dueDate?: string
  partyId: number
  partyName: string
  item?: string
  vehicleNo?: string
  quantity: number
  unit: Unit
  rate: number
  /** Extra lines on the bill: driver charges added (+1), commission deducted (−1), and so on. */
  charges?: BillCharge[]
  /** quantity × rate, plus additions, minus deductions. */
  total: number
  paid: number
  balance: number
  mode: PayMode
  /** Which of the dealer's bank accounts, for bank and UPI. */
  bankAccountId?: number
  notes?: string
  /** Weighbridge: gross (lorry + wood) and tare (empty lorry), both in kg. Net = gross − tare. */
  grossWeight?: number
  tareWeight?: number
  slipNo?: string
  hasPhoto?: boolean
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
  bankAccountId?: number
  vehicleNo?: string
  notes?: string
  createdAt: number
  createdBy: string
}

/** Owner's money put into (opening, add) or taken out of (withdraw) the business. */
export interface CapitalEntry {
  id?: number
  date: string
  type: CapitalType
  /** Whose money it is, or who it was given to. */
  person?: string
  amount: number
  mode: PayMode
  bankAccountId?: number
  notes?: string
  createdAt: number
  createdBy: string
}

/** The owner's personal transaction, kept apart from the business: credits (money in), deposits (money out). */
export interface PersonalEntry {
  id?: number
  date: string
  type: PersonalType
  /** The person the money was sent to or came from. */
  person?: string
  /** For a deposit: where it was put, e.g. a bank FD or post office RD. */
  place?: string
  amount: number
  mode: PayMode
  bankAccountId?: number
  notes?: string
  createdAt: number
  createdBy: string
}

/** One of the dealer's own bank accounts. */
export interface BankAccount {
  id?: number
  /** Code from the built-in bank list (sbi, hdfc, ...) or 'other'. */
  bank: string
  bankName: string
  holder?: string
  accountNo?: string
  ifsc?: string
  branch?: string
  upiId?: string
  /** Optional uploaded logo (data URL); otherwise the built-in badge is shown. */
  logo?: string
  active: boolean
  createdAt: number
}

export interface BusinessProfile {
  name: string
  owner?: string
  phone?: string
  address?: string
  gstin?: string
}
