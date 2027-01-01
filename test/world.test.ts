import assert from 'node:assert/strict'
import test from 'node:test'
import { CUTS, quake, shoot } from '../src/sim/camera.ts'
import { capsules, gapTo } from '../src/sim/clearance.ts'
import { chunkFrame } from '../src/sim/debris.ts'
import { fireLight, gather, signal, strongest } from '../src/sim/lamps.ts'
import { v3 } from '../src/sim/math.ts'
import { LENGTH, STEPS } from '../src/sim/motion.ts'
import { FIRES, FRONT, PROPS, SIGNALS } from '../src/sim/site.ts'
import { GLOWS, WAKE, channels, glows } from '../src/sim/systems.ts'
import { TICKS, createWorld, pose, seek, step } from '../src/sim/world.ts'
import { buildWorld } from '../src/world/build.ts'
import { file, motion } from './helpers.ts'

const world = createWorld(motion(), FIRES)

test('the same moment always looks the same, however it is reached', () => {
  const other = createWorld(motion(), FIRES)
  for (let i = 0; i < 1500; i++) step(other)
  pose(other, other.tick / 60)
  seek(world, 3)
  seek(world, 25)
  assert.deepEqual(world.shot, other.shot)
  assert.deepEqual([...world.machine.values], [...other.machine.values])
  assert.deepEqual(world.lamps, other.lamps)
  assert.deepEqual(world.debris[10].path, other.debris[10].path)
})

test('playback loops', () => {
  seek(world, LENGTH)
  assert.equal(world.tick, TICKS)
  step(world)
  assert.equal(world.tick, 0)
})

test('systems wake one after another and the eyes come late', () => {
  const g = new Float32Array(GLOWS.length)
  const lit = (t: number): string[] => GLOWS.filter((_, i) => glows(t, g)[i] > 0.5)
  assert.deepEqual(lit(1), [])
  assert.ok(!lit(WAKE.eyes - 0.1).includes('eyes'))
  assert.ok(lit(WAKE.eyes + 1).includes('eyes'))
  assert.ok(lit(20).length >= GLOWS.length - 1)
  assert.ok(WAKE.core < WAKE.spine && WAKE.spine < WAKE.legs && WAKE.legs < WAKE.arms && WAKE.arms < WAKE.eyes)
  assert.equal(channels(0).doors, 0)
  assert.ok(channels(WAKE.blast).vents > 0.5)
})

test('the camera path is ordered, stays in the street and shakes on every step', () => {
  CUTS.forEach((c, i) => assert.ok(i === 0 ? c.from === 0 : c.from > CUTS[i - 1].from + 1))
  for (let t = 0; t <= LENGTH; t += 0.1) {
    const s = shoot(world.track, t)
    assert.ok(Math.abs(s.eye.x) < FRONT - 1 && s.eye.y > 0.3, `camera at ${JSON.stringify(s.eye)} at ${t}`)
    assert.ok(Number.isFinite(s.focus) && s.focus > 1)
  }
  for (const s of STEPS) assert.ok(quake(s.t + 0.1, shoot(world.track, s.t).eye) > 0.2)
})

test('the camera keeps clear of the machine and of the wrecks', () => {
  for (let t = 0; t <= LENGTH; t += 0.2) {
    pose(world, t)
    const eye = world.shot.eye
    for (const c of capsules(world.machine)) assert.ok(gapTo(c, eye) > 1, `camera near ${c.link} at ${t}`)
    for (const p of PROPS) {
      if (p.kind === 'tyre' || p.kind === 'cooler' || eye.y > 4) continue
      const room = p.kind === 'sedan' || p.kind === 'police' ? 3 : 1.5
      assert.ok(Math.hypot(p.at[0] - eye.x, p.at[2] - eye.z) > room, `camera near ${p.kind} at ${p.at.join()} at ${t}`)
    }
  }
})

test('debris flies and comes to rest on the street', () => {
  for (const c of world.debris) {
    assert.equal(chunkFrame(c, c.born - 0.1), -1)
    const y = c.path[(c.frames - 1) * 3 + 1]
    assert.ok(y >= 0 && y < 0.5)
  }
  assert.equal(new Set(world.plates.map((p) => p.step)).size, STEPS.length)
})

test('emergency lights flicker', () => {
  for (const s of SIGNALS) {
    const v = Array.from({ length: 300 }, (_, i) => signal(s, i / 10))
    assert.ok(Math.max(...v) - Math.min(...v) > 0.3, `${s.kind} ${s.seed}`)
  }
})

test('flicker does not change which lights are chosen, and lights fade in at the limit', () => {
  const fires = FIRES.map(fireLight)
  const chosen = (t: number): string =>
    strongest(
      gather(t, fires, world.machine, new Float32Array(GLOWS.length)).filter((l) => l.fixed),
      v3(0, 6, 10),
      8,
    )
      .map((l) => `${l.at.x},${l.at.z}`)
      .join()
  for (let t = 0; t < 5; t += 0.1) assert.equal(chosen(t), chosen(0))
  const pair = [0, 10, 11].map((x) => ({
    at: v3(x, 0, 0),
    color: [1, 1, 1] as [number, number, number],
    power: 100,
    reach: 50,
  }))
  const [near, edge] = strongest(pair, v3(), 2)
  assert.equal(near.power, 100)
  assert.ok(edge.power > 0 && edge.power < 50)
})

test('the baked light belongs to this city', () => {
  const built = buildWorld()
  const info = JSON.parse(file('public/world/light.json').toString()) as { stamp: string; counts: number[] }
  assert.equal(info.stamp, built.stamp)
  assert.equal(file('public/world/probes.bin').length, info.counts.reduce((a, b) => a * b) * 16)
})
