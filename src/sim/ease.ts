import { clamp, v3 } from './math.ts'
import type { V3 } from './math.ts'

export const wrap = (a: number): number => a - Math.PI * 2 * Math.floor((a + Math.PI) / (Math.PI * 2))
export const damp = (a: number, b: number, rate: number, dt: number): number => b + (a - b) * Math.exp(-rate * dt)
export const dampAngle = (a: number, b: number, rate: number, dt: number): number =>
  a + wrap(b - a) * (1 - Math.exp(-rate * dt))
export const dampV = (a: V3, b: V3, rate: number, dt: number): V3 =>
  v3(damp(a.x, b.x, rate, dt), damp(a.y, b.y, rate, dt), damp(a.z, b.z, rate, dt))
export const toward = (a: number, b: number, step: number): number => a + clamp(b - a, -step, step)
export const heading = (yaw: number): V3 => v3(Math.sin(yaw), 0, Math.cos(yaw))
export const turnY = (x: number, z: number, yaw: number): [number, number] => {
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  return [x * c + z * s, -x * s + z * c]
}
export const smoother = (x: number): number => {
  const t = clamp(x)
  return t * t * t * (t * (t * 6 - 15) + 10)
}

export interface Spring {
  x: number
  v: number
}
export const spring = (x = 0): Spring => ({ x, v: 0 })

export function pull(s: Spring, target: number, freq: number, ratio: number, dt: number): number {
  const w = freq * Math.PI * 2
  const n = Math.max(1, Math.ceil((dt * w) / 0.4))
  const h = dt / n
  for (let i = 0; i < n; i++) {
    s.v += (w * w * (target - s.x) - 2 * ratio * w * s.v) * h
    s.x += s.v * h
  }
  return s.x
}

export function curve(table: readonly number[], phase: number): number {
  const n = table.length
  const f = (phase - Math.floor(phase)) * n
  const i = Math.floor(f) % n
  const k = f - Math.floor(f)
  const a = table[(i + n - 1) % n]
  const b = table[i]
  const c = table[(i + 1) % n]
  const d = table[(i + 2) % n]
  return b + 0.5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - d + k * (3 * (b - c) + d - a)))
}

export function track(table: readonly number[], u: number): number {
  const f = clamp(u) * (table.length - 1)
  const i = Math.min(Math.floor(f), table.length - 2)
  return table[i] + (table[i + 1] - table[i]) * (f - i)
}
