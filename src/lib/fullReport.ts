// The full backup report: every part of the accounts in one PDF, Excel workbook or print-out.
import type { ExportSpec } from './export'
import { cashBook, cashSummary, groupByPeriod, outstanding, PERSONAL_KIND_LABELS, personalBook, personalSummary, stockTons, sum, totalsFor, type AllData, type CashRow, type PersonalRow } from './data'
import { accountLabel, payLabel } from './banks'
import { CATEGORY_LABELS, fmtMonth, inRange, money, round2, toTons, type DateRange, fmtDate, paymentDates } from './format'
import type { Expense, Trade } from './db'
import { CASH_KIND_LABELS } from './data'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Spec = ExportSpec<any>
const rs = (n: number) => money(n).replace('₹', 'Rs ')

export function fullReport(d: AllData, range: DateRange, periodLabel: string): Spec[] {
  const r = { from: range.from, to: range.to }
  const banks = d.bankAccounts
  const by = (mode: Trade['mode'], id?: number) => payLabel(mode, id, banks)
  const t = totalsFor(d, r)
  const allCash = cashBook(d)
  const cash = cashSummary(allCash)
  const cust = outstanding(d, 'customer')
  const supp = outstanding(d, 'supplier')
  const sub = `Period: ${periodLabel}`

  const tradeSpec = (kind: 'purchases' | 'sales'): Spec => {
    const rows = d[kind].filter((x) => inRange(x.date, r)).slice().reverse()
    const paid = kind === 'sales' ? 'Received' : 'Paid'
    return {
      title: kind === 'sales' ? 'Sales' : 'Purchases',
      subtitle: sub,
      filename: kind,
      landscape: true,
      rows,
      columns: [
        { header: 'Date', value: (x: Trade) => x.date, type: 'date' },
        { header: 'Bill No', value: (x: Trade) => x.billNo },
        { header: kind === 'sales' ? 'Customer' : 'Supplier', value: (x: Trade) => x.partyName },
        { header: 'Item', value: (x: Trade) => x.item || '' },
        { header: 'Lorry No', value: (x: Trade) => x.vehicleNo || '' },
        { header: 'Net kg', value: (x: Trade) => (x.grossWeight != null ? x.grossWeight - (x.tareWeight || 0) : ''), type: 'number' },
        { header: 'Qty', value: (x: Trade) => `${x.quantity} ${x.unit}` },
        { header: 'Rate', value: (x: Trade) => x.rate, type: 'money' },
        { header: 'Charges', value: (x: Trade) => (x.charges || []).map((c) => `${c.sign === 1 ? '+' : '-'} ${c.label} ${c.amount}`).join(', ') },
        { header: 'Total', value: (x: Trade) => x.total, type: 'money' },
        { header: paid, value: (x: Trade) => x.paid, type: 'money' },
        { header: 'Balance', value: (x: Trade) => x.balance, type: 'money' },
        { header: 'Payment date', value: (x: Trade) => paymentDates(x).map(fmtDate).join(', ') },
        { header: 'Date to pay', value: (x: Trade) => (x.dueDate ? fmtDate(x.dueDate) : '') },
        { header: 'Paid by', value: (x: Trade) => (x.payments.length ? by(x.payments[x.payments.length - 1].mode, x.payments[x.payments.length - 1].bankAccountId) : '') },
      ],
      totals: { Date: 'Total', Total: sum(rows, (x) => x.total), [paid]: sum(rows, (x) => x.paid), Balance: sum(rows, (x) => x.balance) },
      summary: [
        ['Entries', String(rows.length)],
        ['Quantity', `${round2(sum(rows, (x) => toTons(x.quantity, x.unit)))} ton`],
        ['Total', rs(sum(rows, (x) => x.total))],
      ],
    }
  }

  type PayRow = { date: string; billNo: string; party: string; kind: string; by: string; amount: number; note: string }
  const payRows: PayRow[] = []
  for (const [kind, list] of [['Received from customer', d.sales], ['Paid to supplier', d.purchases]] as const)
    for (const x of list) for (const p of x.payments) if (inRange(p.date, r)) payRows.push({ date: p.date, billNo: x.billNo, party: x.partyName, kind, by: by(p.mode, p.bankAccountId), amount: p.amount, note: p.note || '' })
  payRows.sort((a, b) => a.date.localeCompare(b.date))

  const expenses = d.expenses.filter((x) => inRange(x.date, r)).slice().reverse()
  const allPersonal = personalBook(d)
  const personal = allPersonal.filter((x) => inRange(x.date, r))
  const cap = personalSummary(allPersonal)
  const book = allCash.filter((x) => inRange(x.date, r))
  const months = groupByPeriod(d, r, 'month').slice().reverse()

  return [
    {
      title: 'Summary',
      subtitle: sub,
      filename: 'summary',
      rows: [
        ['Sales', t.sales],
        ['Received from customers (on these sales)', t.salesReceived],
        ['Purchases', t.purchases],
        ['Paid to suppliers (on these purchases)', t.purchasesPaid],
        ['Lorry charges', t.lorry],
        ['Labour charges', t.labour],
        ['Other expenses', t.other],
        ['Profit / loss (sales - purchases - lorry - labour - other)', t.profit],
        ['Customer outstanding (today)', sum(cust, (x) => x.balance)],
        ['Supplier outstanding (today)', sum(supp, (x) => x.balance)],
        ['Business cash in hand (today)', cash.balance],
        ['  Cash in hand', cash.byMode.cash],
        ['  Bank', cash.byMode.bank],
        ['  UPI', cash.byMode.upi],
        ['  Cheque', cash.byMode.cheque],
        ...banks.map((a) => [`  ${a.bankName}${a.accountNo ? ` A/c ${a.accountNo}` : ''}`, round2(allCash.filter((x) => x.bankAccountId === a.id).reduce((s, x) => s + x.amount, 0))] as [string, number]),
        ...(d.capital.length || d.personal?.length ? ([['Capital balance (today, personal)', cap.balance]] as [string, number][]) : []),
      ],
      columns: [
        { header: 'Item', value: (x: [string, number]) => x[0] },
        { header: 'Amount (Rs)', value: (x: [string, number]) => x[1], type: 'money' },
      ],
      summary: [
        ['Wood in stock', `${stockTons(d)} ton`],
        ['Sales entries', String(d.sales.filter((x) => inRange(x.date, r)).length)],
        ['Purchase entries', String(d.purchases.filter((x) => inRange(x.date, r)).length)],
      ],
    },
    tradeSpec('purchases'),
    tradeSpec('sales'),
    {
      title: 'Bill payments',
      subtitle: `${sub} · every amount received from customers and paid to suppliers`,
      filename: 'bill-payments',
      rows: payRows,
      columns: [
        { header: 'Date', value: (x: PayRow) => x.date, type: 'date' },
        { header: 'Type', value: (x: PayRow) => x.kind },
        { header: 'Bill No', value: (x: PayRow) => x.billNo },
        { header: 'Party', value: (x: PayRow) => x.party },
        { header: 'Cash / bank', value: (x: PayRow) => x.by },
        { header: 'Note', value: (x: PayRow) => x.note },
        { header: 'Amount', value: (x: PayRow) => x.amount, type: 'money' },
      ],
      summary: [
        ['Received', rs(sum(payRows.filter((x) => x.kind.startsWith('Received')), (x) => x.amount))],
        ['Paid', rs(sum(payRows.filter((x) => x.kind.startsWith('Paid')), (x) => x.amount))],
      ],
    },
    {
      title: 'Outgoing payments',
      subtitle: `${sub} · lorry, labour and other`,
      filename: 'outgoing-payments',
      rows: expenses,
      columns: [
        { header: 'Date', value: (x: Expense) => x.date, type: 'date' },
        { header: 'Type', value: (x: Expense) => CATEGORY_LABELS[x.category] },
        { header: 'Paid to', value: (x: Expense) => x.paidTo },
        { header: 'Cash / bank', value: (x: Expense) => by(x.mode, x.bankAccountId) },
        { header: 'Vehicle', value: (x: Expense) => x.vehicleNo || '' },
        { header: 'Note', value: (x: Expense) => x.notes || '' },
        { header: 'Amount', value: (x: Expense) => x.amount, type: 'money' },
      ],
      totals: { Date: 'Total', Amount: sum(expenses, (x) => x.amount) },
      summary: [
        ['Lorry', rs(t.lorry)],
        ['Labour', rs(t.labour)],
        ['Other', rs(t.other)],
      ],
    },
    {
      title: 'Cash & Capital',
      subtitle: `${sub} · the owner's own money, kept apart from the business`,
      filename: 'capital',
      rows: personal,
      columns: [
        { header: 'Date', value: (x: PersonalRow) => x.date, type: 'date' },
        { header: 'Type', value: (x: PersonalRow) => PERSONAL_KIND_LABELS[x.kind] },
        { header: 'Person', value: (x: PersonalRow) => x.person },
        { header: 'Details', value: (x: PersonalRow) => [x.place, x.notes].filter(Boolean).join(' - ') },
        { header: 'Cash / bank', value: (x: PersonalRow) => by(x.mode, x.bankAccountId) },
        { header: 'Added', value: (x: PersonalRow) => (x.amount > 0 ? x.amount : ''), type: 'money' },
        { header: 'Reduced', value: (x: PersonalRow) => (x.amount < 0 ? -x.amount : ''), type: 'money' },
        { header: 'Balance', value: (x: PersonalRow) => x.balance, type: 'money' },
      ],
      totals: { Date: 'Total', Added: sum(personal.filter((x) => x.amount > 0), (x) => x.amount), Reduced: sum(personal.filter((x) => x.amount < 0), (x) => -x.amount) },
      summary: [
        ['Capital balance now', rs(cap.balance)],
        ['Credits (money in)', rs(cap.credits)],
        ['Deposits (money out)', rs(cap.deposits)],
      ],
    },
    {
      title: 'Cash book',
      subtitle: `${sub} · business money only, running balance from the first entry`,
      filename: 'cash-book',
      rows: book,
      columns: [
        { header: 'Date', value: (x: CashRow) => x.date, type: 'date' },
        { header: 'Type', value: (x: CashRow) => CASH_KIND_LABELS[x.kind] },
        { header: 'Details', value: (x: CashRow) => [x.title, x.detail].filter(Boolean).join(' - ') },
        { header: 'Cash / bank', value: (x: CashRow) => by(x.mode, x.bankAccountId) },
        { header: 'Money in', value: (x: CashRow) => (x.amount > 0 ? x.amount : ''), type: 'money' },
        { header: 'Money out', value: (x: CashRow) => (x.amount < 0 ? -x.amount : ''), type: 'money' },
        { header: 'Balance', value: (x: CashRow) => x.balance, type: 'money' },
      ],
      totals: { Date: 'Total', 'Money in': sum(book.filter((x) => x.amount > 0), (x) => x.amount), 'Money out': sum(book.filter((x) => x.amount < 0), (x) => -x.amount) },
      summary: [['Business cash in hand', rs(cash.balance)]],
    },
    {
      title: 'Monthly accounts',
      subtitle: sub,
      filename: 'monthly',
      landscape: true,
      rows: months,
      columns: [
        { header: 'Month', value: (x: (typeof months)[number]) => fmtMonth(x.key) },
        { header: 'Sales', value: (x: (typeof months)[number]) => x.sales, type: 'money' },
        { header: 'Purchases', value: (x: (typeof months)[number]) => x.purchases, type: 'money' },
        { header: 'Lorry', value: (x: (typeof months)[number]) => x.lorry, type: 'money' },
        { header: 'Labour', value: (x: (typeof months)[number]) => x.labour, type: 'money' },
        { header: 'Other', value: (x: (typeof months)[number]) => x.other, type: 'money' },
        { header: 'Profit', value: (x: (typeof months)[number]) => x.profit, type: 'money' },
      ],
      totals: { Month: 'Total', Sales: t.sales, Purchases: t.purchases, Lorry: t.lorry, Labour: t.labour, Other: t.other, Profit: t.profit },
    },
    ...(['customer', 'supplier'] as const).map(
      (type): Spec => {
        const rows = (type === 'customer' ? cust : supp).slice().sort((a, b) => b.balance - a.balance)
        return {
          title: type === 'customer' ? 'Customers' : 'Suppliers',
          subtitle: type === 'customer' ? 'Master list with what each customer owes (today)' : 'Master list with what is owed to each supplier (today)',
          filename: type,
          rows,
          columns: [
            { header: 'Name', value: (x: (typeof rows)[number]) => x.party.name },
            { header: 'Phone', value: (x: (typeof rows)[number]) => x.party.phone || '' },
            { header: 'Address', value: (x: (typeof rows)[number]) => x.party.address || '' },
            { header: 'Bills', value: (x: (typeof rows)[number]) => x.count, type: 'number' },
            { header: 'Opening', value: (x: (typeof rows)[number]) => x.opening, type: 'money' },
            { header: 'Billed', value: (x: (typeof rows)[number]) => x.billed, type: 'money' },
            { header: type === 'customer' ? 'Received' : 'Paid', value: (x: (typeof rows)[number]) => x.paid, type: 'money' },
            { header: 'Outstanding', value: (x: (typeof rows)[number]) => x.balance, type: 'money' },
          ],
          totals: { Name: 'Total', Outstanding: sum(rows, (x) => x.balance) },
        }
      },
    ),
    {
      title: 'Bank accounts',
      subtitle: 'The business bank accounts',
      filename: 'bank-accounts',
      rows: banks,
      columns: [
        { header: 'Bank', value: (x: (typeof banks)[number]) => x.bankName },
        { header: 'Short', value: (x: (typeof banks)[number]) => accountLabel(x) },
        { header: 'Holder', value: (x: (typeof banks)[number]) => x.holder || '' },
        { header: 'Account no', value: (x: (typeof banks)[number]) => x.accountNo || '' },
        { header: 'IFSC', value: (x: (typeof banks)[number]) => x.ifsc || '' },
        { header: 'Branch', value: (x: (typeof banks)[number]) => x.branch || '' },
        { header: 'UPI ID', value: (x: (typeof banks)[number]) => x.upiId || '' },
        { header: 'In use', value: (x: (typeof banks)[number]) => (x.active ? 'Yes' : 'No') },
      ],
    },
  ]
}
