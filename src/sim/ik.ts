import {
  X,
  Y,
  Z,
  add,
  axisAngle,
  clamp,
  cross,
  dot,
  fromBasis,
  invert,
  length,
  multiply,
  rotate,
  scale,
  sub,
  toLocal,
  unit,
  v3,
} from './math.ts'
import type { Pose, Quat, V3 } from './math.ts'
import { BODY, LINKS, joint, place, set } from './rig.ts'
import type { Machine } from './rig.ts'

export interface Chain {
  base: number
  swing: number
  spread: number
  twist: number
  bend: number
  upper: number
  lower: number
  sign: number
}

function chain(
  base: string,
  names: [string, string, string, string],
  upper: number,
  lower: number,
  sign: number,
): Chain {
  const [swing, spread, twist, bend] = names.map(joint)
  return { base: joint(base), swing, spread, twist, bend, upper, lower, sign }
}

export const leg = (s: string): Chain =>
  chain('pelvis', [`hip${s}`, `yoke${s}`, `thigh${s}`, `shin${s}`], BODY.thigh, BODY.shin, 1)
export const arm = (s: string): Chain =>
  chain('chest', [`shoulder${s}`, `lift${s}`, `arm${s}`, `fore${s}`], BODY.upper, BODY.fore, -1)

function angles(q: Quat): [number, number, number] {
  const down = rotate(q, v3(0, -1, 0))
  const spread = Math.asin(clamp(down.x, -1, 1))
  const swing = Math.atan2(-down.z, -down.y)
  const rest = multiply(invert(multiply(axisAngle(X, swing), axisAngle(Z, spread))), q)
  const side = rotate(rest, X)
  return [swing, spread, Math.atan2(-side.z, side.x)]
}

export function reach(m: Machine, c: Chain, target: V3, pole: V3, heading?: V3): number {
  const base = m.poses[c.base]
  const at = LINKS[c.swing].at
  const t = sub(toLocal(base, target), v3(at[0], at[1], at[2]))
  const hint = rotate(invert(base.q), pole)
  const lim = LINKS[c.bend]
  const far = (a: number): number => Math.sqrt(c.upper ** 2 + c.lower ** 2 + 2 * c.upper * c.lower * Math.cos(a))
  const most = far(c.sign > 0 ? lim.lo : lim.hi)
  const least = far(c.sign > 0 ? lim.hi : lim.lo)
  const want = length(t)
  const d = clamp(want, least, most)
  const dir = unit(t)
  const bend = Math.acos(clamp((d * d - c.upper ** 2 - c.lower ** 2) / (2 * c.upper * c.lower), -1, 1))
  const open = Math.acos(clamp((c.upper ** 2 + d * d - c.lower ** 2) / (2 * c.upper * d), -1, 1))
  let out = sub(hint, scale(dir, dot(hint, dir)))
  if (length(out) < 1e-5) out = cross(dir, X)
  out = unit(out)
  if (heading) {
    const axis = cross(rotate(invert(base.q), heading), dir)
    if (length(axis) > 1e-3) out = unit(cross(dir, axis))
  }
  const upper = add(scale(dir, Math.cos(open)), scale(out, Math.sin(open)))
  const y = scale(upper, -1)
  const z = unit(scale(sub(out, scale(upper, dot(out, upper))), c.sign))
  const x = cross(y, z)
  const [a, b, g] = angles(fromBasis(x, y, z))
  set(m, c.swing, a)
  set(m, c.spread, b)
  set(m, c.twist, g)
  set(m, c.bend, c.sign * bend)
  for (const i of [c.swing, c.spread, c.twist, c.bend]) place(m, i)
  return want - d
}

export function plant(m: Machine, ankle: number, foot: number, want: Quat): void {
  const shin = m.poses[ankle - 1]
  const rel = multiply(invert(shin.q), want)
  const up = rotate(rel, Y)
  set(m, ankle, Math.atan2(up.z, up.y))
  set(m, foot, Math.asin(clamp(-up.x, -1, 1)))
  place(m, ankle)
  place(m, foot)
}

export function grip(m: Machine, wrist: number, hand: number, want: Quat): void {
  const fore: Pose = m.poses[wrist - 1]
  const rel = multiply(invert(fore.q), want)
  const down = rotate(rel, v3(0, -1, 0))
  const face = rotate(rel, Z)
  set(m, wrist, Math.atan2(face.x, face.z))
  place(m, wrist)
  const local = rotate(invert(m.poses[wrist].q), rotate(fore.q, down))
  set(m, hand, Math.atan2(local.x, -local.y))
  place(m, hand)
}
