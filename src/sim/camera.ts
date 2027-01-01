import { add, clamp, distance, lerp, mix, smooth, v3, vec } from './math.ts'
import type { Triple, V3 } from './math.ts'
import { LENGTH, STEPS, perform, rootAt } from './motion.ts'
import type { Motion } from './motion.ts'
import { wobble } from './random.ts'
import { anchor, createMachine } from './rig.ts'
import { WAKE } from './systems.ts'
import type { Shot } from './types.ts'

type Mark = 'world' | 'root' | 'head' | 'core' | 'fist'

interface Key {
  eye: Triple
  at: Triple
  fov: number
}

interface Cut {
  from: number
  eyeOn: Mark
  atOn: Mark
  a: Key
  b: Key
  aperture: number
  exposure?: number
  roll?: number
}

const key = (eye: Triple, at: Triple, fov: number): Key => ({ eye, at, fov })
const step = (i: number): number => STEPS[Math.min(i, STEPS.length - 1)].t
const cut = (
  from: number,
  eyeOn: Mark,
  atOn: Mark,
  a: Key,
  b: Key,
  aperture: number,
  more: Partial<Cut> = {},
): Cut => ({
  from,
  eyeOn,
  atOn,
  a,
  b,
  aperture,
  ...more,
})

export const CUTS: readonly Cut[] = [
  cut(0, 'world', 'world', key([-5, 1.0, 48], [0, 8.5, -4], 32), key([-3.5, 1.7, 39], [0, 8, -2], 32), 0.3),
  cut(3.3, 'core', 'core', key([-2.6, -4.6, 9], [0, 0.4, 0], 40), key([-1.0, -4.0, 7.2], [0, 0.3, 0], 38), 0.9),
  cut(5.6, 'world', 'world', key([8, 1.3, 13.5], [2.5, 6.6, 0], 52), key([10, 2.2, 11], [2.5, 7.4, -0.5], 54), 0.5),
  cut(8.0, 'head', 'head', key([-2.8, -2.6, 7.4], [0, 0.4, 0], 32), key([-1.4, -2.2, 6.0], [0, 0.4, 0], 30), 1.1),
  cut(10.2, 'world', 'world', key([-6.5, 2.6, 21], [0, 9, -1], 46), key([-6, 1.8, 24], [0, 9.5, -1], 46), 0.3),
  cut(
    12.3,
    'fist',
    'fist',
    key([-2.2, -0.3, 7.5], [0.8, 1.8, -0.5], 46),
    key([-2.6, -0.2, 9.5], [1.5, 3.8, -1], 50),
    0.7,
    { exposure: 0.8 },
  ),
  cut(14.8, 'world', 'root', key([6.5, 1.4, 22], [0, 1.5, 1], 52), key([5.5, 1.2, 26], [0, 1.2, 1], 54), 0.3),
  cut(18.0, 'world', 'root', key([-6, 1.4, 29], [0, 1.2, 0], 50), key([-3.5, 2.2, 26], [0, 1.8, 0], 52), 0.3),
  cut(
    step(1) - 1.5,
    'world',
    'world',
    key([7, 2.8, 17], [2.5, 3.4, 5], 50),
    key([7.6, 4, 16], [2.5, 1.6, 6], 52),
    0.5,
    { exposure: 0.9 },
  ),
  cut(step(1) + 1.0, 'root', 'root', key([-8.5, 1, 26], [0, 0.3, 3.5], 54), key([-7.5, -2, 24], [0, 0.3, 4], 55), 0.3),
  cut(step(3) + 0.6, 'root', 'root', key([3, -8.4, 36], [0, 1, 2], 42), key([1.2, -8.6, 27], [0, 1.5, 2], 48), 0.3),
]

export interface Track {
  marks: Record<Exclude<Mark, 'world'>, Float32Array>
}
const RATE = 10
const POINTS: Record<Exclude<Mark, 'world'>, [string, Triple]> = {
  root: ['pelvis', [0, 0, 0]],
  head: ['head', [0, 0.95, 1.6]],
  core: ['chest', [0, 2.9, 3.2]],
  fist: ['handR', [0, -1.2, 0]],
}

export function trackMarks(m: Motion): Track {
  const machine = createMachine()
  const n = Math.ceil(LENGTH * RATE) + 1
  const names = Object.keys(POINTS) as (keyof typeof POINTS)[]
  const marks = Object.fromEntries(names.map((k) => [k, new Float32Array(n * 3)])) as Track['marks']
  for (let i = 0; i < n; i++) {
    perform(m, machine, i / RATE, {})
    for (const k of names) {
      const p = k === 'root' ? rootAt(m, i / RATE) : anchor(machine, ...POINTS[k])
      marks[k].set([p.x, p.y, p.z], i * 3)
    }
  }
  for (const k of names) {
    const src = marks[k].slice()
    const w = k === 'root' ? 8 : 5
    for (let i = 0; i < n; i++)
      for (let c = 0; c < 3; c++) {
        let sum = 0
        let tot = 0
        for (let j = -w; j <= w; j++) {
          const g = Math.exp(-(j * j) / (w * w * 0.5))
          sum += src[clamp(i + j, 0, n - 1) * 3 + c] * g
          tot += g
        }
        marks[k][i * 3 + c] = sum / tot
      }
  }
  return { marks }
}

function mark(tr: Track, k: Mark, t: number): V3 {
  if (k === 'world') return v3()
  const a = tr.marks[k]
  const f = clamp(t * RATE, 0, a.length / 3 - 1.001)
  const i = Math.floor(f)
  const u = f - i
  return v3(lerp(a[i * 3], a[i * 3 + 3], u), lerp(a[i * 3 + 1], a[i * 3 + 4], u), lerp(a[i * 3 + 2], a[i * 3 + 5], u))
}

export function quake(t: number, eye: V3): number {
  let q = 0
  for (const s of STEPS) {
    const a = t - s.t
    if (a < 0 || a > 2.5) continue
    const near = clamp(22 / (distance(eye, s.at) + 8), 0.35, 1.4)
    q += s.power * near * Math.exp(-a * 3.2) * smooth(a / 0.04)
  }
  const b = t - WAKE.blast
  if (b > 0 && b < 2.5) q += 0.35 * Math.exp(-b * 1.8)
  const c = t - WAKE.core
  if (c > 0 && c < 1.5) q += 0.15 * Math.exp(-c * 3)
  return q
}

export function cutAt(t: number): number {
  let i = 0
  while (i < CUTS.length - 1 && t >= CUTS[i + 1].from) i++
  return i
}

export function shoot(tr: Track, t: number): Shot {
  const index = cutAt(t)
  const c = CUTS[index]
  const end = index < CUTS.length - 1 ? CUTS[index + 1].from : LENGTH
  const u = clamp((t - c.from) / (end - c.from))
  const e = lerp(u, smooth(u), 0.5)
  const held = c.eyeOn === 'fist' ? c.from : t
  const eye = add(mark(tr, c.eyeOn, held), mix(vec(c.a.eye), vec(c.b.eye), e))
  const target = add(mark(tr, c.atOn, c.atOn === 'fist' ? c.from : t), mix(vec(c.a.at), vec(c.b.at), e))
  eye.y = Math.max(eye.y, 0.45)
  const focus = distance(eye, target)
  const q = quake(t, eye)
  const fov = lerp(c.a.fov, c.b.fov, e)
  const sway = focus * 0.004
  const kick = focus * 0.022 * q
  target.x += wobble(t * 0.6, 1) * sway + wobble(t * 17, 11) * kick
  target.y += wobble(t * 0.5, 2) * sway + wobble(t * 19, 12) * kick * 1.3 - kick * 0.5 * Math.sin(t * 40)
  target.z += wobble(t * 15, 13) * kick * 0.5
  eye.y += wobble(t * 13, 14) * 0.08 * q
  return {
    eye,
    target,
    fov,
    roll: (c.roll ?? 0) + wobble(t * 0.4, 3) * 0.006 + wobble(t * 12, 15) * 0.025 * q,
    focus,
    aperture: c.aperture,
    exposure: c.exposure ?? 1,
    index,
  }
}
