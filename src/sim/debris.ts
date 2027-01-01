import { GRAVITY, STEP, axisAngle, multiply, normalize, unit, v3 } from './math.ts'
import type { Quat, V3 } from './math.ts'
import { STEPS } from './motion.ts'
import type { Step } from './motion.ts'
import { dice } from './random.ts'

export interface Chunk {
  born: number
  size: V3
  path: Float32Array
  turn: Float32Array
  frames: number
  hot: number
}

const PER_STEP = 46
const LIFE = 4
const RATE = 30

function fly(step: Step, seed: number): Chunk {
  const r = dice(seed)
  const a = r(0, Math.PI * 2)
  const c = Math.cos(step.yaw)
  const s = Math.sin(step.yaw)
  const ex = Math.cos(a)
  const ez = Math.sin(a)
  const lx = ex * 1.7
  const lz = ez * 2.7
  const ox = lx * c + lz * s
  const oz = -lx * s + lz * c
  const big = r() ** 2.5
  const k = (0.06 + big * 0.3) * (0.6 + 0.4 * step.power)
  const size = v3(k * r(0.8, 1.6), k * r(0.35, 0.7), k * r(0.7, 1.3))
  const out = r(2.5, 8) * step.power * (1.2 - big * 0.5)
  const l = Math.hypot(ox, oz)
  let p = v3(step.at.x + ox, size.y * 0.5, step.at.z + oz)
  let v = v3((ox / l) * out + r(-1, 1), r(3, 10) * step.power * (1.15 - big * 0.5), (oz / l) * out + r(-1, 1))
  let q: Quat = normalize({ x: r(-1, 1), y: r(-1, 1), z: r(-1, 1), w: r(-1, 1) })
  const axis = unit(v3(r(-1, 1), r(-1, 1), r(-1, 1)))
  let spin = r(4, 14)
  const frames = LIFE * RATE
  const path = new Float32Array(frames * 3)
  const turn = new Float32Array(frames * 4)
  const rest = size.y * 0.4
  const sub = Math.round(1 / RATE / STEP)
  let still = false
  for (let f = 0; f < frames; f++) {
    path.set([p.x, p.y, p.z], f * 3)
    turn.set([q.x, q.y, q.z, q.w], f * 4)
    for (let i = 0; i < sub && !still; i++) {
      v = v3(v.x, v.y - GRAVITY * STEP, v.z)
      p = v3(p.x + v.x * STEP, p.y + v.y * STEP, p.z + v.z * STEP)
      q = multiply(axisAngle(axis, spin * STEP), q)
      if (p.y < rest && v.y < 0) {
        p = v3(p.x, rest, p.z)
        v = v3(v.x * 0.55, -v.y * 0.32, v.z * 0.55)
        spin *= 0.5
        if (v.y < 0.8) still = true
      }
    }
  }
  return { born: step.t + r(0, 0.06), size, path, turn, frames, hot: r() < 0.25 ? r(0.4, 1) : 0 }
}

export function createDebris(): Chunk[] {
  return STEPS.flatMap((s, i) => Array.from({ length: PER_STEP }, (_, j) => fly(s, 1000 + i * 97 + j)))
}

export function chunkFrame(c: Chunk, t: number): number {
  const f = (t - c.born) * RATE
  return f < 0 ? -1 : Math.min(f, c.frames - 1)
}

export interface Plate {
  step: number
  outline: [number, number][]
  centre: [number, number]
  lift: number
  tilt: [number, number]
  delay: number
}

export function createPlates(): Plate[] {
  const out: Plate[] = []
  STEPS.forEach((s, i) => {
    const r = dice(500 + i)
    const n = 13
    const rings = [0.95, 1.35, 1.75]
    const reach = 0.8 + 0.25 * s.power
    const ang = Array.from({ length: n }, (_, k) => ((k + r(-0.3, 0.3)) / n) * Math.PI * 2)
    const pts = rings.map((ring, j) =>
      ang.map((a): [number, number] => {
        const w = (1 + (ring - 1) * reach) * r(0.88, 1.12)
        const b = a + (j ? r(-0.12, 0.12) : 0)
        return [Math.cos(b) * 1.6 * w, Math.sin(b) * 2.6 * w]
      }),
    )
    const c = Math.cos(s.yaw)
    const sn = Math.sin(s.yaw)
    const world = ([x, z]: [number, number]): [number, number] => [s.at.x + x * c + z * sn, s.at.z - x * sn + z * c]
    for (let j = 0; j < rings.length - 1; j++)
      for (let k = 0; k < n; k++) {
        if (r() < (j ? 0.75 : 0.3)) continue
        const k2 = (k + 1) % n
        const quad = [pts[j][k], pts[j][k2], pts[j + 1][k2], pts[j + 1][k]].map(world)
        const cx = quad.reduce((m, p) => m + p[0], 0) / 4
        const cz = quad.reduce((m, p) => m + p[1], 0) / 4
        const dx = cx - s.at.x
        const dz = cz - s.at.z
        const dist = Math.hypot(dx, dz)
        const amount = (j === 0 ? r(0.08, 0.22) : r(0.03, 0.08)) * s.power
        const edge: [number, number][] = []
        quad.forEach(([x, z], e) => {
          const [x2, z2] = quad[(e + 1) % 4]
          for (let q = 0; q < 3; q++) {
            const f = q / 3
            const bulge = q ? r(0.78, 1.05) : r(0.8, 0.95)
            edge.push([(x + (x2 - x) * f - cx) * bulge, (z + (z2 - z) * f - cz) * bulge])
          }
        })
        out.push({
          step: i,
          outline: edge,
          centre: [cx, cz],
          lift: (j === 0 ? r(0.02, 0.07) : r(0, 0.02)) * s.power,
          tilt: [(-dz / dist) * amount, (dx / dist) * amount],
          delay: j * 0.03 + r(0, 0.04),
        })
      }
  })
  return out
}
