import assert from 'node:assert/strict'
import test from 'node:test'
import { LANE, SPAWN, edgeOf, roofAt } from '../src/sim/arena.ts'
import { quakeAround } from '../src/sim/combat.ts'
import { createGame, idle, stateOf, stepGame } from '../src/sim/game.ts'
import type { Controls, Game } from '../src/sim/game.ts'
import { KIT_LINKS, muzzle } from '../src/sim/kit.ts'
import { distance, dot, sub, unit } from '../src/sim/math.ts'
import { LINKS } from '../src/sim/rig.ts'
import { FIRES } from '../src/sim/site.ts'

function play(g: Game, s: number, c: Partial<Controls> = {}, each?: (g: Game) => void): void {
  for (let i = 0; i < Math.round(s * 60); i++) {
    stepGame(g, { ...idle(), ...c, stomp: !!c.stomp && i === 0, morph: !!c.morph && i === 0 })
    each?.(g)
  }
}

test('the state is read-only and starts on the ground', () => {
  const s = stateOf(createGame(FIRES))
  assert.ok(Object.isFrozen(s))
  assert.equal(s.z, SPAWN.z)
  assert.equal(s.airborne, false)
  for (const k of ['x', 'z', 'yaw', 'cameraYaw', 'shots', 'hits'] as const) assert.ok(Number.isFinite(s[k]))
})

test('holding fire destroys the first wave and brings the next', () => {
  const g = createGame(FIRES)
  play(g, 1)
  assert.ok(g.battle.foes.length >= 4)
  assert.ok(g.battle.foes.every((f) => f.p.z > SPAWN.z + 30))
  play(g, 2, { fire: true })
  const m = muzzle(g.outfit)
  assert.ok(dot(m.dir, unit(sub(g.target, m.at))) > 0.97, 'cannon points at the target')
  play(g, 25, { fire: true })
  const s = stateOf(g)
  assert.ok(s.shots > 20 && s.hits > 15 && s.kills >= 5)
  assert.ok(s.wave >= 2)
})

test('a wave destroyed by a shockwave counts as cleared and fires no more', () => {
  const g = createGame(FIRES)
  play(g, 1)
  for (const f of g.battle.foes) {
    Object.assign(f, { burst: 2, gap: 0 })
    quakeAround(g.battle, f.p, 1, 1e6)
  }
  play(g, 1 / 60)
  const kinds = g.events.map((e) => e.kind)
  assert.ok(kinds.includes('clear'))
  assert.ok(!kinds.includes('zap'))
  assert.equal(g.battle.wave, 1)
})

test('enemies return fire', () => {
  const g = createGame(FIRES)
  let struck = 0
  play(g, 10, {}, (q) => (struck += q.events.filter((e) => e.kind === 'struck').length))
  assert.ok(struck > 0)
})

test('dragging orbits the camera and it stays out of the buildings', () => {
  const g = createGame(FIRES)
  const a = stateOf(g).cameraYaw
  play(g, 0.5, { drag: [8, 0] })
  play(g, 0.5)
  assert.ok(Math.abs(stateOf(g).cameraYaw - a) > 0.5)
  play(g, 3, { drag: [6, 1] }, (q) => {
    assert.ok(Math.abs(q.shot.eye.x) < 18 && q.shot.eye.y > 1, JSON.stringify(q.shot.eye))
  })
})

test('there is room for twenty seconds of walking', () => {
  const g = createGame(FIRES)
  play(g, 20, { move: 1 })
  assert.ok(g.walker.speed > 4)
  assert.ok(stateOf(g).z - SPAWN.z > 80)
})

test('the mech transforms, flies, fires, lands and walks again without a jump', () => {
  const g = createGame(FIRES)
  play(g, 1, { move: 1 })
  let eye = g.shot.eye
  let root = g.machine.poses[0].p
  let vals = g.machine.values.slice()
  let kit = g.outfit.values.slice()
  const worst = { eye: 0, root: 0, joint: 0, kit: 0, who: '' }
  const watch = (q: Game): void => {
    const de = distance(eye, q.shot.eye)
    const dr = distance(root, q.machine.poses[0].p)
    worst.eye = Math.max(worst.eye, de)
    worst.root = Math.max(worst.root, dr)
    LINKS.forEach((l, i) => {
      const d = Math.abs(q.machine.values[i] - vals[i])
      if (l.drive.type === 'input' && d > worst.joint)
        Object.assign(worst, { joint: d, who: `${l.name} ${q.flight.mode} ${q.flight.t.toFixed(2)}` })
    })
    KIT_LINKS.forEach((l, i) => {
      if (l.name !== 'rotor' && l.name !== 'slide')
        worst.kit = Math.max(worst.kit, Math.abs(q.outfit.values[i] - kit[i]))
    })
    eye = q.shot.eye
    root = q.machine.poses[0].p
    vals = q.machine.values.slice()
    kit = q.outfit.values.slice()
  }
  play(g, 6, { morph: true }, watch)
  let s = stateOf(g)
  assert.equal(s.mode, 'fly')
  assert.ok(s.airborne && s.y > 60 && s.transform === 1)
  const y0 = s.y
  play(g, 2, { boost: true }, watch)
  assert.ok(stateOf(g).y > y0 + 15)
  const yaw0 = stateOf(g).yaw
  play(g, 1.5, { turn: 1 }, watch)
  assert.ok(Math.abs(stateOf(g).yaw - yaw0) > 0.5)
  assert.ok(Math.abs(g.flight.bank) > 0.4)
  const hits = stateOf(g).hits
  play(g, 8, { fire: true, move: 1 }, watch)
  assert.ok(stateOf(g).hits > hits, 'hits in flight')
  play(g, 9, { morph: true }, watch)
  s = stateOf(g)
  assert.equal(s.mode, 'walk')
  assert.ok(!s.airborne && s.transform === 0)
  assert.ok(Math.abs(s.x) <= LANE.half && s.z >= LANE.from && s.z <= LANE.to)
  assert.ok(g.scars.some((c) => c.size > 2))
  play(g, 4, { move: 1 }, watch)
  assert.ok(Math.hypot(stateOf(g).x - s.x, stateOf(g).z - s.z) > 10)
  assert.ok(worst.eye < 3, `camera jumps ${worst.eye}`)
  assert.ok(worst.root < 2.5, `body jumps ${worst.root}`)
  assert.ok(worst.joint < 0.25, `${worst.who} jumps ${worst.joint}`)
  assert.ok(worst.kit < 0.3, `kit jumps ${worst.kit}`)
})

test('long flights stay inside the airspace and above the roofs', () => {
  const g = createGame(FIRES)
  play(g, 5, { morph: true })
  play(g, 40, { move: 1 }, (q) => {
    assert.ok(edgeOf(q.flight.at.x, q.flight.at.z) < 1.3, `left the airspace ${edgeOf(q.flight.at.x, q.flight.at.z)}`)
    assert.ok(q.flight.at.y > 50)
  })
  play(g, 10, { morph: true })
  assert.equal(g.flight.mode, 'walk')
})

test('takeoff and landing from any side stay clear of the buildings', () => {
  const g = createGame(FIRES)
  for (const [turn, time] of [
    [1, 3],
    [-0.6, 6],
    [0.2, 9],
  ]) {
    const watch = (q: Game): void => {
      const p = q.flight.at
      if (q.flight.mode === 'walk') return
      const roof = roofAt(q.arena, p.x, p.z, 8)
      assert.ok(roof === 0 || p.y > roof + 8, `${q.flight.mode} at ${p.x}, ${p.y}, ${p.z} over ${roof}`)
      const e = q.shot.eye
      const under = roofAt(q.arena, e.x, e.z, 0)
      assert.ok(under === 0 || e.y > under, `camera inside a building in ${q.flight.mode} at ${e.x}, ${e.y}, ${e.z}`)
    }
    play(g, 4.5, { morph: true }, watch)
    play(g, time, { turn, move: 1 }, watch)
    play(g, 9, { morph: true }, watch)
    assert.equal(g.flight.mode, 'walk')
    play(g, 1)
  }
})
