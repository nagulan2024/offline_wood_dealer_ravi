// Automatic backups: the same JSON file as "Download backup", written to a folder on a schedule.
import fs from 'node:fs'
import path from 'node:path'
import { dailyCopy } from './safety.js'
import { getSetting, setSetting } from './db.js'
import { writeXlsx } from './xlsx.js'

export const APP = 'wood-dealer-manager'
export const TABLES = ['users', 'settings', 'bank_accounts', 'parties', 'trades', 'trade_payments', 'expenses', 'capital', 'personal', 'trade_photos']
export const SCHEDULES = { off: 0, daily: 1, weekly: 7, '2weeks': 14, '4weeks': 28 }
const PREFIX = 'wood-dealer-auto-backup-'
const DAY = 24 * 60 * 60 * 1000

/** Everything in the database as one object (the backup file's contents). */
export function buildBackup(db) {
  const out = { app: APP, version: 3, format: 'sqlite', exportedAt: new Date().toISOString() }
  for (const t of TABLES) out[t] = db.prepare(`SELECT * FROM ${t}`).all()
  return out
}

/** Sheet name for each table in the Excel backup (the restore reads them back by these names). */
export const SHEETS = {
  users: 'Users',
  settings: 'Settings',
  bank_accounts: 'Bank accounts',
  parties: 'Suppliers & customers',
  trades: 'Purchases & sales',
  trade_payments: 'Bill payments',
  expenses: 'Outgoing payments',
  capital: 'Capital',
  personal: 'Personal transactions',
  trade_photos: 'Slip photos',
}
const CELL_MAX = 32000 // Excel holds at most 32,767 characters in a cell; longer text (photos) is split over columns

/** The backup as an Excel workbook: a "Read me" sheet, then one sheet per table with the database columns. */
export function buildBackupXlsx(db) {
  const data = buildBackup(db)
  const biz = getSetting(db, 'business', {})
  const sheets = [
    {
      name: 'Read me',
      widths: [28, 70],
      rows: [
        ['Wood Dealer Manager backup', ''],
        ['app', APP],
        ['format', 'sqlite-xlsx'],
        ['version', data.version],
        ['exportedAt', data.exportedAt],
        ['Business', biz.name || ''],
        ['Saved on', new Date().toLocaleString('en-IN')],
        ['', ''],
        ['How to restore', 'Open Wood Dealer Manager > Settings > Backup & restore > Restore from file, and pick this file.'],
        ['Please note', 'Do not change the sheets or column names, or the file cannot be restored. Use the "Full backup as PDF, Excel or print" report to read your accounts.'],
        ['', ''],
        ['Sheet', 'Rows'],
        ...TABLES.map((t) => [SHEETS[t], data[t].length]),
      ],
    },
  ]
  for (const t of TABLES) {
    const cols = db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name)
    // How many columns each field needs (long text is split).
    const parts = cols.map((c) => Math.max(1, ...data[t].map((r) => (typeof r[c] === 'string' ? Math.ceil(r[c].length / CELL_MAX) : 1))))
    const header = cols.flatMap((c, i) => Array.from({ length: parts[i] }, (_, k) => (k === 0 ? c : `${c}__${k + 1}`)))
    const rows = data[t].map((r) =>
      cols.flatMap((c, i) => {
        const v = r[c]
        if (parts[i] === 1) return [v]
        const s = typeof v === 'string' ? v : ''
        return Array.from({ length: parts[i] }, (_, k) => s.slice(k * CELL_MAX, (k + 1) * CELL_MAX) || null)
      }),
    )
    sheets.push({ name: SHEETS[t], rows: [header, ...rows], widths: header.map((h) => Math.min(40, Math.max(12, h.length + 4))) })
  }
  return writeXlsx(sheets)
}

/**
 * Turns the sheets of an Excel backup ({ sheetName: rows }) back into the backup object.
 * Empty cells are left out so the database fills in its defaults.
 */
export function backupFromSheets(sheets) {
  if (!sheets || typeof sheets !== 'object') return {}
  const info = Object.fromEntries((sheets['Read me'] || []).filter((r) => Array.isArray(r)).map((r) => [r[0], r[1]]))
  if (info.app !== APP || info.format !== 'sqlite-xlsx') return {}
  const out = { app: APP, format: 'sqlite', version: Number(info.version) || 3, exportedAt: String(info.exportedAt || '') }
  for (const t of TABLES) {
    const [header = [], ...rows] = Array.isArray(sheets[SHEETS[t]]) ? sheets[SHEETS[t]] : []
    out[t] = rows
      .filter((r) => Array.isArray(r) && r.some((v) => v !== null && v !== undefined && v !== ''))
      .map((r) => {
        const row = {}
        header.forEach((h, i) => {
          const v = r[i]
          if (typeof h !== 'string' || v === null || v === undefined || v === '') return
          const m = /^(.+)__(\d+)$/.exec(h)
          if (m) row[m[1]] = (row[m[1]] ?? '') + String(v)
          else row[h] = typeof v === 'number' || typeof v === 'string' ? v : String(v)
        })
        return row
      })
  }
  return out
}

/** Folder used when the owner has not chosen one: "backups" next to the database file. */
export const defaultFolder = (dbFile) => (dbFile && dbFile !== ':memory:' ? path.join(path.dirname(path.resolve(dbFile)), 'backups') : '')

export function getConfig(db, dbFile) {
  const c = getSetting(db, 'autoBackup', {})
  return {
    every: c.every in SCHEDULES ? c.every : 'off',
    folder: c.folder || defaultFolder(dbFile),
    keep: Number.isInteger(c.keep) && c.keep > 0 ? c.keep : 10,
  }
}

export function status(db, dbFile) {
  const config = getConfig(db, dbFile)
  const last = getSetting(db, 'autoBackupLast', null)
  const days = SCHEDULES[config.every]
  const nextAt = days ? (last?.at ? last.at + days * DAY : Date.now()) : null
  return { ...config, defaultFolder: defaultFolder(dbFile), last, nextAt }
}

/** Checks a folder can be used: absolute path, created if missing, writable. Throws a friendly error if not. */
export function checkFolder(folder) {
  if (!folder || !path.isAbsolute(folder)) throw new Error('Enter the full folder path, for example E:\\WoodBackup or D:\\Google Drive\\WoodBackup')
  try {
    fs.mkdirSync(folder, { recursive: true })
    const probe = path.join(folder, `.wood-dealer-write-test-${process.pid}`)
    fs.writeFileSync(probe, 'ok')
    fs.rmSync(probe)
  } catch {
    throw new Error(`Cannot save files in ${folder}. Check that the drive is connected and the folder can be written to.`)
  }
}

const stamp = (d) => {
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

/** Writes one backup now and removes the oldest automatic backups beyond "keep". Records the result. */
export function runBackup(db, dbFile, reason = 'scheduled') {
  const { folder, keep } = getConfig(db, dbFile)
  const at = Date.now()
  try {
    checkFolder(folder)
    const file = path.join(folder, `${PREFIX}${stamp(new Date(at))}.xlsx`)
    // Written under another name first, so a half-written file is never counted as a backup.
    try {
      fs.writeFileSync(`${file}.part`, buildBackupXlsx(db))
      fs.renameSync(`${file}.part`, file)
    } catch (e) {
      fs.rmSync(`${file}.part`, { force: true })
      throw e
    }
    // Only our own automatic backup files are ever removed.
    const old = fs
      .readdirSync(folder)
      .filter((f) => f.startsWith(PREFIX) && (f.endsWith('.json') || f.endsWith('.xlsx')))
      .sort()
      .reverse()
      .slice(keep)
    for (const f of old) fs.rmSync(path.join(folder, f), { force: true })
    const result = { at, file, reason, size: fs.statSync(file).size, removed: old.length }
    setSetting(db, 'autoBackupLast', result)
    setSetting(db, 'lastBackup', at)
    return result
  } catch (e) {
    // Keep the last good backup's time, so the next try comes soon, and show the error.
    const prev = getSetting(db, 'autoBackupLast', null)
    setSetting(db, 'autoBackupLast', { ...(prev || {}), error: e.message, errorAt: at })
    throw e
  }
}

/** Runs a backup when one is due: now at start-up, then checked every 15 minutes while the app is open. */
export function startScheduler(db, dbFile, log = console) {
  // An error here must never close the app: it is logged and tried again later.
  const tick = () => {
    for (const job of [safety, scheduled]) {
      try {
        job()
      } catch (e) {
        log.error(`  Backup check failed: ${e.message}`)
      }
    }
  }
  const safety = () => {
    const file = dailyCopy(db, dbFile)
    if (file) log.log(`  Safety copy saved: ${file}`)
  }
  const scheduled = () => {
    const s = status(db, dbFile)
    if (s.every === 'off' || s.nextAt > Date.now()) return
    // After a failure, wait an hour before trying again.
    if (s.last?.errorAt && Date.now() - s.last.errorAt < 60 * 60 * 1000 && (!s.last.at || s.last.errorAt > s.last.at)) return
    try {
      const r = runBackup(db, dbFile)
      log.log(`  Automatic backup saved: ${r.file}`)
    } catch (e) {
      log.error(`  Automatic backup failed: ${e.message}`)
    }
  }
  setTimeout(tick, 5000)
  return setInterval(tick, 15 * 60 * 1000)
}
