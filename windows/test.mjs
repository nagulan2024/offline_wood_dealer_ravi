// Tries WoodDealer.exe and start.bat on real Windows, in a temporary home folder with made-up accounts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { openDb } from '../server/db.js'
import { createApp } from '../server/app.js'

const root = path.join(import.meta.dirname, '..')
const exe = path.join(root, 'windows', 'out', 'WoodDealer.exe')
const shots = path.join(root, 'windows', 'out', 'shots')
fs.mkdirSync(shots, { recursive: true })
const home = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wood-')), 'Test User')
const old = path.join(home, 'Downloads', 'old app', 'data')
fs.mkdirSync(old, { recursive: true })
const env = { ...process.env, USERPROFILE: home }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const ps = (cmd) => execFileSync('powershell', ['-NoProfile', '-Command', cmd], { encoding: 'utf8' }).trim()
const step = (t) => console.log(`ok - ${t}`)

async function api(base, p, body, token) {
  const r = await fetch(`${base}/api${p}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) })
  const data = await r.json()
  assert.equal(r.status, 200, `${p}: ${JSON.stringify(data)}`)
  return data
}

// Made-up old accounts.
const db = openDb(path.join(old, 'wood-dealer.db'))
const srv = createApp(db).listen(0)
await new Promise((r) => srv.once('listening', r))
const base = `http://127.0.0.1:${srv.address().port}`
const setup = await api(base, '/setup', { business: 'Test Timber', fullName: 'Test Owner', username: 'test', password: '1234' })
await api(base, '/sample', {}, setup.token)
const before = await api(base, '/data', undefined, setup.token)
srv.closeAllConnections()
srv.close()
db.close()
fs.writeFileSync(path.join(old, 'note.txt'), 'keep')
const hashes = () => fs.readdirSync(old).sort().map((f) => [f, createHash('sha256').update(fs.readFileSync(path.join(old, f))).digest('hex')])
const oldHashes = hashes()

/** Starts a program and waits for text in its window. */
function start(file, args = [], opts = {}) {
  const p = spawn(file, args, { env, cwd: home, ...opts })
  let text = ''
  p.stdout.on('data', (d) => (text += d))
  p.stderr.on('data', (d) => (text += d))
  return {
    type: (s) => p.stdin.write(`${s}\r\n`),
    see: async (want, ms = 30000) => {
      for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (text.includes(want)) return
      throw new Error(`Did not see "${want}". The window showed:\n${text}`)
    },
    text: () => text,
    stop: async () => {
      try {
        execFileSync('taskkill', ['/pid', String(p.pid), '/t', '/f'], { stdio: 'ignore' })
      } catch {
        // already closed
      }
      await sleep(1000)
    },
  }
}

const app = 'http://localhost:3000'
const signIn = async () => (await api(app, '/login', { username: 'test', password: '1234' })).token
const running = []
const run = (...a) => (running.push(start(...a)), running.at(-1))
try {
  let w = run(exe)
  await w.see('then press Enter')
  w.type('9')
  await w.see('not in the list')
  await w.stop()
  assert.ok(!fs.existsSync(path.join(home, 'WoodDealer')))
  step('a wrong number changes nothing')

  w = run(exe)
  await w.see('then press Enter')
  w.type('1')
  await w.see('Keep this window open')
  const token = await signIn()
  assert.deepEqual(await api(app, '/data', undefined, token), before)
  step('old accounts are copied in full, and the old login works')
  assert.deepEqual(hashes(), oldHashes)
  step('the old copy is unchanged')
  const html = await (await fetch(app)).text()
  for (const [, f] of html.matchAll(/(?:src|href)="\.\/([^"]+)"/g)) assert.equal((await fetch(`${app}/${f}`)).status, 200, f)
  step('the page and its files load')
  const b = await api(app, '/auto-backup/run', {}, token)
  assert.ok(b.last.file.startsWith(path.join(home, 'WoodDealer', 'data', 'backups')) && fs.statSync(b.last.file).size > 5000)
  step('a backup is saved')

  let title = ''
  for (let i = 0; i < 30 && !title; i++, await sleep(1000)) title = ps("(Get-Process msedge -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -match 'Wood' } | Select-Object -First 1).MainWindowTitle")
  console.log(title ? `ok - the app window opened by itself: "${title}"` : 'NOT SEEN - no app window title')
  try {
    ps(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size); $i.Save('${path.join(shots, 'screen.png')}')`)
    ps(`Add-Type -AssemblyName System.Drawing; [Drawing.Icon]::ExtractAssociatedIcon('${exe}').ToBitmap().Save('${path.join(shots, 'icon.png')}')`)
  } catch (e) {
    console.log(`No picture: ${e.message.split('\n')[0]}`)
  }

  const second = run(exe)
  await second.see('already open')
  await second.stop()
  step('opening it twice is refused safely')
  await w.stop()

  w = run(exe)
  await w.see('Keep this window open')
  assert.ok(!w.text().includes('First start'))
  assert.equal((await api(app, '/data', undefined, await signIn())).sales.length, before.sales.length)
  await w.stop()
  step('the next start opens the same accounts')

  // A damaged accounts file: the app offers the safety copy it saved by itself.
  const data = path.join(home, 'WoodDealer', 'data')
  w = run(exe)
  await w.see('Keep this window open')
  const copies = () => (fs.existsSync(path.join(data, 'safety')) ? fs.readdirSync(path.join(data, 'safety')).filter((f) => /^accounts-.*\.db$/.test(f)) : [])
  for (let i = 0; i < 40 && !copies().length; i++) await sleep(500)
  assert.equal(copies().length, 1)
  await w.stop()
  step('a safety copy is saved by itself')
  for (const end of ['-wal', '-shm']) fs.rmSync(path.join(data, `wood-dealer.db${end}`), { force: true })
  fs.writeFileSync(path.join(data, 'wood-dealer.db'), Buffer.alloc(20000, 7))
  w = run(exe)
  await w.see('Type YES')
  w.type('YES')
  await w.see('Keep this window open')
  assert.deepEqual(await api(app, '/data', undefined, await signIn()), before)
  assert.ok(fs.readdirSync(data).some((f) => f.startsWith('damaged-')))
  await w.stop()
  step('a damaged accounts file is recovered from the safety copy')

  // start.bat, from a folder with a space in its name, as a first start.
  const copy = path.join(home, 'Wood Code')
  execFileSync('git', ['-C', root, 'worktree', 'add', '--detach', copy], { stdio: 'ignore' })
  fs.cpSync(old, path.join(copy, 'data'), { recursive: true })
  w = run('cmd.exe', ['/d', '/c', 'start.bat'], { cwd: copy })
  await w.see('Keep this window open', 240000)
  assert.equal((await api(app, '/data', undefined, await signIn())).sales.length, before.sales.length)
  step('start.bat installs, builds and opens the accounts')
} finally {
  for (const r of running) await r.stop()
}
console.log('ALL OK')
process.exit(0)
