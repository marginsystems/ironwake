import { v3 } from '../sim/math.ts'
import type { Triple, V3 } from '../sim/math.ts'
import { dice, fbm } from '../sim/random.ts'
import type { Dice } from '../sim/random.ts'
import { FRONT, STOREY } from '../sim/site.ts'
import type { Block } from '../sim/site.ts'
import type { Fire } from '../sim/types.ts'
import { placed, within } from './mesh.ts'
import type { Mesher, Surface } from './mesh.ts'
import { SKIP, beam, block, box, quad, shard, slab, tint, tube } from './shapes.ts'

export interface Kit {
  shell: Mesher
  trim: Mesher
  fires: Fire[]
  solids: number[][]
}

const THICK = 0.4
const BAY = 4

interface Face {
  width: number
  bays: number
  main: boolean
}

export function building(kit: Kit, b: Block): void {
  const roll = dice(b.seed)
  const width = b.z1 - b.z0
  const bays = Math.round(width / BAY)
  const bw = width / bays
  const deep = Math.round(b.depth / BAY)
  const bd = b.depth / deep
  const height = b.floors * STOREY
  const at = v3(b.side * (FRONT + (b.back ?? 0)), 0, (b.z0 + b.z1) / 2)
  const yaw = b.side > 0 ? -Math.PI / 2 : Math.PI / 2
  const world = (x: number, y: number, z: number): Triple => [at.x + z * Math.sin(yaw), y, at.z - x * Math.sin(yaw)]
  const near = Math.abs(at.z) < 75

  const hit = {
    x: roll(-0.3, 0.3) * width,
    y: height * roll(0.45, 0.9),
    r: (0.35 + b.ruin * 0.6) * Math.max(width, height),
  }
  const slope = roll(-1, 1)
  const harm = (x: number, y: number, z: number): number => {
    const d = Math.hypot(x - hit.x, (y - hit.y) * 0.8, z * 0.9) / hit.r
    const n = fbm(x * 0.09 + b.seed * 3.1, y * 0.11 + z * 0.07, 3)
    const top = (y / height - (1.05 - b.ruin * 0.75) + ((slope * x) / width) * 0.5 * b.ruin) * 2.2
    return Math.max((1 - d) * 1.6 * (0.4 + b.ruin), top) + (n - 0.5) * 1.1
  }
  const stands = (i: number, f: number, k: number): boolean => {
    if (f < 0) return true
    if (f >= b.floors || i < 0 || i >= bays || k < 0 || k >= deep) return false
    if (f === 0 && b.ruin < 0.8) return true
    return harm(-width / 2 + (i + 0.5) * bw, (f + 0.5) * STOREY, -(k + 0.5) * bd) < 0.35
  }
  const alive: boolean[] = []
  const key = (i: number, f: number, k: number): number => (f * deep + k) * bays + i
  for (let f = 0; f < b.floors; f++)
    for (let k = 0; k < deep; k++)
      for (let i = 0; i < bays; i++) alive[key(i, f, k)] = stands(i, f, k) && (f === 0 || alive[key(i, f - 1, k)])
  const is = (i: number, f: number, k: number): boolean =>
    f < 0 ? true : f < b.floors && i >= 0 && i < bays && k >= 0 && k < deep && alive[key(i, f, k)]

  const tone = roll(0.75, 1.1)
  const warm = roll(-0.06, 0.08)
  const { shell, trim } = kit
  shell.shift = [roll(0, 5), roll(0, 5)]

  placed(shell, at, yaw, () =>
    placed(trim, at, yaw, () => {
      const lo: Triple = [-width / 2 - 1, 0, -b.depth - 1]
      const hi: Triple = [width / 2 + 1, height + 4, 1.5]
      const faces: [Face, V3, number, (i: number, f: number) => boolean][] = [
        [{ width, bays, main: true }, v3(0, 0, 0), 0, (i, f) => is(i, f, 0)],
        [
          { width: b.depth, bays: deep, main: false },
          v3(width / 2, 0, -b.depth / 2),
          Math.PI / 2,
          (i, f) => is(bays - 1, f, i),
        ],
        [
          { width: b.depth, bays: deep, main: false },
          v3(-width / 2, 0, -b.depth / 2),
          -Math.PI / 2,
          (i, f) => is(0, f, deep - 1 - i),
        ],
      ]
      within(
        shell,
        lo,
        hi,
        () => {
          for (const [face, o, a, has] of faces)
            placed(shell, o, a, () => placed(trim, o, a, () => facade(kit, b, face, has, roll, tone, warm, near)))
          for (let f = 0; f < b.floors; f++)
            for (let i = 0; i < bays; i++)
              if (is(i, f, deep - 1)) {
                const x0 = -width / 2 + i * bw
                tint(shell, tone * 0.8, warm)
                quad(
                  shell,
                  b.wall,
                  v3(x0 + bw, f * STOREY, -b.depth),
                  v3(x0, f * STOREY, -b.depth),
                  v3(x0, (f + 1) * STOREY, -b.depth),
                  v3(x0 + bw, (f + 1) * STOREY, -b.depth),
                )
              }
          for (let k = 0; k < deep; k++)
            for (let i = 0; i < bays; i++) {
              let top = -1
              for (let f = 0; f < b.floors; f++) if (is(i, f, k)) top = f
              const x0 = -width / 2 + i * bw
              const z1 = -k * bd
              if (top >= 0) {
                const y = (top + 1) * STOREY
                tint(shell, 0.8)
                if (top === b.floors - 1) box(shell, 'floor', [x0, y - 0.35, z1 - bd], [x0 + bw, y, z1], SKIP.ny)
                else {
                  placed(shell, v3(x0 + bw / 2, 0, z1 - bd / 2), 0, () =>
                    slab(shell, 'floor', broken(roll, bw, bd), y - 0.4, y, 'grit'),
                  )
                  if (near) rebar(trim, roll, v3(x0 + bw / 2, y - 0.2, z1 - 0.3), 4)
                }
              }
            }
        },
        near ? 1 : 0.45,
      )

      for (let f = 0; f < b.floors; f++)
        for (let k = 0; k < Math.min(deep, near ? 3 : 1); k++)
          for (let i = 0; i < bays; i++) {
            const x0 = -width / 2 + i * bw
            const z1 = -k * bd
            const y = f * STOREY
            const here = is(i, f, k)
            const open = !is(i, f, k - 1) || !is(i - 1, f, k) || !is(i + 1, f, k) || k === 0
            if (here) {
              const edge = k === 0 || i === 0 || i === bays - 1
              const exposed =
                (k > 0 && !is(i, f, k - 1)) || (i > 0 && !is(i - 1, f, k)) || (i < bays - 1 && !is(i + 1, f, k))
              if (exposed || (edge && near)) {
                const zone = fbm(x0 * 0.08 + b.seed * 1.7, y * 0.1 + 5, 2)
                const burnt = zone + (b.burn - 0.8) * 0.3 > (exposed ? 0.56 : 0.64)
                tint(trim, roll(0.35, 0.7))
                const zb = z1 - bd + 0.2
                if (burnt) {
                  const g = roll(0.5, 1.3)
                  trim.tint = [g, g * roll(0.7, 1), g * 0.8]
                  quad(
                    trim,
                    'ember',
                    v3(x0, y, zb),
                    v3(x0 + bw, y, zb),
                    v3(x0 + bw, y + STOREY, zb),
                    v3(x0, y + STOREY, zb),
                  )
                  if (k === 0 && roll() < 0.4)
                    kit.fires.push({
                      at: world(x0 + bw / 2, y + 0.6, z1 - 0.6),
                      size: roll(2.6, 4.2),
                      power: 0.5,
                      smoke: roll() < 0.4 ? 0.7 : 0,
                      spread: 0.8,
                    })
                } else
                  quad(
                    trim,
                    'plaster',
                    v3(x0, y, zb),
                    v3(x0 + bw, y, zb),
                    v3(x0 + bw, y + STOREY, zb),
                    v3(x0, y + STOREY, zb),
                  )
                tint(trim, 0.5)
                box(
                  trim,
                  'concrete',
                  [x0, y + STOREY - 0.35, z1 - bd],
                  [x0 + bw, y + STOREY - 0.02, z1 - (k === 0 ? THICK : 0)],
                  SKIP.py,
                )
                if (f > 0)
                  box(trim, 'floor', [x0, y - 0.3, z1 - bd], [x0 + bw, y + 0.02, z1 - (k === 0 ? THICK : 0)], SKIP.ny)
                if (exposed || roll() < 0.5) {
                  tint(trim, 0.45)
                  box(trim, 'concrete', [x0 - 0.1, y, z1 - bd], [x0 + 0.1, y + STOREY, z1 - THICK], SKIP.py | SKIP.ny)
                }
              }
            } else if (open || k < 2) {
              const below = f > 0 && is(i, f - 1, k)
              const beside =
                (i > 0 && is(i - 1, f, k)) || (i < bays - 1 && is(i + 1, f, k)) || (k < deep - 1 && is(i, f, k + 1))
              if (below) {
                tint(trim, 0.6)
                if (roll() < 0.6) {
                  const h = roll(0.6, STOREY)
                  box(trim, 'concrete', [x0 - 0.25, y, z1 - 0.7], [x0 + 0.25, y + h, z1 - 0.2], SKIP.ny)
                  if (near)
                    for (let r = 0; r < 3; r++)
                      tube(
                        trim,
                        'rust',
                        [
                          v3(x0 + roll(-0.15, 0.15), y + h, z1 - 0.45),
                          v3(x0 + roll(-0.4, 0.4), y + h + roll(0.5, 1.4), z1 - 0.45 + roll(-0.4, 0.4)),
                        ],
                        0.025,
                        3,
                      )
                }
                if (roll() < b.burn * 0.06)
                  kit.fires.push({
                    at: world(x0 + bw / 2, y, z1 - bd / 2),
                    size: roll(5, 8),
                    power: 0.9,
                    smoke: 1.1,
                    spread: 1.2,
                  })
              } else if (beside && f > 0 && f < 5 && roll() < 0.25) {
                tint(trim, 0.65)
                const droop = roll(0.1, 0.7)
                placed(
                  trim,
                  v3(x0 + bw / 2, y, z1 - bd / 2),
                  roll(-0.3, 0.3),
                  () => slab(trim, 'concrete', shard(roll, bw * 1.1, bd * 1.1, 7, 0.35), -0.3, 0, 'grit'),
                  droop * (k === 0 ? 1 : 0.4),
                  roll(-0.3, 0.3),
                )
                if (near) rebar(trim, roll, v3(x0 + bw / 2, y - 0.8, z1 - 0.5), 5)
              }
              if (f === 0) {
                tint(trim, 0.6)
                const h = roll(0.5, 3)
                box(trim, b.wall, [x0, 0, z1 - 0.5], [x0 + bw * roll(0.4, 1), h, z1], SKIP.ny)
              }
            }
          }

      if (b.ruin < 0.6) {
        tint(trim, 0.7)
        const x = roll(-width / 4, width / 4)
        let f = b.floors - 1
        const i = Math.floor(((x + width / 2) / width) * bays)
        while (f > 0 && !is(i, f, 2)) f--
        if (f === b.floors - 1) {
          block(trim, 'concrete', [x, height + 1.5, -b.depth * 0.6], [5, 3, 4], SKIP.ny)
          tube(
            trim,
            'steel',
            [v3(x + 1, height + 3, -b.depth * 0.6), v3(x + 1, height + 11, -b.depth * 0.6)],
            0.12,
            5,
            0.3,
          )
          trim.tint = [3, 0.05, 0.03]
          block(trim, 'ember', [x + 1, height + 11.2, -b.depth * 0.6], [0.4, 0.4, 0.4])
          trim.tint = [1, 1, 1]
        }
      }
      shell.tint = trim.tint = [1, 1, 1]
    }),
  )
  const a = world(-width / 2, 0, -b.depth)
  const c = world(width / 2, 0, -3)
  kit.solids.push([
    Math.min(a[0], c[0]),
    0,
    Math.min(a[2], c[2]),
    Math.max(a[0], c[0]),
    height * (1 - b.ruin * 0.7),
    Math.max(a[2], c[2]),
  ])
}

function broken(roll: Dice, w: number, d: number): [number, number][] {
  const out: [number, number][] = []
  const n = 3
  const corners: [number, number][] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]
  for (let c = 0; c < 4; c++) {
    const p = corners[c]
    const q = corners[(c + 1) % 4]
    for (let i = 0; i < n; i++) {
      const t = i / n
      const k = i === 0 ? roll(0.8, 1.02) : roll(0.72, 1.08)
      out.push([((p[0] + (q[0] - p[0]) * t) * w * k) / 2, ((p[1] + (q[1] - p[1]) * t) * d * k) / 2])
    }
  }
  return out
}

function rebar(m: Mesher, roll: Dice, at: V3, n: number): void {
  m.tint = [1, 1, 1]
  for (let i = 0; i < n; i++) {
    const x = at.x + roll(-1.6, 1.6)
    const l = roll(0.6, 1.8)
    tube(
      m,
      'rust',
      [
        v3(x, at.y, at.z - 0.6),
        v3(x + roll(-0.2, 0.2), at.y - 0.1, at.z + l * 0.5),
        v3(x + roll(-0.4, 0.4), at.y - roll(0.3, 1.2), at.z + l),
      ],
      0.022,
      3,
    )
  }
}

function facade(
  kit: Kit,
  b: Block,
  face: Face,
  has: (i: number, f: number) => boolean,
  roll: Dice,
  tone: number,
  warm: number,
  near: boolean,
): void {
  const { shell, trim } = kit
  const bw = face.width / face.bays
  const style = b.wall === 'facade' || b.wall === 'concrete' ? 1 : 0
  const pier = style ? 0.45 : 0.9
  const sill = style ? 0.8 : 1.0
  const head = style ? 0.55 : 0.7
  const wall: Surface = b.wall
  const detail = near && face.main
  for (let f = 0; f < b.floors; f++)
    for (let i = 0; i < face.bays; i++) {
      const x0 = -face.width / 2 + i * bw
      const x1 = x0 + bw
      const y0 = f * STOREY
      const y1 = y0 + STOREY
      if (!has(i, f)) {
        if (f > 0 && has(i, f - 1) && roll() < 0.7) {
          tint(shell, tone * 0.75, warm)
          const h = roll(0.4, 2.2)
          const w = bw * roll(0.3, 0.8)
          const left = roll() < 0.5
          const s = left ? 1 : -1
          const o = left ? x0 : x1
          const pts = [
            v3(o, y0, 0),
            v3(o + s * w, y0, 0),
            v3(o + s * w * 0.6, y0 + h * 0.4, 0),
            v3(o + s * w * 0.3, y0 + h * 0.55, 0),
            v3(o, y0 + h, 0),
          ]
          prism(shell, wall, left ? pts : [pts[1], pts[0], ...pts.slice(2).reverse()])
        }
        continue
      }
      const soot = 1 - 0.45 * b.burn * fbm(x0 * 0.15 + b.seed, y0 * 0.08, 2)
      tint(shell, tone * soot * roll(0.93, 1.05), warm)
      const ground = f === 0 && face.main
      const p = ground ? 0.5 : pier
      const lo = ground ? y0 + 0.2 : y0 + sill
      const hi = y1 - head
      const sides = SKIP.nz | (detail ? 0 : SKIP.px | SKIP.nx | SKIP.py | SKIP.ny)
      box(shell, wall, [x0, y0, -THICK], [x0 + p, y1, 0], sides | SKIP.py | SKIP.ny | SKIP.nx)
      box(shell, wall, [x1 - p, y0, -THICK], [x1, y1, 0], sides | SKIP.py | SKIP.ny | SKIP.px)
      box(shell, wall, [x0 + p, y0, -THICK], [x1 - p, lo, 0], sides | SKIP.px | SKIP.nx | SKIP.ny)
      box(shell, wall, [x0 + p, hi, -THICK], [x1 - p, y1, 0], sides | SKIP.px | SKIP.nx | SKIP.py)
      if (detail && !style) box(shell, 'concrete', [x0 + p - 0.15, lo - 0.15, 0], [x1 - p + 0.15, lo, 0.15], SKIP.nz)
      if (detail && f > 0 && (style || f % 3 === 1))
        box(shell, 'concrete', [x0, y0 - 0.15, 0], [x1, y0 + 0.15, style ? 0.35 : 0.2], SKIP.nz | SKIP.px | SKIP.nx)
      if (f === b.floors - 1) box(shell, 'concrete', [x0, y1, -THICK], [x1, y1 + 0.9, 0.1], SKIP.ny | SKIP.px | SKIP.nx)

      const a = x0 + p
      const c = x1 - p
      const z = -THICK + 0.1
      const r = roll()
      if (ground) {
        tint(trim, roll(0.7, 1.3))
        const drop = roll() < 0.6 ? lo : lo + roll(1, 2.5)
        quad(trim, 'shutter', v3(a, drop, z - 0.1), v3(c, drop, z - 0.1), v3(c, hi, z - 0.1), v3(a, hi, z - 0.1))
        if (detail) {
          tint(trim, 1, roll(-0.2, 0.3))
          box(trim, 'steel', [a - 0.2, hi, 0], [c + 0.2, hi + 0.7, 0.25], SKIP.nz)
          if (roll() < 0.4)
            placed(
              trim,
              v3((a + c) / 2, hi, 0.1),
              0,
              () => box(trim, 'sheet', [-(c - a) / 2, 0, 0], [(c - a) / 2, 0.06, 1.6]),
              roll(0.3, 0.8),
            )
        }
        continue
      }
      if (!detail) {
        const lit = roll()
        if (lit < b.burn * 0.5 * Math.max(0, fbm(x0 * 0.1 + b.seed, y0 * 0.12, 2) - 0.45) * 3) {
          const g = roll(0.4, 1.2)
          trim.tint = [g, g, g]
          quad(trim, 'ember', v3(a, lo, z), v3(c, lo, z), v3(c, hi, z), v3(a, hi, z))
        } else if (lit > 0.992) {
          trim.tint = [0.25, 0.9, 2.2]
          quad(trim, 'ember', v3(a, lo, z), v3(c, lo, z), v3(c, hi, z), v3(a, hi, z))
        } else {
          trim.tint = [1, 1, 1]
          quad(trim, lit < 0.5 ? 'dark' : 'pane', v3(a, lo, z), v3(c, lo, z), v3(c, hi, z), v3(a, hi, z))
        }
        continue
      }
      tint(trim, 0.8)
      const mid = (a + c) / 2
      if (r < 0.75)
        box(trim, 'steel', [mid - 0.04, lo, z - 0.04], [mid + 0.04, hi, z + 0.04], SKIP.py | SKIP.ny | SKIP.nz)
      if (r < 0.6) box(trim, 'steel', [a, hi - 0.7, z - 0.04], [c, hi - 0.63, z + 0.04], SKIP.px | SKIP.nx | SKIP.nz)
      trim.tint = [1, 1, 1]
      if (r < 0.3) quad(trim, 'pane', v3(a, lo, z), v3(c, lo, z), v3(c, hi, z), v3(a, hi, z))
      else if (r < 0.7) {
        trim.poly('pane', [
          v3(a, lo, z),
          v3(mid, lo, z),
          v3(a + (mid - a) * roll(0.2, 0.7), lo + (hi - lo) * roll(0.3, 0.9), z),
        ])
        trim.poly('pane', [v3(c, hi, z), v3(mid, hi, z), v3(c, hi - (hi - lo) * roll(0.3, 0.8), z)])
      }
      if (!style && r > 0.86 && f < 6) {
        tint(trim, 0.8)
        box(trim, 'concrete', [a - 0.3, y0 - 0.2, 0], [c + 0.3, y0, 1.3], SKIP.nz)
        beam(trim, 'rust', v3(a - 0.3, y0 + 1, 1.25), v3(c + 0.3, y0 + 1 + roll(-0.3, 0), 1.25), 0.05)
        for (let q = 0; q <= 6; q++) {
          const x = a - 0.3 + ((c - a + 0.6) * q) / 6
          box(trim, 'rust', [x - 0.02, y0, 1.23], [x + 0.02, y0 + 1, 1.27], SKIP.py | SKIP.ny)
        }
      }
    }
}

function prism(m: Mesher, s: Surface, pts: V3[]): void {
  const back = pts.map((p) => v3(p.x, p.y, -THICK))
  m.poly(s, pts)
  m.poly(s, [...back].reverse())
  for (let i = 1; i < pts.length; i++) {
    const j = (i + 1) % pts.length
    quad(m, 'grit', pts[i], back[i], back[j], pts[j])
  }
}
