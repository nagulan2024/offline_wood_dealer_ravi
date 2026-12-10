import { db, setSetting, TABLES } from './db'
import { downloadBlob } from './export'
import { today } from './format'

const APP = 'wood-dealer-manager'

export async function makeBackup() {
  const payload: Record<string, unknown> = { app: APP, version: 1, exportedAt: new Date().toISOString() }
  for (const t of TABLES) payload[t] = await db.table(t).toArray()
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' })
  downloadBlob(blob, `wood-dealer-backup-${today()}.json`)
  await setSetting('lastBackup', Date.now())
}

export async function restoreBackup(file: File) {
  const text = await file.text()
  let data: Record<string, unknown>
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('This file is not a valid backup.')
  }
  if (data.app !== APP || !Array.isArray(data.users) || !(data.users as unknown[]).length) throw new Error('This file is not a Wood Dealer backup.')
  await db.transaction('rw', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) {
      await db.table(t).clear()
      const rows = data[t]
      if (Array.isArray(rows) && rows.length) await db.table(t).bulkAdd(rows)
    }
  })
  return { exportedAt: String(data.exportedAt || '') }
}

export async function wipeBusinessData() {
  await db.transaction('rw', db.parties, db.purchases, db.sales, db.expenses, db.settings, async () => {
    await Promise.all([db.parties.clear(), db.purchases.clear(), db.sales.clear(), db.expenses.clear()])
    await db.settings.where('key').startsWith('counter:').delete()
  })
}
