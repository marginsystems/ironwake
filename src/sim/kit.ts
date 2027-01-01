import { KIT } from './generated/kit.ts'
import { Y, along, axisAngle, clamp, identity, multiply, ramp, rotate, toWorld, v3, vec } from './math.ts'
import type { Pose, Triple, V3 } from './math.ts'
import { joint } from './rig.ts'
import type { Channels, Machine } from './rig.ts'

export const DIMS = KIT.dims
interface KitLink {
  name: string
  parent: string
  shape: string
  kind: 'hinge' | 'slide'
  at: Triple
  axis: Triple
  lo: number
  hi: number
  turn: number
  channel: string
  gain: number
  offset: number
}

export const KIT_LINKS: KitLink[] = KIT.links.map(
  ([name, parent, shape, kind, at, axis, lo, hi, turn, channel, gain, offset]) => ({
    name,
    parent,
    shape,
    kind,
    at,
    axis,
    lo,
    hi,
    turn,
    channel,
    gain,
    offset,
  }),
)
const INDEX = new Map(KIT_LINKS.map((l, i) => [l.name, i]))
const MOUNTS = KIT_LINKS.map((l) => {
  const own = INDEX.get(l.parent)
  return {
    own: own ?? -1,
    host: own === undefined ? joint(l.parent) : -1,
    at: vec(l.at),
    axis: vec(l.axis),
    turn: axisAngle(Y, l.turn),
  }
})

export interface Outfit {
  values: Float64Array
  poses: Pose[]
}

export const createOutfit = (): Outfit => ({
  values: new Float64Array(KIT_LINKS.length),
  poses: KIT_LINKS.map(() => ({ p: v3(), q: identity() })),
})

export function fit(o: Outfit, m: Machine, channels: Channels): void {
  KIT_LINKS.forEach((l, i) => {
    const k = MOUNTS[i]
    const v = l.channel ? clamp(l.offset + l.gain * (channels[l.channel] ?? 0), l.lo, l.hi) : 0
    o.values[i] = v
    const up = k.own >= 0 ? o.poses[k.own] : m.poses[k.host]
    const base = multiply(up.q, k.turn)
    o.poses[i] =
      l.kind === 'slide'
        ? { p: toWorld(up, along(k.at, k.axis, v)), q: base }
        : { p: toWorld(up, k.at), q: multiply(base, axisAngle(k.axis, v)) }
  })
}

export function mount(o: Outfit, name: string): Pose {
  const i = INDEX.get(name)
  if (i === undefined) throw Error(`The kit has no link ${name}`)
  return o.poses[i]
}

export const onKit = (o: Outfit, name: string, at: Triple): V3 => toWorld(mount(o, name), vec(at))

export function stage(name: string, u: number): number {
  const [a, b] = KIT.stages[name]
  return ramp(a, b, u)
}

const GROUPS = Object.keys(KIT.stages).filter((k) => k !== 'legs' && k !== 'arms' && k !== 'torso')

export function deploy(u: number, out: Channels): Channels {
  for (const g of GROUPS) out[g] = stage(g, u)
  return out
}

export const muzzle = (o: Outfit): { at: V3; dir: V3 } => {
  const p = mount(o, 'slide')
  return { at: toWorld(p, v3(0, -DIMS.muzzle, 0)), dir: rotate(p.q, v3(0, -1, 0)) }
}

export const exhaust = (o: Outfit, side: string): { at: V3; dir: V3 } => {
  const p = mount(o, `nozzle${side}`)
  return { at: toWorld(p, v3(0, DIMS.exhaust, 0)), dir: rotate(p.q, v3(0, -1, 0)) }
}
