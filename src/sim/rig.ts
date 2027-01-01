import { MECH } from './generated/mech.ts'
import type { Drive, Span } from './generated/mech.ts'
import { add, aim, along, axisAngle, clamp, distance, identity, multiply, rotate, sub, toWorld, vec } from './math.ts'
import type { Pose, Triple, V3 } from './math.ts'

export const BODY = MECH.body
export const LINKS = MECH.links
const INDEX = new Map(LINKS.map((l, i) => [l.name, i]))

export function joint(name: string): number {
  const i = INDEX.get(name)
  if (i === undefined) throw Error(`The mech has no joint ${name}`)
  return i
}

const PARENT = LINKS.map((l) => (l.parent ? joint(l.parent) : -1))
const AT = LINKS.map((l) => vec(l.at))
const AXIS = LINKS.map((l) => vec(l.axis))
const SOURCE = LINKS.map((l) => (l.drive.type === 'follow' || l.drive.type === 'fourbar' ? joint(l.drive.of) : -1))

export type Channels = Record<string, number>

export interface Machine {
  values: Float64Array
  poses: Pose[]
  spans: Float64Array
  parts: Pose[]
}

function meet(
  ay: number,
  az: number,
  ra: number,
  by: number,
  bz: number,
  rb: number,
  branch: number,
): [number, number] {
  const dy = by - ay
  const dz = bz - az
  const d = Math.hypot(dy, dz)
  if (!(d > Math.abs(ra - rb) && d < ra + rb)) throw Error(`A linkage cannot close over ${d.toFixed(3)} m`)
  const x = (ra * ra - rb * rb + d * d) / (2 * d)
  const h = branch * Math.sqrt(Math.max(0, ra * ra - x * x))
  return [ay + (dy * x - dz * h) / d, az + (dz * x + dy * h) / d]
}

function fourbar(i: number, d: Extract<Drive, { type: 'fourbar' }>, value: number): number {
  const o = AT[SOURCE[i]]
  const p = AT[i]
  const c = Math.cos(value)
  const s = Math.sin(value)
  const sy = o.y + d.crank[1] * c - d.crank[2] * s
  const sz = o.z + d.crank[1] * s + d.crank[2] * c
  const [, qy, qz] = d.rocker
  const [y, z] = meet(p.y, p.z, Math.hypot(qy, qz), sy, sz, d.coupler, d.branch)
  const ry = y - p.y
  const rz = z - p.z
  return Math.atan2(qy * rz - qz * ry, qy * ry + qz * rz)
}

interface Mount {
  a: number
  b: number
  pa: V3
  pb: V3
  side: V3
  first: number
}
const mount = (s: Span, first: number): Mount => ({
  a: joint(s.a),
  b: joint(s.b),
  pa: vec(s.pa),
  pb: vec(s.pb),
  side: vec(s.side),
  first,
})

let count = 0
const RAMS = MECH.rams.map((r) => {
  const m = mount(r, count)
  count += r.stages + 1
  return m
})
const BARS = MECH.bars.map((b) => mount(b, count++))

interface Piece {
  shape: string
  owner: string
}

export const PIECES: Piece[] = [
  ...MECH.rams.flatMap((r) =>
    Array.from({ length: r.stages + 1 }, (_, k) => ({
      shape: `${r.shape}_${k === 0 ? 'barrel' : k === r.stages ? 'rod' : `stage${k}`}`,
      owner: r.name,
    })),
  ),
  ...MECH.bars.map((b) => ({ shape: b.shape, owner: b.name })),
]

export function createMachine(): Machine {
  const blank = (): Pose => ({ p: { x: 0, y: 0, z: 0 }, q: identity() })
  return {
    values: Float64Array.from(LINKS, (l) => clamp(0, l.lo, l.hi)),
    poses: LINKS.map(blank),
    spans: new Float64Array(MECH.rams.length + MECH.bars.length),
    parts: PIECES.map(blank),
  }
}

export function place(m: Machine, i: number, root?: Pose): void {
  const l = LINKS[i]
  const v = m.values[i]
  if (PARENT[i] < 0) {
    if (root) m.poses[i] = root
    return
  }
  const up = m.poses[PARENT[i]]
  m.poses[i] =
    l.kind === 'slide'
      ? { p: toWorld(up, along(AT[i], AXIS[i], v)), q: up.q }
      : { p: toWorld(up, AT[i]), q: multiply(up.q, axisAngle(AXIS[i], v)) }
}

export function set(m: Machine, i: number, v: number): number {
  const l = LINKS[i]
  m.values[i] = clamp(v, l.lo, l.hi)
  return m.values[i]
}

export function assemble(m: Machine, root: Pose, channels: Channels): void {
  for (let i = 0; i < LINKS.length; i++) {
    const d = LINKS[i].drive
    if (d.type === 'follow') set(m, i, d.offset + d.gain * (m.values[SOURCE[i]] - d.from))
    else if (d.type === 'fourbar') set(m, i, fourbar(i, d, m.values[SOURCE[i]]))
    else if (d.type === 'channel') set(m, i, d.offset + d.gain * (channels[d.channel] ?? 0))
    place(m, i, root)
  }
  MECH.rams.forEach((r, k) => {
    const g = RAMS[k]
    const a = toWorld(m.poses[g.a], g.pa)
    const b = toWorld(m.poses[g.b], g.pb)
    const dir = sub(b, a)
    const span = distance(a, b)
    m.spans[k] = span
    const q = aim(dir, rotate(m.poses[g.a].q, g.side))
    m.parts[g.first] = { p: a, q }
    for (let s = 1; s <= r.stages; s++) {
      const outer = r.barrel + ((span - r.barrel) * s) / r.stages
      m.parts[g.first + s] = { p: along(a, dir, outer / span), q }
    }
  })
  BARS.forEach((g, k) => {
    const a = toWorld(m.poses[g.a], g.pa)
    const b = toWorld(m.poses[g.b], g.pb)
    m.spans[RAMS.length + k] = distance(a, b)
    m.parts[g.first] = { p: a, q: aim(sub(b, a), rotate(m.poses[g.a].q, g.side)) }
  })
}

export const anchor = (m: Machine, link: string, at: Triple): V3 => toWorld(m.poses[joint(link)], vec(at))

export function centreOfMass(m: Machine): V3 {
  let sum: V3 = { x: 0, y: 0, z: 0 }
  let total = 0
  LINKS.forEach((l, i) => {
    const mass = MECH.mass?.[l.shape]
    if (!mass) return
    sum = along(sum, toWorld(m.poses[i], vec(mass.centre)), mass.kg)
    total += mass.kg
  })
  return total ? along({ x: 0, y: 0, z: 0 }, sum, 1 / total) : add(m.poses[0].p, { x: 0, y: 0, z: 0 })
}
