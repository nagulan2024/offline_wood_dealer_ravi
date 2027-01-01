// Wood Dealer Manager server: Node.js + Express + SQLite. Serves the app and its API.
import express from 'express'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline/promises'
import { exec } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createApp } from './app.js'
import { startScheduler } from './autobackup.js'
import { openSafely, protect } from './safety.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PORT = Number(process.env.PORT) || 3000
const DB_FILE = process.env.DB_FILE || path.join(ROOT, 'data', 'wood-dealer.db')
const DIST = path.join(ROOT, 'dist')

const [major, minor] = process.versions.node.split('.').map(Number)
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`Node.js 22.13 or newer is needed (this computer has ${process.versions.node}). Install the LTS version from https://nodejs.org`)
  process.exit(1)
}

const ask = async (question) => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  const answer = await rl.question(question)
  rl.close()
  return answer
}
const db = await openSafely(DB_FILE, process.stdin.isTTY ? ask : undefined).catch((e) => {
  console.error(`\n  STOP: ${e.message}\n`)
  process.exit(1)
})
const app = createApp(db, { dbFile: DB_FILE })

if (fs.existsSync(path.join(DIST, 'index.html'))) {
  app.use(express.static(DIST, { index: 'index.html', maxAge: '1h', setHeaders: (res, file) => file.endsWith('index.html') && res.setHeader('Cache-Control', 'no-cache') }))
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(DIST, 'index.html')))
} else {
  app.get('/', (_req, res) => res.send('The app is not built yet. Run "npm run build" first.'))
}

app.listen(PORT, '0.0.0.0', (err) => {
  if (err) {
    console.error(err.code === 'EADDRINUSE' ? '\n  STOP: Wood Dealer Manager is already open. Use that window, or close it and start again.\n' : `\n  STOP: ${err.message}\n`)
    process.exit(1)
  }
  const lan = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => `http://${i.address}:${PORT}`)
  console.log('')
  console.log('  Wood Dealer Manager is running')
  console.log(`  On this computer:   http://localhost:${PORT}`)
  lan.forEach((u) => console.log(`  On phones (same Wi-Fi): ${u}`))
  console.log(`  Database file:      ${DB_FILE}`)
  console.log('  Keep this window open while using the app. Press Ctrl+C to stop.')
  startScheduler(db, DB_FILE)
  console.log('')
  if (process.argv.includes('--open')) {
    const url = `http://localhost:${PORT}`
    const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`
    exec(cmd, () => {})
  }
  protect(DB_FILE)
})

const close = () => {
  db.close()
  process.exit(0)
}
process.on('SIGINT', close)
process.on('SIGTERM', close)
