import { useState } from 'react'
import { createPortal } from 'react-dom'
import { Banknote, FileText, Plus, Smartphone } from 'lucide-react'
import type { BankAccount, PayMode } from '../lib/db'
import { accountDetails, accountLabel, bankInfo, bankShort, lastDigits, type PayChoice } from '../lib/banks'
import { useAllData } from '../lib/data'
import { useAuth } from '../lib/auth'
import { BankForm } from '../pages/BankAccounts'

/** The bank's logo: the uploaded image if there is one, otherwise a badge in the bank's colour. */
export function BankLogo({ account, size = 28 }: { account?: BankAccount; size?: number }) {
  if (!account) return null
  if (account.logo) return <img src={account.logo} alt={account.bankName} className="shrink-0 rounded-md object-contain bg-white border border-slate-200" style={{ width: size, height: size }} />
  const info = bankInfo(account.bank)
  const text = bankShort(account)
  return (
    <span
      className="shrink-0 inline-grid place-items-center rounded-md font-extrabold text-white leading-none tracking-tight"
      style={{ width: size, height: size, background: info?.color || '#475569', fontSize: Math.max(7, size / (text.length > 3 ? 3.6 : 2.6)) }}
      title={account.bankName}
      aria-label={account.bankName}
    >
      {text}
    </span>
  )
}

/** Shows how an entry was paid, with the bank's logo and name for bank and UPI. */
export function PayBadge({ mode, accountId, compact = false }: { mode: PayMode; accountId?: number; compact?: boolean }) {
  const data = useAllData()
  const a = accountId != null ? data?.bankAccounts.find((x) => x.id === accountId) : undefined
  if (mode === 'cash' || !a)
    return (
      <span className="inline-flex items-center gap-1.5 text-slate-700">
        {mode === 'cash' ? <Banknote size={15} className="text-brand-700" /> : mode === 'upi' ? <Smartphone size={15} className="text-violet-600" /> : mode === 'cheque' ? <FileText size={15} className="text-sky-700" /> : null}
        {mode === 'cash' ? 'Cash' : mode === 'upi' ? 'UPI' : mode === 'cheque' ? 'Cheque' : 'Bank'}
      </span>
    )
  return (
    <span className="inline-flex items-center gap-1.5 min-w-0" title={`${mode === 'upi' ? 'UPI · ' : mode === 'cheque' ? 'Cheque · ' : ''}${accountDetails(a)}`}>
      <BankLogo account={a} size={compact ? 18 : 22} />
      <span className="min-w-0 leading-tight">
        <span className="block font-medium text-slate-800 truncate">
          {compact ? bankShort(a) : a.bankName}
          {mode === 'upi' && <span className="ml-1 text-[10px] font-bold text-violet-700 bg-violet-50 rounded px-1 align-middle">UPI</span>}
          {mode === 'cheque' && <span className="ml-1 text-[10px] font-bold text-sky-700 bg-sky-50 rounded px-1 align-middle">CHQ</span>}
        </span>
        {!compact && a.accountNo && <span className="block text-[11px] text-slate-500">A/c {lastDigits(a.accountNo)}</span>}
      </span>
    </span>
  )
}


const encode = (c: PayChoice) => (c.mode === 'cash' ? 'cash' : `${c.mode}:${c.bankAccountId ?? ''}`)
const decode = (v: string): PayChoice => {
  if (v === 'cash') return { mode: 'cash' }
  const [mode, id] = v.split(':')
  return { mode: mode as PayMode, bankAccountId: id ? Number(id) : undefined }
}


/**
 * "Cash / bank" picker that names the bank account: Cash, then each saved account for bank transfer and for UPI.
 * Shows the chosen account's details (with logo) underneath.
 */
export function PaySelect({ value, onChange, label = 'Cash / bank', className = '' }: { value: PayChoice; onChange: (c: PayChoice) => void; label?: string; className?: string }) {
  const data = useAllData()
  const { isOwner } = useAuth()
  const accounts = (data?.bankAccounts || []).filter((a) => a.active || a.id === value.bankAccountId)
  const chosen = value.bankAccountId != null ? accounts.find((a) => a.id === value.bankAccountId) : undefined
  const v = encode(value)
  const [addingBank, setAddingBank] = useState(false)
  return (
    <div className={className}>
      <label className="block">
        <span className="label">{label}</span>
        <select className="input" value={v} onChange={(e) => onChange(decode(e.target.value))}>
          <option value="cash">Cash</option>
          {accounts.length > 0 && (
            <optgroup label="Bank transfer">
              {accounts.map((a) => (
                <option key={`b${a.id}`} value={`bank:${a.id}`}>
                  {a.bankName}
                  {a.accountNo ? ` · A/c ${lastDigits(a.accountNo)}` : ''}
                </option>
              ))}
            </optgroup>
          )}
          {accounts.length > 0 && (
            <optgroup label="UPI">
              {accounts.map((a) => (
                <option key={`u${a.id}`} value={`upi:${a.id}`}>
                  UPI · {accountLabel(a)}
                  {a.upiId ? ` (${a.upiId})` : ''}
                </option>
              ))}
            </optgroup>
          )}
          {accounts.length > 0 && (
            <optgroup label="Cheque">
              {accounts.map((a) => (
                <option key={`q${a.id}`} value={`cheque:${a.id}`}>
                  Cheque · {accountLabel(a)}
                </option>
              ))}
            </optgroup>
          )}
          {/* Without a saved account, or for an older entry, plain bank, UPI and cheque are still possible. */}
          {(accounts.length === 0 || v === 'bank:') && <option value="bank:">Bank (account not named)</option>}
          {(accounts.length === 0 || v === 'upi:') && <option value="upi:">UPI (account not named)</option>}
          {(accounts.length === 0 || v === 'cheque:') && <option value="cheque:">Cheque (account not named)</option>}
        </select>
      </label>
      {chosen ? (
        <div className="mt-2 flex items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          <BankLogo account={chosen} size={30} />
          <div className="min-w-0">
            <div className="font-semibold text-slate-900 text-sm truncate">{chosen.bankName}</div>
            <div className="truncate">{[chosen.accountNo && `A/c ${chosen.accountNo}`, chosen.ifsc && `IFSC ${chosen.ifsc}`, chosen.branch].filter(Boolean).join(' · ') || 'No account details saved'}</div>
            {value.mode === 'upi' && chosen.upiId && <div className="truncate">UPI ID {chosen.upiId}</div>}
            {value.mode === 'cheque' && <div className="truncate">Cheque on this account. Write the cheque number in the note.</div>}
          </div>
        </div>
      ) : null}
      {isOwner && (
        <button type="button" onClick={() => setAddingBank(true)} className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline cursor-pointer">
          <Plus size={13} /> {accounts.length ? 'Add another bank account' : 'Add your bank account to pick it here'}
        </button>
      )}
      {!isOwner && value.mode !== 'cash' && accounts.length === 0 && <p className="mt-1 text-xs text-slate-500">Ask the owner to add the bank accounts so you can name the account.</p>}
      {/* A portal keeps the bank form out of the entry form it is opened from. */}
      {addingBank && createPortal(<BankForm account={null} onClose={() => setAddingBank(false)} />, document.body)}
    </div>
  )
}
