// Keeps the accounts safe when something goes wrong: a daily copy of the database, a check at start-up,
// and a way back to a good copy if the file is damaged or missing. Nothing is ever deleted except old safety copies.
import { DatabaseSync } from 'node:sqlite'
import fs from 'node:fs'
import path from 'node:path'
import { openDb } from './db.js'

const KEEP = 7
const DAILY = 'accounts-'
const BEFORE = 'before-change-'
const LOG_MAX = 1024 * 1024

export const safetyDir = (dbFile) => path.join(path.dirname(path.resolve(dbFile)), 'safety')
const inFile = (dbFile) => !!dbFile && dbFile !== ':memory:'

const p2 = (n) => String(n).padStart(2, '0')
const day = (d = new Date()) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
const stamp = (d = new Date()) => `${day(d)}_${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}${String(d.getMilliseconds()).padStart(3, '0')}`

const healthy = (db) => {
  try {
    return db.prepare('PRAGMA quick_check(1)').get().quick_check === 'ok'
  } catch {
    return false
  }
}
const list = (dir, prefix) => {
  try {
    return fs.readdirSync(dir).filter((f) => f.startsWith(prefix) && f.endsWith('.db')).sort().reverse()
  } catch {
    return []
  }
}

function saveCopy(db, dbFile, prefix, name) {
  const dir = safetyDir(dbFile)
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `${prefix}${name}.db`)
  // Written under another name first, so a half-written copy is never taken for a good one.
  const tmp = `${file}.part`
  fs.rmSync(tmp, { force: true })
  try {
    db.prepare('VACUUM INTO ?').run(tmp)
    fs.renameSync(tmp, file)
  } catch (e) {
    fs.rmSync(tmp, { force: true })
    throw e
  }
  for (const f of list(dir, prefix).slice(KEEP)) fs.rmSync(path.join(dir, f), { force: true })
  return file
}

/** One copy a day, kept for the last 7 days the app was used. A damaged database is not copied over good copies. */
export function dailyCopy(db, dbFile) {
  if (!inFile(dbFile) || list(safetyDir(dbFile), DAILY)[0] === `${DAILY}${day()}.db`) return null
  if (!db.prepare('SELECT COUNT(*) n FROM users').get().n) return null
  if (!healthy(db)) throw new Error('The accounts file is damaged. Close the app and open it again to repair it.')
  return saveCopy(db, dbFile, DAILY, day())
}

/** A copy made just before everything is replaced or deleted. */
export const copyBeforeChange = (db, dbFile) => (inFile(dbFile) ? saveCopy(db, dbFile, BEFORE, stamp()) : null)

/** The newest daily copy that opens and is not damaged. */
export function newestGoodCopy(dbFile) {
  const dir = safetyDir(dbFile)
  for (const f of list(dir, DAILY)) {
    const file = path.join(dir, f)
    let db
    try {
      db = new DatabaseSync(file, { readOnly: true })
      if (healthy(db) && db.prepare('SELECT COUNT(*) n FROM users').get().n) return { file, date: f.slice(DAILY.length, -3) }
    } catch {
      // try the one before
    } finally {
      db?.close()
    }
  }
  return null
}

/**
 * Opens the accounts. If the file is damaged, or missing while safety copies exist, ask(question) decides whether to
 * go back to the newest good copy. The damaged file is renamed and kept.
 */
export async function openSafely(dbFile, ask) {
  const missing = !fs.existsSync(dbFile)
  let problem = ''
  if (missing) {
    if (!newestGoodCopy(dbFile)) return openDb(dbFile)
    problem = 'The accounts file is missing.'
  } else {
    let db
    try {
      db = openDb(dbFile)
      if (healthy(db)) return db
      problem = 'The accounts file is damaged.'
      db.close()
    } catch (e) {
      // 11 = damaged, 26 = not a database. Anything else (file in use, no permission) is not damage.
      if (![11, 26].includes((e.errcode ?? 0) & 0xff)) throw new Error(`Cannot open the accounts: ${e.message}. Close other copies of the app, restart the computer and try again.`, { cause: e })
      problem = 'The accounts file is damaged.'
    }
  }
  const good = newestGoodCopy(dbFile)
  if (!good) throw new Error(`${problem} There is no safety copy in ${safetyDir(dbFile)}. Do not delete anything; restore your latest backup file.`)
  const yes = ask && (await ask(`  ${problem}\n  A good copy from ${good.date} was found. Entries made after that copy will be missing.\n  Nothing is deleted: the damaged file is kept.\n  Type YES to use that copy, or press Enter to close: `))
  if (String(yes || '').trim().toUpperCase() !== 'YES') throw new Error(`${problem} Nothing was changed. The good copy is ${good.file}`)
  const at = stamp()
  for (const end of ['', '-wal', '-shm']) if (fs.existsSync(dbFile + end)) fs.renameSync(dbFile + end, path.join(path.dirname(dbFile), `damaged-${at}-${path.basename(dbFile)}${end}`))
  fs.copyFileSync(good.file, dbFile)
  return openDb(dbFile)
}

/**
 * After start-up: messages go to a file, and an unexpected error is written there instead of closing the app.
 * (Clicking inside the black window on Windows pauses anything that prints to it, which would freeze the app.)
 */
export function protect(dbFile) {
  const file = path.join(path.dirname(path.resolve(dbFile)), 'app-log.txt')
  const write = (...a) => {
    try {
      if (fs.existsSync(file) && fs.statSync(file).size > LOG_MAX) fs.renameSync(file, `${file}.old`)
      fs.appendFileSync(file, `${new Date().toISOString()} ${a.map((x) => x?.stack || String(x)).join(' ').trim()}\n`)
    } catch {
      // A full disk must not stop the app.
    }
  }
  console.log = console.warn = console.error = write
  process.on('uncaughtException', (e) => write('Unexpected error:', e))
  process.on('unhandledRejection', (e) => write('Unexpected error:', e))
  return write
}
