// Small shared cache of server data. Screens read it with hooks; any change calls refresh() so every screen updates.
import { useEffect, useSyncExternalStore } from 'react'
import { api, getToken } from './api'
import type { BankAccount, BusinessProfile, CapitalEntry, Expense, Party, PersonalEntry, Trade } from './db'

export interface AllData {
  parties: Party[]
  purchases: Trade[]
  sales: Trade[]
  expenses: Expense[]
  /** Empty for staff: only the owner sees capital and the cash balance. */
  capital: CapitalEntry[]
  /** The owner's personal transactions (empty for staff). */
  personal: PersonalEntry[]
  /** The dealer's bank accounts, for picking on bank and UPI entries. */
  bankAccounts: BankAccount[]
}

interface State {
  data?: AllData
  business: BusinessProfile
  version: number
}

let state: State = { business: { name: 'Wood Dealer' }, version: 0 }
const subs = new Set<() => void>()
const emit = (next: Partial<State>) => {
  state = { ...state, ...next, version: state.version + 1 }
  subs.forEach((f) => f())
}
const subscribe = (f: () => void) => {
  subs.add(f)
  return () => subs.delete(f)
}

let inflight: Promise<void> | null = null
/**
 * Loads the data again. Calls made while a load is running share it, unless fresh is set: after a change or a sign-in
 * the running load may hold the old data, so a new one starts and the old answer is dropped.
 */
export function refresh(fresh = false): Promise<void> {
  const token = getToken()
  if (!token) return Promise.resolve()
  if (inflight && !fresh) return inflight
  const load: Promise<void> = Promise.all([api<AllData>('/data'), api<BusinessProfile>('/settings/business')])
    .then(([data, business]) => {
      if (inflight === load && getToken() === token) emit({ data, business })
    })
    .catch(() => {})
    .finally(() => {
      if (inflight === load) inflight = null
    })
  inflight = load
  return load
}

export function clearStore() {
  emit({ data: undefined, business: { name: 'Wood Dealer' } })
}

export function setBusiness(business: BusinessProfile) {
  emit({ business })
}

/** Run a change on the server, then reload the shared data. */
export async function mutate<T>(fn: () => Promise<T>): Promise<T> {
  const r = await fn()
  await refresh(true)
  return r
}

export function useStore() {
  const s = useSyncExternalStore(subscribe, () => state)
  useEffect(() => {
    if (!s.data) refresh()
  }, [s.data])
  return s
}

export const useBusiness = () => useStore().business
export const getBusiness = () => state.business
export const getBankAccounts = () => state.data?.bankAccounts || []
