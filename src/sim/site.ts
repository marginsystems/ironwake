import type { Triple } from './math.ts'
import type { Fire, Prop, PropKind, Signal } from './types.ts'

export const ROAD = 13
export const FRONT = 18
export const KERB = 0.18
export const CROSS: [number, number] = [-52, -28]
export const SPAN: [number, number] = [-150, 150]

export type Wall = 'concrete' | 'facade' | 'brick' | 'plaster'

export interface Block {
  side: number
  z0: number
  z1: number
  depth: number
  floors: number
  wall: Wall
  ruin: number
  burn: number
  seed: number
  back?: number
}

const block = (
  side: number,
  z0: number,
  z1: number,
  floors: number,
  wall: Wall,
  ruin: number,
  burn: number,
  seed: number,
  back = 0,
): Block => ({ side, z0, z1, depth: 16, floors, wall, ruin, burn, seed, back })

export const STOREY = 3.8

export const BLOCKS: readonly Block[] = [
  block(1, -26, -4, 6, 'concrete', 0.85, 0.8, 11),
  block(1, -2, 20, 8, 'brick', 0.55, 1, 12),
  block(1, 22, 44, 11, 'facade', 0.35, 0.7, 13),
  block(1, 46, 70, 7, 'plaster', 0.5, 0.5, 14),
  block(1, 72, 100, 12, 'concrete', 0.3, 0.6, 15),
  block(1, 102, 130, 9, 'brick', 0.4, 0.4, 16),
  block(-1, -26, -6, 5, 'brick', 0.9, 1, 21),
  block(-1, -4, 18, 7, 'plaster', 0.6, 0.9, 22),
  block(-1, 20, 40, 10, 'concrete', 0.45, 1, 23),
  block(-1, 42, 66, 13, 'facade', 0.3, 0.6, 24),
  block(-1, 68, 94, 8, 'brick', 0.5, 0.7, 25),
  block(-1, 96, 128, 11, 'concrete', 0.3, 0.5, 26),
  block(1, -80, -54, 9, 'facade', 0.6, 1, 31),
  block(1, -110, -82, 14, 'concrete', 0.4, 0.8, 32),
  block(1, -140, -112, 10, 'brick', 0.5, 0.8, 33),
  block(-1, -80, -54, 7, 'concrete', 0.7, 1, 41),
  block(-1, -110, -82, 12, 'plaster', 0.5, 0.9, 42),
  block(-1, -140, -112, 15, 'facade', 0.4, 0.8, 43),
]

export interface Heap {
  at: [number, number]
  r: [number, number]
  h: number
  seed: number
}

export const HEAPS: readonly Heap[] = [
  { at: [0, -19], r: [13, 6.5], h: 4.2, seed: 1 },
  { at: [-13, -14], r: [6, 8], h: 3.6, seed: 2 },
  { at: [13.5, -12], r: [6, 8], h: 3.8, seed: 3 },
  { at: [15, 12], r: [4.5, 6], h: 2.4, seed: 4 },
  { at: [-15, 8], r: [4.5, 6], h: 2.6, seed: 5 },
  { at: [-15.5, 30], r: [4, 5], h: 2, seed: 6 },
  { at: [15.5, 56], r: [4.5, 6], h: 2.4, seed: 7 },
  { at: [-15, 78], r: [4.5, 6], h: 2.2, seed: 8 },
  { at: [-9, -40], r: [8, 6], h: 3, seed: 9 },
  { at: [12, -62], r: [7, 7], h: 3.5, seed: 10 },
]

const fire = (x: number, y: number, z: number, size: number, power = 1, smoke = 1, spread = 1): Fire => ({
  at: [x, y, z],
  size,
  power,
  smoke,
  spread,
})

export const FIRES: readonly Fire[] = [
  fire(-6, 2.6, -17, 7, 1.6, 1.4, 1.6),
  fire(7, 2.2, -16.5, 6, 1.4, 1.2, 1.4),
  fire(0.5, 3.4, -21, 8, 1.5, 1.6, 1.8),
  fire(-12.5, 2.4, -9, 4.5, 1, 0.8),
  fire(13, 2.6, -8, 4.5, 1, 0.8),
  fire(-11, 0.6, 4, 3.6, 1.1, 1),
  fire(10.6, 0.6, 17, 3.8, 1.1, 1),
  fire(-1.5, 0, 13.5, 2.4, 0.3, 0.3, 2.6),
  fire(2, 0, 20, 2.2, 0.3, 0.3, 2.6),
  fire(-10.5, 0.6, 27, 3.6, 1, 1),
  fire(1, 0, 25.5, 2.2, 0.3, 0.3, 2.4),
  fire(11, 0.6, 36, 3.4, 0.9, 0.8),
  fire(-11, 0.6, 44, 3.2, 0.8, 0.8),
  fire(14, 1.8, 12, 4, 0.8, 0.6),
  fire(-14.5, 2, 6, 4, 0.8, 0.6),
  fire(-9, 2.5, -40, 9, 1.6, 1.6, 1.6),
  fire(12, 3, -62, 10, 1.6, 1.6, 1.6),
  fire(-4, 0, -85, 12, 1.4, 1.5, 2),
  fire(6, 0, 95, 8, 1, 1.2, 1.6),
]

const car = (kind: PropKind, x: number, z: number, yaw: number, more: Partial<Prop> = {}): Prop => ({
  kind,
  at: [x, 0, z],
  yaw,
  ...more,
})
const kerb = (kind: PropKind, x: number, z: number, yaw: number, more: Partial<Prop> = {}): Prop => ({
  kind,
  at: [x, KERB, z],
  yaw,
  ...more,
})

const WRECKS: Prop[] = [
  car('sedan', -11, 4, 0.5, { burnt: 1 }),
  car('sedan', 10.6, 17, -0.4, { burnt: 1 }),
  car('sedan', -10.5, 27, 2.6, { burnt: 1 }),
  car('sedan', 11, 36, 0.2, { burnt: 1 }),
  car('sedan', -11, 44, 1.2, { burnt: 1 }),
  car('police', 9.8, 6, -0.7),
  car('police', -9.6, 19, 0.9),
  car('police', 9.4, 27.5, 2.3),
  car('police', -8.8, 37, -0.5),
  car('sedan', -11.8, -3, 0.15, { tint: [0.5, 0.12, 0.08], burnt: 0.3 }),
  car('sedan', 11.6, -1, 3.0, { tint: [0.2, 0.3, 0.4], burnt: 0.5 }),
  { kind: 'sedan', at: [11.4, 1.35, 46], yaw: 0.8, roll: Math.PI, burnt: 0.7 },
  { kind: 'sedan', at: [-8.5, 0.95, -9.5], yaw: 1.3, roll: 1.45, burnt: 0.8 },
  car('sedan', 11.5, 62, 0.1, { tint: [0.6, 0.6, 0.55], burnt: 0.4 }),
  car('sedan', -11.5, 58, 3.3, { tint: [0.15, 0.25, 0.15], burnt: 0.5 }),
  car('sedan', 8, -34, 1.4, { burnt: 0.9 }),
  car('sedan', -11, 70, 0.3, { burnt: 0.9 }),
  car('sedan', 11, 80, 2.9, { tint: [0.4, 0.35, 0.2], burnt: 0.6 }),
]

const STREET: Prop[] = [
  car('barrier', 7.6, 31.5, 1.2),
  car('barrier', 8.6, 33.4, 1.5),
  car('barrier', -10, 33.5, -1.3),
  car('block', -12, 13, 1.4),
  car('block', 11.8, 26.5, 1.7),
  car('block', -12, 50, 0.2),
  car('block', 12.2, 52, 1.5),
  car('barrier', 12.3, 23, 0.3),
  { kind: 'barrier', at: [-11.5, 0.3, 10], yaw: 0.6, pitch: 1.5 },
  car('drum', 12.4, 9.5, 0),
  car('drum', 12.5, 10.3, 1),
  { kind: 'drum', at: [-10.5, 0.28, 23], yaw: 0.7, pitch: Math.PI / 2 },
  car('drum', -12.2, 31, 0),
  car('drum', -11.6, 31.6, 2),
  { kind: 'tyre', at: [7.9, 0.08, 19.5], yaw: 0, pitch: Math.PI / 2 },
  { kind: 'tyre', at: [-8, 0.08, 30.5], yaw: 1, pitch: Math.PI / 2 },
  { kind: 'tyre', at: [12, 0.08, 41], yaw: 2, pitch: Math.PI / 2 },
  kerb('hydrant', 13.8, 24, -1.57),
  kerb('hydrant', -13.8, 38, 1.57),
  kerb('cabinet', 16.8, 26, -1.57),
  kerb('cabinet', -16.8, 22, 1.57),
  kerb('cabinet', 16.8, 47, -1.57),
  ...[24, 31, 39, 48].map((z, i): Prop => ({ kind: 'cooler', at: [FRONT - 0.3, 5 + i * 3.8, z], yaw: -Math.PI / 2 })),
  ...[43, 50, 58, 63].map((z, i): Prop => ({
    kind: 'cooler',
    at: [-FRONT + 0.3, 8.8 - (i % 2) * 3.8, z],
    yaw: Math.PI / 2,
  })),
]

export const PROPS: readonly Prop[] = [...WRECKS, ...STREET]

interface Post {
  at: [number, number]
  lean: number
  lit: boolean
}

export const POSTS: readonly Post[] = [
  { at: [13.6, 22], lean: 0, lit: true },
  { at: [13.6, 42], lean: 0.12, lit: false },
  { at: [13.6, 64], lean: 0, lit: true },
  { at: [-13.6, 34], lean: 0.12, lit: true },
  { at: [-13.6, 48], lean: 0, lit: false },
  { at: [-13.6, 62], lean: 0.05, lit: true },
  { at: [13.6, 86], lean: 0, lit: true },
  { at: [-13.6, 84], lean: 0, lit: false },
]
export const POST_HEIGHT = 8
export const POST_ARM = 2.4

function postHead(p: Post): Triple {
  const s = Math.sign(p.at[0])
  const x = -s * POST_ARM
  const c = Math.cos(p.lean * s)
  const n = Math.sin(p.lean * s)
  return [p.at[0] + x * c - POST_HEIGHT * n, KERB + x * n + POST_HEIGHT * c, p.at[1]]
}

const RED: Triple = [1, 0.04, 0.02]
const BLUE: Triple = [0.05, 0.2, 1]
const AMBER: Triple = [1, 0.5, 0.12]

export const SIGNALS: readonly Signal[] = [
  ...WRECKS.filter((p) => p.kind === 'police').flatMap((p, i): Signal[] => {
    const c = Math.cos(p.yaw)
    const s = Math.sin(p.yaw)
    const on = (x: number): Triple => [p.at[0] + x * c - 0.26 * s, 1.44, p.at[2] - x * s - 0.26 * c]
    return [
      { kind: 'police', at: on(0.29), color: RED, power: 1, seed: i * 2 },
      { kind: 'police', at: on(-0.29), color: BLUE, power: 1, seed: i * 2 + 1 },
    ]
  }),
  ...POSTS.filter((p) => p.lit).map((p, i): Signal => ({
    kind: 'lamp',
    at: postHead(p),
    color: AMBER,
    power: 1,
    seed: 20 + i,
  })),
  { kind: 'alarm', at: [FRONT - 0.4, 4.6, 30], color: RED, power: 0.8, seed: 40 },
  { kind: 'alarm', at: [-FRONT + 0.4, 4.6, 46], color: RED, power: 0.8, seed: 41 },
  { kind: 'alarm', at: [FRONT - 0.4, 12, 50], color: RED, power: 0.8, seed: 42 },
  { kind: 'sign', at: [-FRONT + 0.6, 6.5, 54], color: [0.1, 0.8, 1], power: 0.8, seed: 50 },
  { kind: 'sign', at: [FRONT - 0.6, 6.5, 76], color: [1, 0.15, 0.5], power: 0.8, seed: 51 },
  { kind: 'sign', at: [FRONT - 0.6, 9, -60], color: [0.2, 1, 0.7], power: 0.8, seed: 52 },
]

export const ARCS: readonly Triple[] = [
  [FRONT - 0.5, 9, 26],
  [-12.5, 6.5, 34],
  [-FRONT + 0.5, 11, 24],
  [FRONT - 0.5, 7, 6],
  [-6, 3.5, -14],
]

export const BLASTS: readonly { t: number; at: Triple; size: number }[] = [
  { t: 1.2, at: [-30, 22, -70], size: 26 },
  { t: 6.4, at: [26, 18, -60], size: 20 },
  { t: 16.2, at: [-24, 26, -95], size: 30 },
  { t: 24.6, at: [24, 20, -40], size: 24 },
]
