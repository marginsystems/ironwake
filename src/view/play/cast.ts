import { Color, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three'
import type { FoeKind } from '../../sim/combat.ts'
import type { Game } from '../../sim/game.ts'
import { KIT } from '../../sim/generated/kit.ts'
import { KIT_LINKS } from '../../sim/kit.ts'
import { GLOW_COLOR } from '../../sim/lamps.ts'
import { Y, add, axisAngle, clamp, multiply, rotate, v3 } from '../../sim/math.ts'
import type { Pose, Triple } from '../../sim/math.ts'
import { hash } from '../../sim/random.ts'
import { RUBBLE, SHARDS } from '../../sim/rubble.ts'
import type { Heap } from '../../sim/rubble.ts'
import { loadGrain, put, skin, source } from '../actors.ts'
import { surface } from '../city.ts'
import type { Maps, Textured } from '../city.ts'
import { rock } from '../debris.ts'
import { HOT } from '../glsl.ts'
import type { Lighting } from '../light.ts'
import type { Loader } from '../load.ts'

const TONES: Record<string, [Triple, number]> = {
  thrust: [[1, 0.45, 0.12], 3.5],
  charge: [[0.2, 0.7, 1], 3.5],
  nav: [[0.2, 1, 0.55], 5],
  navR: [[1, 0.15, 0.1], 6],
  foe: [[1, 0.08, 0.04], 9],
  foeJet: [[1, 0.4, 0.1], 6],
}
const BASE = KIT.glows.map((n) => {
  const [c, k] = TONES[n] ?? [GLOW_COLOR[n] ?? [1, 1, 1], 4]
  return new Vector3(...c).multiplyScalar(k)
})

const SLOTS: Record<FoeKind, number> = { drone: 14, gunship: 4 }

export interface Cast {
  root: Group
  draw(g: Game, t: number, poses: Pose[]): void
}

function heap(
  mesh: InstancedMesh,
  heat: InstancedBufferAttribute | null,
): (h: Heap, stride: number, first: number) => void {
  const M = new Matrix4()
  const P = new Vector3()
  const Q = new Quaternion()
  const S = new Vector3()
  mesh.frustumCulled = false
  mesh.castShadow = true
  mesh.count = 0
  return (h, stride, first) => {
    let n = 0
    for (let i = first; i < h.bits.length; i += stride) {
      const b = h.bits[i]
      if (b.age > b.life) continue
      const k = clamp((b.life - b.age) / 1)
      M.compose(
        P.set(b.p.x, b.p.y, b.p.z),
        Q.set(b.q.x, b.q.y, b.q.z, b.q.w),
        S.set(b.size.x * k, b.size.y * k, b.size.z * k),
      )
      mesh.setMatrixAt(n, M)
      heat?.setX(n, b.heat)
      n++
    }
    mesh.count = n
    mesh.instanceMatrix.needsUpdate = true
    if (heat) heat.needsUpdate = true
  }
}

export async function loadCast(load: Loader, light: Lighting, maps: Map<Textured, Maps>, sharp: number): Promise<Cast> {
  const [gltf, grain] = await Promise.all([load.model('mech/kit.glb'), loadGrain(load, sharp)])
  const root = new Group()
  const kit = skin(
    gltf,
    KIT_LINKS.map((l) => l.shape),
    KIT.glows.length,
    light,
    grain,
    sharp,
  )
  root.add(kit.root)

  const squads = (['drone', 'gunship'] as FoeKind[]).map((kind) => {
    const slots = SLOTS[kind]
    const hurt = { per: 3, slots, values: new Array<number>(slots).fill(0) }
    const shapes = Array.from({ length: slots }, () => [kind, `${kind}Fan`, `${kind}Fan`]).flat()
    const s = skin(gltf, shapes, KIT.glows.length, light, grain, sharp, hurt)
    BASE.forEach((c, i) => s.tones[i + 1].copy(c))
    root.add(s.root)
    return { kind, slots, hurt, s, fan: kind === 'drone' ? KIT.foe.droneFan : KIT.foe.gunshipFan }
  })

  const stone = surface(maps, 'concrete')
  stone.color.setScalar(0.6)
  light.apply(stone, 'moving', {
    key: 'rubble',
    head: `${HOT}varying float vHeat;`,
    vertexHead: 'attribute float heat;varying float vHeat;',
    vertex: 'vHeat=heat;',
    glow: 'totalEmissiveRadiance+=hot(.65)*vHeat*smoothstep(.3,.7,cloud(localP.xy*6.+localP.z*4.))*2.5;',
  })
  const geo = rock()
  const heat = new InstancedBufferAttribute(new Float32Array(RUBBLE), 1)
  geo.setAttribute('heat', heat)
  const rocks = new InstancedMesh(geo, stone, RUBBLE)
  const tone = new Color()
  for (let i = 0; i < RUBBLE; i++) rocks.setColorAt(i, tone.setScalar(0.5 + hash(i, 9) * 0.7))
  root.add(rocks)
  const drawRocks = heap(rocks, heat)

  const scrap = skin(gltf, ['shard0'], KIT.glows.length, light, grain, sharp)
  const shards = [0, 1, 2].map((i) => {
    const g = source(gltf.scene, `shard${i}`).clone()
    g.setAttribute('circuit', g.getAttribute('_glow'))
    const m = new InstancedMesh(g, scrap.mesh.material, Math.ceil(SHARDS / 3))
    root.add(m)
    return heap(m, null)
  })
  scrap.tones[KIT.glows.indexOf('foeJet') + 1].set(1, 0.4, 0.1).multiplyScalar(5)

  return {
    root,
    draw(g, t, poses) {
      kit.bones.forEach((b, i) => put(b, poses[i]))
      BASE.forEach((c, i) => kit.tones[i + 1].copy(c).multiplyScalar(g.kitGlow[i]))
      for (const q of squads) {
        let n = 0
        for (const f of g.battle.foes) {
          if (f.kind !== q.kind || n >= q.slots) continue
          const b = q.s.bones
          put(b[n * 3], f)
          b[n * 3].scale.setScalar(f.size)
          for (const s of [1, -1]) {
            const bone = b[n * 3 + (s > 0 ? 1 : 2)]
            put(bone, {
              p: add(f.p, rotate(f.q, v3(q.fan[0] * s * f.size, q.fan[1] * f.size, q.fan[2] * f.size))),
              q: multiply(f.q, axisAngle(Y, t * 40 * s + f.seed)),
            })
            bone.scale.setScalar(f.size)
          }
          q.hurt.values[n] = f.flash
          n++
        }
        for (let i = n * 3; i < q.slots * 3; i++) {
          q.s.bones[i].scale.setScalar(0)
          q.s.bones[i].position.set(0, -500, 0)
        }
      }
      drawRocks(g.rubble, 1, 0)
      shards.forEach((d, i) => d(g.shards, 3, i))
    },
  }
}
