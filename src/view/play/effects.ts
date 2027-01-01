import { Group } from 'three'
import type { IUniform } from 'three'
import type { Happening } from '../../sim/combat.ts'
import { CHARGE, EPOCH } from '../../sim/game.ts'
import type { Game } from '../../sim/game.ts'
import { KIT } from '../../sim/generated/kit.ts'
import { MECH } from '../../sim/generated/mech.ts'
import { exhaust, muzzle, onKit } from '../../sim/kit.ts'
import { add, along, clamp, distance, length, ramp, rotate, scale, toWorld, unit, v3, vec } from '../../sim/math.ts'
import type { Triple, V3 } from '../../sim/math.ts'
import { dice } from '../../sim/random.ts'
import { joint } from '../../sim/rig.ts'
import { DUST, SOOT, STEAM } from '../fx/plumes.ts'
import { BURST, JET, ROLL, WISP } from '../fx/smoke.ts'
import type { Puff, Smoke } from '../fx/smoke.ts'
import { createEmbers } from '../fx/sparks.ts'
import { FLARE, PLUME, RING, STREAK, createGlow } from './glow.ts'
import { createTrail } from './trail.ts'

interface Burst {
  kind: number
  at: V3
  born: number
  life: number
  size: [number, number]
  color: Triple
  gain: number
  seed: number
}

const WARM: Triple = [1, 0.5, 0.18]
const RED: Triple = [1, 0.12, 0.06]
const PALE: Triple = [0.6, 0.85, 1]

export interface Effects {
  root: Group
  take(g: Game): void
  draw(g: Game, t: number): void
}

export function createEffects(shared: Record<string, IUniform>, smoke: Smoke): Effects {
  const root = new Group()
  const glow = createGlow(shared, 600)
  const embers = createEmbers(shared, 5000)
  const trails = ['L', 'R'].map(() =>
    createTrail(shared, { tone: [1, 0.42, 0.12], width: 1.0, grow: 2.5, life: 1.6, heat: 0.8, haze: 0.4 }),
  )
  const tips = ['L', 'R'].map(() =>
    createTrail(shared, { tone: [0.6, 0.7, 0.9], width: 0.9, grow: 2.5, life: 0.7, heat: 0.03, haze: 0.35 }),
  )
  root.add(embers.mesh, glow.mesh, ...trails.map((t) => t.mesh), ...tips.map((t) => t.mesh))
  const r = dice(2027)
  let bursts: Burst[] = []
  let now = 0
  let vent = 0
  let puffClock = 0
  let flashAt = -1

  const jit = (k: number): V3 => v3(r(-k, k), r(-k, k), r(-k, k))
  const ball = (): V3 => unit(jit(1))
  const puff = (p: Omit<Puff, 'born' | 'turn'> & { delay?: number; turn?: number }): void =>
    smoke.emit({ turn: r(0, 6.28), ...p, born: now + (p.delay ?? 0) })
  const lit = (
    kind: number,
    at: V3,
    life: number,
    size: [number, number],
    color: Triple,
    gain: number,
    delay = 0,
  ): void => {
    bursts.push({ kind, at, born: now + delay, life, size, color, gain, seed: r(0, 6) })
  }
  const spray = (
    at: V3,
    n: number,
    speed: number,
    dir: V3,
    spread: number,
    kind = 1,
    size = 0.08,
    life = 1.2,
  ): void => {
    for (let i = 0; i < n; i++) {
      const v = scale(add(dir, jit(spread)), speed * r(0.3, 1.2))
      embers.put(at, v, now + r(0, 0.05), life * r(0.4, 1.3), size * r(0.6, 1.4), r(0.8, 2), kind)
    }
  }

  const explode = (at: V3, s: number, carry: V3 = v3()): void => {
    lit(FLARE, at, 0.4, [s * 1.0, s * 1.6], WARM, 2.6)
    lit(FLARE, at, 1.4, [s * 0.9, s * 1.4], [1, 0.35, 0.1], 1.0)
    for (let i = 0; i < 7; i++) {
      const d = ball()
      puff({
        kind: BURST,
        aim: true,
        at: along(at, d, s * 0.12),
        vel: add(scale(d, s * 0.8), scale(carry, 0.3)),
        delay: i * 0.05,
        life: r(1.8, 2.8),
        size: [s * 0.7, s * 1.7],
        drag: 2,
        lift: 2,
        solid: 1.2,
        tint: SOOT,
        heat: 2.2,
        turn: r(-1, 1),
      })
    }
    for (let i = 0; i < 5; i++)
      puff({
        kind: WISP,
        at: add(at, jit(s * 0.3)),
        vel: add(v3(r(-3, 3), r(3, 7), r(-3, 3)), scale(carry, 0.2)),
        delay: r(0.3, 0.9),
        life: r(4, 6),
        size: [s * 0.6, s * 1.8],
        drag: 0.6,
        lift: 1,
        solid: 0.7,
        tint: SOOT,
        under: 2,
        spin: 0.2,
      })
    spray(at, 80, s * 3, v3(0, 0.3, 0), 1, 1, 0.12, 1.8)
    for (let i = 0; i < 6; i++) {
      const d = ball()
      for (let k = 0; k < 7; k++) {
        const p = along(along(at, d, s * (0.3 + k * 0.22)), v3(0, -1, 0), k * k * 0.04 * s * 0.3)
        puff({
          kind: WISP,
          at: p,
          vel: v3(0, 1, 0),
          delay: k * 0.06,
          life: 1.4,
          size: [s * 0.12, s * 0.35],
          drag: 1,
          lift: 0.5,
          solid: 0.45,
          tint: SOOT,
          heat: 0.7,
          from: 4,
        })
      }
    }
  }

  const ring = (c: V3, power: number, n: number, reach = 1): void => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.283 + r(-0.2, 0.2)
      const d = v3(Math.cos(a), 0, Math.sin(a))
      puff({
        kind: ROLL,
        at: v3(c.x + d.x * 1.6 * reach, 0, c.z + d.z * 2.2 * reach),
        vel: scale(d, r(6, 11) * power),
        delay: r(0, 0.08),
        life: r(1.8, 3),
        size: [3 * power + 1, r(7, 10) * power + 2],
        drag: 2.4 / Math.sqrt(reach),
        lift: 0,
        solid: 0.5,
        tint: DUST,
        turn: 0,
        tear: 0.3,
      })
      if (i % 2)
        puff({
          kind: WISP,
          at: v3(c.x + d.x * 2 * reach, r(0.6, 1.4), c.z + d.z * 2.6 * reach),
          vel: add(scale(d, r(3, 7) * power), v3(0, r(1, 3) * power, 0)),
          delay: r(0.05, 0.3),
          life: r(2.2, 3.6),
          size: [2, r(4.5, 7) * (0.5 + power * 0.5)],
          drag: 1.8,
          lift: 0.3,
          solid: 0.4,
          tint: DUST,
          spin: r(-0.4, 0.4),
          from: r(3, 7),
          tear: 0.4,
        })
    }
  }

  const steam = (g: Game, power: number, only?: (l: string) => boolean): void => {
    for (const v of MECH.vents) {
      if (only && !only(v.link)) continue
      const pose = g.machine.poses[joint(v.link)]
      const at = toWorld(pose, vec(v.at))
      const dir = unit(add(rotate(pose.q, vec(v.dir)), jit(0.1)))
      const k = v.size * (0.55 + power * 0.55)
      puff({
        kind: JET,
        at: along(at, dir, 0.4 * k),
        vel: add(scale(dir, r(11, 18) * k), scale(g.flight.vel, 0.6)),
        life: r(0.8, 1.5),
        size: [1.3 * k, r(4, 6) * k],
        drag: 2.8,
        lift: 1.4,
        solid: 0.35,
        tint: STEAM,
        turn: r(-1, 1),
        from: r(1, 5),
        stretch: r(1.8, 2.6),
        tear: 0.3,
      })
    }
  }

  const quake = (at: V3, k: number): void => {
    const c = v3(at.x, 0.6, at.z)
    lit(RING, c, 0.9, [34 * k, 34 * k], [1, 0.38, 0.1], 0.8)
    lit(RING, c, 1.2, [48 * k, 48 * k], [0.6, 0.45, 0.35], 0.3, 0.12)
    lit(FLARE, v3(at.x, 2, at.z), 0.35, [9 * k, 14 * k], WARM, 1.6)
    ring(at, 1.6 * k, 26, 2.2 * k)
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * 6.283 + r(-0.1, 0.1)
      const d = v3(Math.cos(a), 0, Math.sin(a))
      puff({
        kind: ROLL,
        at: v3(at.x + d.x * 5 * k, 0, at.z + d.z * 5 * k),
        vel: scale(d, r(45, 65) * k),
        delay: r(0, 0.1),
        life: r(1.6, 2.4),
        size: [7 * k, r(16, 22) * k],
        drag: 2.4,
        lift: 0,
        solid: 0.55,
        tint: DUST,
        under: 0.25,
        turn: 0,
        tear: 0.25,
      })
      if (i % 2)
        puff({
          kind: WISP,
          at: v3(at.x + d.x * 6 * k, 2, at.z + d.z * 6 * k),
          vel: add(scale(d, r(25, 40) * k), v3(0, r(2, 6), 0)),
          delay: r(0.05, 0.2),
          life: r(2.5, 3.5),
          size: [4 * k, r(10, 14) * k],
          drag: 2,
          lift: 0.4,
          solid: 0.4,
          tint: DUST,
          from: r(3, 6),
          tear: 0.35,
          spin: r(-0.5, 0.5),
        })
    }
    for (let i = 0; i < 140 * k; i++) {
      const a = r(0, 6.283)
      const sp = r(10, 40) * k
      embers.put(
        v3(at.x + Math.cos(a) * 3, 0.5, at.z + Math.sin(a) * 3),
        v3(Math.cos(a) * sp, r(3, 20) * k, Math.sin(a) * sp),
        now + r(0, 0.1),
        r(0.8, 2.2),
        r(0.05, 0.12),
        r(0.8, 1.6),
        1,
      )
    }
    for (let i = 0; i < 12; i++) {
      const a = r(0, 6.283)
      puff({
        kind: JET,
        at: v3(at.x + Math.cos(a) * 3, 0.5, at.z + Math.sin(a) * 3),
        vel: v3(Math.cos(a) * 18, r(14, 26), Math.sin(a) * 18),
        life: 1.5,
        size: [4, 12 * k],
        drag: 2.5,
        lift: 0.5,
        solid: 0.7,
        tint: DUST,
        heat: 0.5,
        turn: r(-1, 1),
        stretch: 2,
        from: 1,
      })
    }
  }

  const on = (g: Game, e: Happening): void => {
    switch (e.kind) {
      case 'fire':
        flashAt = now
        spray(e.at, 8, 40, e.dir, 0.25, 2, 0.07, 0.4)
        puff({
          kind: WISP,
          at: along(e.at, e.dir, 1.5),
          vel: add(add(scale(e.dir, 8), v3(0, 2, 0)), scale(g.flight.vel, 0.5)),
          life: r(1, 1.8),
          size: [1.2, r(4, 6)],
          drag: 3,
          lift: 1,
          solid: g.flight.mode === 'fly' ? 0.12 : 0.28,
          tint: [0.5, 0.52, 0.56],
          from: r(3, 7),
          tear: 0.4,
          spin: 0.5,
        })
        break
      case 'hit':
        lit(FLARE, e.at, 0.16, [4, 6], [1, 0.65, 0.35], 2.5)
        spray(e.at, 26, 26, e.dir, 0.9, 1, 0.12, 0.9)
        spray(e.at, 10, 20, e.dir, 0.8, 2, 0.1, 0.5)
        break
      case 'kill':
        explode(e.at, 13 * e.power, e.dir)
        if (e.power > 1)
          for (let i = 0; i < 3; i++) lit(FLARE, add(e.at, jit(6)), 0.4, [8, 14], WARM, 1.8, 0.15 + i * 0.15)
        break
      case 'blast':
        explode(e.at, 24 * e.power)
        for (let i = 0; i < 6; i++)
          puff({
            kind: BURST,
            aim: true,
            at: add(e.at, v3(r(-8, 8), r(-4, 10), r(-6, 6))),
            vel: v3(r(-6, 6), r(8, 18), r(-6, 6)),
            delay: 0.1 + i * 0.12,
            life: r(2.4, 3.2),
            size: [14 * e.power, 34 * e.power],
            drag: 1.5,
            lift: 3,
            solid: 1.4,
            tint: SOOT,
            heat: 2.6,
            turn: r(-1, 1),
          })
        lit(FLARE, e.at, 2, [22 * e.power, 34 * e.power], [1, 0.4, 0.12], 1.2)
        break
      case 'wall':
      case 'ground':
        if (e.power < 0.5) {
          lit(FLARE, e.at, 0.2, [2.5, 3.5], RED, 1.8)
          spray(e.at, 8, 12, e.dir, 0.8)
          break
        }
        lit(FLARE, along(e.at, e.dir, 1), 0.25, [4, 7], [1, 0.6, 0.3], 2)
        lit(FLARE, along(e.at, e.dir, 0.5), 0.12, [3, 4], CHARGE, 1.5)
        spray(e.at, 22, 22, e.dir, 0.9, 1, 0.1, 1.1)
        puff({
          kind: BURST,
          aim: true,
          at: e.at,
          vel: scale(e.dir, 8),
          life: 1.2,
          size: [3, 8],
          drag: 2.5,
          lift: 1,
          solid: 0.9,
          tint: SOOT,
          heat: 1.6,
          turn: r(-1, 1),
        })
        puff({
          kind: WISP,
          at: along(e.at, e.dir, 2),
          vel: add(scale(e.dir, 5), v3(0, 2, 0)),
          delay: 0.1,
          life: 3,
          size: [3, 9],
          drag: 1.5,
          lift: 0.6,
          solid: 0.5,
          tint: DUST,
          from: 4,
          tear: 0.3,
        })
        if (e.kind === 'ground') lit(RING, v3(e.at.x, 0.3, e.at.z), 0.4, [7, 7], WARM, 0.8)
        break
      case 'zap':
        lit(FLARE, e.at, 0.12, [2.5 * e.power, 3.5 * e.power], RED, 3)
        break
      case 'struck':
        lit(FLARE, e.at, 0.2, [3.5, 5], [1, 0.35, 0.15], 2)
        spray(e.at, 20, 18, e.dir, 0.9, 1, 0.1, 0.8)
        break
      case 'step':
        ring(e.at, e.power, 10)
        for (let i = 0; i < 50 * e.power; i++) {
          const a = r(0, 6.283)
          const sp = r(4, 16)
          embers.put(
            v3(e.at.x + Math.cos(a) * 1.4, 0.2, e.at.z + Math.sin(a) * 2.2),
            v3(Math.cos(a) * sp, r(2, 11), Math.sin(a) * sp),
            now + r(0, 0.1),
            r(0.6, 1.8),
            r(0.04, 0.08),
            r(0.6, 1.4),
            1,
          )
        }
        break
      case 'stomp':
        quake(e.at, 1.1)
        vent = 0.8
        break
      case 'touch':
        quake(e.at, 1.6)
        vent = 1.4
        break
      case 'lift':
        ring(e.at, 1.8, 28, 3)
        lit(RING, v3(e.at.x, 0.5, e.at.z), 1, [32, 32], WARM, 0.6)
        spray(v3(e.at.x, 1, e.at.z), 120, 25, v3(0, 0.4, 0), 1, 1, 0.12, 1.6)
        break
      case 'lock':
        for (const s of ['L', 'R']) {
          const p = onKit(g.outfit, `wing${s}`, [0, 0, 0])
          spray(p, 20, 14, v3(0, 0.5, 0), 1, 2, 0.1, 0.6)
          lit(FLARE, p, 0.2, [3, 5], PALE, 1.2)
        }
        if (g.flight.mode === 'rise') steam(g, 0.7)
        break
      default:
        break
    }
  }

  const D = KIT.dims
  return {
    root,
    take(g) {
      now = g.t + EPOCH
      for (const e of g.events) on(g, e)
      const f = g.flight
      puffClock += 1 / 60
      if (f.mode === 'rise' && f.t < 0.6) vent = Math.max(vent, 0.3)
      if (puffClock > 0.08) {
        puffClock = 0
        if (vent > 0) {
          vent -= 0.08
          steam(g, 0.6)
        }
        if (f.thrust > 0.2) {
          for (const s of ['L', 'R']) {
            const x = exhaust(g.outfit, s)
            puff({
              kind: WISP,
              at: along(x.at, x.dir, 10),
              vel: add(scale(x.dir, 10), jit(2)),
              life: r(1.2, 2),
              size: [2.5, r(6, 9)],
              drag: 1.5,
              lift: 0.5,
              solid: 0.14,
              tint: [0.35, 0.33, 0.32],
              under: 0.8,
              from: r(4, 8),
              tear: 0.4,
            })
          }
          if (f.at.y < 45 && f.mode !== 'walk' && r() < 0.5) {
            const a = r(0, 6.283)
            const d = v3(Math.cos(a), 0, Math.sin(a))
            puff({
              kind: ROLL,
              at: v3(f.at.x + d.x * 4, 0, f.at.z + d.z * 4),
              vel: scale(d, r(14, 24)),
              life: 2.2,
              size: [5, 14],
              drag: 1.5,
              lift: 0,
              solid: 0.4,
              tint: DUST,
              turn: 0,
              tear: 0.3,
            })
          }
        }
        for (const e of g.battle.foes)
          if (e.hp < e.max * 0.5 && r() < 0.5)
            puff({
              kind: WISP,
              at: e.p,
              vel: v3(r(-1, 1), 3, r(-1, 1)),
              life: 1.6,
              size: [e.r * 0.5, e.r * 1.6],
              drag: 1,
              lift: 1,
              solid: 0.5,
              tint: SOOT,
              heat: 0.5,
              from: 5,
            })
        if (g.heat > 0.3 && r() < g.heat) {
          const m = muzzle(g.outfit)
          puff({
            kind: WISP,
            at: m.at,
            vel: v3(r(-0.5, 0.5), 3, r(-0.5, 0.5)),
            life: 1.5,
            size: [0.6, 3],
            drag: 1,
            lift: 1,
            solid: 0.25,
            tint: STEAM,
            from: 5,
            tear: 0.5,
          })
        }
      }
      const k =
        clamp(f.thrust) *
        ramp(12, 30, f.speed) *
        ramp(0.6, 1, f.morph) *
        (f.mode === 'land' ? 1 - ramp(0.3, 1.2, f.t) : 1)
      const vapor = ramp(0.9, 1, f.morph) * ramp(0.25, 0.8, Math.abs(f.bank) + f.boost * 0.5)
      ;['L', 'R'].forEach((s, i) => {
        const x = exhaust(g.outfit, s)
        trails[i].push(along(x.at, x.dir, 3), now, k)
        tips[i].push(onKit(g.outfit, `outer${s}`, [(i ? -1 : 1) * D.tipSpan, D.tipLead - 1.5, 0]), now, vapor)
      })
    },
    draw(g, t) {
      const T = t + EPOCH
      embers.flush()
      glow.begin()
      for (const b of g.battle.bolts) {
        const sp = length(b.v)
        const d = scale(b.v, 1 / sp)
        const len = Math.min(b.mine ? 26 : 8, distance(b.p, b.from))
        const tail = along(b.p, d, -len)
        if (b.mine) {
          glow.add(STREAK, tail, b.p, 1.0, CHARGE, 4.5)
          glow.add(FLARE, b.p, b.p, 2, CHARGE, 1.2, 0, 0, 0)
        } else {
          glow.add(STREAK, tail, b.p, 0.55, RED, 4)
          glow.add(FLARE, b.p, b.p, 1.6, RED, 1.5, 0, 0, 0)
        }
      }
      const since = T - flashAt
      if (since < 0.09) {
        const m = muzzle(g.outfit)
        const k = clamp(1 - since / 0.09)
        glow.add(FLARE, along(m.at, m.dir, 1), m.at, 4 + 2.5 * k, CHARGE, 3 * k, 0, flashAt * 7, 1.5)
        glow.add(STREAK, along(m.at, m.dir, 7), m.at, 1.6, CHARGE, 3 * k)
      }
      bursts = bursts.filter((b) => T - b.born < b.life)
      for (const b of bursts) {
        const u = (T - b.born) / b.life
        if (u < 0) continue
        const size = b.size[0] + (b.size[1] - b.size[0]) * u
        if (b.kind === RING)
          glow.add(
            b.kind,
            b.at,
            b.at,
            size,
            b.color,
            b.gain * (1 - u) ** 1.5,
            0.08 + 0.8 * (1 - (1 - u) ** 2.5),
            b.seed,
          )
        else glow.add(b.kind, b.at, b.at, size, b.color, b.gain * (1 - u) ** 2, 0, b.seed, 0.6)
      }
      const f = g.flight
      if (f.thrust > 0.03)
        ['L', 'R'].forEach((s, i) => {
          const x = exhaust(g.outfit, s)
          const flick = 0.92 + 0.08 * Math.sin(T * 50 + i * 2)
          const on = clamp(f.thrust * 1.5)
          const len = (5 + 11 * f.thrust + 6 * f.boost) * flick * (0.6 + 0.4 * f.morph)
          glow.add(PLUME, x.at, along(x.at, x.dir, len), 2.2, WARM, on * (0.65 + 0.3 * f.thrust), 0, i * 0.37)
          glow.add(
            FLARE,
            along(x.at, x.dir, 0.6),
            x.at,
            2.6 + 1.2 * f.thrust,
            [1, 0.55, 0.25],
            0.8 * f.thrust * flick,
            0,
            i,
            0.2,
          )
        })
      for (const e of g.battle.foes) {
        const eye = add(e.p, rotate(e.q, v3(0, 0, (e.kind === 'drone' ? 2.2 : 4.7) * e.size)))
        glow.add(FLARE, eye, eye, e.r * (e.air ? 0.9 : 0.8), RED, 1.0 + 0.3 * Math.sin(T * 6 + e.seed), 0, e.seed, 0.3)
      }
      glow.end()
      for (const tr of [...trails, ...tips]) tr.draw(T)
    },
  }
}
