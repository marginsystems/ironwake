import { MECH } from './generated/mech.ts'
import { along, clamp, distance, dot, sub } from './math.ts'
import type { V3 } from './math.ts'
import { anchor } from './rig.ts'
import type { Machine } from './rig.ts'

interface Capsule {
  link: string
  a: V3
  b: V3
  r: number
}

export const capsules = (machine: Machine): Capsule[] =>
  MECH.colliders.map((c) => ({
    link: c.link,
    a: anchor(machine, c.link, c.a),
    b: anchor(machine, c.link, c.b),
    r: c.r,
  }))

export function gapTo(c: Capsule, p: V3): number {
  const ab = sub(c.b, c.a)
  const t = clamp(dot(sub(p, c.a), ab) / Math.max(dot(ab, ab), 1e-9))
  return distance(p, along(c.a, ab, t)) - c.r
}

export function gapBetween(c: Capsule, d: Capsule): number {
  const u = sub(c.b, c.a)
  const v = sub(d.b, d.a)
  const w = sub(c.a, d.a)
  const uu = dot(u, u)
  const vv = dot(v, v)
  const uv = dot(u, v)
  const uw = dot(u, w)
  const vw = dot(v, w)
  const den = uu * vv - uv * uv
  let s = den > 1e-9 ? clamp((uv * vw - uw * vv) / den) : 0
  const t = clamp((uv * s + vw) / vv)
  s = clamp((uv * t - uw) / uu)
  return distance(along(c.a, u, s), along(d.a, v, t)) - c.r - d.r
}
