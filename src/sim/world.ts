import { quake, shoot, trackMarks } from './camera.ts'
import type { Track } from './camera.ts'
import { createDebris, createPlates } from './debris.ts'
import type { Chunk, Plate } from './debris.ts'
import { fireLight, gather } from './lamps.ts'
import { STEP, clamp } from './math.ts'
import { LENGTH, perform } from './motion.ts'
import type { Motion } from './motion.ts'
import { createMachine } from './rig.ts'
import type { Machine } from './rig.ts'
import { GLOWS, channels, glows } from './systems.ts'
import type { Fire, Lamp, Shot } from './types.ts'

export interface World {
  motion: Motion
  track: Track
  machine: Machine
  glow: Float32Array
  debris: Chunk[]
  plates: Plate[]
  fires: Lamp[]
  tick: number
  t: number
  shot: Shot
  lamps: Lamp[]
  quake: number
}

export const TICKS = Math.round(LENGTH / STEP)

export function createWorld(motion: Motion, fires: readonly Fire[]): World {
  const track = trackMarks(motion)
  const w: World = {
    motion,
    track,
    machine: createMachine(),
    glow: new Float32Array(GLOWS.length),
    debris: createDebris(),
    plates: createPlates(),
    fires: fires.filter((f) => f.power > 0).map(fireLight),
    tick: 0,
    t: 0,
    shot: shoot(track, 0),
    lamps: [],
    quake: 0,
  }
  pose(w, 0)
  return w
}

export function step(w: World): void {
  w.tick = w.tick >= TICKS ? 0 : w.tick + 1
}

export function seek(w: World, t: number): void {
  w.tick = Math.round(clamp(t, 0, LENGTH) / STEP)
  pose(w, t)
}

export function pose(w: World, t: number): void {
  w.t = clamp(t, 0, LENGTH)
  perform(w.motion, w.machine, w.t, channels(w.t))
  glows(w.t, w.glow)
  w.shot = shoot(w.track, w.t)
  w.lamps = gather(w.t, w.fires, w.machine, w.glow)
  w.quake = quake(w.t, w.shot.eye)
}
