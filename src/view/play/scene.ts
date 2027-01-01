import { createArena } from '../../sim/arena.ts'
import { EPOCH, SCARS, createGame, stepGame } from '../../sim/game.ts'
import type { Controls, Game } from '../../sim/game.ts'
import { fireLight } from '../../sim/lamps.ts'
import { STEP, lerp, mix, ramp, slerp, v3 } from '../../sim/math.ts'
import type { Pose, V3 } from '../../sim/math.ts'
import { createMachine } from '../../sim/rig.ts'
import type { Machine } from '../../sim/rig.ts'
import type { Shot } from '../../sim/types.ts'
import { createWorld } from '../../sim/world.ts'
import type { World } from '../../sim/world.ts'
import { outskirts, withoutSkyline } from '../../world/outskirts.ts'
import { shellMesh } from '../city.ts'
import { loadScene } from '../stage.ts'
import type { Live, Stage } from '../stage.ts'
import { createScars } from '../street.ts'
import { loadCast } from './cast.ts'
import type { Cast } from './cast.ts'
import { createEffects } from './effects.ts'
import { facadeMesh } from './facades.ts'
import type { Effects } from './effects.ts'

interface PlayScene {
  game: Game
  stage: Stage
  step(c: Controls): void
  draw(alpha: number, view?: Shot): void
}

const copy = (a: Pose[]): Pose[] => a.slice()
const blend = (a: Pose, b: Pose, k: number): Pose => ({ p: mix(a.p, b.p, k), q: slerp(a.q, b.q, k) })

export async function loadPlay(
  canvas: HTMLCanvasElement,
  base: string,
  progress: (k: number) => void,
): Promise<PlayScene> {
  const extra = outskirts(createArena().lots)
  const scars = createScars(SCARS)
  let cast: Cast | null = null
  let effects: Effects | null = null
  let game: Game | null = null
  let shown = 0
  let kit: Pose[] = []
  const need = <T>(v: T | null): T => {
    if (v === null) throw Error('The play scene is not ready')
    return v
  }
  const live: Live = {
    fires: extra.fires,
    trim: withoutSkyline,
    scars,
    spare: 1400,
    async attach(b) {
      for (const p of extra.parts) b.scene.add(shellMesh(p, false, b.light, b.maps))
      b.scene.add(facadeMesh(extra.facades, b.light, b.maps))
      cast = await loadCast(b.loader, b.light, b.maps, b.sharp)
      effects = createEffects(b.shared, b.smoke)
      b.scene.add(cast.root)
      b.fx.add(effects.root)
    },
    focus(): V3 {
      if (!game) return v3(0, 6, 20)
      const p = game.machine.poses[0].p
      const s = game.shot
      return v3(lerp(p.x, s.target.x, 0.3), Math.max(6, p.y - 4), lerp(p.z, s.target.z, 0.3))
    },
    beams: () => (game ? 1 - ramp(0, 0.4, game.flight.morph) : 1),
    fade: () => (game ? 1 - ramp(0, 0.6, game.t) : 0),
    before() {
      if (!game) return
      need(cast).draw(game, shown, kit)
      need(effects).draw(game, shown)
    },
  }
  const loaded = await loadScene(canvas, base, progress, live)
  const g = createGame(loaded.world.fires)
  for (const f of extra.fires) if (f.power > 0) g.fires.push({ ...fireLight(f), fixed: false })
  game = g
  const world: World = createWorld(loaded.motion, [])
  world.debris = []
  world.plates = []
  const body: Machine = createMachine()
  world.machine = body
  world.glow = g.glow
  let was = { poses: copy(g.machine.poses), parts: copy(g.machine.parts), kit: copy(g.outfit.poses), shot: g.shot }
  const show = (k: number): void => {
    shown = Math.max(0, g.t - STEP * (1 - k))
    body.poses = g.machine.poses.map((p, i) => blend(was.poses[i], p, k))
    body.parts = g.machine.parts.map((p, i) => blend(was.parts[i], p, k))
    kit = g.outfit.poses.map((p, i) => blend(was.kit[i], p, k))
    const a = was.shot
    const b = g.shot
    world.shot = {
      ...b,
      eye: mix(a.eye, b.eye, k),
      target: mix(a.target, b.target, k),
      fov: lerp(a.fov, b.fov, k),
      roll: lerp(a.roll, b.roll, k),
    }
    world.t = shown + EPOCH
    world.lamps = g.lamps
    world.quake = g.quake
    scars.at.forEach((s, i) => {
      const c = g.scars[i]
      if (!c) {
        s.set(0, 0, 1e9, 0)
        return
      }
      s.set(c.x, c.z, c.t + EPOCH, c.power)
      scars.way[i].set(Math.cos(c.yaw), Math.sin(c.yaw), c.size, (c.t * 7.31) % 50)
    })
  }
  show(1)
  const stage = loaded.stage(world)
  return {
    game: g,
    stage,
    step(c) {
      was = { poses: copy(g.machine.poses), parts: copy(g.machine.parts), kit: copy(g.outfit.poses), shot: g.shot }
      stepGame(g, c)
      need(effects).take(g)
    },
    draw(alpha, view) {
      show(alpha)
      stage.draw(world, view)
    },
  }
}
