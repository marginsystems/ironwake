import { AIRSPACE, edgeOf, roofAt } from './arena.ts'
import type { Arena } from './arena.ts'
import { damp, heading, pull, smoother, spring, toward, wrap } from './ease.ts'
import type { Spring } from './ease.ts'
import { clamp, lerp, ramp, v3 } from './math.ts'
import type { V3 } from './math.ts'

export type Mode = 'walk' | 'rise' | 'fly' | 'land'

const JET = { slow: 28, cruise: 44, fast: 70, turn: 0.85, climb: 22, sink: 6 }
const RISE = { push: 0.55, fold: 3.0, total: 4.0 }
const LAND = { fold: 2.5, gate: 66, fall: 2.7 }

interface Stick {
  move: number
  turn: number
  boost: boolean
}

export interface Flight {
  mode: Mode
  t: number
  morph: number
  at: V3
  vel: V3
  yaw: number
  pitch: number
  bank: number
  spin: number
  speed: number
  thrust: number
  boost: number
  crouch: Spring
  from: V3
  fromYaw: number
  to: V3
  toYaw: number
  glide: number
  start: V3
  startVel: V3
  about: number
}

export const createFlight = (): Flight => ({
  mode: 'walk',
  t: 0,
  morph: 0,
  at: v3(),
  vel: v3(),
  yaw: 0,
  pitch: 0,
  bank: 0,
  spin: 0,
  speed: 0,
  thrust: 0,
  boost: 0,
  crouch: spring(),
  from: v3(),
  fromYaw: 0,
  to: v3(),
  toYaw: 0,
  glide: 1,
  start: v3(),
  startVel: v3(),
  about: 0,
})

export function takeOff(f: Flight, at: V3, yaw: number): void {
  f.mode = 'rise'
  f.t = 0
  f.from = { ...at }
  f.at = { ...at }
  f.fromYaw = f.yaw = yaw
  f.toYaw = Math.cos(yaw) >= -0.2 ? 0 : Math.PI
  if (f.toYaw === 0 && at.z > 150) f.toYaw = Math.PI
  if (f.toYaw !== 0 && at.z < 60) f.toYaw = 0
  f.vel = v3()
  f.speed = f.spin = f.bank = f.pitch = 0
}

export function comeDown(f: Flight): void {
  f.mode = 'land'
  f.t = 0
  f.start = { ...f.at }
  const z = clamp(f.at.z + f.vel.z * 2.2, 36, 130)
  const dx = -f.at.x
  const dz = z - f.at.z
  const far = Math.hypot(dx, dz)
  const way = Math.abs(dz) > 25 ? dz : Math.cos(f.yaw) * 40 + f.vel.z
  f.toYaw = way >= 0 ? 0 : Math.PI
  if (z > 100) f.toYaw = Math.PI
  if (z < 70) f.toYaw = 0
  f.to = v3(clamp(f.at.x * 0.1, -2, 2), clamp(f.start.y, LAND.gate, AIRSPACE.cruise + 10), z)
  f.glide = clamp(1.3 + far / 60, 2.0, 5.6)
  const along = far > 1 ? (f.vel.x * dx + f.vel.z * dz) / far : 0
  const k = Math.min(1, (Math.max(far, 40) * 1.6) / (f.glide * Math.max(f.speed, 1))) * (along < 0 ? 0.6 : 1)
  f.startVel = v3(f.vel.x * k, f.vel.y * 0.5, f.vel.z * k)
  f.fromYaw = f.yaw
  f.about = wrap(f.toYaw - f.yaw)
}

type Cue = 'lift' | 'aloft' | 'touch' | null

function hermite(a: number, va: number, b: number, vb: number, T: number, u: number): number {
  const u2 = u * u
  const u3 = u2 * u
  return (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * T * va + (-2 * u3 + 3 * u2) * b + (u3 - u2) * T * vb
}

function rise(f: Flight, dt: number): Cue {
  const before = f.t
  f.t += dt
  const air = RISE.total - RISE.push
  const u = clamp((f.t - RISE.push) / air)
  pull(f.crouch, f.t < RISE.push ? 1.6 : 0, f.t < RISE.push ? 2.2 : 3, 0.9, dt)
  f.morph = clamp((f.t - RISE.push - 0.25) / RISE.fold)
  f.thrust = damp(f.thrust, f.t < 0.15 ? 0.2 : 1.2, 6, dt)
  const dir = heading(f.toYaw)
  const run = 62
  const end = v3(f.from.x * 0.3, AIRSPACE.cruise, f.from.z + dir.z * run)
  const climb = smoother(u * 1.1) * 0.7 + 0.3 * (1 - (1 - u) ** 2)
  const go = u ** 2.8
  const prev = f.at
  f.at = v3(lerp(f.from.x, end.x, smoother(u)), lerp(f.from.y, end.y, climb), lerp(f.from.z, end.z, go))
  f.vel = v3((f.at.x - prev.x) / dt, (f.at.y - prev.y) / dt, (f.at.z - prev.z) / dt)
  f.yaw = wrap(f.fromYaw + wrap(f.toYaw - f.fromYaw) * smoother(u / 0.7))
  f.pitch = -0.25 * Math.sin(Math.PI * clamp((u - 0.3) / 0.7))
  f.speed = Math.hypot(f.vel.x, f.vel.z)
  if (u >= 1) {
    f.mode = 'fly'
    f.t = 0
    f.morph = 1
    f.pitch = 0
    f.speed = clamp(f.speed, JET.slow, JET.fast)
    return 'aloft'
  }
  return before < RISE.push && f.t >= RISE.push ? 'lift' : null
}

function cruise(f: Flight, s: Stick, arena: Arena, dt: number): void {
  f.t += dt
  const edge = ramp(0.8, 1.05, edgeOf(f.at.x + f.vel.x, f.at.z + f.vel.z))
  const home = Math.atan2(AIRSPACE.x - f.at.x, AIRSPACE.z - f.at.z)
  const back = clamp(wrap(home - f.yaw) * 1.5, -1, 1)
  const steer = lerp(s.turn, back, edge)
  f.spin = damp(f.spin, steer * JET.turn, 2.6, dt)
  f.yaw = wrap(f.yaw + f.spin * dt)
  f.bank = damp(f.bank, (-f.spin / JET.turn) * 0.95, 3.5, dt)

  const want = s.move > 0 ? lerp(JET.cruise, JET.fast, s.move) : lerp(JET.cruise, JET.slow, -s.move)
  f.speed = toward(f.speed, want + (s.boost ? 8 : 0), (want > f.speed ? 16 : 14) * dt)
  f.boost = damp(f.boost, s.boost ? 1 : 0, 5, dt)

  const dir = heading(f.yaw)
  let roof = 0
  for (const k of [0, 0.8, 1.6])
    roof = Math.max(roof, roofAt(arena, f.at.x + dir.x * f.speed * k, f.at.z + dir.z * f.speed * k, 18))
  const floor = Math.max(AIRSPACE.floor, roof + 16)
  let vy: number
  if (s.boost) vy = JET.climb * (1 - ramp(AIRSPACE.ceiling - 25, AIRSPACE.ceiling, f.at.y))
  else if (f.at.y > AIRSPACE.cruise) vy = -Math.min(JET.sink * (s.move < 0 ? 2.2 : 1), (f.at.y - AIRSPACE.cruise) * 0.8)
  else vy = (AIRSPACE.cruise - f.at.y) * 0.8
  if (f.at.y < floor) vy = Math.max(vy, (floor - f.at.y) * 2.5)
  const ny = damp(f.vel.y, vy, 2.8, dt)
  f.vel = v3(dir.x * f.speed, ny, dir.z * f.speed)
  f.at = v3(f.at.x + f.vel.x * dt, f.at.y + ny * dt, f.at.z + f.vel.z * dt)
  f.pitch = damp(f.pitch, -Math.atan2(ny, f.speed) * 0.8, 4, dt)
  f.thrust = damp(f.thrust, 0.6 + 0.5 * clamp((f.speed - JET.slow) / (JET.fast - JET.slow)) + 0.6 * f.boost, 4, dt)
}

export function landing(f: Flight): { fold: number; fall: number; end: number } {
  const fall = f.glide - 0.35
  const end = fall + LAND.fall
  return { fold: Math.max(0.1, end - 0.45 - LAND.fold), fall, end }
}

function land(f: Flight, stand: number, dt: number): Cue {
  f.t += dt
  const T = f.glide
  const prev = f.at
  const plan = landing(f)
  f.morph = 1 - clamp((f.t - plan.fold) / LAND.fold)
  const u = clamp(f.t / T)
  const high = hermite(f.start.y, f.startVel.y, f.to.y, 0, T, u)
  const d = clamp((f.t - plan.fall) / LAND.fall)
  const sink = d * d * (1.5 - 0.5 * d)
  f.at = v3(
    hermite(f.start.x, f.startVel.x, f.to.x, 0, T, u),
    lerp(high, stand, sink),
    hermite(f.start.z, f.startVel.z, f.to.z, 0, T, u),
  )
  f.vel = v3((f.at.x - prev.x) / dt, (f.at.y - prev.y) / dt, (f.at.z - prev.z) / dt)
  f.speed = Math.hypot(f.vel.x, f.vel.z)
  const was = f.yaw
  const settle = smoother((f.t - T * 0.3) / (T * 0.7 + 0.6))
  if (f.speed > 10 && u < 0.8) {
    const course = Math.atan2(f.vel.x, f.vel.z)
    f.fromYaw += clamp(wrap(course - f.fromYaw) * 2.5, -1.4, 1.4) * dt * (1 - settle)
    f.about += wrap(f.toYaw - f.fromYaw - f.about)
  }
  f.yaw = wrap(f.fromYaw + f.about * settle)
  f.spin = damp(f.spin, wrap(f.yaw - was) / dt, 5, dt)
  const k = smoother(u)
  f.bank = damp(f.bank, clamp(-f.spin * 0.8, -0.9, 0.9) * (1 - k), 3, dt)
  f.pitch = damp(f.pitch, 0, 3, dt)
  f.boost = damp(f.boost, 0, 4, dt)
  f.thrust = damp(f.thrust, d < 0.55 ? 0.9 : 0.3, 4, dt)
  if (f.t >= plan.end) {
    f.mode = 'walk'
    f.morph = 0
    f.bank = f.pitch = f.speed = f.spin = f.boost = 0
    f.vel = v3()
    f.yaw = f.toYaw
    f.t = 0
    return 'touch'
  }
  return null
}

export function fly(f: Flight, s: Stick, arena: Arena, stand: number, dt: number): Cue {
  if (f.mode === 'rise') return rise(f, dt)
  if (f.mode === 'fly') cruise(f, s, arena, dt)
  else if (f.mode === 'land') return land(f, stand, dt)
  else {
    f.thrust = damp(f.thrust, 0, 3, dt)
    pull(f.crouch, 0, 3, 1, dt)
  }
  return null
}
