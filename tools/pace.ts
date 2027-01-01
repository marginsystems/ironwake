import { writeFileSync, mkdirSync } from 'node:fs'
import type { Hook } from '../src/hook.ts'
import { open } from './browser.ts'

interface Row {
  t: number
  ms: number
  calls: number
  triangles: number
}

const [size = '1920x1080', out = 'shots/pace.json', list = '2,6,11,16,19.5,22.6,25,28'] = process.argv.slice(2)
const [w, h] = size.split('x').map(Number)
mkdirSync('shots', { recursive: true })
const t0 = Date.now()
const { page, errors, close } = await open('?film', w, h)
try {
  const load = (Date.now() - t0) / 1000
  const rows: Row[] = []
  for (const t of list.split(',').map(Number)) {
    const r = await page.evaluate<Row, number>((s) => {
      const k = window.ironwake as Hook
      const gl = k.stage.optics.renderer.getContext()
      const px = new Uint8Array(4)
      const sync = (): void => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
      k.draw(s)
      sync()
      const a = performance.now()
      let rep = k.report()
      for (let i = 0; i < 20; i++) rep = k.draw(s + i / 60)
      sync()
      return { t: s, ms: (performance.now() - a) / 20, calls: rep.calls, triangles: rep.triangles }
    }, t)
    rows.push(r)
    console.log(`t=${t} ${r.ms.toFixed(1)} ms ${r.calls} calls ${r.triangles} tris`)
  }
  const programs = await page.evaluate(() => (window.ironwake as Hook).stage.optics.renderer.info.programs?.length)
  const info = await page.evaluate(() => (window.ironwake as Hook).report())
  console.log(`load ${load.toFixed(1)} s, ${programs} programs, ${info.renderer}`)
  writeFileSync(out, JSON.stringify({ load, programs, info, rows }, null, 1))
  if (errors.length) process.exitCode = 1
} finally {
  await close()
}
