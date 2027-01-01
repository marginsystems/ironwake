import { GRAVITY, axisAngle, multiply, normalize, unit, v3 } from './math.ts'
import type { Quat, V3 } from './math.ts'
import type { Dice } from './random.ts'

export const RUBBLE = 420
export const SHARDS = 120

interface Bit {
  p: V3
  v: V3
  q: Quat
  axis: V3
  spin: number
  size: V3
  heat: number
  age: number
  life: number
  metal: boolean
  still: boolean
}

export interface Heap {
  bits: Bit[]
  next: number
}

export const createHeap = (): Heap => ({ bits: [], next: 0 })

interface Throw {
  at: V3
  v: V3
  size: number
  heat?: number
  life?: number
  metal?: boolean
}

export function toss(h: Heap, r: Dice, t: Throw, cap: number): void {
  const s = t.size
  const bit: Bit = {
    p: { ...t.at },
    v: { ...t.v },
    q: normalize({ x: r(-1, 1), y: r(-1, 1), z: r(-1, 1), w: r(-1, 1) }),
    axis: unit(v3(r(-1, 1), r(-1, 1), r(-1, 1))),
    spin: r(3, 12),
    size: t.metal ? v3(s, s, s) : v3(s * r(0.8, 1.6), s * r(0.35, 0.7), s * r(0.7, 1.3)),
    heat: t.heat ?? 0,
    age: 0,
    life: t.life ?? 7,
    metal: !!t.metal,
    still: false,
  }
  if (h.bits.length < cap) h.bits.push(bit)
  else {
    h.bits[h.next] = bit
    h.next = (h.next + 1) % cap
  }
}

export function tumble(h: Heap, dt: number): void {
  for (const b of h.bits) {
    if (b.age > b.life) continue
    b.age += dt
    b.heat *= Math.exp(-dt * (b.metal ? 0.5 : 0.9))
    if (b.still) continue
    b.v.y -= GRAVITY * 1.6 * dt
    b.p.x += b.v.x * dt
    b.p.y += b.v.y * dt
    b.p.z += b.v.z * dt
    b.q = multiply(axisAngle(b.axis, b.spin * dt), b.q)
    const rest = b.metal ? b.size.y * 0.25 : b.size.y * 0.4
    if (b.p.y < rest && b.v.y < 0) {
      b.p.y = rest
      const hit = -b.v.y
      b.v.x *= 0.55
      b.v.z *= 0.55
      b.v.y = hit * 0.32
      b.spin *= 0.5
      if (hit < 2.5) b.still = true
    }
  }
}
