/** Reads an Excel file into { sheetName: rows of plain values } (text, numbers or empty), for restoring a backup. */
export async function readXlsxSheets(file: Blob): Promise<Record<string, unknown[][]>> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const out: Record<string, unknown[][]> = {}
  wb.eachSheet((ws) => {
    const rows: unknown[][] = []
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const vals: unknown[] = []
      row.eachCell({ includeEmpty: true }, (cell, c) => {
        const v = cell.value as unknown
        if (v && typeof v === 'object') {
          const o = v as { richText?: { text: string }[]; result?: unknown; text?: string }
          vals[c - 1] = o.richText ? o.richText.map((x) => x.text).join('') : (o.result ?? o.text ?? (v instanceof Date ? v.toISOString().slice(0, 10) : String(v)))
        } else vals[c - 1] = v
      })
      rows[n - 1] = vals
    })
    out[ws.name] = rows
  })
  return out
}
