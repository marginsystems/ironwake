import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { FIRE_COLOR, fireLight } from '../../src/sim/lamps.ts'
import { PROPS } from '../../src/sim/site.ts'
import { ATLAS } from '../../src/world/atlas.ts'
import { FLOOR, GRID, buildWorld } from '../../src/world/build.ts'
import type { Part } from '../../src/world/build.ts'

interface Assets {
  surfaces: Record<string, { average: number[] }>
}

const dir = 'tools/bake/cache'
mkdirSync(dir, { recursive: true })
const world = buildWorld()
const assets = JSON.parse(readFileSync('public/world/assets.json', 'utf8')) as Assets
const chunks: Buffer[] = []
let size = 0
const put = (a: Float32Array | Uint32Array): number => {
  const at = size
  const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength)
  chunks.push(b)
  size += b.length
  return at
}
const out = (p: Part): Record<string, unknown> => {
  let k = 0
  for (const v of p.tint) k += v
  k /= Math.max(1, p.tint.length)
  const base = assets.surfaces[p.surface]?.average ?? [0.03, 0.03, 0.03]
  return {
    surface: p.surface,
    albedo: base.map((c) => Math.min(0.8, c * k)),
    count: p.position.length / 3,
    triangles: p.index.length / 3,
    position: put(p.position),
    normal: put(p.normal),
    light: put(p.light),
    index: put(p.index),
  }
}
const shell = world.shell.map(out)
const trim = world.trim.filter((p) => p.surface !== 'ember' && p.surface !== 'pane').map(out)
const cars = PROPS.filter((p) => p.kind === 'sedan' || p.kind === 'police').map((p) => [...p.at, p.yaw])
const fires = world.fires.filter((f) => f.power > 0).map((f) => fireLight(f))
writeFileSync(`${dir}/world.bin`, Buffer.concat(chunks))
writeFileSync(
  `${dir}/world.json`,
  JSON.stringify({
    atlas: ATLAS,
    stamp: world.stamp,
    density: world.density,
    grid: GRID,
    floor: FLOOR,
    ground: assets.surfaces.asphalt.average,
    shell,
    trim,
    cars,
    fires,
    fireColor: FIRE_COLOR,
    solids: world.solids,
  }),
)
console.log(
  'atlas px/m',
  world.density.toFixed(2),
  'stamp',
  world.stamp,
  'fires',
  world.fires.length,
  'lit',
  fires.length,
)
for (const [n, list] of [
  ['shell', shell],
  ['trim', trim],
] as const)
  console.log(
    n,
    list.reduce((s, p) => s + Number(p.triangles), 0),
    list.map((p) => `${String(p.surface)}:${String(p.triangles)}`).join(' '),
  )
