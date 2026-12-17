// Automatic backups: the same JSON file as "Download backup", written to a folder on a schedule.
import fs from 'node:fs'
import path from 'node:path'
import { getSetting, setSetting } from './db.js'

export const APP = 'wood-dealer-manager'
export const TABLES = ['users', 'settings', 'bank_accounts', 'parties', 'trades', 'trade_payments', 'expenses', 'capital', 'trade_photos']
export const SCHEDULES = { off: 0, daily: 1, weekly: 7, '2weeks': 14, '4weeks': 28 }
const PREFIX = 'wood-dealer-auto-backup-'
const DAY = 24 * 60 * 60 * 1000

/** Everything in the database as one object (the backup file's contents). */
export function buildBackup(db) {
  const out = { app: APP, version: 3, format: 'sqlite', exportedAt: new Date().toISOString() }
  for (const t of TABLES) out[t] = db.prepare(`SELECT * FROM ${t}`).all()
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
    const file = path.join(folder, `${PREFIX}${stamp(new Date(at))}.json`)
    fs.writeFileSync(file, JSON.stringify(buildBackup(db)))
    // Only our own automatic backup files are ever removed.
    const old = fs
      .readdirSync(folder)
      .filter((f) => f.startsWith(PREFIX) && f.endsWith('.json'))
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
  const tick = () => {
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
