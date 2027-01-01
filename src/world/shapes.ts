import { add, cross, scale, sub, unit, v3 } from '../sim/math.ts'
import type { Triple, V3 } from '../sim/math.ts'
import type { Dice } from '../sim/random.ts'
import type { Mesher, Surface } from './mesh.ts'

export function quad(m: Mesher, s: Surface, a: V3, b: V3, c: V3, d: V3): void {
  m.poly(s, [a, b, c, d])
}

export const SKIP = { px: 1, nx: 2, py: 4, ny: 8, pz: 16, nz: 32 }

export function box(m: Mesher, s: Surface, lo: Triple, hi: Triple, skip = 0): void {
  const [x0, y0, z0] = lo
  const [x1, y1, z1] = hi
  if (!(skip & 1)) quad(m, s, v3(x1, y0, z1), v3(x1, y0, z0), v3(x1, y1, z0), v3(x1, y1, z1))
  if (!(skip & 2)) quad(m, s, v3(x0, y0, z0), v3(x0, y0, z1), v3(x0, y1, z1), v3(x0, y1, z0))
  if (!(skip & 4)) quad(m, s, v3(x0, y1, z1), v3(x1, y1, z1), v3(x1, y1, z0), v3(x0, y1, z0))
  if (!(skip & 8)) quad(m, s, v3(x0, y0, z0), v3(x1, y0, z0), v3(x1, y0, z1), v3(x0, y0, z1))
  if (!(skip & 16)) quad(m, s, v3(x0, y0, z1), v3(x1, y0, z1), v3(x1, y1, z1), v3(x0, y1, z1))
  if (!(skip & 32)) quad(m, s, v3(x1, y0, z0), v3(x0, y0, z0), v3(x0, y1, z0), v3(x1, y1, z0))
}

export function block(m: Mesher, s: Surface, c: Triple, size: Triple, skip = 0): void {
  box(
    m,
    s,
    [c[0] - size[0] / 2, c[1] - size[1] / 2, c[2] - size[2] / 2],
    [c[0] + size[0] / 2, c[1] + size[1] / 2, c[2] + size[2] / 2],
    skip,
  )
}

function around(d: V3): [V3, V3] {
  const u = unit(cross(d, Math.abs(d.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0)))
  return [u, cross(d, u)]
}

export function beam(m: Mesher, s: Surface, a: V3, b: V3, w: number, h = w): void {
  const d = unit(sub(b, a))
  const [u, v] = around(d)
  const ring = (o: V3): V3[] =>
    [
      [1, 1],
      [-1, 1],
      [-1, -1],
      [1, -1],
    ].map(([i, j]) => add(o, add(scale(u, (i * w) / 2), scale(v, (j * h) / 2))))
  const p = ring(a)
  const q = ring(b)
  for (let i = 0; i < 4; i++) quad(m, s, p[i], p[(i + 1) % 4], q[(i + 1) % 4], q[i])
  quad(m, s, q[0], q[1], q[2], q[3])
  quad(m, s, p[3], p[2], p[1], p[0])
}

export function tube(m: Mesher, s: Surface, path: V3[], r: number, sides = 6, taper = 1): void {
  const rings: V3[][] = []
  const norms: V3[][] = []
  path.forEach((p, i) => {
    const d = unit(sub(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]))
    const [u, v] = around(d)
    const k = r * (1 + ((taper - 1) * i) / (path.length - 1))
    const n = Array.from({ length: sides }, (_, j) => {
      const a = (j / sides) * Math.PI * 2
      return add(scale(u, Math.cos(a)), scale(v, Math.sin(a)))
    })
    norms.push(n)
    rings.push(n.map((q) => add(p, scale(q, k))))
  })
  for (let i = 0; i < path.length - 1; i++)
    for (let j = 0; j < sides; j++) {
      const k = (j + 1) % sides
      m.poly(
        s,
        [rings[i][j], rings[i][k], rings[i + 1][k], rings[i + 1][j]],
        [norms[i][j], norms[i][k], norms[i + 1][k], norms[i + 1][j]],
      )
    }
}

export function slab(m: Mesher, s: Surface, outline: [number, number][], y0: number, y1: number, edge = s): void {
  let area = 0
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length]
    area += p[0] * q[1] - q[0] * p[1]
  })
  const o = area > 0 ? [...outline].reverse() : outline
  const top = o.map(([x, z]) => v3(x, y1, z))
  const low = o.map(([x, z]) => v3(x, y0, z))
  m.poly(s, top)
  m.poly(s, [...low].reverse())
  for (let i = 0; i < o.length; i++) {
    const j = (i + 1) % o.length
    quad(m, edge, low[i], low[j], top[j], top[i])
  }
}

export function shard(roll: Dice, w: number, d: number, n = 7, rough = 0.3): [number, number][] {
  return Array.from({ length: n }, (_, i) => {
    const a = ((i + roll(-0.25, 0.25)) / n) * Math.PI * 2
    const k = 1 - roll(0, rough)
    return [(Math.cos(a) * w * k) / 2, (Math.sin(a) * d * k) / 2]
  })
}

export function chunk(m: Mesher, s: Surface, roll: Dice, c: V3, size: Triple, yaw: number): void {
  const cy = Math.cos(yaw)
  const sy = Math.sin(yaw)
  const tilt = roll(-0.4, 0.4)
  const pts: V3[] = []
  for (let i = 0; i < 8; i++) {
    const x = (i & 1 ? 1 : -1) * size[0] * roll(0.3, 0.55)
    const y = (i & 2 ? 1 : -0.6) * size[1] * roll(0.35, 0.55)
    const z = (i & 4 ? 1 : -1) * size[2] * roll(0.3, 0.55)
    const yy = y + x * tilt
    pts.push(v3(c.x + x * cy + z * sy, c.y + yy, c.z - x * sy + z * cy))
  }
  const faces = [
    [1, 3, 7, 5],
    [0, 4, 6, 2],
    [2, 6, 7, 3],
    [4, 5, 7, 6],
    [0, 2, 3, 1],
  ]
  for (const f of faces) {
    const [a, b, cc, d] = f.map((i) => pts[i])
    m.poly(s, [a, b, cc])
    m.poly(s, [a, cc, d])
  }
}

export function tint(m: Mesher, k: number, warm = 0): void {
  m.tint = [k * (1 + warm), k, k * (1 - warm)]
}
