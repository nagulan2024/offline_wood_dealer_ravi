// Builds windows/out/WoodDealer.exe (Node.js "single executable"). Run on Windows, after "npm run build":
//   npm install --no-save esbuild resedit
//   node windows/build.mjs
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { build } from 'esbuild'
import * as R from 'resedit'

const here = import.meta.dirname
const out = path.join(here, 'out')
const dist = path.join(here, '..', 'dist')
const nodeExe = process.env.NODE_EXE || process.execPath
fs.mkdirSync(out, { recursive: true })

await build({
  entryPoints: [path.join(here, 'entry.js')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  outfile: path.join(out, 'app.cjs'),
  // Hide the "SQLite is experimental" line from the window.
  banner: { js: '{const w=process.emitWarning;process.emitWarning=(m,...a)=>String(m).includes("SQLite")?undefined:w.call(process,m,...a)}' },
})
const files = fs.readdirSync(dist, { recursive: true }).filter((f) => fs.statSync(path.join(dist, f)).isFile())
const names = files.map((f) => f.replaceAll('\\', '/'))
fs.writeFileSync(path.join(out, 'files.json'), JSON.stringify(names))
fs.writeFileSync(
  path.join(out, 'sea.json'),
  JSON.stringify({
    main: path.join(out, 'app.cjs'),
    output: path.join(out, 'app.blob'),
    disableExperimentalSEAWarning: true,
    assets: { 'files.json': path.join(out, 'files.json'), ...Object.fromEntries(files.map((f, i) => [names[i], path.join(dist, f)])) },
  }),
)
execFileSync(process.execPath, ['--experimental-sea-config', path.join(out, 'sea.json')], { stdio: 'inherit' })

// An .ico file holding one 256 px PNG.
const png = fs.readFileSync(path.join(here, 'icon.png'))
const head = Buffer.alloc(22)
head.writeUInt16LE(1, 2)
head.writeUInt16LE(1, 4)
head.writeUInt16LE(1, 10)
head.writeUInt16LE(32, 12)
head.writeUInt32LE(png.length, 14)
head.writeUInt32LE(22, 18)

const exe = R.NtExecutable.from(fs.readFileSync(nodeExe), { ignoreCert: true })
const res = R.NtExecutableResource.from(exe)
const group = R.Resource.IconGroupEntry.fromEntries(res.entries)[0]
R.Resource.IconGroupEntry.replaceIconsForResource(res.entries, group?.id ?? 1, group?.lang ?? 1033, R.Data.IconFile.from(Buffer.concat([head, png])).icons.map((i) => i.data))
const info = R.Resource.VersionInfo.fromEntries(res.entries)[0]
for (const l of info.getAllLanguagesForStringValues()) info.setStringValues(l, { FileDescription: 'Wood Dealer Manager', ProductName: 'Wood Dealer Manager', OriginalFilename: 'WoodDealer.exe', InternalName: 'WoodDealer' })
info.setFileVersion(3, 2, 1, 0)
info.setProductVersion(3, 2, 1, 0)
info.outputToResourceEntries(res.entries)
const blob = fs.readFileSync(path.join(out, 'app.blob'))
res.replaceResourceEntry({ type: 10, id: 'NODE_SEA_BLOB', lang: 0, codepage: 0, bin: blob.buffer.slice(blob.byteOffset, blob.byteOffset + blob.length) })
res.outputResource(exe)
// Switch on the embedded app: Node.js looks for this mark.
const bytes = Buffer.from(exe.generate())
const fuse = Buffer.from('NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2:0')
const at = bytes.indexOf(fuse)
if (at < 0 || bytes.indexOf(fuse, at + 1) >= 0) throw new Error('This Node.js cannot be made into a single file')
bytes[at + fuse.length - 1] = 0x31
fs.writeFileSync(path.join(out, 'WoodDealer.exe'), bytes)
console.log(`Built ${path.join(out, 'WoodDealer.exe')}`)
