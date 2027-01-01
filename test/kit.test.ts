import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { cast, createArena } from '../src/sim/arena.ts'
import { KIT } from '../src/sim/generated/kit.ts'
import { DIMS, KIT_LINKS, createOutfit, deploy, exhaust, fit, mount, muzzle } from '../src/sim/kit.ts'
import { X, axisAngle, distance, rotate, v3 } from '../src/sim/math.ts'
import { assemble, createMachine, joint, set } from '../src/sim/rig.ts'
import { file } from './helpers.ts'

function jet(): { o: ReturnType<typeof createOutfit> } {
  const m = createMachine()
  for (const [k, v] of Object.entries(KIT.jet)) if (k !== 'pitch') set(m, joint(k), v)
  assemble(m, { p: v3(), q: axisAngle(X, KIT.jet.pitch) }, {})
  const o = createOutfit()
  fit(o, m, deploy(1, {}))
  return { o }
}

test('in flight the engines blow backward, the cannon points ahead and the wings spread', () => {
  const { o } = jet()
  for (const s of ['L', 'R']) assert.ok(exhaust(o, s).dir.z < -0.98)
  assert.ok(muzzle(o).dir.z > 0.98)
  assert.ok(rotate(mount(o, 'prow').q, v3(0, 1, 0)).z > 0.99)
  assert.ok(distance(mount(o, 'outerL').p, mount(o, 'outerR').p) > 2 * DIMS.wingSpan)
})

test('every stage of the transformation moves continuously', () => {
  for (const [k, [a, b]] of Object.entries(KIT.stages)) assert.ok(a >= 0 && b <= 1 && b - a > 0.15, k)
  let last = deploy(0, {})
  for (let i = 1; i <= 200; i++) {
    const now = deploy(i / 200, {})
    for (const k in now) assert.ok(now[k] >= last[k] && now[k] - last[k] < 0.05)
    last = now
  }
})

test('the kit model matches its sources and passes its sampled interference screen', () => {
  const hash = createHash('sha256')
  for (const f of ['kin', 'kit', 'common', 'kitspec', 'kitparts', 'kitfoes']) hash.update(file(`tools/cad/${f}.py`))
  const built = JSON.parse(file('cad/kit-build.json').toString()) as { source: string; atlas: number }
  assert.equal(built.source, hash.digest('hex').slice(0, 16), 'Run tools/cad/kitbuild.sh')
  assert.ok(built.atlas >= 1024)
  const b = file('public/mech/kit.glb')
  const g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as { nodes: { name: string }[] }
  const names = new Set(g.nodes.map((n) => n.name))
  for (const s of [...KIT_LINKS.map((l) => l.shape), ...KIT.foes]) assert.ok(names.has(s), s)
  const audit = JSON.parse(file('cad/kit-audit.json').toString()) as {
    checks: number
    pairs: Record<string, { minGap: number }>
  }
  assert.ok(audit.checks > 1000)
  for (const [pair, a] of Object.entries(audit.pairs)) assert.ok(a.minGap > 0.015, pair)
})

test('rays stop at the ground and at buildings', () => {
  const a = createArena()
  const down = cast(a, v3(0, 10, 50), v3(0, -1, 0), 100)
  assert.ok(down && Math.abs(down.t - 10) < 1e-9)
  const side = cast(a, v3(0, 10, 30), v3(1, 0, 0), 100)
  assert.ok(side && Math.abs(side.t - 18) < 1e-9 && side.normal.x === -1)
  assert.equal(cast(a, v3(0, 10, 30), v3(0, 0, 1), 100), null)
})
