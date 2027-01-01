import { MECH } from '../../sim/generated/mech.ts'
import { add, along, rotate, scale, toWorld, unit, v3, vec } from '../../sim/math.ts'
import type { Triple, V3 } from '../../sim/math.ts'
import { CUES, STEPS, perform } from '../../sim/motion.ts'
import type { Motion } from '../../sim/motion.ts'
import { dice } from '../../sim/random.ts'
import { anchor, createMachine, joint } from '../../sim/rig.ts'
import { BLASTS } from '../../sim/site.ts'
import { VENTING, WAKE, channels, vents } from '../../sim/systems.ts'
import type { Fire } from '../../sim/types.ts'
import { BURST, JET, ROLL, WISP } from './smoke.ts'
import type { Puff } from './smoke.ts'

export const SOOT: Triple = [0.1, 0.09, 0.085]
export const STEAM: Triple = [1.0, 1.05, 1.12]
export const DUST: Triple = [0.38, 0.33, 0.29]

export function plumes(fires: readonly Fire[], motion: Motion | null): Puff[] {
  const r = dice(8080)
  const out: Puff[] = []
  const jit = (k: number): V3 => v3(r(-k, k), r(-k, k), r(-k, k))

  for (const f of fires) {
    if (f.smoke <= 0) continue
    const far = f.power === 0
    const n = far ? 6 : Math.round(4 + f.smoke * 5)
    const life = far ? 30 : r(7, 10)
    const s = f.size
    for (let i = 0; i < n; i++)
      out.push({
        kind: WISP,
        loop: true,
        at: add(vec(f.at), v3(r(-0.3, 0.3) * s, s * 0.7, r(-0.3, 0.3) * s)),
        vel: v3(r(0.3, 1.2) + s * 0.1, (far ? 6 : 2.2 + s * 0.45) * r(0.8, 1.2), r(-0.4, 0.4)),
        born: (i / n) * life + r(0, 0.5),
        life,
        size: [s * 1.0, s * r(3, 4.2)],
        drag: 0.12,
        lift: 0.5,
        solid: far ? 0.6 : 0.45 * Math.min(1.2, f.smoke),
        tint: SOOT,
        under: far ? 1.5 : 2.6 * Math.min(1.5, f.power),
        turn: r(0, 6.28),
        spin: r(-0.15, 0.15),
        from: r(3, 7),
      })
  }
  for (let i = 0; i < 14; i++) {
    const life = r(12, 18)
    out.push({
      kind: WISP,
      loop: true,
      at: v3(r(-16, 12), r(0.5, 5), r(-40, 60)),
      vel: v3(r(0.8, 1.8), r(0, 0.3), r(-0.5, 0.5)),
      born: r(0, life),
      life,
      size: [r(6, 10), r(12, 18)],
      drag: 0.05,
      lift: 0.05,
      solid: r(0.05, 0.1),
      tint: [0.4, 0.38, 0.37],
      turn: r(0, 6.28),
      spin: r(-0.05, 0.05),
      from: r(2, 8),
    })
  }

  if (!motion) return out
  const m = createMachine()
  const posed = (t: number): void => {
    perform(motion, m, t, channels(t))
  }
  for (const ev of VENTING) {
    const per = Math.round(ev.span * (10 + ev.power * 10))
    for (let i = 0; i < per; i++) {
      const t = ev.t + (i / per) * ev.span
      posed(t)
      const fadeK = 1 - (i / per) * 0.6
      for (const v of MECH.vents) {
        if (!vents(v.link, ev.which)) continue
        const pose = m.poses[joint(v.link)]
        const at = toWorld(pose, vec(v.at))
        const dir = unit(add(rotate(pose.q, vec(v.dir)), jit(0.1)))
        const k = v.size * (0.55 + ev.power * 0.55)
        out.push({
          kind: JET,
          at,
          vel: scale(dir, r(5, 8) * k),
          born: t,
          life: r(0.25, 0.4),
          size: [1.0 * k, 2.4 * k],
          drag: 2,
          lift: 0,
          solid: 1.1 * fadeK + 0.3,
          tint: STEAM,
          turn: r(-1, 1),
          from: r(0, 4),
          stretch: 3,
        })
        out.push({
          kind: JET,
          at: along(at, dir, 0.4 * k),
          vel: scale(dir, r(11, 20) * k * fadeK),
          born: t + r(0, 0.05),
          life: r(1.4, 2.4),
          size: [1.3 * k, r(4.5, 6.5) * k],
          drag: 2.8,
          lift: 1.4,
          solid: 0.5 * fadeK + 0.2,
          tint: STEAM,
          turn: r(-1, 1),
          from: r(1, 5),
          stretch: r(1.8, 2.6),
          tear: 0.3,
        })
        if (i % 5 === 0)
          out.push({
            kind: WISP,
            at: along(at, dir, 3 * k),
            vel: add(scale(dir, r(4, 7) * k), jit(1)),
            born: t + 0.15,
            life: r(2, 3),
            size: [2.5 * k, r(6, 8) * k],
            drag: 1.6,
            lift: 1.2,
            solid: 0.35 * fadeK,
            tint: STEAM,
            turn: r(0, 6.28),
            spin: r(-0.5, 0.5),
            from: r(5, 8),
            tear: 0.4,
          })
      }
    }
  }
  for (let t = WAKE.blast + 1.5; t < 30; t += 0.3) {
    posed(t)
    for (const v of MECH.vents) {
      if (!v.link.startsWith('stack')) continue
      const pose = m.poses[joint(v.link)]
      out.push({
        kind: JET,
        at: toWorld(pose, vec(v.at)),
        vel: add(scale(rotate(pose.q, vec(v.dir)), 4), jit(0.5)),
        born: t,
        life: 2.6,
        size: [0.7, 3.6],
        drag: 1.2,
        lift: 1,
        solid: 0.3,
        tint: [0.45, 0.45, 0.48],
        turn: r(-1, 1),
        stretch: 1.8,
        tear: 0.4,
        from: 3,
      })
    }
  }

  const ring = (c: V3, t: number, power: number, n: number): void => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + r(-0.2, 0.2)
      const d = v3(Math.cos(a), 0, Math.sin(a))
      out.push({
        kind: ROLL,
        at: v3(c.x + d.x * 1.4, 0, c.z + d.z * 2.2),
        vel: scale(d, r(6, 11) * power),
        born: t + r(0, 0.08),
        life: r(1.8, 3),
        size: [3 * power + 1, r(7, 10) * power + 2],
        drag: 2.4,
        lift: 0,
        solid: 0.6,
        tint: DUST,
        turn: 0,
        tear: 0.3,
      })
    }
    for (let i = 0; i < n * 0.5; i++) {
      const a = r(0, 6.283)
      const d = v3(Math.cos(a), 0, Math.sin(a))
      out.push({
        kind: WISP,
        at: v3(c.x + d.x * 2, r(0.6, 1.4), c.z + d.z * 2.6),
        vel: add(scale(d, r(3, 7) * power), v3(0, r(1, 3) * power, 0)),
        born: t + r(0.05, 0.3),
        life: r(2.2, 3.6),
        size: [2, r(4.5, 7) * (0.5 + power * 0.5)],
        drag: 1.8,
        lift: 0.3,
        solid: 0.4,
        tint: DUST,
        turn: r(0, 6.28),
        spin: r(-0.4, 0.4),
        from: r(3, 7),
        tear: 0.4,
      })
    }
  }
  for (const s of STEPS) {
    ring(s.at, s.t, s.power, 12)
    for (let i = 0; i < 3; i++) {
      const a = r(0, 6.283)
      out.push({
        kind: JET,
        at: v3(s.at.x + Math.cos(a) * 1.6, 0.4, s.at.z + Math.sin(a) * 2.4),
        vel: v3(Math.cos(a) * 9, 6, Math.sin(a) * 9),
        born: s.t,
        life: 1.1,
        size: [1.2, 4 * s.power],
        drag: 3,
        lift: 0.5,
        solid: 0.7,
        tint: DUST,
        heat: 0.3,
        turn: r(-1, 1),
        stretch: 2,
        from: 1,
      })
    }
  }
  posed(CUES.release)
  ring(anchor(m, 'handR', [0, -1.5, 0]), CUES.release, 0.4, 8)
  posed(CUES.rise + 2.5)
  ring(anchor(m, 'shinR', [0, 0, 0]), CUES.rise + 2.6, 0.5, 8)
  for (let i = 0; i < 30; i++) {
    const t = CUES.rise + r(0, 5)
    posed(t)
    const link = ['chest', 'pauldronL', 'pauldronR', 'thighL', 'pelvis', 'foreR'][i % 6]
    out.push({
      kind: WISP,
      at: add(anchor(m, link, [0, link === 'chest' ? 3 : 0, 0]), jit(2)),
      vel: v3(r(-1, 1), r(-3, -1), r(-1, 1)),
      born: t,
      life: r(2, 3.2),
      size: [1, r(3, 4.5)],
      drag: 1,
      lift: -0.3,
      solid: 0.3,
      tint: DUST,
      turn: r(0, 6.28),
      spin: r(-0.3, 0.3),
      tear: 0.4,
    })
  }

  for (const b of BLASTS) {
    const c = vec(b.at)
    for (let i = 0; i < 6; i++) {
      const d = unit(v3(r(-1, 1), r(0.2, 1), r(-1, 1)))
      out.push({
        kind: BURST,
        aim: true,
        at: along(c, d, b.size * 0.1),
        vel: scale(d, b.size * 0.5),
        born: b.t + i * 0.08,
        life: 3.5,
        size: [b.size * 0.6, b.size * 1.6],
        drag: 1.5,
        lift: 2,
        solid: 1,
        tint: SOOT,
        heat: 1.6,
        turn: r(-1, 1),
      })
    }
    for (let i = 0; i < 8; i++)
      out.push({
        kind: WISP,
        at: add(c, jit(b.size * 0.3)),
        vel: v3(r(-3, 3), r(4, 9), r(-3, 3)),
        born: b.t + r(0.3, 1.5),
        life: 8,
        size: [b.size * 0.5, b.size * 1.5],
        drag: 0.4,
        lift: 1,
        solid: 0.8,
        tint: SOOT,
        under: 2,
        turn: r(0, 6.28),
        spin: 0.1,
      })
  }
  return out
}
