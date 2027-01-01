import { clamp, v3 } from '../sim/math.ts'
import type { V3 } from '../sim/math.ts'
import { dice, fbm } from '../sim/random.ts'
import type { Dice } from '../sim/random.ts'
import { CROSS, FRONT, HEAPS, KERB, POSTS, POST_ARM, POST_HEIGHT, ROAD, SPAN } from '../sim/site.ts'
import type { Heap } from '../sim/site.ts'
import type { Kit } from './building.ts'
import { createMesher, placed } from './mesh.ts'
import type { Mesher, Surface } from './mesh.ts'
import { SKIP, beam, block, box, chunk, shard, slab, tint, tube } from './shapes.ts'

function heapHeight(h: Heap, x: number, z: number): number {
  const dx = (x - h.at[0]) / h.r[0]
  const dz = (z - h.at[1]) / h.r[1]
  const wob = (fbm(x * 0.18 + h.seed * 9, z * 0.18, 3) - 0.5) * 0.7
  const d = Math.hypot(dx, dz) + wob
  const k = clamp(1 - d)
  const lump = (fbm(x * 0.6 + h.seed, z * 0.6, 3) - 0.5) * 1.2 * Math.min(1, k * 3)
  return h.h * Math.pow(k, 0.8) * 1.25 + lump - 0.25 * (1 - Math.min(1, k * 6))
}

function groundAt(x: number, z: number): number {
  let y = Math.abs(x) > ROAD && (z < CROSS[0] || z > CROSS[1]) ? KERB : 0
  for (const h of HEAPS) y = Math.max(y, heapHeight(h, x, z))
  return y
}

function heap(kit: Kit, h: Heap): void {
  const roll = dice(100 + h.seed)
  const n = Math.round(h.r[0] * 3)
  const m = Math.round(h.r[1] * 3)
  const X = (i: number): number => h.at[0] + ((i / n) * 2 - 1) * h.r[0] * 1.3
  const Z = (j: number): number => h.at[1] + (1 - (j / m) * 2) * h.r[1] * 1.3
  tint(kit.shell, 0.4)
  kit.shell.grid(
    'rubble',
    n,
    m,
    (i, j) => v3(X(i), heapHeight(h, X(i), Z(j)), Z(j)),
    (i, j) => [X(i), Z(j)],
    [h.r[0] * 2.6, h.r[1] * 2.6],
  )
  const count = Math.round(h.r[0] * h.r[1] * 2.2)
  const kinds: Surface[] = ['concrete', 'concrete', 'grit', 'brick', 'plaster']
  for (let i = 0; i < count; i++) {
    const a = roll(0, Math.PI * 2)
    const r = Math.sqrt(roll()) * 1.15
    const x = h.at[0] + Math.cos(a) * r * h.r[0]
    const z = h.at[1] + Math.sin(a) * r * h.r[1]
    if (clear(x, z)) continue
    const s = 0.15 + roll() ** 3 * 1.3
    tint(kit.trim, roll(0.25, 0.6))
    chunk(
      kit.trim,
      kinds[Math.floor(roll(0, kinds.length))],
      roll,
      v3(x, groundAt(x, z) + s * 0.1, z),
      [s * roll(0.8, 1.8), s * roll(0.4, 1), s],
      roll(0, 6.3),
    )
  }
  for (let i = 0; i < Math.round(h.r[0] * 0.8); i++) {
    const a = roll(0, Math.PI * 2)
    const r = roll(0.1, 0.8)
    const x = h.at[0] + Math.cos(a) * r * h.r[0]
    const z = h.at[1] + Math.sin(a) * r * h.r[1]
    if (clear(x, z)) continue
    const y = groundAt(x, z)
    tint(kit.trim, roll(0.4, 0.75))
    const w = roll(1.5, 4.5)
    placed(
      kit.trim,
      v3(x, y + 0.2, z),
      roll(0, 6.3),
      () => slab(kit.trim, 'concrete', shard(roll, w, w * 0.7, 7, 0.4), -0.2, 0.2, 'grit'),
      roll(-0.8, 0.8),
      roll(-0.5, 0.5),
    )
  }
  for (let i = 0; i < Math.round(h.r[0] * 0.25); i++) {
    const x = h.at[0] + roll(-0.6, 0.6) * h.r[0]
    const z = h.at[1] + roll(-0.6, 0.6) * h.r[1]
    if (clear(x, z)) continue
    girder(kit.trim, roll, v3(x, groundAt(x, z) - 0.5, z), roll(3, 7))
  }
}

const clear = (x: number, z: number): boolean => Math.abs(x) < 7.5 && z > -11.5 && z < 60

function girder(m: Mesher, roll: Dice, a: V3, len: number): void {
  tint(m, roll(0.6, 1.1))
  placed(
    m,
    a,
    roll(0, 6.3),
    () => {
      box(m, 'rust', [-0.03, 0, -0.25], [0.03, len, 0.25])
      box(m, 'rust', [-0.18, 0, -0.28], [0.18, len, -0.23])
      box(m, 'rust', [-0.18, 0, 0.23], [0.18, len, 0.28])
    },
    roll(0.3, 1.4),
    roll(-0.4, 0.4),
  )
}

function wreck(kit: Kit): void {
  const roll = dice(77)
  const { shell, trim } = kit
  const cols: [number, number, number][] = [
    [-11, -22, 13],
    [-5.5, -23, 7],
    [5.5, -23, 9],
    [11, -22, 15],
    [-11, -27, 17],
    [11, -27, 12],
    [0, -26, 5],
  ]
  for (const [x, z, h] of cols) {
    tint(shell, roll(0.45, 0.7))
    box(shell, 'concrete', [x - 0.5, 0, z - 0.5], [x + 0.5, h, z + 0.5], SKIP.ny)
    chunk(trim, 'grit', roll, v3(x, h, z), [1, 0.8, 1], roll(0, 3))
    trim.tint = [1, 1, 1]
    for (let i = 0; i < 5; i++) {
      const ox = roll(-0.35, 0.35)
      const oz = roll(-0.35, 0.35)
      tube(
        trim,
        'rust',
        [v3(x + ox, h, z + oz), v3(x + ox, h + 1, z + oz), v3(x + ox * 3, h + roll(1.5, 2.6), z + oz * 3)],
        0.03,
        3,
      )
    }
  }
  for (const s of [-1, 1]) {
    for (let f = 1; f <= 3; f++) {
      const y = f * 4
      tint(trim, 0.55)
      placed(
        trim,
        v3(s * 10, y, -24.5),
        0,
        () => slab(trim, 'concrete', shard(roll, 7 - f, 7, 9, 0.35), -0.4, 0, 'grit'),
        roll(-0.1, 0.15),
        s * roll(0.05, 0.3),
      )
      beam(trim, 'concrete', v3(s * 11, y - 0.3, -22), v3(s * 11, y - 0.3, -27), 0.6, 0.7)
      if (f < 3) beam(trim, 'concrete', v3(s * 11, y - 0.3, -22), v3(s * 6.5, y - 1.5 * f * 0.6, -22.6), 0.6, 0.7)
    }
    tint(shell, 0.6)
    placed(
      shell,
      v3(s * 8.5, 3.2, -17.5),
      s * 0.5,
      () => slab(shell, 'concrete', shard(roll, 9, 7, 9, 0.3), -0.25, 0.25, 'grit'),
      0.75,
      s * 0.2,
    )
    placed(
      shell,
      v3(s * 3.5, 3.4, -21),
      -s * 0.3,
      () => slab(shell, 'facade', shard(roll, 7, 6, 8, 0.3), -0.25, 0.25, 'grit'),
      1.0,
      0,
    )
  }
  for (let i = 0; i < 7; i++) girder(trim, roll, v3(roll(-12, 12), 1.5, roll(-24, -16)), roll(4, 8))
}

function walks(kit: Kit): void {
  const { shell } = kit
  tint(shell, 0.7)
  for (const s of [-1, 1])
    for (const [z0, z1] of [
      [SPAN[0], CROSS[0]],
      [CROSS[1], SPAN[1]],
    ]) {
      for (let z = z0; z < z1; z += 30) {
        const e = Math.min(z1, z + 30)
        const [a, b] = s > 0 ? [ROAD, FRONT + 0.5] : [-FRONT - 0.5, -ROAD]
        shell.density = Math.abs(z) < 70 ? 1 : 0.4
        box(
          shell,
          'paving',
          [a, 0, z],
          [b, KERB, e],
          SKIP.ny | (s > 0 ? SKIP.px : SKIP.nx) | (z > z0 ? SKIP.nz : 0) | (e < z1 ? SKIP.pz : 0),
        )
        const [c, d] = s > 0 ? [ROAD - 0.02, ROAD + 0.3] : [-ROAD - 0.3, -ROAD + 0.02]
        box(kit.trim, 'concrete', [c, 0, z], [d, KERB + 0.02, e], SKIP.ny)
      }
    }
  shell.density = 1
}

function posts(kit: Kit): void {
  const { trim } = kit
  for (const p of POSTS) {
    const s = Math.sign(p.at[0])
    tint(trim, 0.9)
    placed(
      trim,
      v3(p.at[0], KERB, p.at[1]),
      0,
      () => {
        tube(trim, 'steel', [v3(0, 0, 0), v3(0, POST_HEIGHT, 0)], 0.14, 8, 0.6)
        tube(trim, 'steel', [v3(0, 0, 0), v3(0, 0.8, 0)], 0.22, 8, 0.8)
        tube(
          trim,
          'steel',
          [v3(0, POST_HEIGHT - 0.6, 0), v3(-s * 0.6, POST_HEIGHT + 0.1, 0), v3(-s * POST_ARM, POST_HEIGHT + 0.15, 0)],
          0.06,
          6,
        )
        block(trim, 'steel', [-s * POST_ARM, POST_HEIGHT + 0.12, 0], [0.9, 0.16, 0.4])
      },
      0,
      p.lean * s,
    )
  }
  const roll = dice(5)
  trim.tint = [0.3, 0.3, 0.3]
  for (const [z, y, sag] of [
    [48, 27, 3],
    [70, 24, 4],
    [-56, 30, 5],
    [-75, 26, 4],
    [95, 25, 3],
  ])
    for (let k = 0; k < 2; k++) {
      const path: V3[] = []
      for (let i = 0; i <= 16; i++) {
        const u = i / 16
        path.push(v3(-FRONT + 2 * FRONT * u, y + k - sag * 4 * u * (1 - u), z + k * 1.5 + u * 4))
      }
      tube(trim, 'steel', path, 0.04, 4)
    }
  for (let i = 0; i < 10; i++) {
    const s = i % 2 ? 1 : -1
    const z = roll(-5, 60)
    const y = roll(8, 16)
    const x = s * (FRONT - 0.2)
    tube(
      trim,
      'steel',
      [
        v3(x, y, z),
        v3(x - s * 0.8, y - 2, z + 0.3),
        v3(x - s * 1.1, y - 4.5, z + 0.2),
        v3(x - s * 1.4, y - roll(5, 7), z + 0.6),
      ],
      0.035,
      4,
    )
  }
}

function scatter(kit: Kit): void {
  const roll = dice(31)
  const kinds: Surface[] = ['concrete', 'grit', 'brick', 'concrete']
  for (let i = 0; i < 900; i++) {
    const z = roll(-40, 80)
    const side = roll() < 0.5 ? -1 : 1
    const x = side * (ROAD + 3 - roll() ** 1.8 * 15)
    const lane = Math.abs(x) < 6 && z > -10 && z < 40
    const s = lane ? roll(0.04, 0.14) : 0.06 + roll() ** 3 * 0.6
    tint(kit.trim, roll(0.3, 0.7))
    chunk(kit.trim, kinds[i % 4], roll, v3(x, groundAt(x, z), z), [s * roll(1, 2), s * 0.6, s], roll(0, 6.3))
  }
}

function skyline(kit: Kit): void {
  const roll = dice(2024)
  const { trim } = kit
  for (let i = 0; i < 90; i++) {
    const a = (i / 90) * Math.PI * 2 + roll(-0.03, 0.03)
    const r = roll(170, 420)
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    if (Math.abs(x) < 30 && Math.abs(z) < 260) continue
    const w = roll(16, 34)
    const h = roll(40, 150) * (Math.abs(x) < 120 && z < 0 ? 0.8 : 1)
    tint(trim, roll(0.3, 0.6))
    placed(trim, v3(x, 0, z), roll(0, 1.5), () => {
      const cut = roll() < 0.5
      box(trim, 'facade', [-w / 2, 0, -w / 2], [w / 2, h, w / 2], SKIP.ny)
      if (cut)
        box(trim, 'concrete', [-w / 2, h, -w / 2], [w * roll(-0.1, 0.3), h + roll(8, 25), w * roll(0, 0.5)], SKIP.ny)
      else box(trim, 'concrete', [-w / 4, h, -w / 4], [w / 4, h + roll(5, 15), w / 4], SKIP.ny)
      const floors = Math.floor(h / 4)
      const burnAt = roll(0.2, 0.9) * h
      for (let face = 0; face < 4; face++)
        placed(trim, v3(), (face * Math.PI) / 2, () => {
          for (let k = 2; k < floors; k++) {
            const y = k * 4
            for (let o = -w / 2 + 1.5; o < w / 2 - 3; o += 3.5) {
              const near = Math.exp(-(((y - burnAt) / 10) ** 2))
              const q = roll()
              if (q < near * 0.35) {
                const g = roll(0.3, 0.9)
                trim.tint = [g, g, g]
              } else if (q > 0.985) trim.tint = [0.12, 0.4, 1]
              else continue
              box(trim, 'ember', [o, y, w / 2], [o + 2.2, y + 1.8, w / 2 + 0.2], 63 & ~16)
            }
          }
        })
      if (roll() < 0.16) kit.fires.push({ at: [x, h, z], size: roll(18, 30), power: 0, smoke: 3, spread: 1 })
    })
  }
  trim.tint = [1, 1, 1]
}

export function skylineSize(): { tris: Map<Surface, number>; fires: number } {
  const kit: Kit = { shell: createMesher(), trim: createMesher([], 0), fires: [], solids: [] }
  skyline(kit)
  return { tris: new Map([...kit.trim.layers].map(([s, l]) => [s, l.index.length])), fires: kit.fires.length }
}

export function ruins(kit: Kit): void {
  walks(kit)
  for (const h of HEAPS) heap(kit, h)
  wreck(kit)
  posts(kit)
  scatter(kit)
  skyline(kit)
  kit.shell.tint = kit.trim.tint = [1, 1, 1]
}
