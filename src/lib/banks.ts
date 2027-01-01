import type { BankAccount, PayMode } from './db'

/** Indian banks, grouped as in the bank picker. The badge colours are each bank's main colour; no logo files are copied, so it all works offline. */
export interface BankInfo {
  code: string
  name: string
  short: string
  color: string
  ifsc: string
  group: string
}

export const BANK_GROUPS = ['Public sector banks', 'Private banks', 'Small finance banks', 'Payments banks', 'Co-operative and rural banks'] as const

export const BANKS: BankInfo[] = [
  // Public sector banks
  { code: 'sbi', name: 'State Bank of India', short: 'SBI', color: '#22409a', ifsc: 'SBIN', group: 'Public sector banks' },
  { code: 'pnb', name: 'Punjab National Bank', short: 'PNB', color: '#a2185b', ifsc: 'PUNB', group: 'Public sector banks' },
  { code: 'bob', name: 'Bank of Baroda', short: 'BOB', color: '#f26522', ifsc: 'BARB', group: 'Public sector banks' },
  { code: 'canara', name: 'Canara Bank', short: 'CNRB', color: '#0091d5', ifsc: 'CNRB', group: 'Public sector banks' },
  { code: 'union', name: 'Union Bank of India', short: 'UBI', color: '#d71f26', ifsc: 'UBIN', group: 'Public sector banks' },
  { code: 'boi', name: 'Bank of India', short: 'BOI', color: '#f58220', ifsc: 'BKID', group: 'Public sector banks' },
  { code: 'indian', name: 'Indian Bank', short: 'IB', color: '#1d3f8f', ifsc: 'IDIB', group: 'Public sector banks' },
  { code: 'central', name: 'Central Bank of India', short: 'CBI', color: '#c8102e', ifsc: 'CBIN', group: 'Public sector banks' },
  { code: 'iob', name: 'Indian Overseas Bank', short: 'IOB', color: '#0a4ea2', ifsc: 'IOBA', group: 'Public sector banks' },
  { code: 'uco', name: 'UCO Bank', short: 'UCO', color: '#1c4b9b', ifsc: 'UCBA', group: 'Public sector banks' },
  { code: 'bom', name: 'Bank of Maharashtra', short: 'BOM', color: '#d2232a', ifsc: 'MAHB', group: 'Public sector banks' },
  { code: 'psb', name: 'Punjab & Sind Bank', short: 'PSB', color: '#0f7a3d', ifsc: 'PSIB', group: 'Public sector banks' },
  // Private banks
  { code: 'hdfc', name: 'HDFC Bank', short: 'HDFC', color: '#004c8f', ifsc: 'HDFC', group: 'Private banks' },
  { code: 'icici', name: 'ICICI Bank', short: 'ICICI', color: '#ae282e', ifsc: 'ICIC', group: 'Private banks' },
  { code: 'axis', name: 'Axis Bank', short: 'AXIS', color: '#97144d', ifsc: 'UTIB', group: 'Private banks' },
  { code: 'kotak', name: 'Kotak Mahindra Bank', short: 'KOTAK', color: '#ed1c24', ifsc: 'KKBK', group: 'Private banks' },
  { code: 'indusind', name: 'IndusInd Bank', short: 'IIB', color: '#8b1d24', ifsc: 'INDB', group: 'Private banks' },
  { code: 'yes', name: 'Yes Bank', short: 'YES', color: '#0060aa', ifsc: 'YESB', group: 'Private banks' },
  { code: 'idfc', name: 'IDFC First Bank', short: 'IDFC', color: '#9c1d26', ifsc: 'IDFB', group: 'Private banks' },
  { code: 'idbi', name: 'IDBI Bank', short: 'IDBI', color: '#00836c', ifsc: 'IBKL', group: 'Private banks' },
  { code: 'federal', name: 'Federal Bank', short: 'FED', color: '#00387a', ifsc: 'FDRL', group: 'Private banks' },
  { code: 'sib', name: 'South Indian Bank', short: 'SIB', color: '#c4161c', ifsc: 'SIBL', group: 'Private banks' },
  { code: 'kvb', name: 'Karur Vysya Bank', short: 'KVB', color: '#16794a', ifsc: 'KVBL', group: 'Private banks' },
  { code: 'cub', name: 'City Union Bank', short: 'CUB', color: '#b11f24', ifsc: 'CIUB', group: 'Private banks' },
  { code: 'tmb', name: 'Tamilnad Mercantile Bank', short: 'TMB', color: '#1b3c8c', ifsc: 'TMBL', group: 'Private banks' },
  { code: 'lvb', name: 'DBS Bank (Lakshmi Vilas)', short: 'DBS', color: '#e4002b', ifsc: 'DBSS', group: 'Private banks' },
  { code: 'karnataka', name: 'Karnataka Bank', short: 'KBL', color: '#7b2a83', ifsc: 'KARB', group: 'Private banks' },
  { code: 'rbl', name: 'RBL Bank', short: 'RBL', color: '#21409a', ifsc: 'RATN', group: 'Private banks' },
  { code: 'bandhan', name: 'Bandhan Bank', short: 'BDBL', color: '#e2231a', ifsc: 'BDBL', group: 'Private banks' },
  { code: 'dcb', name: 'DCB Bank', short: 'DCB', color: '#0067a5', ifsc: 'DCBL', group: 'Private banks' },
  { code: 'csb', name: 'CSB Bank', short: 'CSB', color: '#0b6b3a', ifsc: 'CSBK', group: 'Private banks' },
  { code: 'dhanlaxmi', name: 'Dhanlaxmi Bank', short: 'DLB', color: '#7a1e3e', ifsc: 'DLXB', group: 'Private banks' },
  { code: 'jk', name: 'Jammu & Kashmir Bank', short: 'J&K', color: '#00695c', ifsc: 'JAKA', group: 'Private banks' },
  { code: 'nainital', name: 'Nainital Bank', short: 'NTB', color: '#1f4e9a', ifsc: 'NTBL', group: 'Private banks' },
  { code: 'sc', name: 'Standard Chartered', short: 'SC', color: '#0473ea', ifsc: 'SCBL', group: 'Private banks' },
  { code: 'hsbc', name: 'HSBC', short: 'HSBC', color: '#db0011', ifsc: 'HSBC', group: 'Private banks' },
  // Small finance banks
  { code: 'au', name: 'AU Small Finance Bank', short: 'AU', color: '#6d2077', ifsc: 'AUBL', group: 'Small finance banks' },
  { code: 'equitas', name: 'Equitas Small Finance Bank', short: 'EQ', color: '#f7941d', ifsc: 'ESFB', group: 'Small finance banks' },
  { code: 'ujjivan', name: 'Ujjivan Small Finance Bank', short: 'UJJ', color: '#00529b', ifsc: 'UJVN', group: 'Small finance banks' },
  { code: 'jana', name: 'Jana Small Finance Bank', short: 'JANA', color: '#00a54f', ifsc: 'JSFB', group: 'Small finance banks' },
  { code: 'suryoday', name: 'Suryoday Small Finance Bank', short: 'SSFB', color: '#f58220', ifsc: 'SURY', group: 'Small finance banks' },
  { code: 'esaf', name: 'ESAF Small Finance Bank', short: 'ESAF', color: '#e2231a', ifsc: 'ESMF', group: 'Small finance banks' },
  { code: 'utkarsh', name: 'Utkarsh Small Finance Bank', short: 'USFB', color: '#5b2c83', ifsc: 'UTKS', group: 'Small finance banks' },
  { code: 'capital', name: 'Capital Small Finance Bank', short: 'CSFB', color: '#1e5aa8', ifsc: 'CLBL', group: 'Small finance banks' },
  { code: 'unity', name: 'Unity Small Finance Bank', short: 'UNITY', color: '#1c3f94', ifsc: 'UNBA', group: 'Small finance banks' },
  { code: 'shivalik', name: 'Shivalik Small Finance Bank', short: 'SHIV', color: '#e85d24', ifsc: 'SMCB', group: 'Small finance banks' },
  // Payments banks
  { code: 'post', name: 'India Post Payments Bank', short: 'IPPB', color: '#d71920', ifsc: 'IPOS', group: 'Payments banks' },
  { code: 'airtel', name: 'Airtel Payments Bank', short: 'AIRTEL', color: '#e40000', ifsc: 'AIRP', group: 'Payments banks' },
  { code: 'fino', name: 'Fino Payments Bank', short: 'FINO', color: '#00a0e3', ifsc: 'FINO', group: 'Payments banks' },
  { code: 'jio', name: 'Jio Payments Bank', short: 'JIO', color: '#0f3cc9', ifsc: 'JIOP', group: 'Payments banks' },
  // Co-operative and rural banks
  { code: 'tnsc', name: 'Tamil Nadu State Apex Co-op Bank', short: 'TNSC', color: '#14532d', ifsc: 'TNSC', group: 'Co-operative and rural banks' },
  { code: 'dccb', name: 'District Central Co-op Bank', short: 'DCCB', color: '#166534', ifsc: '', group: 'Co-operative and rural banks' },
  { code: 'grama', name: 'Tamil Nadu Grama Bank', short: 'TNGB', color: '#0e7490', ifsc: '', group: 'Co-operative and rural banks' },
  { code: 'coop', name: 'Co-operative Bank', short: 'CO-OP', color: '#475569', ifsc: '', group: 'Co-operative and rural banks' },
]

export const bankInfo = (code?: string): BankInfo | undefined => BANKS.find((b) => b.code === code)

/** Guess the bank from an IFSC code (first 4 letters). */
export const bankFromIfsc = (ifsc: string) => (ifsc.length >= 4 ? BANKS.find((b) => b.ifsc && b.ifsc === ifsc.slice(0, 4).toUpperCase()) : undefined)

/** Short name for lists, e.g. "SBI". */
export function bankShort(a: BankAccount) {
  const info = bankInfo(a.bank)
  if (info) return info.short
  const words = a.bankName.split(/\s+/).filter((w) => !/^(bank|of|the|ltd\.?|limited)$/i.test(w))
  return (words.length > 1 ? words.map((w) => w[0]).join('') : words[0] || a.bankName).slice(0, 5).toUpperCase()
}

export const lastDigits = (no?: string) => (no ? `••${no.slice(-4)}` : '')

/** "SBI ••6789" for lists and exports. */
export const accountLabel = (a: BankAccount) => [bankShort(a), lastDigits(a.accountNo)].filter(Boolean).join(' ')

/** "State Bank of India, A/c 30123456789, IFSC SBIN0001234, Salem" for bills and details. */
export const accountDetails = (a: BankAccount) =>
  [a.bankName, a.accountNo && `A/c ${a.accountNo}`, a.ifsc && `IFSC ${a.ifsc}`, a.branch && `${a.branch} branch`].filter(Boolean).join(', ')

const MODE = { cash: 'Cash', bank: 'Bank', upi: 'UPI', cheque: 'Cheque' } as const

/** How an entry was paid, naming the bank account: "Cash", "Bank · SBI ••6789", "UPI · HDFC ••1234". */
export function payLabel(mode: PayMode, accountId: number | undefined, accounts: BankAccount[] | undefined) {
  const a = accountId != null ? accounts?.find((x) => x.id === accountId) : undefined
  return a && mode !== 'cash' ? `${MODE[mode]} · ${accountLabel(a)}` : MODE[mode]
}

/** What a "Cash / bank" picker holds: the mode and, for bank, UPI or cheque, which account. */
export interface PayChoice {
  mode: PayMode
  bankAccountId?: number
}

/** Default choice for a new entry: cash. */
export const CASH: PayChoice = { mode: 'cash' }
