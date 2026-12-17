import type { BankAccount, PayMode } from './db'

/** Common Indian banks. The badge colours are each bank's main colour; no logo files are copied, so it all works offline. */
export interface BankInfo {
  code: string
  name: string
  short: string
  color: string
  ifsc: string
}

export const BANKS: BankInfo[] = [
  { code: 'sbi', name: 'State Bank of India', short: 'SBI', color: '#22409a', ifsc: 'SBIN' },
  { code: 'hdfc', name: 'HDFC Bank', short: 'HDFC', color: '#004c8f', ifsc: 'HDFC' },
  { code: 'icici', name: 'ICICI Bank', short: 'ICICI', color: '#ae282e', ifsc: 'ICIC' },
  { code: 'axis', name: 'Axis Bank', short: 'AXIS', color: '#97144d', ifsc: 'UTIB' },
  { code: 'kotak', name: 'Kotak Mahindra Bank', short: 'KOTAK', color: '#ed1c24', ifsc: 'KKBK' },
  { code: 'iob', name: 'Indian Overseas Bank', short: 'IOB', color: '#0a4ea2', ifsc: 'IOBA' },
  { code: 'indian', name: 'Indian Bank', short: 'IB', color: '#1d3f8f', ifsc: 'IDIB' },
  { code: 'canara', name: 'Canara Bank', short: 'CNRB', color: '#0091d5', ifsc: 'CNRB' },
  { code: 'bob', name: 'Bank of Baroda', short: 'BOB', color: '#f26522', ifsc: 'BARB' },
  { code: 'pnb', name: 'Punjab National Bank', short: 'PNB', color: '#a2185b', ifsc: 'PUNB' },
  { code: 'union', name: 'Union Bank of India', short: 'UBI', color: '#d71f26', ifsc: 'UBIN' },
  { code: 'boi', name: 'Bank of India', short: 'BOI', color: '#f58220', ifsc: 'BKID' },
  { code: 'central', name: 'Central Bank of India', short: 'CBI', color: '#c8102e', ifsc: 'CBIN' },
  { code: 'kvb', name: 'Karur Vysya Bank', short: 'KVB', color: '#16794a', ifsc: 'KVBL' },
  { code: 'cub', name: 'City Union Bank', short: 'CUB', color: '#b11f24', ifsc: 'CIUB' },
  { code: 'tmb', name: 'Tamilnad Mercantile Bank', short: 'TMB', color: '#1b3c8c', ifsc: 'TMBL' },
  { code: 'lvb', name: 'DBS Bank (Lakshmi Vilas)', short: 'DBS', color: '#e4002b', ifsc: 'DBSS' },
  { code: 'federal', name: 'Federal Bank', short: 'FED', color: '#00387a', ifsc: 'FDRL' },
  { code: 'idbi', name: 'IDBI Bank', short: 'IDBI', color: '#00836c', ifsc: 'IBKL' },
  { code: 'yes', name: 'Yes Bank', short: 'YES', color: '#0060aa', ifsc: 'YESB' },
  { code: 'indusind', name: 'IndusInd Bank', short: 'IIB', color: '#8b1d24', ifsc: 'INDB' },
  { code: 'idfc', name: 'IDFC First Bank', short: 'IDFC', color: '#9c1d26', ifsc: 'IDFB' },
  { code: 'equitas', name: 'Equitas Small Finance Bank', short: 'EQ', color: '#f7941d', ifsc: 'ESFB' },
  { code: 'post', name: 'India Post Payments Bank', short: 'IPPB', color: '#d71920', ifsc: 'IPOS' },
  { code: 'coop', name: 'Co-operative Bank', short: 'CO-OP', color: '#475569', ifsc: '' },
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

const MODE = { cash: 'Cash', bank: 'Bank', upi: 'UPI' } as const

/** How an entry was paid, naming the bank account: "Cash", "Bank · SBI ••6789", "UPI · HDFC ••1234". */
export function payLabel(mode: PayMode, accountId: number | undefined, accounts: BankAccount[] | undefined) {
  const a = accountId != null ? accounts?.find((x) => x.id === accountId) : undefined
  return a && mode !== 'cash' ? `${MODE[mode]} · ${accountLabel(a)}` : MODE[mode]
}

/** What a "Cash / bank" picker holds: the mode and, for bank or UPI, which account. */
export interface PayChoice {
  mode: PayMode
  bankAccountId?: number
}

/** Default choice for a new entry: cash. */
export const CASH: PayChoice = { mode: 'cash' }
