import { inLane } from './arena.ts'
import { curve, damp, pull, smoother, spring, toward, track, turnY, wrap } from './ease.ts'
import type { Spring } from './ease.ts'
import { GAIT } from './generated/gait.ts'
import { clamp, lerp, ramp, v3 } from './math.ts'
import type { V3 } from './math.ts'
import { BODY } from './rig.ts'

const PACE = { forward: 5, back: 3, turn: 0.8, accel: 4.5, brake: 6, period: 2.2 }
const DUTY = 0.56
const HALF = GAIT.half + 0.15
const REACH = Math.sqrt(BODY.thigh ** 2 + BODY.shin ** 2 + 2 * BODY.thigh * BODY.shin * Math.cos(0.28))
const STRIDE = 3.0
const TWIST = 0.24

export interface Foot {
  side: number
  x: number
  z: number
  yaw: number
  lift: number
  pitch: number
  toe: number
  down: boolean
  u: number
  span: number
  fromX: number
  fromZ: number
  fromYaw: number
  toX: number
  toZ: number
  toYaw: number
  high: number
  stomp: boolean
  grind: boolean
  roll: number
}

interface Fall {
  side: number
  at: V3
  yaw: number
  power: number
  stomp: boolean
}

export interface Drive {
  move: number
  turn: number
}

export interface Walker {
  x: number
  z: number
  yaw: number
  speed: number
  spin: number
  vx: number
  vz: number
  phase: number
  weight: number
  feet: [Foot, Foot]
  next: number
  rest: number
  height: number
  dip: Spring
  sway: Spring
  lean: Spring
  bank: Spring
  stomp: number
  queued: boolean
  falls: Fall[]
}

const foot = (side: number): Foot => ({
  side,
  x: 0,
  z: 0,
  yaw: 0,
  lift: 0,
  pitch: 0,
  toe: 0,
  down: true,
  u: 0,
  span: 1,
  fromX: 0,
  fromZ: 0,
  fromYaw: 0,
  toX: 0,
  toZ: 0,
  toYaw: 0,
  high: 1,
  stomp: false,
  grind: false,
  roll: 0,
})

function home(x: number, z: number, yaw: number, side: number): [number, number] {
  const [ox, oz] = turnY(side * HALF, -0.3, yaw)
  return [x + ox, z + oz]
}

export function settle(w: Walker, x: number, z: number, yaw: number): void {
  Object.assign(w, { x, z, yaw, speed: 0, spin: 0, vx: 0, vz: 0, weight: 0, rest: 0, stomp: -1, queued: false })
  for (const f of w.feet) {
    const [hx, hz] = home(x, z, yaw, f.side)
    Object.assign(f, foot(f.side), { x: hx, z: hz, yaw: yaw + f.side * GAIT.toeOut })
  }
}

export function createWalker(x: number, z: number, yaw: number): Walker {
  const w: Walker = {
    x,
    z,
    yaw,
    speed: 0,
    spin: 0,
    vx: 0,
    vz: 0,
    phase: 0,
    weight: 0,
    feet: [foot(1), foot(-1)],
    next: 1,
    rest: 0,
    height: GAIT.stand - 0.2,
    dip: spring(),
    sway: spring(),
    lean: spring(),
    bank: spring(),
    stomp: -1,
    queued: false,
    falls: [],
  }
  settle(w, x, z, yaw)
  return w
}

export const gaitCurve = (name: keyof typeof GAIT.cycle, phase: number): number => curve(GAIT.cycle[name], phase)

function astray(w: Walker, f: Foot): number {
  const [hx, hz] = home(w.x, w.z, w.yaw, f.side)
  return Math.hypot(f.x - hx, f.z - hz) + Math.abs(wrap(f.yaw - f.side * GAIT.toeOut - w.yaw)) * 4
}

function aim(w: Walker, f: Foot, left: number): void {
  const lead = left + (f.stomp ? 0.1 : (PACE.period * DUTY) / 2)
  const yaw = w.yaw + clamp(w.spin * (left + 0.3), -TWIST, TWIST)
  const ahead = f.stomp ? 0.6 : 0
  const [hx, hz] = home(w.x + w.vx * lead, w.z + w.vz * lead, yaw, f.side)
  const [ax, az] = turnY(0, ahead, yaw)
  let tx = hx + ax
  let tz = hz + az
  const [cx, cz] = home(w.x + w.vx * left, w.z + w.vz * left, yaw, f.side)
  let [lx, lz] = turnY(tx - cx, tz - cz, -yaw)
  lz = clamp(lz, w.speed < -0.5 ? -2.2 : -STRIDE, STRIDE * 0.85)
  lx = clamp(lx * f.side, -0.6, 1.4) * f.side
  const o = w.feet[f.side > 0 ? 1 : 0]
  const [ox] = turnY(o.x - cx, o.z - cz, -yaw)
  const gap = (lx - ox) * f.side
  if (gap < 3.9) lx = Math.min(ox * f.side + 3.9, 1.8) * f.side
  ;[tx, tz] = turnY(lx, lz, yaw)
  f.toX = cx + tx
  f.toZ = cz + tz
  f.toYaw = yaw + f.side * GAIT.toeOut
}

function raise(w: Walker, i: number, stomp: boolean): void {
  const f = w.feet[i]
  f.down = false
  f.u = 0
  f.stomp = stomp
  f.span = stomp ? 1.05 : PACE.period * (1 - DUTY)
  f.fromX = f.x
  f.fromZ = f.z
  f.fromYaw = f.yaw
  f.roll = f.pitch
  f.grind = false
  aim(w, f, f.span)
  const far = Math.hypot(f.toX - f.x, f.toZ - f.z) + Math.abs(wrap(f.toYaw - f.yaw)) * 3
  if (!stomp)
    f.span *=
      clamp(0.7 + far / 12, 0.75, 1) * (w.speed < -0.5 ? 0.85 : 1) * (1 - 0.35 * clamp(Math.abs(w.spin) / PACE.turn))
  f.high = clamp(0.45 + far / 8, 0.5, 1.05)
  w.next = 1 - i
  if (w.weight < 0.05) w.phase = (i === 0 ? 0 : 0.5) - (1 - DUTY)
}

function swing(w: Walker, f: Foot, dt: number): void {
  f.u = Math.min(1, f.u + dt / f.span)
  const u = f.u
  if (u < 0.6) {
    const [px, pz, py] = [f.toX, f.toZ, f.toYaw]
    aim(w, f, (1 - u) * f.span)
    const k = 1 - Math.exp(-10 * dt)
    f.toX = lerp(px, f.toX, k)
    f.toZ = lerp(pz, f.toZ, k)
    f.toYaw = py + wrap(f.toYaw - py) * k
  }
  let e: number
  if (f.stomp) {
    e = smoother(u / 0.6)
    f.lift = u < 0.72 ? 3.0 * smoother(u / 0.55) : 3.0 * (1 - ((u - 0.72) / 0.28) ** 2)
    f.pitch = -0.12 * Math.sin(Math.PI * clamp(u / 0.8))
  } else {
    e = track(GAIT.swing.along, u)
    f.lift = track(GAIT.swing.lift, u) * f.high
    const dir = clamp(w.speed / PACE.forward, -1, 1)
    f.pitch = f.roll * (1 - ramp(0, 0.6, u)) + track(GAIT.swing.pitch, u) * dir * (1 - ramp(0.75, 1, u))
  }
  if (f.stomp) f.pitch += f.roll * (1 - ramp(0, 0.4, u))
  f.toe = -Math.max(0, f.pitch)
  f.x = lerp(f.fromX, f.toX, e)
  f.z = lerp(f.fromZ, f.toZ, e)
  f.yaw = f.fromYaw + wrap(f.toYaw - f.fromYaw) * smoother((u - 0.05) / 0.8)
  const off = wrap(f.yaw - f.side * GAIT.toeOut - w.yaw)
  f.yaw -= off - clamp(off, -TWIST, TWIST)
  f.toYaw = w.yaw + f.side * GAIT.toeOut + clamp(wrap(f.toYaw - f.side * GAIT.toeOut - w.yaw), -TWIST, TWIST)
  const [hx, hz] = home(w.x, w.z, w.yaw, f.side)
  const [lx, lz] = turnY(f.x - hx, f.z - hz, -w.yaw)
  const [ox, oz] = turnY(clamp(lx * f.side, -0.8, 2.0) * f.side, clamp(lz, -4, 3.4), w.yaw)
  f.x = hx + ox
  f.z = hz + oz
  const goal = (f.side > 0 ? 0 : 0.5) - (1 - DUTY) * (1 - u)
  w.phase += ((1 - DUTY) / f.span) * dt
  const err = goal - w.phase - Math.round(goal - w.phase)
  w.phase += clamp(err, -0.6 * dt, 0.6 * dt)
  if (u >= 1) {
    f.down = true
    f.lift = f.pitch = f.toe = 0
    const power = f.stomp ? 2.4 : clamp(0.45 + f.high * 0.55, 0.5, 1)
    const [fx, fz] = turnY(0, 0.8, f.yaw)
    w.falls.push({ side: f.side, at: v3(f.x + fx, 0, f.z + fz), yaw: f.yaw, power, stomp: f.stomp })
    w.dip.v -= f.stomp ? 14 : 5 * power
    w.rest = 0
    if (f.stomp) w.stomp = 0
    f.stomp = false
  }
}

export function walk(w: Walker, d: Drive, dt: number): void {
  w.falls.length = 0
  const busy = w.stomp >= 0 || w.queued || w.feet.some((f) => f.stomp)
  if (w.stomp >= 0) {
    w.stomp += dt
    if (w.stomp > 0.55) w.stomp = -1
  }
  const move = busy ? 0 : d.move
  const turn = busy ? 0 : d.turn
  const want = move >= 0 ? move * PACE.forward : move * PACE.back
  const braking = Math.abs(want) < Math.abs(w.speed) || want * w.speed < 0
  const before = w.speed
  w.speed = toward(w.speed, want, (braking ? PACE.brake : PACE.accel) * dt)
  w.spin = damp(w.spin, turn * PACE.turn, turn ? 3.5 : 5, dt)

  let lag = 0
  let twist = 0
  for (const f of w.feet) {
    if (!f.down) continue
    const [hx, hz] = home(w.x, w.z, w.yaw, f.side)
    lag = Math.max(lag, Math.hypot(f.x - hx, f.z - hz))
    twist = Math.max(twist, -Math.sign(w.spin) * wrap(f.yaw - f.side * GAIT.toeOut - w.yaw))
  }
  const hold = 1 - ramp(STRIDE + 0.3, STRIDE + 1.2, lag)
  const holdTurn = 1 - 0.6 * ramp(TWIST * 0.6, TWIST, twist)
  const dyaw = w.spin * holdTurn * dt
  w.yaw = wrap(w.yaw + dyaw)
  for (const f of w.feet) {
    if (!f.down) continue
    const off = wrap(f.yaw - f.side * GAIT.toeOut - w.yaw)
    const over = Math.abs(off) - TWIST * 0.8
    if (over > 0 && dyaw !== 0) {
      const give = Math.sign(off) * Math.min(over, Math.abs(dyaw))
      const [ox, oz] = turnY(f.x - w.x, f.z - w.z, -give)
      f.x = w.x + ox
      f.z = w.z + oz
      f.yaw -= give
      f.grind = true
    } else f.grind = false
    const [hx, hz] = home(w.x, w.z, w.yaw, f.side)
    const [lx, lz] = turnY(f.x - hx, f.z - hz, -w.yaw)
    const kx = clamp(lx * f.side, -1.0, 2.2) * f.side
    const kz = clamp(lz, -4.2, 3.6)
    if (kx !== lx || kz !== lz) {
      const [ox, oz] = turnY(kx, kz, w.yaw)
      f.x = hx + ox
      f.z = hz + oz
      f.grind = true
    }
  }
  const sp = w.speed * hold
  const [nx, nz] = inLane(w.x + Math.sin(w.yaw) * sp * dt, w.z + Math.cos(w.yaw) * sp * dt)
  w.vx = (nx - w.x) / dt
  w.vz = (nz - w.z) / dt
  w.x = nx
  w.z = nz
  const real = Math.hypot(w.vx, w.vz)
  if (real < Math.abs(sp) * 0.5) w.speed = damp(w.speed, Math.sign(w.speed) * real, 8, dt)

  const going = Math.abs(w.speed) > 0.4 || Math.abs(w.spin) > 0.12 || move !== 0 || turn !== 0
  const air = w.feet.find((f) => !f.down)
  if (air) swing(w, air, dt)
  else {
    w.rest += dt
    w.phase += dt / PACE.period
    const gap = PACE.period * (DUTY - 0.5) * (going ? 1 : 0.6)
    const off = w.feet.map((f) => astray(w, f))
    if (w.queued) {
      w.queued = false
      raise(w, off[0] > off[1] + 0.5 ? 0 : off[1] > off[0] + 0.5 ? 1 : w.next, true)
    } else if (w.stomp < 0 && w.rest >= gap) {
      if (going) {
        const i = w.rest > 0.6 && off[1 - w.next] > off[w.next] + 0.8 ? 1 - w.next : w.next
        raise(w, i, false)
      } else if (Math.max(off[0], off[1]) > 0.7) raise(w, off[w.next] > 0.7 ? w.next : 1 - w.next, false)
    }
  }
  w.phase -= Math.floor(w.phase)

  const effort = clamp(Math.max(real / PACE.forward, (Math.abs(w.spin) / PACE.turn) * 0.6))
  w.weight = damp(w.weight, w.feet.some((f) => !f.down && !f.stomp) || going ? Math.max(effort, 0.35) : 0, 3, dt)

  const up = w.feet.find((f) => !f.down)
  const shift = up ? -up.side * (up.stomp ? 0.7 : 0.4 * (1 - w.weight * 0.6)) : 0
  pull(w.sway, shift, 1.1, 1, dt)
  pull(w.dip, up?.stomp ? (up.u < 0.7 ? 0.3 : -0.6) : 0, 1.6, 0.55, dt)
  const accel = (w.speed - before) / dt
  pull(w.lean, (w.speed / PACE.forward) * GAIT.lean * 0.8 + clamp(accel * 0.012, -0.08, 0.08), 1.2, 0.8, dt)
  pull(w.bank, -w.spin * 0.06 * clamp(Math.abs(w.speed) / 3 + 0.3), 1.2, 1, dt)

  for (const f of w.feet) {
    if (!f.down) continue
    const [hx, hz] = home(w.x, w.z, w.yaw, f.side)
    const [, lz] = turnY(f.x - hx, f.z - hz, -w.yaw)
    const want = going && !busy ? 0.38 * ramp(1.2, 3.2, -lz) : 0
    f.pitch = toward(f.pitch, want, (want > f.pitch ? 1.2 : 1.5) * dt)
    f.toe = -f.pitch
  }

  let top = GAIT.stand - 0.2 - GAIT.drop * w.weight
  const [sx, sz] = turnY(w.sway.x, 0, w.yaw)
  for (const f of w.feet) {
    const [ox, oz] = turnY(f.side * BODY.hipX, 0, w.yaw)
    const hx = w.x + sx + ox
    const hz = w.z + sz + oz
    const fx = f.down ? f.x - w.vx * 0.3 : f.toX - w.vx * (1 - f.u) * f.span
    const fz = f.down ? f.z - w.vz * 0.3 : f.toZ - w.vz * (1 - f.u) * f.span
    const r2 = (fx - hx) ** 2 + (fz - hz) ** 2
    top = Math.min(top, BODY.ankle + Math.sqrt(Math.max(REACH ** 2 - r2, 9)))
  }
  w.height = damp(w.height, Math.max(top, 8.2), top < w.height ? 10 : 4, dt)
}

interface Carriage {
  at: V3
  yaw: number
  pitch: number
  roll: number
}

export function carriage(w: Walker): Carriage {
  const k = w.weight
  const c = (n: keyof typeof GAIT.cycle): number => gaitCurve(n, w.phase) * k
  const [ox, oz] = turnY(c('sway') + w.sway.x, c('surge') * 0.5, w.yaw)
  let y = w.height + c('bob') + w.dip.x
  const at = v3(w.x + ox, y, w.z + oz)
  for (const f of w.feet) {
    const [hx, hz] = turnY(f.side * BODY.hipX, 0, w.yaw)
    const r2 = (f.x - at.x - hx) ** 2 + (f.z - at.z - hz) ** 2
    const lim = Math.sqrt(BODY.thigh ** 2 + BODY.shin ** 2 + 2 * BODY.thigh * BODY.shin * Math.cos(0.15))
    y = Math.min(y, BODY.ankle + f.lift + Math.sqrt(Math.max(lim ** 2 - r2, 9)) - 0.15)
  }
  at.y = y
  return { at, yaw: w.yaw + c('yaw') * 0.6, pitch: w.lean.x * GAIT.pelvisShare, roll: c('tilt') + w.bank.x }
}

export function ankleOf(f: Foot): V3 {
  const [, ty, tz] = BODY.toe
  const c = Math.cos(f.pitch)
  const s = Math.sin(f.pitch)
  const dy = ty - (ty * c - tz * s)
  const [ox, oz] = turnY(0, tz - (ty * s + tz * c), f.yaw)
  return v3(f.x + ox, BODY.ankle + f.lift + dy, f.z + oz)
}
