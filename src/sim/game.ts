import { SPAWN, cast, createArena } from './arena.ts'
import type { Arena } from './arena.ts'
import { createChase, follow, ray } from './chase.ts'
import type { Chase, Subject } from './chase.ts'
import { CANNON, createBattle, fight, happen, quakeAround, seek, trigger } from './combat.ts'
import type { Battle, Happening, Quarry } from './combat.ts'
import { damp, heading, pull, spring } from './ease.ts'
import type { Spring } from './ease.ts'
import { comeDown, createFlight, fly, landing, takeOff } from './flight.ts'
import type { Flight, Mode } from './flight.ts'
import { createWalker, settle, walk } from './gait.ts'
import type { Walker } from './gait.ts'
import { KIT } from './generated/kit.ts'
import { createOutfit, deploy, exhaust, fit, muzzle, stage } from './kit.ts'
import type { Outfit } from './kit.ts'
import { FIRE_COLOR, fireLight, gather } from './lamps.ts'
import { STEP, add, along, clamp, distance, ramp, scale, sub, unit, v3 } from './math.ts'
import type { Triple, V3 } from './math.ts'
import { STAND, createPilot, steer } from './pilot.ts'
import type { Pilot } from './pilot.ts'
import { dice, noise } from './random.ts'
import type { Dice } from './random.ts'
import { createMachine } from './rig.ts'
import type { Channels, Machine } from './rig.ts'
import { RUBBLE, SHARDS, createHeap, toss, tumble } from './rubble.ts'
import type { Heap } from './rubble.ts'
import { GLOWS } from './systems.ts'
import type { Fire, Lamp, Shot } from './types.ts'

export interface Controls {
  move: number
  turn: number
  fire: boolean
  boost: boolean
  stomp: boolean
  morph: boolean
  drag: [number, number]
  aim: [number, number] | null
  aspect: number
}

export const idle = (): Controls => ({
  move: 0,
  turn: 0,
  fire: false,
  boost: false,
  stomp: false,
  morph: false,
  drag: [0, 0],
  aim: null,
  aspect: 16 / 9,
})

export const CHARGE: Triple = [0.25, 0.75, 1]
const HOSTILE: Triple = [1, 0.15, 0.08]
export const SCARS = 14
export const EPOCH = 40

interface Scar {
  x: number
  z: number
  t: number
  power: number
  yaw: number
  size: number
}

interface Flash {
  at: V3
  color: Triple
  power: number
  reach: number
  t: number
  fade: number
}

export interface Game {
  t: number
  tick: number
  arena: Arena
  walker: Walker
  flight: Flight
  pilot: Pilot
  machine: Machine
  outfit: Outfit
  chase: Chase
  battle: Battle
  rubble: Heap
  shards: Heap
  glow: Float32Array
  kitGlow: Float32Array
  channels: Channels
  lamps: Lamp[]
  fires: Lamp[]
  flashes: Flash[]
  scars: Scar[]
  events: Happening[]
  shot: Shot
  target: V3
  reticle: [number, number]
  aimed: boolean
  recoil: Spring
  spin: number
  whirl: number
  heat: number
  flare: number
  pending: boolean
  r: Dice
  quake: number
  fans: number
}

export interface GameplayState {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly yaw: number
  readonly cameraYaw: number
  readonly shots: number
  readonly hits: number
  readonly kills: number
  readonly wave: number
  readonly enemies: number
  readonly airborne: boolean
  readonly mode: Mode
  readonly transform: number
  readonly speed: number
  readonly t: number
}

const where = (g: Game): V3 => (g.flight.mode === 'walk' ? v3(g.walker.x, STAND, g.walker.z) : g.flight.at)
const facing = (g: Game): number => (g.flight.mode === 'walk' ? g.walker.yaw : g.flight.yaw)

function subject(g: Game): Subject {
  const f = g.flight
  const w = g.walker
  const plan = landing(f)
  const air =
    f.mode === 'walk'
      ? 0
      : f.mode === 'rise'
        ? ramp(0.6, 3.2, f.t)
        : f.mode === 'fly'
          ? 1
          : 1 - ramp(plan.fall - 0.8, plan.end - 0.8, f.t)
  const swing =
    f.mode === 'rise'
      ? -0.8 * Math.sin(Math.PI * clamp((f.t - 0.8) / 4.0))
      : f.mode === 'fly'
        ? -0.8 * Math.sin(Math.PI * clamp((f.t + 3.2) / 4.0))
        : f.mode === 'land'
          ? -0.5 * Math.sin(Math.PI * clamp((f.t - plan.fold + 0.8) / 2.8))
          : 0
  return {
    at: where(g),
    stand: STAND,
    yaw: facing(g),
    air,
    swing,
    bank: f.bank,
    speed: f.speed,
    moving: Math.abs(w.speed) > 1 || Math.abs(w.spin) > 0.2,
  }
}

export function createGame(fires: readonly Fire[]): Game {
  const walker = createWalker(SPAWN.x, SPAWN.z, SPAWN.yaw)
  const chase = createChase({
    at: v3(SPAWN.x, STAND, SPAWN.z),
    stand: STAND,
    yaw: SPAWN.yaw,
    air: 0,
    swing: 0,
    bank: 0,
    speed: 0,
    moving: false,
  })
  const g: Game = {
    t: 0,
    tick: 0,
    arena: createArena(),
    walker,
    flight: createFlight(),
    pilot: createPilot(SPAWN.yaw),
    machine: createMachine(),
    outfit: createOutfit(),
    chase,
    battle: createBattle(),
    rubble: createHeap(),
    shards: createHeap(),
    glow: new Float32Array(GLOWS.length).fill(1),
    kitGlow: new Float32Array(KIT.glows.length),
    channels: {},
    lamps: [],
    fires: fires.filter((f) => f.power > 0).map(fireLight),
    flashes: [],
    scars: [],
    events: [],
    shot: chase.shot,
    target: v3(SPAWN.x, 16, SPAWN.z + 80),
    reticle: [0.1, 0.06],
    aimed: false,
    recoil: spring(),
    spin: 0,
    whirl: 2,
    heat: 0,
    flare: 0,
    pending: false,
    r: dice(99),
    quake: 0,
    fans: 0,
  }
  g.shot = follow(chase, subject(g), [0, 0], g.arena, 0, STEP, true)
  for (let i = 0; i < 90; i++) pose(g, false)
  light(g)
  return g
}

function pose(g: Game, firing: boolean): void {
  const f = g.flight
  const ch = g.channels
  const busy = f.mode === 'rise' || f.mode === 'land' ? 1 : 0
  g.fans += STEP * (10 + 30 * f.thrust)
  ch.doors = 1
  ch.visor = 1
  ch.iris = g.t * 2.2
  ch.fans = g.fans
  ch.vents = clamp(0.35 + busy * 0.65 + g.heat * 0.3 + g.quake * 0.3)
  ch.stacks = 0.3 * (1 - stage('torso', f.morph))
  const bearing =
    f.mode === 'walk' || f.mode === 'rise' ? g.target : along(v3(g.walker.x, 14, g.walker.z), heading(g.walker.yaw), 80)
  steer(g.pilot, g.machine, g.walker, f, { target: bearing, firing }, ch, STEP)
  deploy(f.morph, ch)
  ch.recoil = clamp(pull(g.recoil, 0, 5, 0.7, STEP))
  ch.spin = g.spin
  ch.flare = g.flare
  fit(g.outfit, g.machine, ch)
}

function flash(g: Game, at: V3, color: Triple, power: number, reach: number, fade: number): void {
  g.flashes.push({ at, color, power, reach, t: g.t, fade })
  if (g.flashes.length > 24) g.flashes.shift()
}

function scar(g: Game, at: V3, yaw: number, power: number, size: number): void {
  g.scars.push({ x: at.x, z: at.z, t: g.t, power, yaw, size })
  if (g.scars.length > SCARS) {
    const i = g.scars.findIndex((s) => s.size <= 1)
    g.scars.splice(Math.max(i, 0), 1)
  }
}

function burst(g: Game, at: V3, n: number, speed: number, size: number, up: number, dir?: V3, heat = 0.25): void {
  const r = g.r
  for (let i = 0; i < n; i++) {
    const a = r(0, Math.PI * 2)
    const big = r() ** 2.2
    const k = speed * r(0.4, 1.1) * (1.2 - big * 0.5)
    let v = v3(Math.cos(a) * k, r(0.4, 1.2) * up, Math.sin(a) * k)
    if (dir) v = add(scale(v, 0.6), scale(dir, k))
    const o = dir
      ? along(at, dir, 0.5)
      : v3(at.x + Math.cos(a) * 1.8 * Math.sqrt(n / 30), 0.3, at.z + Math.sin(a) * 2.4 * Math.sqrt(n / 30))
    toss(g.rubble, r, { at: o, v, size: size * (0.3 + big), heat: r() < heat ? r(0.5, 1) : 0, life: r(5, 8) }, RUBBLE)
  }
}

function react(g: Game, e: Happening): void {
  const c = g.chase
  const near = clamp(40 / (distance(e.at, c.eye) + 10), 0.15, 1.2)
  switch (e.kind) {
    case 'fire':
      g.recoil.x = 1
      g.recoil.v = 0
      g.pilot.kick.v += 12
      g.heat = Math.min(1, g.heat + 0.12)
      c.kick.v += 6
      c.shake = Math.max(c.shake, 0.18)
      flash(g, along(e.at, e.dir, 2.5), CHARGE, 450, 50, 16)
      break
    case 'hit':
      flash(g, e.at, [1, 0.6, 0.3], 350, 40, 12)
      for (let i = 0; i < 2; i++)
        toss(
          g.shards,
          g.r,
          {
            at: e.at,
            v: add(scale(e.dir, 8), v3(g.r(-8, 8), g.r(0, 10), g.r(-8, 8))),
            size: g.r(0.3, 0.6),
            heat: 1,
            life: 3,
            metal: true,
          },
          SHARDS,
        )
      break
    case 'kill':
      flash(g, e.at, FIRE_COLOR, 5000 * e.power, 140, 2.5)
      c.shake += 0.5 * e.power * near
      for (let i = 0; i < 14 * e.power; i++) {
        const d = unit(v3(g.r(-1, 1), g.r(-0.4, 1), g.r(-1, 1)))
        toss(
          g.shards,
          g.r,
          {
            at: along(e.at, d, 1.5),
            v: along(scale(e.dir, 0.5), d, g.r(8, 26) * (0.8 + e.power * 0.3)),
            size: g.r(0.8, 2) * (0.7 + e.power * 0.4),
            heat: 1,
            life: g.r(6, 9),
            metal: true,
          },
          SHARDS,
        )
      }
      break
    case 'wall':
    case 'ground':
      if (e.power > 0.5) {
        flash(g, along(e.at, e.dir, 2), [1, 0.55, 0.25], 450, 40, 9)
        burst(g, e.at, 7, 12, 0.5, 8, e.dir, 0.4)
        if (e.kind === 'ground' && g.r() < 0.35) scar(g, e.at, g.r(0, 6), 0.4, 0.5)
      }
      break
    case 'struck':
      g.pilot.flinch.v += 6
      c.shake += 0.2
      flash(g, e.at, HOSTILE, 300, 35, 10)
      break
    case 'step':
      c.shake += 0.32 * e.power
      c.kick.v -= 10 * e.power
      burst(g, e.at, Math.round(16 * e.power), 7 * e.power, 0.28, 9 * e.power, undefined, 0.15)
      flash(g, add(e.at, v3(0, 1, 0)), FIRE_COLOR, 120 * e.power, 30, 3.5)
      break
    case 'stomp':
    case 'touch': {
      const big = e.kind === 'touch' ? 1.5 : 1
      c.shake += 1.3 * big
      c.kick.v -= 40 * big
      burst(g, e.at, Math.round(70 * big), 18 * big, 0.6, 18 * big, undefined, 0.25)
      flash(g, add(e.at, v3(0, 8, 0)), [1, 0.5, 0.2], 1000 * big, 100, 4)
      scar(g, e.at, facing(g), 0.8, 1.5 * big)
      quakeAround(g.battle, e.at, 40 * big, 70 * big)
      break
    }
    case 'lift':
      c.shake += 0.6
      burst(g, v3(e.at.x, 0, e.at.z), 40, 16, 0.45, 8)
      flash(g, v3(e.at.x, 4, e.at.z), [1, 0.55, 0.25], 1200, 80, 2)
      break
    case 'blast':
      flash(g, e.at, FIRE_COLOR, 9000 * e.power, 200, 1.8)
      c.shake += 0.5 * e.power
      break
    case 'lock':
      c.shake += 0.15
      break
    default:
      break
  }
}

function aimAt(g: Game, c: Controls): void {
  const air = g.flight.mode === 'fly'
  g.aimed = !!c.aim
  const want: [number, number] = air ? [0, 0.02] : (c.aim ?? [0.1, 0.06])
  const rate = air || !c.aim ? 6 : 40
  g.reticle = [damp(g.reticle[0], want[0], rate, STEP), damp(g.reticle[1], want[1], rate, STEP)]
  const { o, d } = ray(g.chase, g.reticle[0], g.reticle[1], c.aspect)
  const b = g.battle
  const foe = seek(b, o, d, air ? 0.4 : c.aim ? 0.08 : 0.5, air)
  b.lock = foe ? foe.id : 0
  if (foe) {
    const from = muzzle(g.outfit).at
    const lead = distance(from, foe.p) / CANNON.speed
    g.target = along(foe.p, air ? sub(foe.v, g.flight.vel) : foe.v, lead)
    return
  }
  const skip = distance(o, where(g)) * 0.8
  const start = along(o, d, skip)
  const hit = cast(g.arena, start, d, 300)
  g.target = along(start, d, hit ? Math.max(hit.t, 10) : air ? 250 : 160)
}

const OPENING: [number, Triple, number][] = [
  [0.25, [-14, 30, 115], 1.0],
  [1.2, [16, 44, 150], 1.3],
  [2.5, [-22, 40, 130], 0.9],
]

export function stepGame(g: Game, c: Controls): void {
  const f = g.flight
  const w = g.walker
  const b = g.battle
  g.tick++
  g.t = g.tick * STEP
  b.events = []

  for (const [t, at, k] of OPENING) if (Math.abs(g.t - t) < STEP / 2) happen(b, 'blast', v3(...at), k)

  if (c.morph) {
    if (f.mode === 'walk') g.pending = true
    else if (f.mode === 'fly') {
      comeDown(f)
      settle(w, f.to.x, f.to.z, f.toYaw)
      Object.assign(g.pilot, { twist: 0, look: 0, nod: 0, aimYaw: f.toYaw, aimPitch: 0, gunYaw: f.toYaw, gunPitch: 0 })
    }
  }
  if (g.pending && f.mode === 'walk' && w.feet.every((q) => q.down)) {
    g.pending = false
    w.queued = false
    w.stomp = -1
    w.speed = w.spin = w.vx = w.vz = 0
    w.falls.length = 0
    takeOff(f, v3(w.x, STAND, w.z), w.yaw)
  }

  const before = f.morph
  if (f.mode === 'walk') {
    if (c.stomp && w.stomp < 0 && !w.feet.some((q) => q.stomp)) w.queued = true
    walk(w, g.pending ? { move: 0, turn: 0 } : { move: c.move, turn: c.turn }, STEP)
    for (const s of w.falls) {
      happen(b, s.stomp ? 'stomp' : 'step', s.at, s.power)
      if (!s.stomp) scar(g, s.at, s.yaw, s.power * 0.7, 0.85)
    }
  }
  const cue = fly(f, { move: c.move, turn: c.turn, boost: c.boost }, g.arena, STAND, STEP)
  if (cue === 'lift') happen(b, 'lift', f.at, 1)
  if (cue === 'touch') {
    happen(b, 'touch', v3(w.x, 0, w.z), 1)
    w.dip.v = -26
    w.stomp = 0
    g.pilot.flinch.v = -10
  }
  for (const k of [0.62, 0.68, 0.88]) if (before < k !== f.morph < k) happen(b, 'lock', f.at, 1)

  aimAt(g, c)
  const armed = f.mode === 'walk' || f.mode === 'fly'
  const firing = c.fire && armed
  g.whirl = damp(g.whirl, firing ? 28 : 1.5, firing ? 8 : 1.5, STEP)
  g.spin = (g.spin + g.whirl * STEP) % (Math.PI * 200)
  g.heat = damp(g.heat, 0, 0.8, STEP)
  g.flare = damp(g.flare, firing || g.heat > 0.5 ? 1 : 0.15, 10, STEP)
  pose(g, firing)
  if (firing) trigger(b, muzzle(g.outfit).at, g.target, f.mode === 'fly' ? f.vel : v3())

  const q: Quarry = {
    at: f.mode === 'walk' ? v3(w.x, 12, w.z) : f.at,
    vel: f.mode === 'walk' ? v3(w.vx, 0, w.vz) : f.vel,
    yaw: facing(g),
    air: f.mode === 'fly' || (f.mode === 'rise' && f.t > 2.5),
  }
  fight(b, g.arena, q, STEP, armed)
  for (let i = 0; i < b.events.length; i++) react(g, b.events[i])
  g.events = b.events
  tumble(g.rubble, STEP)
  tumble(g.shards, STEP)
  g.shot = follow(g.chase, subject(g), c.drag, g.arena, g.t, STEP)
  g.quake = Math.min(1, g.chase.shake)
  light(g)
}

function light(g: Game): void {
  const t = g.t + EPOCH
  const f = g.flight
  const breath = 1 + 0.08 * Math.sin(t * 2.4)
  const surge = 1 + f.thrust * 0.5 + g.quake * 0.3
  GLOWS.forEach((n, i) => {
    g.glow[i] =
      n === 'beacon'
        ? 0.15 + 1.2 * clamp((Math.sin(t * 5) - 0.3) * 2)
        : n === 'vents'
          ? 0.8 + 0.3 * noise(t * 3, 4) + f.thrust
          : breath * surge
  })
  const lit: Record<string, number> = {
    thrust: 0.15 + f.thrust * 1.6,
    charge: 0.7 + g.heat * 1.2 + g.recoil.x * 2,
    nav: 0.3 + f.morph,
    navR: 0.3 + f.morph,
    spine: breath * surge,
    beacon: 0.2 + 1.2 * clamp((Math.sin(t * 5) - 0.3) * 2),
  }
  KIT.glows.forEach((n, i) => (g.kitGlow[i] = lit[n] ?? 1))

  const lamps = gather(t, g.fires, g.machine, g.glow)
  g.flashes = g.flashes.filter((l) => g.t - l.t < 4 / l.fade)
  for (const l of g.flashes) {
    const k = Math.exp(-(g.t - l.t) * l.fade)
    lamps.push({ at: l.at, color: l.color, power: l.power * k, reach: l.reach, rank: l.power * 2 })
  }
  if (f.thrust > 0.05)
    for (const s of ['L', 'R']) {
      const e = exhaust(g.outfit, s)
      lamps.push({ at: along(e.at, e.dir, 3), color: [1, 0.55, 0.25], power: 450 * f.thrust, reach: 60, rank: 3000 })
    }
  lamps.push({
    at: along(muzzle(g.outfit).at, unit(sub(g.target, muzzle(g.outfit).at)), -3),
    color: CHARGE,
    power: 50 + 120 * g.heat,
    reach: 25,
    rank: 400,
  })
  for (const e of g.battle.foes.slice(0, 4))
    lamps.push({ at: e.p, color: HOSTILE, power: 40 * e.r + 200 * e.flash, reach: 35, rank: 300 })
  for (const s of g.battle.bolts)
    if (!s.mine && lamps.length < 90) lamps.push({ at: s.p, color: HOSTILE, power: 120, reach: 25 })
  g.lamps = lamps
}

export function stateOf(g: Game): GameplayState {
  const p = where(g)
  const s = g.shot
  const f = g.flight
  return Object.freeze({
    x: p.x,
    y: p.y,
    z: p.z,
    yaw: facing(g),
    cameraYaw: Math.atan2(s.target.x - s.eye.x, s.target.z - s.eye.z),
    shots: g.battle.shots,
    hits: g.battle.hits,
    kills: g.battle.kills,
    wave: g.battle.wave,
    enemies: g.battle.foes.length,
    airborne: f.mode === 'fly' || f.mode === 'land' || (f.mode === 'rise' && f.at.y > f.from.y + 0.01),
    mode: f.mode,
    transform: f.morph,
    speed: f.mode === 'walk' ? Math.abs(g.walker.speed) : Math.hypot(f.vel.x, f.vel.y, f.vel.z),
    t: g.t,
  })
}
