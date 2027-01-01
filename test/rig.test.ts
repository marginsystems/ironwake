import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { MECH } from '../src/sim/generated/mech.ts'
import { arm, leg, reach } from '../src/sim/ik.ts'
import { add, distance, euler, fromBasis, identity, multiply, rotate, v3, X, Y, Z } from '../src/sim/math.ts'
import { LINKS, PIECES, assemble, centreOfMass, createMachine, joint, place, set } from '../src/sim/rig.ts'
import { file } from './helpers.ts'

const root = { p: v3(0, 10, 0), q: identity() }

test('rotations compose and survive a round trip through a basis', () => {
  const a = euler(0.4, -0.3, 0.2)
  const b = euler(-1.1, 0.5, 2.4)
  const v = v3(0.3, -1.2, 2)
  assert.ok(distance(rotate(multiply(a, b), v), rotate(a, rotate(b, v))) < 1e-9)
  for (const q of [a, b, euler(3, 0.1, 0), euler(0, 3, 0.2), euler(0.1, 0, 3)]) {
    const r = fromBasis(rotate(q, X), rotate(q, Y), rotate(q, Z))
    assert.ok(distance(rotate(r, v), rotate(q, v)) < 1e-9)
  }
})

test('every cylinder and coupler stays inside its travel over the whole joint range', () => {
  const m = createMachine()
  const inputs = LINKS.map((l, i) => [l, i] as const).filter(([l, i]) => i > 0 && l.drive.type === 'input')
  const check = (): void => {
    assemble(m, root, {})
    MECH.rams.forEach((r, k) =>
      assert.ok(m.spans[k] >= r.lo - 1e-3 && m.spans[k] <= r.hi + 1e-3, `${r.name} spans ${m.spans[k]}`),
    )
    MECH.bars.forEach((b, k) =>
      assert.ok(Math.abs(m.spans[MECH.rams.length + k] - b.length) < 2e-3, `${b.name} stretches`),
    )
  }
  for (const [l, i] of inputs) {
    for (let s = 0; s <= 20; s++) {
      set(m, i, l.lo + ((l.hi - l.lo) * s) / 20)
      check()
    }
    set(m, i, 0)
  }
  for (const a of [0, 1])
    for (const b of [0, 1]) {
      for (const [l, i] of inputs) set(m, i, (l.axis[0] ? a : b) ? l.hi : l.lo)
      check()
    }
})

test('cylinder sleeves always overlap', () => {
  for (const r of MECH.rams) assert.ok(r.sleeve - (r.hi - r.barrel) / r.stages >= r.hold - 1e-3, r.name)
})

test('limbs reach their targets', () => {
  const m = createMachine()
  assemble(m, root, {})
  for (const s of ['L', 'R']) {
    const k = s === 'L' ? 1 : -1
    for (const [c, end, off, pole] of [
      [leg(s), `ankle${s}`, v3(0.4 * k, -7, 1.5), v3(0, 0, 1)],
      [arm(s), `wrist${s}`, v3(1.2 * k, -6, 2), v3(0.3 * k, 0, -1)],
    ] as const) {
      const target = add(m.poses[c.swing].p, off)
      reach(m, c, target, pole)
      place(m, joint(end))
      assert.ok(distance(m.poses[joint(end)].p, target) < 1e-6)
    }
  }
})

test('the machine has a credible mass carried over its feet', () => {
  const m = createMachine()
  assemble(m, root, {})
  const total = LINKS.reduce((n, l) => n + (MECH.mass?.[l.shape]?.kg ?? 0), 0)
  assert.ok(total > 1e5 && total < 2e6, `${total} kg`)
  const c = centreOfMass(m)
  assert.ok(Math.abs(c.x) < 0.2 && Math.abs(c.z) < 1.5)
})

interface Gltf {
  nodes: { name: string; translation?: number[] }[]
  materials: {
    normalTexture?: object
    pbrMetallicRoughness: { baseColorTexture?: object; metallicRoughnessTexture?: object }
  }[]
}

test('the model holds every moving part, its maps and true axes', () => {
  const b = file('public/mech/mech.glb')
  const g = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as Gltf
  const nodes = new Map(g.nodes.map((n) => [n.name, n]))
  for (const s of [...LINKS, ...PIECES]) assert.ok(nodes.has(s.shape), s.shape)
  assert.deepEqual(nodes.get('axis_x')?.translation, [1, 0, 0])
  assert.deepEqual(nodes.get('axis_y')?.translation, [0, 2, 0])
  assert.deepEqual(nodes.get('axis_z')?.translation, [0, 0, 3])
  const mat = g.materials[0]
  assert.ok(
    mat.normalTexture && mat.pbrMetallicRoughness.baseColorTexture && mat.pbrMetallicRoughness.metallicRoughnessTexture,
  )
})

test('the pinion turns the waist at the ratio of their gears', () => {
  const m = createMachine()
  set(m, joint('waist'), 0.3)
  assemble(m, root, {})
  const { ring, pinion } = MECH.gear
  assert.ok(Math.abs(m.values[joint('pinion')] + (0.3 * ring) / pinion) < 1e-6)
  const at = LINKS[joint('pinion')].at
  assert.ok(Math.abs(Math.hypot(at[0], at[2]) - ring - pinion) < 1e-3)
})

interface Audit {
  checks: number
  pairs: Record<string, { minGap: number; overlap: number }>
}

test('the model and its clearance audit belong to the current CAD sources', () => {
  const hash = createHash('sha256')
  for (const f of ['kin', 'kit', 'common', 'leg', 'arm', 'hull', 'parts', 'clear'])
    hash.update(file(`tools/cad/${f}.py`))
  const built = JSON.parse(file('cad/build.json').toString()) as { source: string; atlas: number }
  assert.equal(built.source, hash.digest('hex').slice(0, 16), 'Run tools/cad/build.sh')
  assert.ok(built.atlas >= 1024)
  const audit = JSON.parse(file('cad/audit.json').toString()) as Audit
  assert.ok(audit.checks > 400)
  for (const [pair, a] of Object.entries(audit.pairs)) assert.ok(a.overlap < 1e-5 && a.minGap > 0.01, pair)
})
