import { mkdirSync } from 'node:fs'
import type { Controls, GameplayState } from '../src/sim/game.ts'
import { call, open, snap } from './browser.ts'

interface Beat {
  name: string
  s: number
  c?: Partial<Controls>
  view?: [number, number, number]
  look?: number
  until?: string
}

const ROUTE: Beat[] = [
  { name: 'open', s: 0.8 },
  { name: 'open2', s: 1.1 },
  { name: 'fire', s: 0.7, c: { fire: true, move: 1 } },
  { name: 'kill', s: 1.0, c: { fire: true, move: 1 } },
  { name: 'walk', s: 2.5, c: { move: 1 } },
  { name: 'side', s: 0.25, c: { drag: [-20, 0] } },
  { name: 'front', s: 0.25, c: { drag: [-20, 0] } },
  { name: 'back', s: 0.5, c: { drag: [20, 0] } },
  { name: 'stomp', s: 1.3, c: { stomp: true } },
  { name: 'stomp2', s: 0.6 },
  { name: 'rise1', s: 1.2, c: { morph: true } },
  { name: 'rise2', s: 0.8 },
  { name: 'rise3', s: 0.7 },
  { name: 'rise4', s: 0.8 },
  { name: 'fly', s: 1.5 },
  { name: 'jet', s: 0.1, view: [-40, 18, 40] },
  { name: 'jet2', s: 0.1, view: [30, 30, -45] },
  { name: 'bank', s: 1.4, c: { turn: 1, fire: true } },
  { name: 'boost', s: 1.5, c: { boost: true, fire: true, turn: -0.6 } },
  { name: 'dogfight', s: 1.5, c: { fire: true, turn: -0.5 } },
  { name: 'land1', s: 1.2, c: { morph: true } },
  { name: 'land2', s: 0, until: 's.transform < 0.75' },
  { name: 'land3', s: 0, until: 's.transform < 0.45' },
  { name: 'land4', s: 0, until: 's.transform < 0.15' },
  { name: 'land5', s: 0.2, until: '!s.airborne' },
  { name: 'land6', s: 0.7 },
  { name: 'again', s: 3, c: { move: 1 } },
]

const [out = 'shots/sortie', size = '1280x720', only = '', custom = ''] = process.argv.slice(2)
const [w, h] = size.split('x').map(Number)
mkdirSync(out, { recursive: true })
const route = custom ? (JSON.parse(custom) as Beat[]) : ROUTE
const t0 = Date.now()
const { page, errors, close } = await open('?play=1&film', w, h)
console.log(`loaded in ${((Date.now() - t0) / 1000).toFixed(1)} s`)
try {
  let n = 0
  for (const b of route) {
    const c = JSON.stringify(b.c ?? {})
    const s = await call<GameplayState>(
      page,
      b.until
        ? `let s = k.advance(0.05, ${c}); for (let i = 0; i < 400 && !(${b.until}); i++) s = k.advance(0.05); return k.advance(${b.s})`
        : `return k.advance(${b.s}, ${c})`,
    )
    n++
    if (only && !only.split(',').some((o) => b.name.startsWith(o))) continue
    if (b.view) {
      const [x, y, z] = b.view
      const c = Math.cos(s.yaw)
      const q = Math.sin(s.yaw)
      await call(
        page,
        `k.view([${s.x + x * c + z * q}, ${Math.max(1, s.y + y)}, ${s.z - x * q + z * c}], [${s.x}, ${s.y + (b.look ?? 0)}, ${s.z}], 50)`,
      )
    } else await call(page, 'k.view(null)')
    const name = `${out}/${String(n).padStart(2, '0')}-${b.name}.jpg`
    const a = Date.now()
    await snap(page, name)
    console.log(
      `${name} ${s.mode} at ${s.x.toFixed(0)},${s.y.toFixed(0)},${s.z.toFixed(0)} shots ${s.shots} hits ${s.hits} kills ${s.kills} ${Date.now() - a} ms`,
    )
  }
  console.log(await call<string>(page, 'return JSON.stringify(k.report())'))
  console.log(errors.length, 'errors')
  if (errors.length) process.exitCode = 1
} finally {
  await close()
}
