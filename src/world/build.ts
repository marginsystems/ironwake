import type { Triple } from '../sim/math.ts'
import { BLOCKS, FIRES, FRONT, SPAN } from '../sim/site.ts'
import type { Fire } from '../sim/types.ts'
import { ATLAS, createAtlas } from './atlas.ts'
import { building } from './building.ts'
import type { Kit } from './building.ts'
import { createMesher } from './mesh.ts'
import type { Layer, Surface } from './mesh.ts'
import { ruins } from './ruins.ts'

export interface Grid {
  origin: Triple
  spacing: Triple
  counts: Triple
}

export const GRID: Grid = { origin: [-FRONT + 1, 0.6, -40], spacing: [3.4, 3, 3.5], counts: [11, 10, 34] }
export const FLOOR = { x: -40, z: SPAN[0], w: 80, d: SPAN[1] - SPAN[0] }

export interface Part {
  surface: Surface
  position: Float32Array
  normal: Float32Array
  uv: Float32Array
  tint: Float32Array
  light: Float32Array
  index: Uint32Array
}

export interface Built {
  shell: Part[]
  trim: Part[]
  fires: Fire[]
  solids: number[][]
  density: number
  stamp: string
}

export function part(l: Layer, light: Float32Array): Part {
  return {
    surface: l.surface,
    position: new Float32Array(l.position),
    normal: new Float32Array(l.normal),
    uv: new Float32Array(l.uv),
    tint: new Float32Array(l.tint),
    light,
    index: new Uint32Array(l.index),
  }
}

export function buildWorld(): Built {
  const kit: Kit = { shell: createMesher(), trim: createMesher([], 0), fires: [...FIRES], solids: [] }
  for (const b of BLOCKS) building(kit, b)
  ruins(kit)
  const atlas = createAtlas(kit.shell.charts)
  const shell = [...kit.shell.layers.values()].map((l) => part(l, atlas.map(l)))
  const trim = [...kit.trim.layers.values()].map((l) => part(l, new Float32Array(0)))
  let h = 2166136261 ^ ATLAS
  const mix = (v: number): void => {
    h = Math.imul(h ^ Math.round(v * 50), 16777619)
  }
  for (const p of [...shell, ...trim]) for (let i = 0; i < p.position.length; i += 11) mix(p.position[i])
  for (const p of shell) for (let i = 0; i < p.light.length; i += 13) mix(p.light[i] * 40)
  for (const f of kit.fires) [...f.at, f.power].forEach(mix)
  ;[...GRID.origin, ...GRID.spacing, ...GRID.counts].forEach(mix)
  return { shell, trim, fires: kit.fires, solids: kit.solids, density: atlas.density, stamp: (h >>> 0).toString(16) }
}
