import { clamp, lerp, v3 } from './math.ts'
import type { V3 } from './math.ts'
import { dice, fbm } from './random.ts'
import { BLOCKS, CROSS, FRONT, STOREY } from './site.ts'
import type { Block, Wall } from './site.ts'

export const SPAWN = { x: 2.5, z: 34, yaw: 0 }
export const LANE = { half: 4.5, from: 14, to: 200 }
export const AIRSPACE = { x: 0, z: 80, rx: 230, rz: 290, floor: 62, cruise: 78, ceiling: 150 }
export const edgeOf = (x: number, z: number): number =>
  Math.hypot((x - AIRSPACE.x) / AIRSPACE.rx, (z - AIRSPACE.z) / AIRSPACE.rz)
const WALLS: Wall[] = ['concrete', 'facade', 'brick', 'plaster']

export const STREETS_X: readonly number[] = [84, 156, 236, 326, 420, 520]
export const STREETS_Z: readonly number[] = [
  -480,
  -400,
  -310,
  -215,
  -128,
  (CROSS[0] + CROSS[1]) / 2,
  48,
  135,
  222,
  320,
  410,
  520,
  620,
]

export const BEYOND: readonly Block[] = (() => {
  const r = dice(311)
  const out: Block[] = []
  let seed = 100
  const fill = (side: number, a: number, b: number): void => {
    const n = Math.max(1, Math.round((b - a) / 26))
    const w = (b - a) / n
    for (let i = 0; i < n; i++)
      out.push({
        side,
        z0: a + i * w + 1,
        z1: a + (i + 1) * w - 1,
        depth: 16,
        floors: Math.round(r(6, 11)),
        wall: WALLS[Math.floor(r(0, 4))],
        ruin: r(0.25, 0.5),
        burn: r(0.4, 0.9),
        seed: seed++,
      })
  }
  for (const side of [1, -1]) {
    fill(side, side > 0 ? 131 : 129, 211)
    fill(side, 233, 309)
    fill(side, 331, 399)
    fill(side, 421, 509)
    fill(side, -204, -141)
    fill(side, -299, -226)
    fill(side, -389, -321)
  }
  return out
})()

export interface Lot {
  x: number
  z: number
  w: number
  d: number
  h: number
  wall: Wall
  burn: number
  seed: number
  crown: number
}

function district(): Lot[] {
  const r = dice(977)
  const out: Lot[] = []
  const xs = [FRONT + 16 + 6, ...STREETS_X]
  const zs = STREETS_Z
  let seed = 0
  for (const side of [1, -1])
    for (let i = 0; i < xs.length - 1; i++)
      for (let j = 0; j < zs.length - 1; j++) {
        const x0 = xs[i] + (i ? 9 : 0)
        const x1 = xs[i + 1] - 9
        const z0 = zs[j] + 11
        const z1 = zs[j + 1] - 11
        const nx = Math.max(1, Math.round((x1 - x0) / 30))
        const nz = Math.max(1, Math.round((z1 - z0) / 30))
        for (let a = 0; a < nx; a++)
          for (let b = 0; b < nz; b++) {
            const cw = (x1 - x0) / nx
            const cd = (z1 - z0) / nz
            const w = cw - r(2, 7)
            const d = cd - r(2, 7)
            const x = side * (x0 + (a + 0.5) * cw)
            const z = z0 + (b + 0.5) * cd
            const edge = edgeOf(x, z)
            const swell = fbm(x * 0.006 + 3, z * 0.006, 2)
            const low = 3 + r(0, 4) + swell * 5 + (r() < 0.1 ? 2 : 0)
            const tall = r(9, 18) + swell * 16 + (r() < 0.1 ? r(6, 14) : 0)
            const rise = clamp((edge - 1.35) / 0.35)
            const floors = Math.round(rise > 0 ? lerp(Math.min(low, 11), tall, rise) : Math.min(low, 11))
            out.push({
              x,
              z,
              w,
              d,
              h: floors * STOREY,
              wall: WALLS[Math.floor(r(0, 4))],
              burn: r() < 0.4 ? r(0.3, 1) : 0,
              seed: seed++,
              crown: r(),
            })
          }
      }
  return out
}

interface Solid {
  lo: V3
  hi: V3
}

const solidOf = (b: Block): Solid => {
  const a = b.side * FRONT
  const c = b.side * (FRONT + b.depth)
  return { lo: v3(Math.min(a, c), 0, b.z0), hi: v3(Math.max(a, c), b.floors * STOREY * (1 - b.ruin * 0.6), b.z1) }
}

export interface Arena {
  solids: Solid[]
  lots: Lot[]
}

export function createArena(): Arena {
  const lots = district()
  const solids = [...BLOCKS, ...BEYOND].map(solidOf)
  for (const l of lots)
    solids.push({ lo: v3(l.x - l.w / 2, 0, l.z - l.d / 2), hi: v3(l.x + l.w / 2, l.h, l.z + l.d / 2) })
  solids.push({ lo: v3(-14, 0, -28), hi: v3(14, 5, -15) })
  return { solids, lots }
}

interface Strike {
  t: number
  normal: V3
}

export function cast(arena: Arena, o: V3, d: V3, far: number): Strike | null {
  let best: Strike | null = null
  let lim = far
  if (d.y < -1e-6) {
    const t = -o.y / d.y
    if (t >= 0 && t < lim) {
      lim = t
      best = { t, normal: v3(0, 1, 0) }
    }
  }
  const ex = o.x + d.x * lim
  const ez = o.z + d.z * lim
  const x0 = Math.min(o.x, ex)
  const x1 = Math.max(o.x, ex)
  const z0 = Math.min(o.z, ez)
  const z1 = Math.max(o.z, ez)
  for (const s of arena.solids) {
    if (s.hi.x < x0 || s.lo.x > x1 || s.hi.z < z0 || s.lo.z > z1) continue
    let t0 = 0
    let t1 = lim
    let axis = -1
    let sign = 0
    for (let k = 0; k < 3; k++) {
      const oo = k === 0 ? o.x : k === 1 ? o.y : o.z
      const dd = k === 0 ? d.x : k === 1 ? d.y : d.z
      const lo = k === 0 ? s.lo.x : k === 1 ? s.lo.y : s.lo.z
      const hi = k === 0 ? s.hi.x : k === 1 ? s.hi.y : s.hi.z
      if (Math.abs(dd) < 1e-9) {
        if (oo < lo || oo > hi) t1 = -1
        continue
      }
      let a = (lo - oo) / dd
      let b = (hi - oo) / dd
      let sg = -1
      if (a > b) {
        ;[a, b] = [b, a]
        sg = 1
      }
      if (a > t0) {
        t0 = a
        axis = k
        sign = sg
      }
      if (b < t1) t1 = b
      if (t0 > t1) break
    }
    if (t0 <= t1 && axis >= 0) {
      lim = t0
      best = { t: t0, normal: v3(axis === 0 ? sign : 0, axis === 1 ? sign : 0, axis === 2 ? sign : 0) }
    }
  }
  return best
}

export function roofAt(arena: Arena, x: number, z: number, pad: number): number {
  let h = 0
  for (const s of arena.solids)
    if (x > s.lo.x - pad && x < s.hi.x + pad && z > s.lo.z - pad && z < s.hi.z + pad) h = Math.max(h, s.hi.y)
  return h
}

export const inLane = (x: number, z: number): [number, number] => [
  clamp(x, -LANE.half, LANE.half),
  clamp(z, LANE.from, LANE.to),
]
