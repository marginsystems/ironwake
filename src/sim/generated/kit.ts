type Triple = [number, number, number]

type KitRow = [
  name: string,
  parent: string,
  shape: string,
  kind: 'hinge' | 'slide',
  at: Triple,
  axis: Triple,
  lo: number,
  hi: number,
  turn: number,
  channel: string,
  gain: number,
  offset: number,
]

interface KitDims {
  wingRoot: Triple
  wingSpan: number
  wingSweep: number
  wingStow: number
  tipFold: number
  tipGap: number
  tipSpan: number
  tipLead: number
  noseAt: Triple
  noseSlide: number
  prowAt: Triple
  prowSlide: number
  prowLen: number
  finRoot: Triple
  finStow: number
  podAt: Triple
  podSlide: number
  podR: number
  nozzleR: number
  exhaust: number
  cowlAt: Triple
  cowlR: number
  cowlTurn: number
  cowlLead: number
  gunAt: Triple
  recoil: number
  muzzle: number
  petal: number
  petalAt: [number, number]
}

interface FoeDims {
  droneFan: Triple
  gunshipFan: Triple
  droneGun: Triple
  gunshipGun: Triple
}

interface Kit {
  version: number
  name: string
  clearance: number
  dims: KitDims
  jet: Record<string, number>
  stages: Record<string, [number, number]>
  links: KitRow[]
  foes: string[]
  foe: FoeDims
  glows: string[]
}

export const KIT: Kit = {
  version: 1,
  name: 'IW-09 flight kit',
  clearance: 0.02,
  dims: {
    wingRoot: [3.3, 4.6, -5.6],
    wingSpan: 6.2,
    wingSweep: -4.2,
    wingStow: -0.68,
    tipFold: 2.05,
    tipGap: 0.7,
    tipSpan: 7.5,
    tipLead: 3.0,
    noseAt: [0.0, 10.2, -5.75],
    noseSlide: 4.2,
    prowAt: [0.0, 0.0, 0.0],
    prowSlide: 4.4,
    prowLen: 5.2,
    finRoot: [1.2, -4.4, -6.6],
    finStow: -0.75,
    podAt: [1.7, -2.4, -3.4],
    podSlide: 3.4,
    podR: 1.3,
    nozzleR: 1.02,
    exhaust: -2.1,
    cowlAt: [-1.7, 0.0, 3.9],
    cowlR: 2.5,
    cowlTurn: 1.6,
    cowlLead: 0.3,
    gunAt: [-2.8, -3.4, 0.35],
    recoil: 0.85,
    muzzle: 7.0,
    petal: 0.42,
    petalAt: [0.82, -4.6],
  },
  jet: {
    chest: -0.1,
    head: -0.45,
    pitch: 1.6708,
    hipL: -0.7,
    shinL: 0.84,
    ankleL: -0.8,
    toeL: -1.1,
    yokeL: 0.3,
    thighL: 0.3,
    shoulderL: -1.62,
    liftL: 0.2,
    armL: 0.0,
    foreL: -1.52,
    hipR: -0.7,
    shinR: 0.84,
    ankleR: -0.8,
    toeR: -1.1,
    yokeR: -0.3,
    thighR: -0.3,
    shoulderR: -1.62,
    liftR: -0.2,
    armR: 0.0,
    foreR: -1.52,
  },
  stages: {
    legs: [0.05, 0.5],
    arms: [0.1, 0.58],
    torso: [0.05, 0.75],
    cowls: [0.32, 0.6],
    pods: [0.55, 0.85],
    wings: [0.28, 0.62],
    tips: [0.48, 0.82],
    nose: [0.3, 0.65],
    prow: [0.5, 0.82],
    fins: [0.6, 0.92],
  },
  links: [
    ['pack', 'chest', 'pack', 'hinge', [0.0, 0.0, 0.0], [0.0, 1.0, 0.0], 0, 0, 0.0, '', 0, 0],
    ['boom', 'pack', 'boom', 'slide', [0.0, 10.2, -5.75], [0.0, 1.0, 0.0], -4.2, 0.0, 0.0, 'nose', 4.2, -4.2],
    ['prow', 'boom', 'prow', 'slide', [0.0, 0.0, 0.0], [0.0, 1.0, 0.0], -4.4, 0.0, 0.0, 'prow', 4.4, -4.4],
    ['wingL', 'pack', 'wingL', 'hinge', [3.3, 4.6, -5.6], [0.0, 0.0, 1.0], -0.68, 0.0, 0.0, 'wings', 0.68, -0.68],
    ['outerL', 'wingL', 'outerL', 'hinge', [6.2, -4.2, -0.7], [0.0, 0.0, 1.0], 0.0, 2.05, 0.0, 'tips', -2.05, 2.05],
    ['finL', 'pack', 'finL', 'hinge', [1.2, -4.4, -6.6], [0.0, 1.0, 0.0], -0.75, 0.0, 0.0, 'fins', 0.75, -0.75],
    ['podL', 'shinL', 'podL', 'hinge', [1.7, -2.4, -3.4], [0.0, 1.0, 0.0], 0, 0, 0.0, '', 0, 0],
    ['nozzleL', 'podL', 'nozzle', 'slide', [0.0, 0.0, 0.0], [0.0, -1.0, 0.0], 0.0, 3.4, 0.0, 'pods', 3.4, 0.0],
    ['shroudL', 'podL', 'shroudL', 'hinge', [-1.7, 0.0, 3.9], [0.0, 1.0, 0.0], 0.0, 1.6, 0.0, 'cowls', -1.6, 1.6],
    ['wingR', 'pack', 'wingR', 'hinge', [-3.3, 4.6, -5.6], [0.0, 0.0, 1.0], 0.0, 0.68, 0.0, 'wings', -0.68, 0.68],
    ['outerR', 'wingR', 'outerR', 'hinge', [-6.2, -4.2, -0.7], [0.0, 0.0, 1.0], -2.05, 0.0, 0.0, 'tips', 2.05, -2.05],
    ['finR', 'pack', 'finR', 'hinge', [-1.2, -4.4, -6.6], [0.0, 1.0, 0.0], 0.0, 0.75, 0.0, 'fins', -0.75, 0.75],
    ['podR', 'shinR', 'podR', 'hinge', [-1.7, -2.4, -3.4], [0.0, 1.0, 0.0], 0, 0, 0.0, '', 0, 0],
    ['nozzleR', 'podR', 'nozzle', 'slide', [0.0, 0.0, 0.0], [0.0, -1.0, 0.0], 0.0, 3.4, 0.0, 'pods', 3.4, 0.0],
    ['shroudR', 'podR', 'shroudR', 'hinge', [1.7, 0.0, 3.9], [0.0, 1.0, 0.0], -1.6, 0.0, 0.0, 'cowls', 1.6, -1.6],
    ['gun', 'foreR', 'gun', 'hinge', [-2.8, -3.4, 0.35], [0.0, 1.0, 0.0], 0, 0, 0.0, '', 0, 0],
    ['slide', 'gun', 'slide', 'slide', [0.0, 0.0, 0.0], [0.0, 1.0, 0.0], 0.0, 0.85, 0.0, 'recoil', 0.85, 0.0],
    [
      'rotor',
      'slide',
      'rotor',
      'hinge',
      [0.0, 0.0, 0.0],
      [0.0, 1.0, 0.0],
      -1000000.0,
      1000000.0,
      0.0,
      'spin',
      1.0,
      0.0,
    ],
    ['petal0', 'slide', 'petal', 'hinge', [0.0, -4.6, 0.82], [1.0, 0.0, 0.0], -0.42, 0.0, 0.0, 'flare', -0.42, 0.0],
    [
      'petal1',
      'slide',
      'petal',
      'hinge',
      [-0.7101, -4.6, -0.41],
      [1.0, 0.0, 0.0],
      -0.42,
      0.0,
      -2.0944,
      'flare',
      -0.42,
      0.0,
    ],
    [
      'petal2',
      'slide',
      'petal',
      'hinge',
      [0.7101, -4.6, -0.41],
      [1.0, 0.0, 0.0],
      -0.42,
      0.0,
      -4.18879,
      'flare',
      -0.42,
      0.0,
    ],
  ],
  foes: ['drone', 'droneFan', 'gunship', 'gunshipFan', 'shard0', 'shard1', 'shard2'],
  foe: {
    droneFan: [2.3, 0.2, -0.3],
    gunshipFan: [4.2, 0.4, -0.6],
    droneGun: [0, -0.9, 2.2],
    gunshipGun: [1.6, -1.3, 4.6],
  },
  glows: ['thrust', 'charge', 'nav', 'navR', 'foe', 'foeJet', 'spine', 'beacon', 'lamps'],
}
