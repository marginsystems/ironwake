import { AIRSPACE, LANE, cast } from './arena.ts'
import type { Arena } from './arena.ts'
import { damp, dampAngle, dampV, turnY } from './ease.ts'
import { KIT } from './generated/kit.ts'
import { add, along, clamp, distance, dot, euler, length, rotate, scale, sub, unit, v3 } from './math.ts'
import type { Quat, Triple, V3 } from './math.ts'
import { dice, wobble } from './random.ts'
import type { Dice } from './random.ts'

export type FoeKind = 'drone' | 'gunship'

interface Breed {
  hp: number
  r: number
  size: number
  speed: number
  every: [number, number]
  burst: number
  hurt: number
  gun: Triple
}

const BREEDS: Record<FoeKind, Breed> = {
  drone: { hp: 30, r: 4.2, size: 1.35, speed: 14, every: [2.2, 4], burst: 2, hurt: 2, gun: KIT.foe.droneGun },
  gunship: { hp: 160, r: 7.5, size: 1.25, speed: 8, every: [2.6, 3.8], burst: 4, hurt: 3.5, gun: KIT.foe.gunshipGun },
}

export const CANNON = { every: 0.16, speed: 260, hurt: 10, range: 420 }
const BOLT = 75

interface Foe {
  id: number
  kind: FoeKind
  p: V3
  v: V3
  q: Quat
  yaw: number
  hp: number
  max: number
  r: number
  size: number
  flash: number
  age: number
  slot: V3
  wait: number
  burst: number
  gap: number
  seed: number
  air: boolean
  knock: V3
  leaving: boolean
}

interface Bolt {
  p: V3
  from: V3
  v: V3
  age: number
  mine: boolean
  hurt: number
  dead: boolean
}

type EventKind =
  | 'fire'
  | 'hit'
  | 'kill'
  | 'wall'
  | 'ground'
  | 'zap'
  | 'struck'
  | 'step'
  | 'stomp'
  | 'lift'
  | 'touch'
  | 'wave'
  | 'clear'
  | 'lock'
  | 'blast'

export interface Happening {
  kind: EventKind
  at: V3
  dir: V3
  power: number
  t: number
}

export interface Quarry {
  at: V3
  vel: V3
  yaw: number
  air: boolean
}

export interface Battle {
  foes: Foe[]
  bolts: Bolt[]
  events: Happening[]
  r: Dice
  ids: number
  wave: number
  airWave: number
  pause: number
  cool: number
  shots: number
  hits: number
  kills: number
  hull: number
  calm: number
  t: number
  lock: number
  mark: number
  side: number
}

export const createBattle = (seed = 7): Battle => ({
  foes: [],
  bolts: [],
  events: [],
  r: dice(seed),
  ids: 1,
  wave: 0,
  airWave: 0,
  pause: 0,
  cool: 0,
  shots: 0,
  hits: 0,
  kills: 0,
  hull: 100,
  calm: 0,
  t: 0,
  lock: 0,
  mark: 9,
  side: 1,
})

export function happen(b: Battle, kind: EventKind, at: V3, power = 1, dir: V3 = v3(0, 1, 0)): void {
  b.events.push({ kind, at: { ...at }, dir, power, t: b.t })
}

function spawn(b: Battle, kind: FoeKind, p: V3, slot: V3, air: boolean, yaw: number): Foe {
  const k = BREEDS[kind]
  const hp = k.hp * (air ? 0.7 : 1 + Math.min(b.wave, 6) * 0.08)
  const size = k.size * (air ? 1.5 : 1)
  const f: Foe = {
    id: b.ids++,
    kind,
    p,
    v: v3(),
    q: euler(yaw, 0, 0),
    yaw,
    hp,
    max: hp,
    r: (k.r * size) / k.size,
    size,
    flash: 0,
    age: 0,
    slot,
    wait: b.r(1.2, 3),
    burst: 0,
    gap: 0,
    seed: b.r(0, 100),
    air,
    knock: v3(),
    leaving: false,
  }
  b.foes.push(f)
  return f
}

function muster(b: Battle, q: Quarry): void {
  b.wave++
  const n = b.wave
  let side = Math.cos(q.yaw) >= 0 ? 1 : -1
  if (q.at.z > LANE.to - 60) side = -1
  if (q.at.z < LANE.from + 60) side = 1
  b.side = side
  const drones = Math.min(3 + n, 7)
  const ships = n === 1 ? 1 : Math.min(1 + Math.floor(n / 2), 3)
  const total = drones + ships
  for (let i = 0; i < total; i++) {
    const kind: FoeKind = i < ships ? 'gunship' : 'drone'
    const j = i - ships
    const lane = ((j * 0.618 + n * 0.37) % 1) * 2 - 1
    const open = -side
    const high = kind === 'gunship' || j % 2 === 1
    const slot =
      kind === 'gunship'
        ? v3(open * (i ? -6 : 4), b.r(30, 36), b.r(62, 75) + i * 15)
        : high
          ? v3(open * (lane * 9 + 3), b.r(28, 38), b.r(38, 56))
          : v3(open * b.r(4, 11), b.r(13, 26), b.r(36, 52))
    const start =
      n === 1
        ? v3(slot.x, slot.y + 2, q.at.z + side * (slot.z + 10))
        : v3(slot.x * 3 + Math.sign(lane) * 20, slot.y + 40, q.at.z + side * (slot.z + 50))
    const f = spawn(b, kind, start, slot, false, side > 0 ? Math.PI : 0)
    f.wait = n === 1 ? b.r(0.5, 2) : b.r(2.5, 4.5)
  }
  happen(b, 'wave', q.at, n)
}

function scramble(b: Battle, q: Quarry): void {
  b.airWave++
  const n = 4 + Math.min(b.airWave, 3)
  for (let i = 0; i < n; i++) {
    const kind: FoeKind = i === 0 && b.airWave > 1 ? 'gunship' : 'drone'
    const a = (i / n) * Math.PI * 2 + b.airWave
    const slot = v3(Math.cos(a) * b.r(18, 36), 8 + Math.sin(a) * b.r(6, 12), b.r(85, 120))
    const [ox, oz] = turnY(slot.x * 1.6, slot.z + 90, q.yaw)
    spawn(b, kind, v3(q.at.x + ox, q.at.y + slot.y + 15, q.at.z + oz), slot, true, q.yaw + Math.PI).wait = b.r(1.5, 3.5)
  }
  happen(b, 'wave', q.at, b.airWave)
}

function gunOf(f: Foe): V3 {
  const g = BREEDS[f.kind].gun
  return add(f.p, rotate(f.q, v3(g[0] * f.size, g[1] * f.size, g[2] * f.size)))
}

function steerFoe(b: Battle, f: Foe, q: Quarry, dt: number): void {
  const k = BREEDS[f.kind]
  f.age += dt
  f.flash = damp(f.flash, 0, 10, dt)
  f.knock = dampV(f.knock, v3(), 5, dt)
  const t = b.t + f.seed
  let goal: V3
  let carry = v3()
  let top = k.speed
  if (f.leaving) {
    goal = add(f.p, v3(Math.sign(f.p.x || 1) * 30, 40, 0))
    top = 40
  } else if (f.air) {
    const [ox, oz] = turnY(f.slot.x + Math.sin(t * 0.7) * 10, f.slot.z + Math.sin(t * 0.4) * 12, q.yaw)
    goal = v3(
      q.at.x + ox,
      clamp(q.at.y + f.slot.y + Math.sin(t * 0.9) * 4, AIRSPACE.floor, AIRSPACE.ceiling + 20),
      q.at.z + oz,
    )
    carry = q.vel
    top = 70
  } else {
    const sway = f.kind === 'drone' ? 3.5 : 2
    goal = v3(
      clamp(f.slot.x + Math.sin(t * 0.5) * sway + wobble(t * 0.3, f.seed) * 2, -12, 12),
      f.slot.y + Math.sin(t * 0.8) * 1.8,
      q.at.z + b.side * (f.slot.z + Math.sin(t * 0.3) * 6),
    )
    if (f.p.y > f.slot.y + 8 || Math.abs(f.p.x) > 15) top = 30
  }
  const d = sub(goal, f.p)
  const len = length(d)
  let want = add(carry, scale(d, Math.min(top, len * 1.2) / Math.max(len, 1e-3)))
  for (const o of b.foes) {
    if (o === f) continue
    const s = sub(f.p, o.p)
    const l = length(s)
    const room = f.r + o.r + 2
    if (l < room && l > 1e-3) want = along(want, s, ((room - l) / l) * 3)
  }
  f.v = dampV(f.v, want, f.air ? 2.5 : 1.8, dt)
  f.p = along(along(f.p, f.v, dt), f.knock, dt)
  const to = sub(q.at, f.p)
  f.yaw = dampAngle(f.yaw, Math.atan2(to.x, to.z), 3, dt)
  const [lx, lz] = turnY(f.v.x - carry.x + f.knock.x, f.v.z - carry.z + f.knock.z, -f.yaw)
  f.q = euler(
    f.yaw,
    clamp(lz * 0.02, -0.4, 0.4) - Math.atan2(to.y, Math.hypot(to.x, to.z)) * 0.4,
    clamp(-lx * 0.03, -0.5, 0.5),
  )
}

function shootBack(b: Battle, f: Foe, q: Quarry, dt: number): void {
  if (f.leaving || f.air !== q.air) return
  const k = BREEDS[f.kind]
  f.wait -= dt
  if (f.wait <= 0 && f.burst === 0 && distance(f.p, q.at) < 170) {
    f.burst = k.burst
    f.wait = b.r(k.every[0], k.every[1])
  }
  f.gap -= dt
  if (f.burst > 0 && f.gap <= 0) {
    f.burst--
    f.gap = 0.18
    const from = gunOf(f)
    const lead = distance(from, q.at) / (f.air ? BOLT * 2 : BOLT)
    const miss = b.r() < 0.45 ? 9 : 3
    const at = add(along(q.at, q.vel, lead), v3(b.r(-miss, miss), b.r(-miss, miss) * 0.7, b.r(-miss, miss)))
    const v = add(scale(unit(sub(at, from)), f.air ? BOLT * 2 : BOLT), f.air ? q.vel : v3())
    b.bolts.push({ p: from, from, v, age: 0, mine: false, hurt: k.hurt, dead: false })
    happen(b, 'zap', from, f.kind === 'gunship' ? 1.4 : 1)
  }
}

function wound(b: Battle, f: Foe, hurt: number, at: V3, dir: V3): void {
  if (f.hp <= 0) return
  f.hp -= hurt
  f.flash = 1
  f.knock = along(f.knock, dir, f.kind === 'drone' ? 14 : 4)
  if (f.hp <= 0) {
    b.kills++
    happen(b, 'kill', f.p, f.kind === 'drone' ? 1 : 2, f.v)
  } else happen(b, 'hit', at, 1, scale(dir, -1))
}

export function quakeAround(b: Battle, at: V3, radius: number, hurt: number): void {
  for (const f of b.foes) {
    const d = sub(f.p, at)
    const l = length(d)
    if (l < radius) wound(b, f, hurt * (1 - (l / radius) * 0.6), f.p, unit(add(d, v3(0, 8, 0))))
  }
}

export function seek(b: Battle, o: V3, d: V3, cone: number, air: boolean): Foe | null {
  let best: Foe | null = null
  let score = Infinity
  for (const f of b.foes) {
    if (f.leaving || f.air !== air) continue
    const to = sub(f.p, o)
    const l = length(to)
    const c = dot(to, d) / l
    if (c <= 0) continue
    const ang = Math.acos(clamp(c, -1, 1)) - Math.atan(f.r / l)
    const s = ang - (f.id === b.lock ? cone * 0.3 : 0)
    if (ang < cone && s < score) {
      score = s
      best = f
    }
  }
  return best
}

export function trigger(b: Battle, from: V3, at: V3, carry: V3): boolean {
  if (b.cool > 0) return false
  b.cool = CANNON.every
  const spread = v3(b.r(-1, 1), b.r(-1, 1), b.r(-1, 1))
  const dir = unit(along(unit(sub(at, from)), spread, 0.006))
  b.bolts.push({
    p: { ...from },
    from: { ...from },
    v: add(scale(dir, CANNON.speed), carry),
    age: 0,
    mine: true,
    hurt: CANNON.hurt,
    dead: false,
  })
  b.shots++
  happen(b, 'fire', from, 1, dir)
  return true
}

function sweep(a: V3, d: V3, len: number, c: V3, r: number): number {
  const to = sub(c, a)
  const t = clamp(dot(to, d), 0, len)
  return distance(along(a, d, t), c) < r ? t : -1
}

function travel(b: Battle, arena: Arena, q: Quarry, dt: number): void {
  for (const s of b.bolts) {
    s.age += dt
    const sp = length(s.v)
    const d = scale(s.v, 1 / sp)
    let len = sp * dt
    const wall = cast(arena, s.p, d, len)
    if (wall) len = wall.t
    if (s.mine) {
      let hit: Foe | null = null
      for (const f of b.foes) {
        if (f.hp <= 0) continue
        const t = sweep(s.p, d, len, f.p, f.air ? f.r * 1.4 : f.r)
        if (t >= 0) {
          len = t
          hit = f
        }
      }
      if (hit) {
        b.hits++
        b.mark = 0
        wound(b, hit, s.hurt, along(s.p, d, len), d)
        s.dead = true
        continue
      }
    } else {
      const t = sweep(s.p, d, len, q.at, q.air ? 7 : 6)
      if (t >= 0) {
        b.hull = Math.max(15, b.hull - s.hurt)
        b.calm = 0
        happen(b, 'struck', along(s.p, d, t), 1, scale(d, -1))
        s.dead = true
        continue
      }
    }
    s.p = along(s.p, d, len)
    if (wall) {
      s.dead = true
      happen(b, wall.normal.y > 0.5 && s.p.y < 0.1 ? 'ground' : 'wall', s.p, s.mine ? 1 : 0.4, wall.normal)
    } else if (s.age > (s.mine ? CANNON.range / CANNON.speed : 2.2)) s.dead = true
    else if (!s.mine && s.age > 0.3 && dot(sub(s.p, q.at), d) > 14) s.dead = true
  }
  b.bolts = b.bolts.filter((s) => !s.dead)
}

export function fight(b: Battle, arena: Arena, q: Quarry, dt: number, open: boolean): void {
  b.t += dt
  b.cool -= dt
  b.mark += dt
  b.calm += dt
  if (b.calm > 3) b.hull = Math.min(100, b.hull + 8 * dt)
  for (const f of b.foes) {
    if (f.hp <= 0) continue
    if (f.air && !q.air) f.leaving = true
    steerFoe(b, f, q, dt)
    if (open) shootBack(b, f, q, dt)
  }
  travel(b, arena, q, dt)
  const had = b.foes.length
  const fell = b.foes.some((f) => f.hp <= 0)
  b.foes = b.foes.filter((f) => f.hp > 0 && !(f.leaving && f.p.y > 220))
  const live = b.foes.filter((f) => f.air === q.air && !f.leaving).length
  if (had && !live && b.pause <= 0 && fell) {
    happen(b, 'clear', q.at, q.air ? b.airWave : b.wave)
    b.pause = q.air ? 1.5 : 3
  }
  if (!live && open) {
    b.pause -= dt
    if (b.pause <= 0) {
      if (q.air) scramble(b, q)
      else muster(b, q)
      b.pause = 0
    }
  }
}
