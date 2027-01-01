import { TRACK } from './generated/motion.ts'
import { arm, grip, leg, plant, reach } from './ik.ts'
import type { Chain } from './ik.ts'
import { Z, clamp, euler, lerp, rotate, slerp, v3 } from './math.ts'
import type { Pose, V3 } from './math.ts'
import { assemble, joint, place, set } from './rig.ts'
import type { Channels, Machine } from './rig.ts'

export interface Step {
  t: number
  side: string
  at: V3
  yaw: number
  power: number
}

export const LENGTH = (TRACK.frames - 1) / TRACK.fps
export const CUES = { rise: TRACK.rise, release: TRACK.release, stand: TRACK.stand, walk: TRACK.walk }
export const STEPS: readonly Step[] = TRACK.steps.map((s) => ({ ...s, at: v3(s.at[0], s.at[1], s.at[2]) }))

const WIDTH = TRACK.columns.length
const column = (name: string): number => {
  const i = TRACK.columns.indexOf(`${name}0`)
  if (i < 0) throw Error(`The motion has no column ${name}`)
  return i
}

interface Limb {
  side: string
  leg: Chain
  arm: Chain
  ankle: number
  foot: number
  toe: number
  wrist: number
  hand: number
  at: { foot: number; sole: number; knee: number }
  reach: { hand: number; elbow: number; grip: number }
}

const LIMBS: Limb[] = ['L', 'R'].map((side) => {
  const s = side.toLowerCase()
  return {
    side,
    leg: leg(side),
    arm: arm(side),
    ankle: joint(`ankle${side}`),
    foot: joint(`foot${side}`),
    toe: joint(`toe${side}`),
    wrist: joint(`wrist${side}`),
    hand: joint(`hand${side}`),
    at: { foot: column(`${s}foot`), sole: column(`${s}sole`), knee: column(`${s}knee`) },
    reach: { hand: column(`${s}hand`), elbow: column(`${s}elbow`), grip: column(`${s}grip`) },
  }
})
const ROOT = column('root')
const TURN = column('turn')
const TORSO = column('torso')
const SPINE = ['waist', 'lean', 'chest', 'neck', 'head'].map(joint)

export interface Motion {
  data: Float32Array
  row: Float64Array
}

interface Miss {
  feet: number
  hands: number
}

export function readMotion(bytes: ArrayBuffer): Motion {
  const data = new Float32Array(bytes)
  if (data.length !== WIDTH * TRACK.frames) throw Error('motion.bin does not match its description')
  return { data, row: new Float64Array(WIDTH) }
}

function sample(m: Motion, t: number): Float64Array {
  const f = clamp(t, 0, LENGTH) * TRACK.fps
  const i = Math.min(Math.floor(f), TRACK.frames - 2)
  const k = f - i
  const a = i * WIDTH
  for (let c = 0; c < WIDTH; c++) m.row[c] = lerp(m.data[a + c], m.data[a + WIDTH + c], k)
  return m.row
}

const at = (r: Float64Array, c: number): V3 => v3(r[c], r[c + 1], r[c + 2])

export function rootAt(m: Motion, t: number): V3 {
  return at(sample(m, t), ROOT)
}

export function footAt(m: Motion, side: number, t: number): { at: V3; down: boolean } {
  const r = sample(m, t)
  const l = LIMBS[side]
  return { at: at(r, l.at.foot), down: r[l.at.sole + 3] > 0.99 }
}

export function perform(m: Motion, machine: Machine, t: number, channels: Channels): Miss {
  const r = sample(m, t)
  const root: Pose = { p: at(r, ROOT), q: euler(r[TURN], r[TURN + 1], r[TURN + 2]) }
  place(machine, 0, root)
  SPINE.forEach((j, i) => {
    set(machine, j, r[TORSO + i])
    place(machine, j)
  })
  const miss: Miss = { feet: 0, hands: 0 }
  const all: Channels = { ...channels }
  for (const l of LIMBS) {
    const target = at(r, l.at.foot)
    const s = l.at.sole
    const sole = euler(r[s], r[s + 1], 0)
    reach(machine, l.leg, target, at(r, l.at.knee), rotate(sole, Z))
    plant(machine, l.ankle, l.foot, sole)
    set(machine, l.toe, r[s + 2])
    const got = machine.poses[l.ankle].p
    miss.feet = Math.max(miss.feet, Math.hypot(got.x - target.x, got.y - target.y, got.z - target.z))

    const hand = at(r, l.reach.hand)
    reach(machine, l.arm, hand, at(r, l.reach.elbow))
    const pin = r[l.reach.grip + 1]
    const fore = machine.poses[l.arm.bend].q
    grip(machine, l.wrist, l.hand, slerp(fore, euler(l.side === 'L' ? -0.5 : 0.5, 0, 0), pin))
    const held = machine.poses[l.wrist].p
    miss.hands = Math.max(miss.hands, Math.hypot(held.x - hand.x, held.y - hand.y, held.z - hand.z))
    all[`grip${l.side}`] = r[l.reach.grip]
  }
  assemble(machine, root, all)
  return miss
}
