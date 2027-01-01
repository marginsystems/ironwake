import { readFileSync } from 'node:fs'
import { readMotion } from '../src/sim/motion.ts'
import type { Motion } from '../src/sim/motion.ts'

export const file = (path: string): Buffer => readFileSync(new URL(`../${path}`, import.meta.url))

export function motion(): Motion {
  const b = file('public/mech/motion.bin')
  return readMotion(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer)
}
