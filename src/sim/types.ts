import type { Triple, V3 } from './math.ts'

export interface Fire {
  at: Triple
  size: number
  power: number
  smoke: number
  spread?: number
}

export type SignalKind = 'police' | 'alarm' | 'lamp' | 'sign'

export interface Signal {
  kind: SignalKind
  at: Triple
  color: Triple
  power: number
  seed: number
}

export type PropKind = 'sedan' | 'police' | 'barrier' | 'block' | 'drum' | 'tyre' | 'cabinet' | 'hydrant' | 'cooler'

export interface Prop {
  kind: PropKind
  at: Triple
  yaw: number
  roll?: number
  pitch?: number
  burnt?: number
  tint?: Triple
}

export interface Lamp {
  at: V3
  color: Triple
  power: number
  reach: number
  fixed?: boolean
  rank?: number
}

export interface Shot {
  eye: V3
  target: V3
  fov: number
  roll: number
  focus: number
  aperture: number
  exposure: number
  index: number
}
