export type Dice = (low?: number, high?: number) => number

export function dice(seed: number): Dice {
  let s = seed >>> 0
  return (low = 0, high = 1) => {
    s = (s + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(s ^ (s >>> 15), 1 | s)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)
    return low + ((high - low) * ((mixed ^ (mixed >>> 14)) >>> 0)) / 4294967296
  }
}

export function hash(x: number, y = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function noise(x: number, y: number): number {
  const i = Math.floor(x)
  const j = Math.floor(y)
  const u = x - i
  const v = y - j
  const a = u * u * (3 - 2 * u)
  const b = v * v * (3 - 2 * v)
  const top = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * a
  const low = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * a
  return top + (low - top) * b
}

export function fbm(x: number, y: number, octaves = 4): number {
  let sum = 0
  let amp = 0.5
  let f = 1
  let total = 0
  for (let i = 0; i < octaves; i++) {
    sum += noise(x * f + i * 17.3, y * f - i * 9.1) * amp
    total += amp
    amp *= 0.5
    f *= 2.03
  }
  return sum / total
}

export const wobble = (t: number, seed: number): number =>
  (noise(t, seed * 7.31) - 0.5) * 1.4 + (noise(t * 2.17, seed * 3.7 + 40) - 0.5) * 0.6
