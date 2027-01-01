import { mkdirSync } from 'node:fs'
import type { Hook, Report } from '../src/hook.ts'
import { call, open, snap } from './browser.ts'

const [list = '2,4.5,7,9.5,11,13.5,16,19.5,22.6,24.5,28', out = 'shots/run', size = '1280x720', setup = ''] =
  process.argv.slice(2)
const [w, h] = size.split('x').map(Number)
mkdirSync(out, { recursive: true })
const { page, errors, close } = await open('?film', w, h)
try {
  if (setup) await call(page, setup)
  let n = 0
  for (const entry of list.split(',')) {
    const [item, extra] = entry.split('@')
    if (extra) await call(page, extra.replaceAll('~', ','))
    const [t, eye, at, fov] = item.split(';')
    await call(page, `k.seek(${Number(t)})`)
    if (eye) await call(page, `k.view([${eye.split('/').join(',')}], [${at.split('/').join(',')}], ${fov ?? 45})`)
    else await call(page, 'k.view(null)')
    const name = `${out}/${String(n++).padStart(2, '0')}-t${t}.jpg`
    await snap(page, name)
    const r: Report = await page.evaluate(() => (window.ironwake as Hook).report())
    console.log(name, n === 1 ? JSON.stringify(r) : `cut ${r.cut} calls ${r.calls}`)
  }
  console.log(errors.length, 'errors')
  if (errors.length) process.exitCode = 1
} finally {
  await close()
}
