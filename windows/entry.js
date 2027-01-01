// WoodDealer.exe: the server and the built app in one Windows file. Finds and copies older accounts on the first start.
import fs from 'node:fs'
import os from 'node:os'
import net from 'node:net'
import path from 'node:path'
import readline from 'node:readline/promises'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import sea from 'node:sea'
import { createApp } from '../server/app.js'
import { startScheduler } from '../server/autobackup.js'
import { newestGoodCopy, openSafely, protect } from '../server/safety.js'

const PORT = 3000, URL_ = `http://localhost:${PORT}`
const HOME = os.homedir()
const DATA = path.join(HOME, 'WoodDealer', 'data')
const DB = path.join(DATA, 'wood-dealer.db')
const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
const stop = async (msg) => { console.log(`\n  STOP: ${msg}\n`); await rl.question('  Press Enter to close this window. '); process.exit(1) }
const portFree = () => new Promise((ok) => { const s = net.createServer(); s.once('error', () => ok(false)); s.listen(PORT, '0.0.0.0', () => s.close(() => ok(true))) })
const hash = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex')

function findOld(dir, depth = 0, out = []) {
  let list = []
  try { list = fs.readdirSync(dir, { withFileTypes: true }) } catch { return out }
  for (const e of list) {
    const p = path.join(dir, e.name)
    if (e.isDirectory() && depth < 8 && e.name !== 'node_modules' && e.name !== '.git') findOld(p, depth + 1, out)
    else if (e.isFile() && e.name.toLowerCase() === 'wood-dealer.db') out.push({ file: p, time: fs.statSync(p).mtime })
  }
  return out
}

async function firstStart() {
  if (fs.existsSync(DATA) && fs.readdirSync(DATA).length) return stop(`${DATA} has files but no accounts file. Nothing was changed.`)
  console.log('  First start: looking for your old accounts. Please wait...\n')
  const roots = [...new Set(['Downloads', 'Desktop', 'Documents', 'OneDrive'].map((d) => path.join(HOME, d)))]
  const seen = new Set()
  const found = roots.flatMap((r) => findOld(r)).filter((f) => !seen.has(f.file) && seen.add(f.file)).sort((a, b) => b.time - a.time)
  if (!found.length) {
    console.log('  No old accounts were found in Downloads, Desktop, Documents or OneDrive.')
    const a = await rl.question('  Type NEW to start with empty accounts, or press Enter to close: ')
    if (a.trim().toUpperCase() !== 'NEW') process.exit(0)
    return
  }
  found.forEach((f, i) => console.log(`  [${i + 1}] last used ${f.time.toLocaleString('en-IN')}\n      ${f.file}`))
  console.log('\n  Your old copy is only copied. It is never changed or deleted.')
  const a = (await rl.question('  Type the number of the copy you use (1 is the newest), then press Enter: ')).trim()
  const old = /^\d+$/.test(a) && found[Number(a) - 1]
  if (!old) return stop('That number is not in the list. Nothing was changed. Open the app again to retry.')
  const tmp = `${DATA}-copying-${Date.now()}`
  fs.mkdirSync(path.dirname(DATA), { recursive: true })
  fs.cpSync(path.dirname(old.file), tmp, { recursive: true })
  if (hash(old.file) !== hash(path.join(tmp, 'wood-dealer.db'))) return stop('The copy does not match the old accounts. The app was not started.')
  if (fs.existsSync(DATA)) fs.rmdirSync(DATA)
  fs.renameSync(tmp, DATA)
  console.log('\n  Your accounts were copied.')
}

const TYPES = { '.html': 'html', '.js': 'js', '.css': 'css', '.svg': 'svg', '.png': 'png', '.woff2': 'woff2' }
function openWindow() {
  if (process.platform !== 'win32' || process.env.WOOD_NO_OPEN) return
  const edge = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles].filter(Boolean).map((d) => path.join(d, 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find((f) => fs.existsSync(f))
  const c = edge ? spawn(edge, [`--app=${URL_}`], { detached: true, stdio: 'ignore' }) : spawn('explorer.exe', [URL_], { detached: true, stdio: 'ignore' })
  c.on('error', () => console.log(`  Open ${URL_} in your browser.`))
  c.unref()
}

async function main() {
  process.title = 'Wood Dealer Manager'
  console.log('\n  Wood Dealer Manager 3.2.3\n')
  if (!(await portFree())) return stop('Wood Dealer Manager (old or new) is already open. Close its black window, then open this again.')
  if (!fs.existsSync(DB) && !newestGoodCopy(DB)) await firstStart()
  const db = await openSafely(DB, (question) => rl.question(question))
  const app = createApp(db, { dbFile: DB })
  const names = new Set(JSON.parse(sea.getAsset('files.json', 'utf8')))
  app.get(/^\/(?!api\/).*/, (req, res) => {
    const n = req.path.slice(1)
    const name = names.has(n) ? n : 'index.html'
    res.setHeader('Cache-Control', name === 'index.html' ? 'no-cache' : 'max-age=3600')
    res.type(TYPES[path.extname(name)] || 'bin').send(Buffer.from(sea.getAsset(name)))
  })
  app.listen(PORT, '0.0.0.0', (err) => {
    if (err) return stop(err.message)
    console.log(`\n  The app is running:  ${URL_}`)
    Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).forEach((i) => console.log(`  On phones (same Wi-Fi): http://${i.address}:${PORT}`))
    console.log(`  Your accounts are in: ${DATA}`)
    console.log('\n  Keep this window open while using the app. Close it to stop.\n')
    startScheduler(db, DB)
    openWindow()
    protect(DB)
  })
  const close = () => { db.close(); process.exit(0) }
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, close)
  rl.on('SIGINT', close)
}
main().catch((e) => stop(e.message))
