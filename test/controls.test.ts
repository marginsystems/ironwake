import assert from 'node:assert/strict'
import test from 'node:test'
import { createPad } from '../src/controls.ts'

test('held keys drive every tick and taps count once', () => {
  const p = createPad()
  p.key('KeyW', true)
  p.key('KeyT', true)
  p.key('KeyT', false)
  const ticks = [p.read(1), p.read(1), p.read(1)]
  assert.deepEqual(
    ticks.map((c) => c.move),
    [1, 1, 1],
  )
  assert.deepEqual(
    ticks.map((c) => c.morph),
    [true, false, false],
  )
  p.key('KeyA', true)
  assert.equal(p.read(1).turn, 1)
})

test('key repeat does not press again and losing focus lets go', () => {
  const p = createPad()
  p.key('Space', true)
  assert.ok(p.read(1).stomp)
  p.key('Space', true, true)
  const c = p.read(1)
  assert.ok(!c.stomp && c.boost)
  p.button(0, true)
  p.clear()
  const n = p.read(1)
  assert.ok(!n.boost && !n.fire && n.move === 0)
  assert.equal(p.key('KeyZ', true), false)
})

test('right drag accumulates once and leaves the aim alone', () => {
  const p = createPad()
  p.move(0.2, 0.1, 0, 0)
  p.button(2, true)
  p.move(0.5, 0.5, 10, 2)
  p.move(0.6, 0.5, 5, 1)
  const c = p.read(1)
  assert.deepEqual(c.drag, [15, 3])
  assert.deepEqual(c.aim, [0.2, 0.1])
  assert.deepEqual(p.read(1).drag, [0, 0])
})

test('a click shorter than a tick still fires', () => {
  const p = createPad()
  p.button(0, true)
  p.button(0, false)
  assert.ok(p.read(1).fire)
  assert.ok(!p.read(1).fire)
})
