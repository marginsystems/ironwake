import { MECH } from './generated/mech.ts'
import { clamp, ramp, smooth } from './math.ts'
import { CUES, STEPS } from './motion.ts'
import { hash, noise } from './random.ts'
import type { Channels } from './rig.ts'

export const WAKE = {
  beacon: 2.6,
  doors: 3.4,
  core: 4.0,
  spine: 5.0,
  legs: 5.8,
  arms: 6.5,
  shoulders: 7.2,
  visor: 8.1,
  eyes: 8.9,
  vents: 10.1,
  stacks: 10.0,
  blast: 10.5,
  lamps: 11.3,
} as const

export const GLOWS: readonly string[] = MECH.glows

function strike(t: number, start: number, seed: number, span = 0.7): number {
  const a = t - start
  if (a <= 0) return 0
  if (a > span + 1.5) return 1
  const u = a / span
  if (u < 1) {
    const tick = Math.floor(a * 22)
    const on = hash(tick, seed) < 0.25 + u * 0.8 ? 1 : 0.08
    return on * (0.35 + 0.9 * u)
  }
  return 1 + 0.6 * Math.exp(-(a - span) * 5)
}

function ignite(t: number, start: number): number {
  const a = t - start
  if (a <= 0) return 0
  if (a < 0.12) return 0.5
  if (a < 0.22) return 0.05
  const b = a - 0.22
  return 1 + 2.2 * Math.exp(-b * 4) * smooth(b / 0.05)
}

function after(t: number, rate: number): number {
  let sum = 0
  for (const s of STEPS) if (t > s.t) sum += s.power * Math.exp(-(t - s.t) * rate)
  return sum
}

export function glows(t: number, out: Float32Array): Float32Array {
  const breath = 1 + 0.08 * Math.sin(t * 2.4)
  const surge = 1 + 0.35 * Math.exp(-Math.max(0, t - WAKE.blast) * 1.5) * (t > WAKE.blast ? 1 : 0) + 0.2 * after(t, 4)
  GLOWS.forEach((g, i) => {
    let v: number
    if (g === 'beacon') {
      const idle = 0.25 * Math.max(0, Math.sin(t * 2.2)) ** 8
      const live = ramp(WAKE.beacon, WAKE.beacon + 0.3, t) * (0.15 + 1.2 * smooth((Math.sin(t * 5) - 0.3) * 2))
      v = Math.max(idle, live)
    } else if (g === 'core')
      v = strike(t, WAKE.core, 3, 1.0) * breath * surge * (0.3 + 0.7 * ramp(WAKE.core, WAKE.core + 2, t))
    else if (g === 'eyes') v = ignite(t, WAKE.eyes)
    else if (g === 'vents')
      v = ramp(WAKE.vents - 1.5, WAKE.blast + 0.5, t) * (0.8 + 0.25 * noise(t * 3, 4)) * surge + 0.5 * after(t, 2)
    else if (g === 'lamps') v = strike(t, WAKE.lamps, 9, 0.35)
    else v = strike(t, WAKE[g as keyof typeof WAKE], i * 7 + 1) * breath * surge
    out[i] = v
  })
  return out
}

function spin(t: number, start: number, ramp_: number, speed: number): number {
  const a = t - start
  if (a <= 0) return 0
  return a < ramp_ ? (speed * a * a) / (2 * ramp_) : speed * (a - ramp_ / 2)
}

function servo(t: number, start: number, span: number): number {
  const u = clamp((t - start) / span)
  const s = u * u * (3 - 2 * u)
  const settle = t > start + span ? 0.03 * Math.exp(-(t - start - span) * 8) * Math.sin((t - start - span) * 30) : 0
  return s - Math.abs(settle)
}

export function channels(t: number): Channels {
  const venting = servo(t, WAKE.vents, 0.6) - 0.55 * ramp(15, 17, t) + 0.5 * clamp(after(t, 1.5))
  return {
    doors: servo(t, WAKE.doors, 1.6),
    iris: spin(t, WAKE.core, 3, 2.2),
    fans: spin(t, WAKE.spine, 4, 14),
    visor: servo(t, WAKE.visor, 0.9),
    vents: clamp(venting),
    stacks: servo(t, WAKE.stacks, 1.0),
  }
}

interface Venting {
  t: number
  span: number
  power: number
  which: 'all' | 'stacks' | 'legs' | 'body'
}

export const VENTING: readonly Venting[] = [
  { t: WAKE.blast, span: 1.7, power: 1, which: 'all' },
  { t: CUES.rise + 0.8, span: 0.8, power: 0.4, which: 'stacks' },
  { t: CUES.release + 0.2, span: 0.9, power: 0.55, which: 'legs' },
  { t: CUES.stand - 1.0, span: 1.1, power: 0.7, which: 'body' },
  ...STEPS.filter((s) => s.power > 0.9).map((s): Venting => ({ t: s.t + 0.1, span: 0.6, power: 0.4, which: 'stacks' })),
]

export function vents(link: string, which: Venting['which']): boolean {
  if (which === 'all') return true
  if (which === 'stacks') return link.startsWith('stack')
  if (which === 'legs') return link.startsWith('shin')
  return link === 'chest' || link.startsWith('pauldron') || link.startsWith('stack')
}
