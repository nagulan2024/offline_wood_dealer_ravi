import type { Trade } from './db'
import { getBankAccounts, getBusiness } from './store'
import { accountDetails, payLabel } from './banks'
import { amount, fmtDate, kg, qty } from './format'

/** Single bill / voucher as a PDF, for a sale (invoice) or purchase (voucher). */
export async function billPDF(t: Trade, kind: 'sales' | 'purchases', mode: 'download' | 'print' = 'download') {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const biz = getBusiness()
  const doc = new jsPDF({ unit: 'pt', format: 'a5' })
  const w = doc.internal.pageSize.getWidth()
  doc.setFillColor(20, 83, 45).rect(0, 0, w, 70, 'F')
  doc.setTextColor(255).setFont('helvetica', 'bold').setFontSize(16).text(biz.name || 'Wood Dealer', 28, 32)
  doc.setFont('helvetica', 'normal').setFontSize(8.5)
  doc.text([biz.address, biz.phone && `Ph: ${biz.phone}`, biz.gstin && `GSTIN: ${biz.gstin}`].filter(Boolean).join('  |  ') || ' ', 28, 50)
  doc.setTextColor(30).setFont('helvetica', 'bold').setFontSize(13)
  doc.text(kind === 'sales' ? 'SALES BILL' : 'PURCHASE VOUCHER', 28, 100)
  doc.setFont('helvetica', 'normal').setFontSize(9.5)
  doc.text(`Bill No: ${t.billNo}`, w - 28, 94, { align: 'right' })
  doc.text(`Date: ${fmtDate(t.date)}`, w - 28, 108, { align: 'right' })
  if (t.dueDate && t.balance > 0.004) doc.text(`To pay on: ${fmtDate(t.dueDate)}`, w - 28, 122, { align: 'right' })
  doc.setFontSize(9).setTextColor(100).text(kind === 'sales' ? 'Bill to' : 'Supplier', 28, 128)
  doc.setFontSize(11).setTextColor(20).setFont('helvetica', 'bold').text(t.partyName, 28, 143)
  doc.setFont('helvetica', 'normal')
  if (t.vehicleNo) doc.setFontSize(9).text(`Lorry: ${t.vehicleNo}`, w - 28, 143, { align: 'right' })
  let startY = 160
  if (t.grossWeight != null) {
    // Weighbridge line: gross - tare = net
    const tare = t.tareWeight || 0
    doc.setFontSize(8.5).setTextColor(90)
    doc.text(`Weighbridge${t.slipNo ? ` slip ${t.slipNo}` : ''}: gross ${kg(t.grossWeight)} - tare ${kg(tare)} = net ${kg(t.grossWeight - tare)}`, 28, 160)
    doc.setTextColor(20)
    startY = 172
  }
  autoTable(doc, {
    startY,
    head: [['Item', 'Quantity', 'Rate (Rs)', 'Amount (Rs)']],
    // The wood line, then each charge: added (+) or deducted (Less:).
    body: [
      [t.item || 'Wood', qty(t.quantity, t.unit), `${amount(t.rate)} / ${t.unit}`, amount(Math.round(t.quantity * t.rate * 100) / 100)],
      ...(t.charges || []).map((c) => [c.sign === 1 ? `Add: ${c.label}` : `Less: ${c.label}`, '', '', c.sign === 1 ? amount(c.amount) : `- ${amount(c.amount)}`]),
    ],
    styles: { fontSize: 9, cellPadding: 6 },
    headStyles: { fillColor: [241, 245, 249], textColor: 30 },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
    didParseCell: (d) => {
      if (d.section === 'head' && d.column.index > 0) d.cell.styles.halign = 'right'
    },
    margin: { left: 28, right: 28 },
  })
  // @ts-expect-error lastAutoTable is added by the plugin
  let y = doc.lastAutoTable.finalY + 18
  const line = (k: string, v: string, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(bold ? 11 : 9.5)
    doc.text(k, w - 170, y)
    doc.text(v, w - 28, y, { align: 'right' })
    y += bold ? 18 : 15
  }
  line('Total', `Rs ${amount(t.total)}`, true)
  line(kind === 'sales' ? 'Received' : 'Paid', `Rs ${amount(t.paid)}`)
  line('Balance', `Rs ${amount(t.balance)}`, true)
  const accounts = getBankAccounts()
  // Every payment with the date it was made.
  if (t.payments.length) {
    autoTable(doc, {
      startY: y,
      head: [[kind === 'sales' ? 'Received on' : 'Paid on', 'Mode', 'Amount (Rs)']],
      body: t.payments.map((p) => [fmtDate(p.date), payLabel(p.mode, p.bankAccountId, accounts), amount(p.amount)]),
      styles: { fontSize: 8.5, cellPadding: 4 },
      headStyles: { fillColor: [241, 245, 249], textColor: 30 },
      columnStyles: { 2: { halign: 'right' } },
      didParseCell: (d) => {
        if (d.section === 'head' && d.column.index === 2) d.cell.styles.halign = 'right'
      },
      margin: { left: 28, right: 28, bottom: 50 },
    })
    // @ts-expect-error lastAutoTable is added by the plugin
    y = doc.lastAutoTable.finalY + 16
    // Start a new page if the bank details and note would run into the signature.
    if (y > doc.internal.pageSize.getHeight() - 110) {
      doc.addPage()
      y = 40
    }
  }
  // On a sales bill, print the dealer's bank details so the customer knows where to pay.
  const payTo = kind === 'sales' ? accounts.find((a) => a.id === t.bankAccountId) || accounts.find((a) => a.active) : undefined
  if (payTo) {
    y += 4
    doc.setFont('helvetica', 'bold').setFontSize(9).setTextColor(40).text('Bank details for payment', 28, y)
    doc.setFont('helvetica', 'normal').setTextColor(70)
    const lines = [payTo.holder && `Name: ${payTo.holder}`, accountDetails(payTo), payTo.upiId && `UPI: ${payTo.upiId}`].filter(Boolean) as string[]
    doc.text(lines, 28, y + 13, { maxWidth: w - 56 })
    y += 13 + lines.length * 12
  }
  if (t.notes) {
    doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(90)
    doc.text(`Note: ${t.notes}`, 28, y + 6, { maxWidth: w - 56 })
  }
  const h = doc.internal.pageSize.getHeight()
  doc.setTextColor(120).setFontSize(8.5).text('Authorised signature', w - 28, h - 34, { align: 'right' })
  doc.text('Thank you for your business', 28, h - 34)
  if (mode === 'print') {
    doc.autoPrint()
    window.open(doc.output('bloburl'), '_blank')
  } else doc.save(`${t.billNo}-${t.partyName}.pdf`)
}
