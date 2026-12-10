import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { openDb } from './db.js'
import { createApp } from './app.js'

let server, base, owner
const call = async (path, { token, method, body } = {}) => {
  const res = await fetch(base + path, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: res.status, data: await res.json() }
}

before(async () => {
  const app = createApp(openDb(':memory:'))
  server = app.listen(0)
  await new Promise((r) => server.once('listening', r))
  base = `http://127.0.0.1:${server.address().port}/api`
})
after(() => {
  server.closeAllConnections()
  server.close()
})

test('first run setup creates the owner and signs in', async () => {
  assert.equal((await call('/status')).data.needsSetup, true)
  const r = await call('/setup', { body: { business: 'Ravi Timber', fullName: 'Ravi', username: 'Ravi', password: 'secret123' } })
  assert.equal(r.status, 200)
  assert.equal(r.data.user.role, 'owner')
  owner = r.data.token
  assert.equal((await call('/setup', { body: { business: 'X', fullName: 'X', username: 'xx1', password: 'secret123' } })).status, 409)
})

test('login checks the password and protects the API', async () => {
  assert.equal((await call('/login', { body: { username: 'ravi', password: 'wrong' } })).status, 401)
  assert.equal((await call('/login', { body: { username: 'ravi', password: 'secret123' } })).status, 200)
  assert.equal((await call('/data')).status, 401)
})

test('sale computes total and balance on the server and creates the customer', async () => {
  const r = await call('/trades/sales', { token: owner, body: { date: '2026-12-01', partyName: 'Kumar Mills', quantity: 2.5, unit: 'ton', rate: 3000, paid: 5000, total: 1 } })
  assert.equal(r.status, 200)
  assert.equal(r.data.billNo, 'S-0001')
  assert.equal(r.data.total, 7500)
  assert.equal(r.data.balance, 2500)
  const pay = await call(`/trades/sales/${r.data.id}/payments`, { token: owner, body: { date: '2026-12-02', amount: 2500, mode: 'upi' } })
  assert.equal(pay.data.balance, 0)
  assert.equal(pay.data.payments.length, 2)
  assert.equal((await call(`/trades/sales/${r.data.id}/payments`, { token: owner, body: { date: '2026-12-02', amount: 1 } })).status, 400)
  const all = (await call('/data', { token: owner })).data
  assert.equal(all.parties[0].name, 'Kumar Mills')
  assert.equal(all.sales[0].partyName, 'Kumar Mills')
})

test('paid more than total is refused', async () => {
  const r = await call('/trades/purchases', { token: owner, body: { date: '2026-12-01', partyName: 'Salem Depot', quantity: 1, unit: 'ton', rate: 100, paid: 200 } })
  assert.equal(r.status, 400)
})

test('staff can add entries but cannot delete, manage users or back up', async () => {
  assert.equal((await call('/users', { token: owner, body: { fullName: 'Staff', username: 'staff1', password: 'staff123', role: 'staff' } })).status, 200)
  const staff = (await call('/login', { body: { username: 'staff1', password: 'staff123' } })).data.token
  const e = await call('/expenses', { token: staff, body: { date: '2026-12-01', category: 'lorry', paidTo: 'Mani', amount: 3000 } })
  assert.equal(e.status, 200)
  assert.equal((await call(`/expenses/${e.data.id}`, { token: staff, method: 'DELETE' })).status, 403)
  assert.equal((await call('/users', { token: staff })).status, 403)
  assert.equal((await call('/backup', { token: staff })).status, 403)
  assert.equal((await call(`/expenses/${e.data.id}`, { token: owner, method: 'DELETE' })).status, 200)
})

test('backup and restore round trip', async () => {
  const backup = (await call('/backup', { token: owner })).data
  assert.equal(backup.format, 'sqlite')
  await call('/wipe', { token: owner, body: {} })
  assert.equal((await call('/data', { token: owner })).data.sales.length, 0)
  assert.equal((await call('/restore', { token: owner, body: backup })).status, 200)
  const t = (await call('/login', { body: { username: 'ravi', password: 'secret123' } })).data.token
  const all = (await call('/data', { token: t })).data
  assert.equal(all.sales.length, 1)
  assert.equal(all.sales[0].payments.length, 2)
})

test('sample data loads into an empty database', async () => {
  const t = (await call('/login', { body: { username: 'ravi', password: 'secret123' } })).data.token
  await call('/wipe', { token: t, body: {} })
  assert.equal((await call('/sample', { token: t, body: {} })).status, 200)
  const all = (await call('/data', { token: t })).data
  assert.ok(all.sales.length > 20 && all.purchases.length > 20 && all.expenses.length > 20)
})
