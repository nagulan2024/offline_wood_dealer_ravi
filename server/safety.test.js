import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { openDb, tx } from './db.js'
import { createApp } from './app.js'
import { startScheduler } from './autobackup.js'
import { copyBeforeChange, dailyCopy, newestGoodCopy, openSafely, safetyDir } from './safety.js'

const tmp = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wd-safe-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return path.join(dir, 'wood-dealer.db')
}
const addUser = (db, name = 'own') => db.prepare("INSERT INTO users (username, full_name, role, salt, hash, created_at) VALUES (?, 'O', 'owner', 's', 'h', 1)").run(name)

test('one safety copy a day, and only the last 7 are kept', (t) => {
  const file = tmp(t)
  const db = openDb(file)
  assert.equal(dailyCopy(db, file), null) // nothing to protect yet
  addUser(db)
  const dir = safetyDir(file)
  fs.mkdirSync(dir)
  for (let i = 1; i < 10; i++) fs.writeFileSync(path.join(dir, `accounts-2020-01-0${i}.db`), 'old')
  assert.ok(dailyCopy(db, file))
  assert.equal(dailyCopy(db, file), null)
  assert.equal(fs.readdirSync(dir).length, 7)
  db.close()
})

test('a damaged or missing accounts file goes back to the good copy only after YES', async (t) => {
  const file = tmp(t)
  const db = openDb(file)
  addUser(db)
  const copy = dailyCopy(db, file)
  db.close()
  for (const damage of [() => fs.writeFileSync(file, Buffer.alloc(8192, 7)), () => fs.writeFileSync(file, fs.readFileSync(file).fill(9, 4096)), () => fs.rmSync(file)]) {
    damage()
    const before = fs.existsSync(file) && fs.readFileSync(file)
    await assert.rejects(openSafely(file, async () => ''), /Nothing was changed/)
    if (before) assert.deepEqual(fs.readFileSync(file), before)
    await assert.rejects(openSafely(file), /good copy/)
    const again = await openSafely(file, async () => 'yes')
    assert.equal(again.prepare('SELECT COUNT(*) n FROM users').get().n, 1)
    again.close()
  }
  assert.equal(fs.readdirSync(path.dirname(file)).filter((f) => f.startsWith('damaged-') && f.endsWith('.db')).length, 2)
  // A damaged safety copy is skipped, and with none left the message says so.
  fs.writeFileSync(copy, 'broken')
  assert.equal(newestGoodCopy(file), null)
  fs.writeFileSync(file, Buffer.alloc(8192, 7))
  await assert.rejects(openSafely(file, async () => 'YES'), /no safety copy/)
})

test('a failing backup check never stops the app', async (t) => {
  const file = tmp(t)
  const db = openDb(file)
  db.close() // every query now fails
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const errors = []
  const timer = startScheduler(db, file, { log() {}, error: (m) => errors.push(m) })
  t.mock.timers.tick(5000)
  t.mock.timers.tick(15 * 60 * 1000)
  clearInterval(timer)
  assert.equal(errors.length, 4)
})

test('a copy is kept before everything is deleted, and a damaged backup changes nothing', async (t) => {
  const file = tmp(t)
  const db = openDb(file)
  const server = createApp(db, { dbFile: file }).listen(0)
  await new Promise((r) => server.once('listening', r))
  const call = async (p, body, token) => {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api${p}`, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) })
    return { status: r.status, data: await r.json() }
  }
  try {
    const { token } = (await call('/setup', { business: 'B', fullName: 'O', username: 'own', password: '1234' })).data
    await call('/trades/sales', { date: '2026-12-01', partyName: 'Keep', quantity: 1, unit: 'ton', rate: 10, paid: 0 }, token)
    const head = { app: 'wood-dealer-manager', format: 'sqlite' }
    for (const users of [[null], [{ id: 1 }], [{ id: 1, role: 'owner', active: 1 }]]) assert.equal((await call('/restore', { ...head, users }, token)).status, 400)
    assert.equal((await call('/data', undefined, token)).data.sales.length, 1)
    assert.equal((await call('/wipe', {}, token)).status, 200)
    const copies = fs.readdirSync(safetyDir(file)).filter((f) => f.startsWith('before-change-')).sort()
    const saved = openDb(path.join(safetyDir(file), copies.at(-1)))
    assert.equal(saved.prepare('SELECT COUNT(*) n FROM trades').get().n, 1)
    saved.close()
  } finally {
    server.closeAllConnections()
    await new Promise((r) => server.close(r))
    db.close()
  }
})

test('the power going off while saving never damages the accounts', async (t) => {
  const file = tmp(t)
  const db = openDb(file)
  addUser(db)
  db.close()
  const code = `
    import { openDb, tx } from ${JSON.stringify(new URL('./db.js', import.meta.url).href)}
    const db = openDb(${JSON.stringify(file)})
    for (let i = 0; ; i++) tx(db, () => {
      const id = db.prepare("INSERT INTO parties (type, name, created_at) VALUES ('customer', ?, 1)").run(process.pid + '-' + i).lastInsertRowid
      db.prepare("INSERT INTO trades (kind, bill_no, date, party_id, quantity, unit, rate, total, balance, created_at) VALUES ('sales', ?, '2026-01-01', ?, 1, 'ton', 1, 1, 1, 1)").run(process.pid + '-' + i, id)
      if (!i) console.log('saving')
    })`
  for (let i = 0; i < 5; i++) {
    const p = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'pipe', 'inherit'] })
    await new Promise((r) => p.stdout.once('data', r))
    await new Promise((r) => setTimeout(r, 40 + i * 30))
    const gone = new Promise((r) => p.once('exit', r))
    p.kill('SIGKILL')
    await gone
    const again = await openSafely(file)
    const n = (s) => again.prepare(s).get().n
    assert.ok(n('SELECT COUNT(*) n FROM trades') > 0)
    assert.equal(n('SELECT COUNT(*) n FROM trades'), n('SELECT COUNT(*) n FROM parties'))
    again.close()
  }
})

test('an error inside a save is reported as it is', () => {
  const db = openDb(':memory:')
  assert.throws(() => tx(db, () => (db.exec('ROLLBACK'), assert.fail('disk full'))), /disk full/)
  assert.equal(copyBeforeChange(db, ':memory:'), null)
  db.close()
})
