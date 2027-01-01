import assert from 'node:assert/strict'
import test from 'node:test'
import { command } from '../src/input.ts'

test('keys drive the playback', () => {
  assert.equal(command('Space'), 'toggle')
  assert.equal(command('KeyR'), 'restart')
  assert.equal(command('ArrowRight'), 'forward')
})

test('other keys stay with the browser', () => {
  assert.equal(command('F5'), null)
})
