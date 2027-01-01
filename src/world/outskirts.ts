import { AIRSPACE, BEYOND, STREETS_X, STREETS_Z } from '../sim/arena.ts'
import type { Lot } from '../sim/arena.ts'
import { v3 } from '../sim/math.ts'
import { dice, fbm } from '../sim/random.ts'
import type { Dice } from '../sim/random.ts'
import { FRONT, KERB, ROAD, SPAN, STOREY } from '../sim/site.ts'
import type { Wall } from '../sim/site.ts'
import type { Fire } from '../sim/types.ts'
import { part } from './build.ts'
import type { Built, Part } from './build.ts'
import { building } from './building.ts'
import type { Kit } from './building.ts'
import { createFacades, tower } from './facades.ts'
import type { Clad, Facades } from './facades.ts'
import { createMesher, placed } from './mesh.ts'
import type { Mesher, Surface } from './mesh.ts'
import { skylineSize } from './ruins.ts'
import { SKIP, block, box, chunk, tint, tube } from './shapes.ts'

interface Outskirts {
  parts: Part[]
  facades: Facades
  fires: Fire[]
}

const STYLE: Record<Wall, number> = { concrete: 0, facade: 1, brick: 2, plaster: 3 }
const storeys = (h: number): number => Math.max(2, Math.round(h / STOREY)) * STOREY

function parapet(m: Mesher, w: number, d: number, y: number, tone: number): void {
  tint(m, tone)
  const e = 0.6
  const h = y + 1.1
  box(m, 'concrete', [-w / 2, y, -d / 2], [w / 2, h, -d / 2 + e], SKIP.ny)
  box(m, 'concrete', [-w / 2, y, d / 2 - e], [w / 2, h, d / 2], SKIP.ny)
  box(m, 'concrete', [-w / 2, y, -d / 2 + e], [-w / 2 + e, h, d / 2 - e], SKIP.ny | SKIP.pz | SKIP.nz)
  box(m, 'concrete', [w / 2 - e, y, -d / 2 + e], [w / 2, h, d / 2 - e], SKIP.ny | SKIP.pz | SKIP.nz)
}

function rooftop(m: Mesher, r: Dice, w: number, d: number, top: number, crown: number): void {
  const n = 2 + Math.floor(r(0, 3))
  for (let i = 0; i < n; i++) {
    tint(m, r(0.35, 0.7))
    const s = r(1.8, 4.5)
    block(
      m,
      i ? 'steel' : 'concrete',
      [r(-0.32, 0.32) * w, top + s * 0.3, r(-0.32, 0.32) * d],
      [s, s * 0.6, s * r(0.6, 1.4)],
      SKIP.ny,
    )
  }
  if (crown < 0.25) {
    tint(m, 0.7)
    const x = w * 0.22
    tube(m, 'rust', [v3(x, top + 3, 0), v3(x, top + 7, 0)], 2.2, 10)
    tube(m, 'rust', [v3(x, top + 7, 0), v3(x, top + 8.5, 0)], 2.4, 10, 0.1)
    for (const [a, b] of [
      [-1.4, -1.4],
      [1.4, -1.4],
      [-1.4, 1.4],
      [1.4, 1.4],
    ])
      block(m, 'steel', [x + a, top + 1.5, b], [0.3, 3, 0.3], SKIP.ny | SKIP.py)
  }
}

function mast(m: Mesher, x: number, top: number, z: number, h: number): void {
  tint(m, 0.6)
  tube(m, 'steel', [v3(x, top, z), v3(x, top + h, z)], 0.6, 5, 0.3)
  m.tint = [3, 0.05, 0.03]
  block(m, 'ember', [x, top + h + 0.5, z], [1.8, 1.8, 1.8])
  m.tint = [1, 1, 1]
}

function lot(kit: Kit, f: Facades, l: Lot): void {
  const m = kit.trim
  const r = dice(5000 + l.seed)
  const far = Math.hypot(l.x, (l.z - 80) * 0.7)
  const rich = far < 260
  const tall = l.h > 60
  const burning = !tall && l.burn > 0.72 && far < 320
  const clad: Clad = {
    seed: r(0, 100),
    burn: burning ? 1.5 : l.burn,
    style: tall ? [0, 1, 4, 5][Math.floor(r(0, 4))] : STYLE[l.wall],
    tone: r(0.65, 1.15),
  }
  const tier = (l.crown > 0.55 || tall) && l.h > 20 ? storeys(l.h * r(0.55, 0.8)) : l.h
  tower(f, clad, l.x, l.z, l.w, l.d, 0, tier)
  let tw = l.w
  let td = l.d
  if (tier < l.h) {
    const k = r(0.55, 0.75)
    tw = l.w * k
    td = l.d * k
    tower(f, clad, l.x, l.z, tw, td, tier, l.h)
    if (tall && r() < 0.6) {
      const cap = l.h + Math.round(r(2, 6)) * STOREY
      tower(f, clad, l.x, l.z, tw * 0.6, td * 0.6, l.h, cap)
      if (r() < 0.6) mast(m, l.x, cap, l.z, r(12, 30))
    } else if (tall) mast(m, l.x, l.h, l.z, r(10, 24))
  }
  if (rich)
    placed(m, v3(l.x, 0, l.z), 0, () => {
      parapet(m, l.w, l.d, tier, 0.45)
      if (tier < l.h) parapet(m, tw, td, l.h, 0.45)
      if (!burning) rooftop(m, r, tw, td, l.h, l.crown)
      else
        for (let i = 0; i < 7; i++) {
          tint(m, r(0.2, 0.4))
          const s = r(1.5, 3.5)
          chunk(m, 'grit', r, v3(r(-0.3, 0.3) * tw, l.h + 0.3, r(-0.3, 0.3) * td), [s * 1.4, s * 0.6, s], r(0, 6))
        }
    })
  if (burning)
    kit.fires.push({ at: [l.x, l.h + 3.5, l.z], size: r(12, 20), power: 0, smoke: r() < 0.6 ? 2 : 0, spread: 1 })
  m.tint = [1, 1, 1]
}

function horizon(kit: Kit, f: Facades): void {
  const r = dice(808)
  const cell = 95
  const edgeX = STREETS_X[STREETS_X.length - 1]
  const z0 = STREETS_Z[0]
  const z1 = STREETS_Z[STREETS_Z.length - 1]
  for (let i = -17; i <= 17; i++)
    for (let j = -17; j <= 17; j++) {
      const cx = i * cell
      const cz = AIRSPACE.z + j * cell
      const dist = Math.hypot(cx, cz - AIRSPACE.z)
      if (dist > 1650) continue
      if (Math.abs(cx) < edgeX + 45 && cz > z0 - 45 && cz < z1 + 45) continue
      const core = fbm(cx * 0.0022 + 11, cz * 0.0022 + 4, 3)
      const n = dist < 900 && r() < 0.6 ? 2 : 1
      for (let k = 0; k < n * n; k++) {
        const s = (cell - 20) / n
        const x = cx + ((k % n) - (n - 1) / 2) * s
        const z = cz + (Math.floor(k / n) - (n - 1) / 2) * s
        const w = Math.min(s * r(0.6, 0.9), 50)
        const d = Math.min(s * r(0.6, 0.9), 50)
        const spike = r() < 0.05 + Math.max(0, core - 0.5) * 1.5 ? r(1.6, 2.4) : 1
        const h = storeys(Math.min(260, (r(18, 50) + Math.max(0, core - 0.42) * 220) * spike))
        const clad: Clad = {
          seed: r(0, 100),
          burn: r() < 0.25 ? r(0.3, 1) : 0,
          style: h > 70 ? [0, 1, 4, 5][Math.floor(r(0, 4))] : Math.floor(r(0, 4)),
          tone: r(0.6, 1.1),
        }
        if (h > 90) {
          const mid = storeys(h * r(0.6, 0.8))
          tower(f, clad, x, z, w, d, 0, mid)
          tower(f, clad, x, z, w * 0.65, d * 0.65, mid, h)
          if (h > 150 && dist < 1200 && r() < 0.5) mast(kit.trim, x, h, z, r(15, 40))
        } else tower(f, clad, x, z, w, d, 0, h)
        if (clad.burn > 0.75 && dist < 900 && r() < 0.5)
          kit.fires.push({ at: [x, h + 4, z], size: r(25, 40), power: 0, smoke: 3, spread: 1 })
      }
    }
  for (const [a, b] of [
    [531, 609],
    [-469, -411],
  ])
    for (const s of [1, -1])
      tower(f, { seed: r(0, 100), burn: 0.6, style: 1, tone: 0.8 }, s * (FRONT + 8), (a + b) / 2, 16, b - a, 0, 40)
}

function verges(kit: Kit): void {
  const m = kit.trim
  const r = dice(64)
  const runs: [number, number][] = [
    [SPAN[1], 211],
    [-204, SPAN[0]],
    [233, 309],
    [331, 399],
    [421, 509],
    [-299, -226],
    [-389, -321],
  ]
  for (const s of [1, -1])
    for (const [z0, z1] of runs) {
      const [a, b] = s > 0 ? [ROAD, FRONT + 0.5] : [-FRONT - 0.5, -ROAD]
      tint(m, 0.7)
      box(m, 'paving', [a, 0, z0], [b, KERB, z1], SKIP.ny)
    }
  const kinds: Surface[] = ['concrete', 'grit', 'brick', 'concrete']
  for (let i = 0; i < 700; i++) {
    const z = r(80, 260)
    const side = r() < 0.5 ? -1 : 1
    const x = side * (ROAD + 3 - r() ** 1.8 * 15)
    const s = Math.abs(x) < 8 ? r(0.04, 0.14) : 0.06 + r() ** 3 * 0.7
    tint(m, r(0.3, 0.7))
    chunk(m, kinds[i % 4], r, v3(x, Math.abs(x) > ROAD ? KERB : 0, z), [s * r(1, 2), s * 0.6, s], r(0, 6.3))
  }
  for (let z = 108, i0 = 0; z < 320; z += 22, i0++) {
    const s = i0 % 2 ? 1 : -1
    const x = s * r(11, 12.5)
    for (let i = 0; i < 6; i++) {
      tint(m, r(0.3, 0.6))
      chunk(m, kinds[i % 4], r, v3(x + r(-1.5, 1.5), 0.3, z + r(-2, 2)), [r(0.8, 2), r(0.5, 1.2), r(0.8, 1.6)], r(0, 6))
    }
    kit.fires.push({ at: [x, 0.3, z], size: r(3, 4.5), power: 1, smoke: 0.9, spread: 1.2 })
  }
  m.tint = [1, 1, 1]
}

export function outskirts(lots: readonly Lot[]): Outskirts {
  const m = createMesher([], 0)
  const kit: Kit = { shell: m, trim: m, fires: [], solids: [] }
  const facades = createFacades()
  for (const b of BEYOND) building(kit, b)
  for (const l of lots) lot(kit, facades, l)
  horizon(kit, facades)
  verges(kit)
  return { parts: [...m.layers.values()].map((l) => part(l, new Float32Array(0))), facades, fires: kit.fires }
}

export function withoutSkyline(world: Built): Built {
  const { tris, fires } = skylineSize()
  return {
    ...world,
    trim: world.trim
      .map((p) => ({ ...p, index: p.index.slice(0, p.index.length - (tris.get(p.surface) ?? 0)) }))
      .filter((p) => p.index.length > 0),
    fires: world.fires.slice(0, world.fires.length - fires),
  }
}
