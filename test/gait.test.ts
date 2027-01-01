import assert from 'node:assert/strict'
import test from 'node:test'
import { capsules, gapBetween } from '../src/sim/clearance.ts'
import { createFlight } from '../src/sim/flight.ts'
import { ankleOf, createWalker, walk } from '../src/sim/gait.ts'
import type { Drive, Walker } from '../src/sim/gait.ts'
import { GAIT } from '../src/sim/generated/gait.ts'
import { MECH } from '../src/sim/generated/mech.ts'
import { STEP, distance, toWorld, v3 } from '../src/sim/math.ts'
import type { V3 } from '../src/sim/math.ts'
import { createPilot, steer } from '../src/sim/pilot.ts'
import { BODY, LINKS, createMachine, joint } from '../src/sim/rig.ts'

const INPUTS = LINKS.flatMap((l, i) => (i > 0 && l.drive.type === 'input' ? [i] : []))

interface Leg {
  s: number
  d: Drive
  stomp?: boolean
}

interface Outcome {
  w: Walker
  falls: number
  slide: number
  miss: number
  air: number
  snap: number
  worst: string
  gap: number
}

function run(plan: Leg[]): Outcome {
  const w = createWalker(0, 60, 0)
  const p = createPilot(0)
  const m = createMachine()
  const f = createFlight()
  const out: Outcome = { w, falls: 0, slide: 0, miss: 0, air: 0, snap: 0, worst: '', gap: 9 }
  const bearing = { target: v3(0, 16, 200), firing: false }
  for (let i = 0; i < 60; i++) steer(p, m, w, f, bearing, {}, STEP)
  let before = m.values.slice()
  const held: (V3 | null)[] = [null, null]
  for (const leg of plan) {
    if (leg.stomp) w.queued = true
    for (let i = 0; i < leg.s * 60; i++) {
      walk(w, leg.d, STEP)
      out.falls += w.falls.length
      bearing.target = v3(w.x + Math.sin(w.yaw) * 80, 16, w.z + Math.cos(w.yaw) * 80)
      steer(p, m, w, f, bearing, {}, STEP)
      ;['L', 'R'].forEach((s, k) => {
        const ft = w.feet[k]
        const a = m.poses[joint(`ankle${s}`)].p
        const ms = distance(a, ankleOf(ft))
        if (ft.down) out.miss = Math.max(out.miss, ms)
        else out.air = Math.max(out.air, ms)
        const toe = toWorld(m.poses[joint(`toe${s}`)], v3(0, -(BODY.ankle + BODY.toe[1]), 0.8))
        if (!ft.down || ft.grind) held[k] = null
        else {
          held[k] ??= toe
          out.slide = Math.max(out.slide, distance(held[k], toe))
        }
      })
      for (const j of INPUTS) {
        const dv = Math.abs(m.values[j] - before[j])
        if (dv > out.snap) {
          out.snap = dv
          out.worst = LINKS[j].name
        }
      }
      before = m.values.slice()
      MECH.rams.forEach((r, k) => assert.ok(m.spans[k] > r.lo - 1e-3 && m.spans[k] < r.hi + 1e-3, r.name))
      if (i % 6 === 0) {
        const legs = capsules(m).filter((c) => /^(thigh|shin|foot)/.test(c.link))
        for (const a of legs.filter((c) => c.link.endsWith('L')))
          for (const b of legs.filter((c) => c.link.endsWith('R'))) out.gap = Math.min(out.gap, gapBetween(a, b))
      }
    }
  }
  return out
}

const go = (s: number, move: number, turn = 0): Leg => ({ s, d: { move, turn } })

test('the gait comes from the Kimodo walk and loops', () => {
  assert.equal(GAIT.source, 'brute-walk-s1')
  for (const c of Object.values(GAIT.cycle)) assert.equal(c.length, GAIT.samples)
  assert.equal(GAIT.swing.along[0], 0)
  assert.equal(GAIT.swing.along.at(-1), 1)
})

test('walking forward covers ground with planted feet', () => {
  const r = run([go(8, 1), go(4, 0)])
  assert.ok(r.w.z > 60 + 28, `reached ${r.w.z}`)
  assert.ok(r.falls >= 6)
  assert.ok(r.w.feet.every((f) => f.down) && r.w.speed === 0)
  assert.ok(r.miss < 0.02, `miss ${r.miss}`)
  assert.ok(r.slide < 0.02, `slide ${r.slide}`)
  assert.ok(r.snap < 0.15, `${r.worst} snaps ${r.snap}`)
  assert.ok(r.gap > 0)
})

test('backing up, turning and reversing keep the feet planted', () => {
  const r = run([go(4, -1), go(3, 1), go(3, 0, 1), go(3, 1, -1), go(2, -1, 1), go(4, 0)])
  assert.ok(r.miss < 0.03, `miss ${r.miss}`)
  assert.ok(r.air < 0.25, `air miss ${r.air}`)
  assert.ok(r.slide < 0.03, `slide ${r.slide}`)
  assert.ok(r.snap < 0.2, `${r.worst} snaps ${r.snap}`)
  assert.ok(r.gap > 0, `gap ${r.gap}`)
  assert.ok(r.w.feet.every((f) => f.down))
})

test('turning on the spot comes about in reasonable time', () => {
  const r = run([go(4, 0, 1)])
  assert.ok(r.w.yaw > 1.2, `turned ${r.w.yaw}`)
})

test('a stomp lands hard and the walk resumes', () => {
  const w = createWalker(0, 60, 0)
  w.queued = true
  let power = 0
  for (let i = 0; i < 120; i++) {
    walk(w, { move: 0, turn: 0 }, STEP)
    for (const f of w.falls) if (f.stomp) power = f.power
  }
  assert.ok(power > 2)
  const r = run([go(2, 1), { ...go(2.5, 1), stomp: true }, go(3, 1)])
  assert.ok(r.w.z > 75)
  assert.ok(r.miss < 0.03, `miss ${r.miss}`)
})
