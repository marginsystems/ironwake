import { damp, dampAngle, pull, spring, wrap } from './ease.ts'
import type { Spring } from './ease.ts'
import type { Flight } from './flight.ts'
import { ankleOf, carriage, gaitCurve } from './gait.ts'
import type { Walker } from './gait.ts'
import { GAIT } from './generated/gait.ts'
import { KIT } from './generated/kit.ts'
import { arm, leg, plant, reach } from './ik.ts'
import { DIMS, stage } from './kit.ts'
import {
  X,
  Y,
  Z,
  add,
  along,
  axisAngle,
  clamp,
  cross,
  dot,
  euler,
  identity,
  length,
  lerp,
  mix as mixV,
  multiply,
  rotate,
  scale,
  slerp,
  sub,
  toWorld,
  unit,
  v3,
} from './math.ts'
import type { Pose, Quat, V3 } from './math.ts'
import { BODY, LINKS, assemble, joint, place, set } from './rig.ts'
import type { Channels, Machine } from './rig.ts'

const SPINE = ['waist', 'lean', 'chest', 'neck', 'head'].map(joint)
const CHEST = joint('chest')
const LIMBS = ['L', 'R'].map((s, i) => ({
  s,
  k: i ? -1 : 1,
  leg: leg(s),
  arm: arm(s),
  ankle: joint(`ankle${s}`),
  foot: joint(`foot${s}`),
  toe: joint(`toe${s}`),
  wrist: joint(`wrist${s}`),
  hand: joint(`hand${s}`),
}))

type Group = 'legs' | 'arms' | 'torso'
const groupOf = (n: string): Group =>
  /^(hip|thigh|shin|ankle|toe|yoke|foot)/.test(n)
    ? 'legs'
    : /^(shoulder|lift|arm|fore|wrist|hand)/.test(n)
      ? 'arms'
      : 'torso'
const DRIVEN = LINKS.flatMap((l, i) =>
  i > 0 && l.drive.type === 'input'
    ? [
        {
          i,
          g: groupOf(l.name),
          jet: clamp(KIT.jet[l.name] ?? 0, l.lo, l.hi),
          trim: l.name.startsWith('fore') ? (l.name.endsWith('L') ? 0.12 : -0.12) : 0,
        },
      ]
    : [],
)

const PIVOT = 3
export const STAND = GAIT.stand - 0.25 + PIVOT

export interface Pilot {
  twist: number
  look: number
  nod: number
  aimYaw: number
  aimPitch: number
  gunYaw: number
  gunPitch: number
  ready: number
  kick: Spring
  flinch: Spring
  root: Pose
  brace: number
  time: number
}

export const createPilot = (yaw: number): Pilot => ({
  twist: 0,
  look: 0,
  nod: 0,
  aimYaw: yaw,
  aimPitch: 0.05,
  gunYaw: yaw,
  gunPitch: 0.05,
  ready: 0.6,
  kick: spring(),
  flinch: spring(),
  root: { p: v3(), q: euler(yaw, 0, 0) },
  brace: 0,
  time: 0,
})

function aimArm(m: Machine, dir: V3, kick: number, ready: number): void {
  const l = LIMBS[1]
  const c = l.arm
  const chest = m.poses[CHEST]
  const at = LINKS[c.swing].at
  const S = toWorld(chest, v3(at[0], at[1], at[2]))
  const pref = unit(rotate(chest.q, v3(-0.6, -1, lerp(0.1, 0.4, ready) - kick * 0.25)))
  const bend = Math.acos(clamp(dot(pref, dir), -1, 1))
  const b = clamp(bend, 0.45, 1.75)
  let side = sub(pref, scale(dir, dot(pref, dir)))
  if (length(side) < 1e-4) side = cross(dir, X)
  side = unit(side)
  const U = add(scale(dir, Math.cos(b)), scale(side, Math.sin(b)))
  const target = along(along(S, U, c.upper), dir, c.lower)
  reach(m, c, target, side)
}

interface Bearing {
  target: V3
  firing: boolean
}

function stand(p: Pilot, m: Machine, w: Walker, b: Bearing, sink: number, dt: number): Pose {
  const c = carriage(w)
  const k = w.weight
  const g = (n: keyof typeof GAIT.cycle): number => gaitCurve(n, w.phase) * k
  const breathe = Math.sin(p.time * 1.3) * (1 - k)
  const root: Pose = { p: v3(c.at.x, c.at.y - sink - 0.04 * breathe, c.at.z), q: euler(c.yaw, c.pitch, c.roll) }
  place(m, 0, root)

  const rel = sub(b.target, add(root.p, v3(0, 5, 0)))
  const wantYaw = clamp(wrap(Math.atan2(rel.x, rel.z) - w.yaw), -1.1, 1.1)
  const wantPitch = clamp(Math.atan2(rel.y, Math.hypot(rel.x, rel.z)), -0.45, 0.7)
  p.aimYaw = dampAngle(p.aimYaw, w.yaw + wantYaw, 9, dt)
  p.aimYaw = w.yaw + clamp(wrap(p.aimYaw - w.yaw), -1.2, 1.2)
  p.aimPitch = damp(p.aimPitch, wantPitch, 9, dt)
  p.ready = damp(p.ready, b.firing ? 1 : 0.55, b.firing ? 8 : 1.5, dt)
  const off = wrap(p.aimYaw - w.yaw)
  p.twist = damp(p.twist, clamp(off * 0.6, -0.42, 0.42), 6, dt)
  p.look = damp(p.look, clamp(off - p.twist, -0.7, 0.7), 8, dt)
  p.nod = damp(p.nod, clamp(-p.aimPitch * 0.7, -0.4, 0.35), 6, dt)
  const kick = pull(p.kick, 0, 3.2, 0.6, dt)
  const flinch = pull(p.flinch, 0, 2.5, 0.5, dt)
  const hit = -w.dip.x
  const lean = w.lean.x + g('pitch') + sink * 0.12 - p.aimPitch * 0.15
  const spine = [
    p.twist + g('twist') * 0.6 - kick * 0.05,
    g('side') - w.bank.x * 0.5,
    lean * (1 - GAIT.pelvisShare) + hit * 0.14 - kick * 0.04 - flinch * 0.06 + 0.012 * breathe + 0.04,
    p.look + g('neck'),
    p.nod - lean * 0.6 + hit * 0.1,
  ]
  SPINE.forEach((j, i) => {
    set(m, j, spine[i])
    place(m, j)
  })

  LIMBS.forEach((l, i) => {
    const f = w.feet[i]
    const sole = euler(f.yaw, f.pitch, 0)
    reach(m, l.leg, ankleOf(f), rotate(sole, Z), rotate(sole, Z))
    plant(m, l.ankle, l.foot, sole)
    set(m, l.toe, f.toe)
  })

  const chest = m.poses[CHEST]
  const L = LIMBS[0]
  const hang = euler(c.yaw + m.values[SPINE[0]], 0.35 * (c.pitch + m.values[SPINE[2]]), 0)
  p.brace = damp(p.brace, w.feet.some((f) => f.stomp) ? 1 : 0, 6, dt)
  const stomp = p.brace
  const sw = v3(g('handX'), g('handY'), g('handZ'))
  let h = add(v3(GAIT.arm[0] + 0.06, GAIT.arm[1] + 0.04, GAIT.arm[2] + 0.08), sw)
  h = add(h, v3(0.08 * stomp + 0.04 * sink, 0.1 * stomp, 0.1 * stomp))
  const n = length(h)
  h = scale(h, (clamp(n, 0.62, 0.94) / n) * (BODY.upper + BODY.fore))
  const S = toWorld(chest, v3(...BODY.shoulder))
  reach(m, L.arm, add(S, rotate(hang, h)), rotate(hang, unit(v3(0.5, 0, -1))))

  const R = LIMBS[1].arm
  const sh = toWorld(chest, v3(...LINKS[R.swing].at))
  const gun = add(sh, rotate(euler(p.aimYaw, 0, 0), v3(-1.2 + DIMS.gunAt[0], -2.6, 0)))
  const to = sub(b.target, gun)
  const yaw = w.yaw + clamp(wrap(Math.atan2(to.x, to.z) - w.yaw), -1.1, 1.1)
  p.gunYaw = dampAngle(p.gunYaw, yaw, 12, dt)
  p.gunYaw = w.yaw + clamp(wrap(p.gunYaw - w.yaw), -1.2, 1.2)
  p.gunPitch = damp(p.gunPitch, clamp(Math.atan2(to.y, Math.max(Math.hypot(to.x, to.z), 8)), -0.5, 0.75), 12, dt)
  const up = p.gunPitch + kick * 0.06
  const cp = Math.cos(up)
  aimArm(m, v3(Math.sin(p.gunYaw) * cp, Math.sin(up), Math.cos(p.gunYaw) * cp), kick, p.ready)
  for (const l of LIMBS) {
    set(m, l.wrist, 0)
    set(m, l.hand, 0)
  }
  return root
}

function attitude(f: Flight): Quat {
  return multiply(multiply(axisAngle(Y, f.yaw), axisAngle(X, f.pitch)), axisAngle(Z, f.bank))
}

export function steer(p: Pilot, m: Machine, w: Walker, f: Flight, b: Bearing, ch: Channels, dt: number): void {
  p.time += dt
  const live = stand(p, m, w, b, f.crouch.x, dt)
  p.root = live
  let root = live
  if (f.mode !== 'walk') {
    const mix = { legs: stage('legs', f.morph), arms: stage('arms', f.morph), torso: stage('torso', f.morph) }
    for (const d of DRIVEN) set(m, d.i, lerp(m.values[d.i], d.jet, mix[d.g]) + d.trim * f.bank * mix.arms)
    const inv = axisAngle(Y, -w.yaw)
    const heldAt = rotate(inv, sub(live.p, v3(w.x, STAND, w.z)))
    const heldQ = multiply(inv, live.q)
    const body = multiply(attitude(f), axisAngle(X, KIT.jet.pitch * mix.torso))
    const offset = rotate(axisAngle(Y, f.yaw), heldAt)
    const flying = rotate(body, v3(0, -PIVOT, 0))
    root = { p: add(f.at, mixV(offset, flying, mix.torso)), q: multiply(body, slerp(heldQ, identity(), mix.torso)) }
  }
  const tuck = stage('arms', f.morph)
  assemble(m, root, { ...ch, gripL: lerp(GAIT.grip, 1, tuck), gripR: 1 })
}
