import assert from 'node:assert/strict'
import test from 'node:test'
import { capsules, gapBetween } from '../src/sim/clearance.ts'
import { MECH } from '../src/sim/generated/mech.ts'
import { distance, toWorld, v3 } from '../src/sim/math.ts'
import type { V3 } from '../src/sim/math.ts'
import { CUES, LENGTH, STEPS, footAt, perform, rootAt } from '../src/sim/motion.ts'
import { BODY, LINKS, centreOfMass, createMachine, joint } from '../src/sim/rig.ts'
import { channels } from '../src/sim/systems.ts'
import { motion } from './helpers.ts'

const m = motion()

test('the performance lasts thirty seconds and rises from a kneel to a walk', () => {
  assert.equal(LENGTH, 30)
  assert.ok(rootAt(m, 0).y < 6.5)
  assert.ok(rootAt(m, CUES.stand).y > BODY.stand - 0.6)
  assert.ok(rootAt(m, LENGTH).z - rootAt(m, CUES.walk).z > 20)
  assert.ok(STEPS.length >= 5)
})

test('feet and fists land on their marks and no joint snaps or leaves its range', () => {
  const k = createMachine()
  let before: Float64Array | null = null
  const inputs = LINKS.flatMap((l, i) => (i > 0 && l.drive.type === 'input' ? [i] : []))
  for (let f = 0; f <= LENGTH * 60; f++) {
    const t = f / 60
    const miss = perform(m, k, t, channels(t))
    assert.ok(miss.feet < 0.01, `foot misses by ${miss.feet} at ${t}`)
    assert.ok(miss.hands < 0.02, `hand misses by ${miss.hands} at ${t}`)
    MECH.rams.forEach((r, i) => assert.ok(k.spans[i] > r.lo - 1e-3 && k.spans[i] < r.hi + 1e-3, r.name))
    if (before)
      for (const i of inputs) assert.ok(Math.abs(k.values[i] - before[i]) < 0.12, `${LINKS[i].name} snaps at ${t}`)
    before = k.values.slice()
  }
})

test('planted feet do not slide and soles stay on the ground', () => {
  const k = createMachine()
  for (const [i, s] of ['L', 'R'].entries()) {
    let held: V3 | null = null
    for (let f = 0; f <= LENGTH * 30; f++) {
      const t = f / 30
      perform(m, k, t, {})
      const toe = toWorld(k.poses[joint(`toe${s}`)], v3(0, -(BODY.ankle + BODY.toe[1]), 0.8))
      assert.ok(toe.y > -0.12, `toe ${s} sinks to ${toe.y} at ${t}`)
      if (!footAt(m, i, t).down) {
        held = null
        continue
      }
      held ??= toe
      assert.ok(distance(held, toe) < 0.01, `foot ${s} slides ${distance(held, toe)} at ${t}`)
    }
  }
})

test('arms stay clear of the legs and chest, and the legs of each other', () => {
  const k = createMachine()
  for (let t = 0; t <= LENGTH; t += 0.1) {
    perform(m, k, t, {})
    const all = capsules(k)
    const legs = all.filter((c) => /^(thigh|shin|foot)/.test(c.link))
    for (const a of all.filter((c) => /^(fore|hand)/.test(c.link)))
      for (const b of [...legs, ...all.filter((c) => c.link === 'chest')])
        assert.ok(gapBetween(a, b) > 0, `${a.link} hits ${b.link} at ${t}`)
    for (const a of legs.filter((c) => c.link.endsWith('L')))
      for (const b of legs.filter((c) => c.link.endsWith('R')))
        assert.ok(gapBetween(a, b) > 0, `${a.link} hits ${b.link} at ${t}`)
  }
})

test('the pushing fist rests on the ground and the standing machine is balanced', () => {
  const k = createMachine()
  perform(m, k, CUES.release - 1, {})
  const fist = capsules(k).find((c) => c.link === 'handR')
  assert.ok(fist && Math.abs(Math.min(fist.a.y, fist.b.y) - fist.r) < 0.15)
  perform(m, k, CUES.stand, {})
  const c = centreOfMass(k)
  const [l, r] = [footAt(m, 0, CUES.stand).at, footAt(m, 1, CUES.stand).at]
  assert.ok(c.x < l.x && c.x > r.x)
  assert.ok(c.z > Math.min(l.z, r.z) + BODY.heel && c.z < Math.max(l.z, r.z) + BODY.tip)
})
