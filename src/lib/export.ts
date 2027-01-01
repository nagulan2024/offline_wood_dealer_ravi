import { amount, fmtDate } from './format'
import { getBusiness } from './store'

export interface ExportColumn<T> {
  header: string
  value: (row: T) => string | number
  type?: 'text' | 'money' | 'number' | 'date'
}

export interface ExportSpec<T> {
  title: string
  subtitle?: string
  filename: string
  columns: ExportColumn<T>[]
  rows: T[]
  /** Optional totals row, keyed by column header. */
  totals?: Record<string, string | number>
  /** Extra summary lines printed above the table, e.g. ["Total sales: 1,20,000"]. */
  summary?: [string, string][]
  landscape?: boolean
}

function cellText<T>(c: ExportColumn<T>, v: string | number) {
  if (c.type === 'money' && typeof v === 'number') return amount(v)
  if (c.type === 'date' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return fmtDate(v)
  return String(v ?? '')
}

async function business() {
  return getBusiness()
}

type AnySpec = ExportSpec<any> // eslint-disable-line @typescript-eslint/no-explicit-any

const isRight = (c: ExportColumn<unknown>) => c.type === 'money' || c.type === 'number'

export async function exportPDF<T>(spec: ExportSpec<T>) {
  await exportBookPDF([spec as AnySpec], spec.filename)
}

/**
 * One PDF with several sections, each starting on a new page (used for single lists and the full backup report).
 * The business name and contact are printed on top of every section.
 */
export async function exportBookPDF(specs: AnySpec[], filename: string, coverTitle?: string) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const biz = await business()
  const landscape = (s: AnySpec) => s.landscape || s.columns.length > 7
  const doc = new jsPDF({ orientation: landscape(specs[0]) ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' })
  const generated = `Generated ${new Date().toLocaleString('en-IN')}`
  specs.forEach((spec, n) => {
    if (n > 0) doc.addPage('a4', landscape(spec) ? 'landscape' : 'portrait')
    const w = doc.internal.pageSize.getWidth()
    doc.setFont('helvetica', 'bold').setFontSize(16).setTextColor(20, 83, 45)
    doc.text(biz.name || 'Wood Dealer', 40, 44)
    doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(100)
    const contact = [biz.address, biz.phone && `Ph: ${biz.phone}`, biz.gstin && `GSTIN: ${biz.gstin}`].filter(Boolean).join('  |  ')
    if (contact) doc.text(contact, 40, 58)
    doc.text(coverTitle ? `${coverTitle} · ${generated}` : generated, w - 40, 44, { align: 'right' })
    doc.setFont('helvetica', 'bold').setFontSize(12).setTextColor(30)
    doc.text(spec.title, 40, 82)
    doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(100)
    if (spec.subtitle) doc.text(spec.subtitle, 40, 96)
    let y = spec.subtitle ? 108 : 94
    if (spec.summary?.length) {
      doc.setFontSize(10).setTextColor(40)
      spec.summary.forEach(([k, v], i) => {
        const col = i % 3
        const x = 40 + col * ((w - 80) / 3)
        if (col === 0 && i > 0) y += 14
        doc.setFont('helvetica', 'normal').text(`${k}: `, x, y + 10)
        doc.setFont('helvetica', 'bold').text(v, x + doc.getTextWidth(`${k}: `), y + 10)
      })
      y += 24
    }
    if (!spec.rows.length) {
      doc.setFont('helvetica', 'italic').setFontSize(10).setTextColor(120).text('No entries.', 40, y + 14)
      return
    }
    autoTable(doc, {
      startY: y,
      head: [spec.columns.map((c) => c.header)],
      body: spec.rows.map((r) => spec.columns.map((c) => cellText(c, c.value(r)))),
      foot: spec.totals ? [spec.columns.map((c) => (spec.totals![c.header] !== undefined ? cellText(c, spec.totals![c.header]) : ''))] : undefined,
      showFoot: 'lastPage',
      styles: { fontSize: 8.5, cellPadding: 5, lineColor: [226, 232, 240], lineWidth: 0.5 },
      headStyles: { fillColor: [20, 83, 45], textColor: 255, fontStyle: 'bold' },
      footStyles: { fillColor: [241, 245, 249], textColor: 20, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: Object.fromEntries(spec.columns.map((c, i) => [i, { halign: isRight(c) ? 'right' : 'left' }])),
      didParseCell: (d) => {
        const c = spec.columns[d.column.index]
        if ((d.section === 'head' || d.section === 'foot') && c && isRight(c)) d.cell.styles.halign = 'right'
      },
      margin: { left: 40, right: 40 },
    })
  })
  // Page numbers last, when the total is known.
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    doc.setFontSize(8).setTextColor(150)
    doc.text(`Page ${i} of ${pages}`, doc.internal.pageSize.getWidth() - 40, doc.internal.pageSize.getHeight() - 20, { align: 'right' })
  }
  doc.save(`${filename}.pdf`)
}

export async function exportExcel<T>(spec: ExportSpec<T>) {
  await exportBookExcel([spec as AnySpec], spec.filename)
}

/** One Excel workbook with a sheet per section. */
export async function exportBookExcel(specs: AnySpec[], filename: string) {
  const ExcelJS = (await import('exceljs')).default
  const biz = await business()
  const wb = new ExcelJS.Workbook()
  wb.creator = biz.name
  const used = new Set<string>()
  for (const spec of specs) {
    let name = spec.title.slice(0, 31).replace(/[\\/?*[\]:]/g, ' ')
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${spec.title.slice(0, 27)} ${i}`
    used.add(name.toLowerCase())
    const ws = wb.addWorksheet(name)
    ws.addRow([biz.name]).font = { bold: true, size: 14, color: { argb: 'FF14532D' } }
    ws.addRow([spec.title]).font = { bold: true, size: 12 }
    if (spec.subtitle) ws.addRow([spec.subtitle]).font = { color: { argb: 'FF64748B' } }
    spec.summary?.forEach(([k, v]) => ws.addRow([k, v]))
    ws.addRow([])
    const head = ws.addRow(spec.columns.map((c) => c.header))
    head.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF14532D' } }
      cell.alignment = { vertical: 'middle' }
    })
    const valueFor = (c: ExportColumn<unknown>, v: string | number) => {
      if (c.type === 'date' && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
        const [y, m, d] = v.split('-').map(Number)
        return new Date(Date.UTC(y, m - 1, d))
      }
      return v
    }
    spec.rows.forEach((r) => ws.addRow(spec.columns.map((c) => valueFor(c, c.value(r)))))
    if (spec.totals) {
      const t = ws.addRow(spec.columns.map((c) => spec.totals![c.header] ?? ''))
      t.font = { bold: true }
      t.eachCell((cell) => (cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } }))
    }
    spec.columns.forEach((c, i) => {
      const col = ws.getColumn(i + 1)
      if (c.type === 'money') col.numFmt = '#,##,##0.00'
      if (c.type === 'number') col.numFmt = '#,##0.###'
      if (c.type === 'date') col.numFmt = 'dd/mm/yyyy'
      let max = c.header.length
      spec.rows.forEach((r) => (max = Math.max(max, String(c.value(r) ?? '').length)))
      col.width = Math.min(40, Math.max(10, max + 3))
    })
    ws.views = [{ state: 'frozen', ySplit: head.number }]
  }
  const buf = await wb.xlsx.writeBuffer()
  downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${filename}.xlsx`)
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

export async function printTable<T>(spec: ExportSpec<T>) {
  await printBook([spec as AnySpec])
}

/** Print several sections, each on a new page. */
export async function printBook(specs: AnySpec[], coverTitle?: string) {
  const biz = await business()
  const section = (spec: AnySpec, n: number) => `<section${n > 0 ? ' class="pb"' : ''}>
  <h1>${esc(biz.name || 'Wood Dealer')}</h1>
  <div class="muted">${esc([biz.address, biz.phone].filter(Boolean).join(' | '))}</div>
  <h2>${esc(spec.title)}</h2>${spec.subtitle ? `<div class="muted">${esc(spec.subtitle)}</div>` : ''}
  ${spec.summary?.length ? `<div class="sum">${spec.summary.map(([k, v]) => `<div>${esc(k)}: <b>${esc(v)}</b></div>`).join('')}</div>` : ''}
  ${
    spec.rows.length
      ? `<table><thead><tr>${spec.columns.map((c) => `<th class="${isRight(c) ? 'r' : ''}">${esc(c.header)}</th>`).join('')}</tr></thead>
  <tbody>${spec.rows.map((r) => `<tr>${spec.columns.map((c) => `<td class="${isRight(c) ? 'r' : ''}">${esc(cellText(c, c.value(r)))}</td>`).join('')}</tr>`).join('')}</tbody>
  ${spec.totals ? `<tfoot><tr>${spec.columns.map((c) => `<td class="${isRight(c) ? 'r' : ''}">${spec.totals![c.header] !== undefined ? esc(cellText(c, spec.totals![c.header])) : ''}</td>`).join('')}</tr></tfoot>` : ''}
  </table>`
      : '<p class="muted">No entries.</p>'
  }</section>`
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(coverTitle || specs[0].title)}</title><style>
  body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a;margin:24px;font-size:12px}
  h1{font-size:18px;margin:0;color:#14532d} h2{font-size:14px;margin:14px 0 2px} .muted{color:#64748b}
  table{width:100%;border-collapse:collapse;margin-top:12px} th,td{border:1px solid #e2e8f0;padding:6px 8px;text-align:left}
  th{background:#14532d;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact} .r{text-align:right}
  thead{display:table-header-group} tr{break-inside:avoid}
  tfoot td{font-weight:700;background:#f1f5f9} .sum{display:flex;flex-wrap:wrap;gap:6px 24px;margin-top:8px}
  .pb{break-before:page} @page{margin:12mm}</style></head><body>
  ${specs.map(section).join('')}
  <p class="muted">Printed ${new Date().toLocaleString('en-IN')}</p></body></html>`
  printHTML(html)
}

export function printHTML(html: string) {
  const iframe = document.createElement('iframe')
  iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  document.body.appendChild(iframe)
  const doc = iframe.contentDocument!
  doc.open()
  doc.write(html)
  doc.close()
  setTimeout(() => {
    iframe.contentWindow!.focus()
    iframe.contentWindow!.print()
    setTimeout(() => iframe.remove(), 1000)
  }, 250)
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
