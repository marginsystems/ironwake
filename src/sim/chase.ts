import { roofAt } from './arena.ts'
import type { Arena } from './arena.ts'
import { damp, dampAngle, dampV, pull, smoother, spring, turnY, wrap } from './ease.ts'
import type { Spring } from './ease.ts'
import { add, along, clamp, cross, distance, lerp, mix, ramp, sub, unit, v3 } from './math.ts'
import type { V3 } from './math.ts'
import { wobble } from './random.ts'
import { FRONT } from './site.ts'
import type { Shot } from './types.ts'

const FRAME = { back: 35, high: 6.5, right: 11, look: 13, ahead: 30, fov: 54 }
const SKY = { back: 46, high: 20, look: 2, ahead: 40, fov: 58 }
const ROOM = FRONT - 3
const REAR = -6

export interface Chase {
  yaw: number
  axis: number
  orbit: number
  orbitTo: number
  tilt: number
  tiltTo: number
  idle: number
  focus: V3
  air: number
  swing: number
  lift: number
  roll: number
  fov: number
  shake: number
  kick: Spring
  shot: Shot
  eye: V3
  look: V3
}

export interface Subject {
  at: V3
  stand: number
  yaw: number
  air: number
  swing: number
  bank: number
  speed: number
  moving: boolean
}

const blank = (): Shot => ({
  eye: v3(),
  target: v3(0, 0, 1),
  fov: 50,
  roll: 0,
  focus: 30,
  aperture: 0,
  exposure: 1,
  index: 0,
})

export function createChase(s: Subject): Chase {
  return {
    yaw: s.yaw,
    axis: Math.cos(s.yaw) >= 0 ? 0 : Math.PI,
    orbit: 0,
    orbitTo: 0,
    tilt: 0,
    tiltTo: 0,
    idle: 10,
    focus: { ...s.at },
    air: s.air,
    swing: 0,
    lift: 0,
    roll: 0,
    fov: FRAME.fov,
    shake: 0,
    kick: spring(),
    shot: blank(),
    eye: v3(),
    look: v3(),
  }
}

const ease = (x: number, lim: number, knee: number): number => {
  const k = lim - knee
  return x <= k ? x : k + knee * Math.tanh((x - k) / knee)
}

function confine(pivot: V3, eye: V3): V3 {
  const ox = eye.x - pivot.x
  const oz = eye.z - pivot.z
  const len = Math.hypot(ox, oz)
  if (len < 1e-3) return eye
  const room = Math.max(6, ROOM - Math.sign(ox) * pivot.x)
  const x = Math.sign(ox) * ease(Math.abs(ox), room, 5)
  const keep = Math.sqrt(Math.max(0, (len * 0.8) ** 2 - x * x))
  const slide = Math.max(Math.abs(oz), keep * Math.tanh(Math.abs(oz) / 10))
  let z = Math.sign(oz) * slide
  const rear = Math.max(8, pivot.z - REAR)
  if (z < 0) z = -ease(-z, rear, 6)
  return v3(pivot.x + x, eye.y, pivot.z + z)
}

export function follow(
  c: Chase,
  s: Subject,
  drag: [number, number],
  arena: Arena,
  t: number,
  dt: number,
  snap = false,
): Shot {
  if (drag[0] || drag[1]) {
    c.orbitTo -= drag[0] * 0.005
    c.tiltTo = clamp(c.tiltTo + drag[1] * 0.004, -0.2, 0.8)
    c.idle = 0
  } else c.idle += dt
  if (c.idle > 2.5 && (s.moving || s.air > 0.3)) {
    const home = Math.round(c.orbitTo / (Math.PI * 2)) * Math.PI * 2
    c.orbitTo = damp(c.orbitTo, home, 1.4, dt)
    c.tiltTo = damp(c.tiltTo, 0, 1.4, dt)
  }
  c.orbit = damp(c.orbit, c.orbitTo, 9, dt)
  c.tilt = damp(c.tilt, c.tiltTo, 9, dt)
  c.air = snap ? s.air : damp(c.air, s.air, 3, dt)
  c.swing = damp(c.swing, s.swing, 2.2, dt)
  const a = smoother(c.air)

  if (Math.abs(wrap(s.yaw - c.axis)) > 2.1) c.axis = c.axis === 0 ? Math.PI : 0
  const street = c.axis + wrap(s.yaw - c.axis) * 0.55
  const want = street + wrap(s.yaw - street) * a
  c.yaw = snap ? want : wrap(dampAngle(c.yaw, want, s.at.y > s.stand + 1 ? 4 : 2.8, dt))
  c.focus = snap ? { ...s.at } : dampV(c.focus, s.at, s.at.y > s.stand + 1 ? 14 : 7, dt)

  const away = clamp(Math.abs(wrap(c.orbit)) / 0.8)
  const yaw = c.yaw + c.orbit + c.swing
  const back = lerp(FRAME.back, SKY.back, a) + Math.abs(c.swing) * 12
  const side = -FRAME.right * (1 - a) * (1 - away)
  const tilt = c.tilt
  const flat = back * Math.cos(Math.max(tilt, 0) * 0.8)
  const [ox, oz] = turnY(side, -flat, yaw)
  const up = Math.max(0, c.focus.y - s.stand)
  const base = lerp(FRAME.high + up * 0.9, c.focus.y + SKY.high, a)
  const free = v3(c.focus.x + ox, base + Math.sin(tilt) * back * 0.7, c.focus.z + oz)

  const held = 1 - ramp(48, 62, free.y)
  const eye = mix(free, confine(c.focus, free), held)
  const full = Math.hypot(ox, oz)
  const near = Math.hypot(eye.x - c.focus.x, eye.z - c.focus.z)
  const tight = clamp(1 - near / Math.max(full, 1))
  eye.y = Math.max(2.5, eye.y + tight * 8 * (1 - a))

  const reach = (1 - away) * (1 - tight)
  const [lx, lz] = turnY(side * 0.9 * (1 - tight), lerp(FRAME.ahead, SKY.ahead, a) * reach, yaw)
  const look = v3(
    c.focus.x + lx,
    lerp(FRAME.look + up * 0.95 - tight * 1.5, c.focus.y + SKY.look, a) - tilt * 5,
    c.focus.z + lz,
  )

  const roof = held < 1 ? roofAt(arena, eye.x, eye.z, 8) : 0
  const clear = roof > 0 ? Math.max(0, roof + 10 - eye.y) * (1 - held) : 0
  c.lift = damp(c.lift, clear, clear > c.lift ? 4 : 1.5, dt)
  eye.y += c.lift
  c.eye = eye
  c.look = look

  c.shake = damp(c.shake, 0, 3.2, dt)
  const kick = pull(c.kick, 0, 5, 0.5, dt)
  c.roll = damp(c.roll, s.bank * 0.28 * a, 3, dt)
  const wide = (Math.atan(Math.tan((FRAME.fov * Math.PI) / 360) / Math.max(0.5, 1 - tight * 0.85)) * 360) / Math.PI
  const fov = lerp(Math.min(wide, 78), SKY.fov + clamp(s.speed - 44, -10, 30) * 0.25, a)
  c.fov = snap ? fov : damp(c.fov, fov, 3, dt)
  const q = Math.min(c.shake, 1.6)
  const amp = 0.8 * q
  const target = add(
    look,
    v3(wobble(t * 16, 11) * amp, wobble(t * 18, 12) * amp * 1.3 + kick, wobble(t * 14, 13) * amp * 0.5),
  )
  c.shot = {
    eye: add(eye, v3(0, wobble(t * 13, 14) * 0.25 * q, 0)),
    target,
    fov: c.fov,
    roll: c.roll + wobble(t * 12, 15) * 0.02 * q,
    focus: distance(eye, s.at),
    aperture: 0.1,
    exposure: lerp(1.05, 1.2, a),
    index: 0,
  }
  return c.shot
}

export function ray(c: Chase, nx: number, ny: number, aspect: number): { o: V3; d: V3 } {
  const f = unit(sub(c.look, c.eye))
  const r = unit(v3(-f.z, 0, f.x))
  const u = cross(r, f)
  const fov =
    aspect < 16 / 9 ? (Math.atan((Math.tan((c.fov * Math.PI) / 360) * 16) / 9 / aspect) * 360) / Math.PI : c.fov
  const h = Math.tan((fov * Math.PI) / 360)
  return { o: c.eye, d: unit(along(along(f, r, nx * h * aspect), u, ny * h)) }
}
