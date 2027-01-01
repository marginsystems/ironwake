export interface V3 {
  x: number
  y: number
  z: number
}
export interface Quat extends V3 {
  w: number
}
export interface Pose {
  p: V3
  q: Quat
}
export type Triple = [number, number, number]

export const STEP = 1 / 60
export const GRAVITY = 9.81
export const X: Readonly<V3> = { x: 1, y: 0, z: 0 }
export const Y: Readonly<V3> = { x: 0, y: 1, z: 0 }
export const Z: Readonly<V3> = { x: 0, y: 0, z: 1 }

export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z })
export const vec = (t: readonly number[]): V3 => ({ x: t[0], y: t[1], z: t[2] })
export const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })
export const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })
export const scale = (a: V3, k: number): V3 => ({ x: a.x * k, y: a.y * k, z: a.z * k })
export const along = (a: V3, b: V3, k: number): V3 => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k })
export const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z
export const cross = (a: V3, b: V3): V3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
})
export const length = (a: V3): number => Math.hypot(a.x, a.y, a.z)
export const distance = (a: V3, b: V3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
export const unit = (a: V3): V3 => {
  const l = length(a)
  return l > 1e-9 ? scale(a, 1 / l) : v3()
}
export const mix = (a: V3, b: V3, t: number): V3 => along(a, sub(b, a), t)

export const clamp = (x: number, low = 0, high = 1): number => Math.min(high, Math.max(low, x))
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
export const smooth = (x: number): number => {
  const t = clamp(x)
  return t * t * (3 - 2 * t)
}
export const ramp = (a: number, b: number, x: number): number => smooth((x - a) / (b - a))

export const identity = (): Quat => ({ x: 0, y: 0, z: 0, w: 1 })
export function axisAngle(axis: V3, angle: number): Quat {
  const s = Math.sin(angle / 2)
  return { x: axis.x * s, y: axis.y * s, z: axis.z * s, w: Math.cos(angle / 2) }
}
export function multiply(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  }
}
export const invert = (q: Quat): Quat => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w })
export function normalize(q: Quat): Quat {
  const l = Math.hypot(q.x, q.y, q.z, q.w) || 1
  return { x: q.x / l, y: q.y / l, z: q.z / l, w: q.w / l }
}
export function rotate(q: Quat, v: V3): V3 {
  const tx = 2 * (q.y * v.z - q.z * v.y)
  const ty = 2 * (q.z * v.x - q.x * v.z)
  const tz = 2 * (q.x * v.y - q.y * v.x)
  return {
    x: v.x + q.w * tx + q.y * tz - q.z * ty,
    y: v.y + q.w * ty + q.z * tx - q.x * tz,
    z: v.z + q.w * tz + q.x * ty - q.y * tx,
  }
}
export function slerp(a: Quat, b: Quat, t: number): Quat {
  let d = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w
  const s = d < 0 ? -1 : 1
  d *= s
  let ka = 1 - t
  let kb = t
  if (d < 0.9995) {
    const angle = Math.acos(d)
    const n = Math.sin(angle)
    ka = Math.sin((1 - t) * angle) / n
    kb = Math.sin(t * angle) / n
  }
  kb *= s
  return normalize({ x: a.x * ka + b.x * kb, y: a.y * ka + b.y * kb, z: a.z * ka + b.z * kb, w: a.w * ka + b.w * kb })
}

export const euler = (yaw: number, pitch: number, roll: number): Quat =>
  multiply(multiply(axisAngle(Y, yaw), axisAngle(X, pitch)), axisAngle(Z, roll))

export function fromBasis(x: V3, y: V3, z: V3): Quat {
  const t = x.x + y.y + z.z
  if (t > 0) {
    const s = 0.5 / Math.sqrt(t + 1)
    return { w: 0.25 / s, x: (y.z - z.y) * s, y: (z.x - x.z) * s, z: (x.y - y.x) * s }
  }
  if (x.x > y.y && x.x > z.z) {
    const s = 2 * Math.sqrt(1 + x.x - y.y - z.z)
    return { w: (y.z - z.y) / s, x: 0.25 * s, y: (y.x + x.y) / s, z: (z.x + x.z) / s }
  }
  if (y.y > z.z) {
    const s = 2 * Math.sqrt(1 + y.y - x.x - z.z)
    return { w: (z.x - x.z) / s, x: (y.x + x.y) / s, y: 0.25 * s, z: (z.y + y.z) / s }
  }
  const s = 2 * Math.sqrt(1 + z.z - x.x - y.y)
  return { w: (x.y - y.x) / s, x: (z.x + x.z) / s, y: (z.y + y.z) / s, z: 0.25 * s }
}

export function aim(dir: V3, side: V3): Quat {
  const y = unit(dir)
  let x = sub(side, scale(y, dot(side, y)))
  if (length(x) < 1e-6) x = cross(y, Math.abs(y.z) < 0.9 ? Z : X)
  x = unit(x)
  return fromBasis(x, y, cross(x, y))
}

export const toWorld = (pose: Pose, v: V3): V3 => add(pose.p, rotate(pose.q, v))
export const toLocal = (pose: Pose, v: V3): V3 => rotate(invert(pose.q), sub(v, pose.p))
