import assert from 'node:assert/strict'
import test from 'node:test'
import { otherSide, scoreOf, wantsGame } from '../src/entry.ts'

const game = (q: string, arcade: boolean): boolean => wantsGame(new URLSearchParams(q), arcade)

test('the default address plays the film and ?play=1 the game', () => {
  assert.equal(game('', false), false)
  assert.equal(game('?film', false), false)
  assert.equal(game('?play=1', false), true)
  assert.equal(game('?play=1&film', false), true)
})

test('the arcade build opens the game and keeps the film apart', () => {
  assert.equal(game('', true), true)
  assert.equal(game('?watch', true), false)
  assert.equal(game('?t=12', true), false)
  for (const arcade of [true, false])
    for (const side of [true, false]) assert.equal(game(otherSide(arcade, side).replace('./', ''), arcade), !side)
})

test('kills and cleared waves score', () => {
  assert.equal(scoreOf(0, 0), 0)
  assert.ok(scoreOf(5, 1) > scoreOf(5, 0))
})
