import { MECH } from './generated/mech.ts'
import { clamp, smooth, vec } from './math.ts'
import type { Triple, V3 } from './math.ts'
import { STEPS } from './motion.ts'
import { hash, noise } from './random.ts'
import { anchor } from './rig.ts'
import type { Machine } from './rig.ts'
import { ARCS, BLASTS, SIGNALS } from './site.ts'
import { GLOWS, WAKE } from './systems.ts'
import type { Fire, Lamp, Signal } from './types.ts'

export const FIRE_COLOR: Triple = [1, 0.42, 0.12]
const FIRE_GAIN = 22

export const GLOW_COLOR: Record<string, Triple> = {
  core: [0.15, 0.65, 1],
  spine: [0.15, 0.65, 1],
  legs: [0.15, 0.65, 1],
  arms: [0.15, 0.65, 1],
  shoulders: [0.15, 0.65, 1],
  vents: [1, 0.36, 0.08],
  eyes: [0.2, 0.75, 1],
  lamps: [0.85, 0.92, 1],
  beacon: [1, 0.08, 0.04],
}

export function fireLight(f: Fire): Lamp {
  const power = FIRE_GAIN * f.power * f.size ** 1.5
  return {
    at: vec([f.at[0], f.at[1] + f.size * 0.45, f.at[2]]),
    color: FIRE_COLOR,
    power,
    reach: f.size * 9 + 12,
    fixed: true,
  }
}

const flicker = (t: number, seed: number): number =>
  0.72 + 0.4 * noise(t * 5.3, seed * 3.1) + 0.22 * (noise(t * 13, seed * 1.7 + 50) - 0.5)

export function signal(s: Signal, t: number): number {
  if (s.kind === 'police') {
    const u = (t * 1.25 + Math.floor(s.seed / 2) * 0.37 + (s.seed % 2) * 0.5) % 1
    if (u > 0.42) return 0.02
    return (u * 14) % 1 < 0.6 ? 1 : 0.1
  }
  if (s.kind === 'alarm') return 0.05 + smooth((Math.sin(t * 4 + s.seed) - 0.2) * 1.6)
  const spell = noise(t * 0.7, s.seed)
  const tick = hash(Math.floor(t * 18), s.seed)
  if (s.kind === 'sign') return spell < 0.4 ? (tick < 0.5 ? 0.9 : 0.05) : 0.85 + 0.15 * tick
  return spell < 0.45 ? (tick < 0.55 ? 1 : 0.1) : 0.9 + 0.1 * noise(t * 9, s.seed)
}

interface Arc {
  t: number
  at: V3
  power: number
  seed: number
}

export const SPARKS: readonly Arc[] = (() => {
  const out: Arc[] = []
  let n = 0
  for (let t = 0.6; t < 30; t += 0.5 + hash(n, 3) * 1.3) {
    const a = ARCS[Math.floor(hash(n, 8) * ARCS.length)]
    out.push({ t, at: vec(a), power: 0.6 + hash(n, 5) * 0.8, seed: n++ })
  }
  return out
})()

const ARC_COLOR: Triple = [0.6, 0.75, 1]

const SIGNAL_GAIN: Record<Signal['kind'], number> = { police: 90, alarm: 60, lamp: 160, sign: 110 }
const MECH_GAIN: Record<string, number> = { core: 45, lamps: 40, eyes: 8 }

export function gather(t: number, fires: readonly Lamp[], m: Machine, glow: Float32Array): Lamp[] {
  const out: Lamp[] = fires.map((f, i) => ({ ...f, power: f.power * flicker(t, i), rank: f.power }))
  for (const s of SIGNALS) {
    const full = SIGNAL_GAIN[s.kind] * s.power
    out.push({ at: vec(s.at), color: s.color, power: full * signal(s, t), reach: 40, rank: full * 0.7 })
  }
  for (const l of MECH.lamps) {
    const k = glow[GLOWS.indexOf(l.glow)]
    if (k > 0.02)
      out.push({
        at: anchor(m, l.link, l.at),
        color: GLOW_COLOR[l.glow],
        power: MECH_GAIN[l.glow] * k,
        reach: 35,
        rank: MECH_GAIN[l.glow] * 4,
      })
  }
  for (const a of SPARKS) {
    const age = t - a.t
    if (age > 0 && age < 0.5)
      out.push({
        at: a.at,
        color: ARC_COLOR,
        power: 160 * a.power * Math.exp(-age * 9) * (0.5 + hash(Math.floor(t * 40), a.seed)),
        reach: 30,
      })
  }
  for (const s of STEPS) {
    const age = t - s.t
    if (age > 0 && age < 1.5)
      out.push({
        at: { x: s.at.x, y: 0.8, z: s.at.z + 3.4 },
        color: FIRE_COLOR,
        power: 70 * s.power * Math.exp(-age * 3.5),
        reach: 30,
      })
  }
  for (const b of BLASTS) {
    const age = t - b.t
    if (age > 0 && age < 3)
      out.push({ at: vec(b.at), color: FIRE_COLOR, power: 9000 * Math.exp(-age * 1.8) * smooth(age / 0.1), reach: 160 })
  }
  const blast = t - WAKE.blast
  if (blast > 0 && blast < 2)
    out.push({
      at: anchor(m, 'chest', [0, 7, -2]),
      color: GLOW_COLOR.vents,
      power: 150 * Math.exp(-blast * 2.5),
      reach: 40,
    })
  return out
}

export function strongest(all: Lamp[], focus: V3, count: number): Lamp[] {
  const weight = (l: Lamp): number => {
    const d = Math.hypot(l.at.x - focus.x, l.at.y - focus.y, l.at.z - focus.z)
    return ((l.rank ?? l.power) / (d * d + 150)) * clamp(1.5 - d / 80, 0.05, 1)
  }
  const order = all.map((l) => ({ l, w: weight(l) })).sort((a, b) => b.w - a.w)
  const floor = order[count]?.w ?? 0
  return order
    .slice(0, count)
    .map(({ l, w }) => (floor > 0 ? { ...l, power: l.power * smooth((w / floor - 1) / 0.6) } : l))
    .filter((l) => l.power > 0.01)
}
