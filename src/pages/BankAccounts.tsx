import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Banknote, Copy, Landmark, Pencil, Plus, Trash2, Upload, X } from 'lucide-react'
import type { BankAccount } from '../lib/db'
import { api } from '../lib/api'
import { mutate } from '../lib/store'
import { round2, money } from '../lib/format'
import { BANK_GROUPS, BANKS, bankFromIfsc, bankInfo } from '../lib/banks'
import { compressImage } from '../lib/image'
import type { CashRow } from '../lib/data'
import { Badge, Field, Modal, useUi } from '../components/ui'
import { SectionCard } from '../components/Layout'
import { BankLogo } from '../components/Bank'

/** The owner's bank accounts with their balance from the cash book. */
export function BankAccountsSection({ accounts, rows, title = 'Bank accounts', cash }: { accounts: BankAccount[]; rows: Pick<CashRow, 'mode' | 'bankAccountId' | 'amount'>[]; title?: string; cash?: number }) {
  const { confirm, toast } = useUi()
  const [params, setParams] = useSearchParams()
  // "Add your bank account" links from the entry forms open the form straight away.
  const [editing, setEditing] = useState<BankAccount | null | undefined>(() => (params.get('bank') === 'new' ? null : undefined))
  useEffect(() => {
    if (params.get('bank')) {
      const next = new URLSearchParams(params)
      next.delete('bank')
      setParams(next, { replace: true })
    }
  }, [params, setParams])

  const balanceOf = (id?: number) => round2(rows.filter((r) => r.bankAccountId === id).reduce((a, r) => a + r.amount, 0))
  const unnamed = round2(rows.filter((r) => r.mode !== 'cash' && r.bankAccountId == null).reduce((a, r) => a + r.amount, 0))

  const remove = async (a: BankAccount) => {
    if (await confirm({ title: 'Delete bank account?', message: `${a.bankName}${a.accountNo ? ` (A/c ${a.accountNo})` : ''} will be removed.`, confirmText: 'Delete', danger: true })) {
      try {
        await mutate(() => api(`/bank-accounts/${a.id}`, { method: 'DELETE' }))
        toast('Bank account deleted')
      } catch (e) {
        toast((e as Error).message, 'error')
      }
    }
  }

  return (
    <SectionCard
      title={title}
      className="mb-5"
      action={
        <button className="btn-secondary btn-sm" onClick={() => setEditing(null)}>
          <Plus size={14} /> Add bank account
        </button>
      }
    >
      {cash !== undefined && (
        <div className="px-3 sm:px-4 pt-3 sm:pt-4">
          <div className="rounded-2xl border border-slate-200 p-4 flex items-center gap-3">
            <span className="size-11 shrink-0 rounded-md grid place-items-center bg-brand-50 text-brand-700">
              <Banknote size={22} />
            </span>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-slate-900">Cash in hand</div>
              <div className="text-xs text-slate-500">Not in any bank</div>
            </div>
            <div className={`font-bold tabular-nums ${cash < 0 ? 'text-red-600' : 'text-slate-900'}`}>{money(cash)}</div>
          </div>
        </div>
      )}
      {accounts.length === 0 ? (
        <div className="p-6 text-center text-sm text-slate-500">
          <Landmark className="mx-auto mb-2 text-slate-300" size={28} />
          Add your bank accounts to pick the bank by name on every bank or UPI entry.
          <div className="mt-3">
            <button className="btn-primary" onClick={() => setEditing(null)}>
              <Plus size={16} /> Add bank account
            </button>
          </div>
        </div>
      ) : (
        <div className="p-3 sm:p-4 grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {accounts.map((a) => {
            const bal = balanceOf(a.id)
            return (
              <div key={a.id} className={`rounded-2xl border p-4 ${a.active ? 'border-slate-200 bg-white' : 'border-dashed border-slate-300 bg-slate-50 opacity-75'}`}>
                <div className="flex items-start gap-3">
                  <BankLogo account={a} size={44} />
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{a.bankName}</div>
                    <div className="text-xs text-slate-500 truncate">{a.branch ? `${a.branch} branch` : 'Branch not set'}</div>
                  </div>
                  {!a.active && <Badge>Not in use</Badge>}
                </div>
                <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                  {a.holder && <Detail k="Name" v={a.holder} />}
                  <Detail k="A/c no" v={a.accountNo || '—'} copy={!!a.accountNo} />
                  <Detail k="IFSC" v={a.ifsc || '—'} copy={!!a.ifsc} />
                  {a.upiId && <Detail k="UPI ID" v={a.upiId} copy />}
                </dl>
                <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] uppercase tracking-wide text-slate-500 font-semibold">Balance in app</div>
                    <div className={`font-bold tabular-nums ${bal < 0 ? 'text-red-600' : 'text-slate-900'}`}>{money(bal)}</div>
                  </div>
                  <div className="flex gap-0.5">
                    <button className="icon-btn" onClick={() => setEditing(a)} title="Edit" aria-label="Edit">
                      <Pencil size={16} />
                    </button>
                    <button className="icon-btn hover:text-red-600 hover:bg-red-50" onClick={() => remove(a)} title="Delete" aria-label="Delete">
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
          {Math.abs(unnamed) > 0.004 && (
            <div className="rounded-2xl border border-dashed border-slate-300 p-4 text-sm text-slate-600">
              <div className="font-semibold text-slate-800">Bank / UPI / cheque, account not named</div>
              <div className="text-xs mt-1">Older entries saved before the bank accounts were added. Edit an entry to pick its bank.</div>
              <div className="mt-3 font-bold tabular-nums">{money(unnamed)}</div>
            </div>
          )}
        </div>
      )}
      {editing !== undefined && <BankForm account={editing} onClose={() => setEditing(undefined)} />}
    </SectionCard>
  )
}

function Detail({ k, v, copy }: { k: string; v: string; copy?: boolean }) {
  const { toast } = useUi()
  return (
    <>
      <dt className="text-slate-500">{k}</dt>
      <dd className="font-medium text-slate-800 tabular-nums flex items-center gap-1 min-w-0">
        <span className="truncate">{v}</span>
        {copy && (
          <button
            type="button"
            className="text-slate-400 hover:text-brand-700 cursor-pointer"
            title={`Copy ${k}`}
            aria-label={`Copy ${k}`}
            onClick={() => navigator.clipboard?.writeText(v).then(() => toast(`${k} copied`), () => {})}
          >
            <Copy size={12} />
          </button>
        )}
      </dd>
    </>
  )
}

export function BankForm({ account, onClose }: { account: BankAccount | null; onClose: () => void }) {
  const { toast } = useUi()
  const [f, setF] = useState({
    bank: account?.bank || 'sbi',
    bankName: account?.bankName || BANKS[0].name,
    holder: account?.holder || '',
    accountNo: account?.accountNo || '',
    ifsc: account?.ifsc || '',
    branch: account?.branch || '',
    upiId: account?.upiId || '',
    logo: account?.logo || '',
    active: account?.active ?? true,
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  const preview: BankAccount = { ...f, createdAt: 0, logo: f.logo || undefined }

  const pickBank = (code: string) => {
    const info = bankInfo(code)
    setF({ ...f, bank: code, bankName: info ? info.name : f.bank === 'other' ? f.bankName : '' })
  }
  const onIfsc = (v: string) => {
    const ifsc = v.toUpperCase().replace(/\s/g, '').slice(0, 11)
    // Typing the IFSC picks the bank when it is one we know.
    const guess = !account && f.bank === 'sbi' && !f.ifsc ? bankFromIfsc(ifsc) : undefined
    setF({ ...f, ifsc, ...(guess ? { bank: guess.code, bankName: guess.name } : {}) })
  }
  const pickLogo = async (file?: File) => {
    if (!file) return
    try {
      setF({ ...f, logo: await compressImage(file, 160, 0.85) })
    } catch {
      toast('Could not read that image', 'error')
    }
  }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    // Opened from inside another form (an entry's "Add bank account"): do not submit that one too.
    e.stopPropagation()
    if (!f.bankName.trim()) return setErr('Bank name is required')
    setBusy(true)
    try {
      const body = { ...f, bankName: f.bankName.trim() }
      await mutate(() => (account?.id ? api(`/bank-accounts/${account.id}`, { method: 'PUT', body }) : api('/bank-accounts', { body })))
      toast(account?.id ? 'Bank account updated' : `${f.bankName} added`)
      onClose()
    } catch (e2) {
      setErr((e2 as Error).message)
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={account ? 'Edit bank account' : 'Add bank account'}
      footer={
        <>
          <button className="btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" form="bank-form" disabled={busy}>
            {busy ? 'Saving…' : 'Save'}
          </button>
        </>
      }
    >
      <form id="bank-form" onSubmit={submit} className="grid grid-cols-2 gap-4">
        <div className="col-span-2 flex items-center gap-3 rounded-2xl bg-slate-50 border border-slate-200 p-3">
          <BankLogo account={preview} size={48} />
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-slate-900 truncate">{f.bankName || 'Bank name'}</div>
            <div className="text-xs text-slate-500 truncate">{[f.accountNo && `A/c ${f.accountNo}`, f.ifsc && `IFSC ${f.ifsc}`, f.branch].filter(Boolean).join(' · ') || 'Account details'}</div>
          </div>
          <label className="btn-secondary btn-sm cursor-pointer" title="Use your own logo image">
            <Upload size={14} /> Logo
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => pickLogo(e.target.files?.[0])} />
          </label>
          {f.logo && (
            <button type="button" className="icon-btn" onClick={() => setF({ ...f, logo: '' })} title="Use the built-in badge" aria-label="Remove logo">
              <X size={16} />
            </button>
          )}
        </div>
        <Field label="Bank *" className="col-span-2 sm:col-span-1">
          <select className="input" value={f.bank} onChange={(e) => pickBank(e.target.value)}>
            {BANK_GROUPS.map((g) => (
              <optgroup key={g} label={g}>
                {BANKS.filter((b) => b.group === g).map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.name}
                  </option>
                ))}
              </optgroup>
            ))}
            <option value="other">Other bank (type the name)…</option>
          </select>
        </Field>
        <Field label="Bank name (shown on entries) *" className="col-span-2 sm:col-span-1">
          <input className="input" value={f.bankName} onChange={set('bankName')} placeholder="e.g. Salem Co-operative Bank" required />
        </Field>
        <Field label="Account holder name" className="col-span-2">
          <input className="input" value={f.holder} onChange={set('holder')} placeholder="As in the passbook" />
        </Field>
        <Field label="Account number">
          <input className="input tabular-nums" inputMode="numeric" value={f.accountNo} onChange={set('accountNo')} placeholder="e.g. 30123456789" />
        </Field>
        <Field label="IFSC">
          <input className="input uppercase" value={f.ifsc} onChange={(e) => onIfsc(e.target.value)} placeholder="e.g. SBIN0001234" />
        </Field>
        <Field label="Branch">
          <input className="input" value={f.branch} onChange={set('branch')} placeholder="e.g. Salem Main" />
        </Field>
        <Field label="UPI ID">
          <input className="input" value={f.upiId} onChange={set('upiId')} placeholder="e.g. ravitimber@sbi" />
        </Field>
        <label className="col-span-2 flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" className="size-4 accent-brand-700" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
          In use (show this account when picking a bank)
        </label>
        {err && <div className="col-span-2 text-sm text-red-700 bg-red-50 rounded-xl px-3 py-2">{err}</div>}
      </form>
    </Modal>
  )
}
