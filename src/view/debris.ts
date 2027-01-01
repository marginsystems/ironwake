import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  DodecahedronGeometry,
  ExtrudeGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  Shape,
  Vector2,
  Vector3,
} from 'three'
import { chunkFrame } from '../sim/debris.ts'
import type { Chunk, Plate } from '../sim/debris.ts'
import { smooth } from '../sim/math.ts'
import { STEPS } from '../sim/motion.ts'
import { hash } from '../sim/random.ts'
import { surface } from './city.ts'
import type { Maps, Textured } from './city.ts'
import { HOT } from './glsl.ts'
import type { Lighting } from './light.ts'

interface Debris {
  root: Group
  update(t: number): void
}

export function rock(): BufferGeometry {
  const g = new DodecahedronGeometry(0.6, 0)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const k = Math.round(p.getX(i) * 100) * 7 + Math.round(p.getY(i) * 100) * 131 + Math.round(p.getZ(i) * 100)
    const s = 0.7 + hash(k, 3) * 0.6
    p.setXYZ(i, p.getX(i) * s, p.getY(i) * s, p.getZ(i) * s)
  }
  g.computeVertexNormals()
  return g
}

function plateMesh(p: Plate): BufferGeometry {
  const shape = new Shape(p.outline.map(([x, z]) => new Vector2(x, -z)))
  const g = new ExtrudeGeometry(shape, {
    depth: 0.4,
    bevelEnabled: true,
    bevelSize: 0.025,
    bevelThickness: 0.02,
    bevelSegments: 1,
  })
  g.rotateX(-Math.PI / 2).translate(0, -0.4, 0)
  const pos = g.getAttribute('position')
  const uv = g.getAttribute('uv')
  for (let i = 0; i < pos.count; i++)
    uv.setXY(i, (pos.getX(i) + p.centre[0]) / 3.2 + pos.getY(i) * 0.3, (pos.getZ(i) + p.centre[1]) / 3.2)
  return g
}

interface Slab {
  p: Plate
  first: number
  rest: Float32Array
  facing: Float32Array
  axis: Vector3
  angle: number
  shown: number
}

export function createDebris(light: Lighting, maps: Map<Textured, Maps>, chunks: Chunk[], plates: Plate[]): Debris {
  const root = new Group()
  const mat = surface(maps, 'concrete')
  mat.color.setScalar(0.6)
  const geo = rock()
  geo.setAttribute('heat', new InstancedBufferAttribute(new Float32Array(chunks.map((c) => c.hot)), 1))
  light.apply(mat, 'moving', {
    key: 'debris',
    head: `${HOT}varying float vHeat;`,
    vertexHead: 'attribute float heat;varying float vHeat;',
    vertex: 'vHeat=heat;',
    glow: 'totalEmissiveRadiance+=hot(.6)*vHeat*smoothstep(.4,.7,cloud(localP.xy*6.+localP.z*4.))*2.;',
  })
  const mesh = new InstancedMesh(geo, mat, chunks.length)
  mesh.frustumCulled = false
  mesh.castShadow = true
  const tone = new Color()
  chunks.forEach((_, i) => mesh.setColorAt(i, tone.setScalar(0.5 + hash(i, 9) * 0.7)))
  root.add(mesh)

  const slabMat = surface(maps, 'broken')
  slabMat.aoMap = null
  slabMat.color.setScalar(0.5)
  light.apply(slabMat, 'moving', {
    key: 'slab',
    color:
      'diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.33))),diffuseColor.rgb,.3)*mix(.5,1.,smoothstep(.5,.9,geoN.y));',
    rough: 'roughnessFactor=.75;',
  })
  let total = 0
  const uvs: number[] = []
  const slabs = plates.map((p): Slab => {
    const g = plateMesh(p)
    const rest = Float32Array.from(g.getAttribute('position').array)
    for (const u of g.getAttribute('uv').array) uvs.push(u)
    const slab = {
      p,
      first: total,
      rest,
      facing: Float32Array.from(g.getAttribute('normal').array),
      axis: new Vector3(p.tilt[0], 0, p.tilt[1]).normalize(),
      angle: Math.hypot(p.tilt[0], p.tilt[1]),
      shown: -1,
    }
    total += rest.length
    return slab
  })
  const slabPos = new BufferAttribute(new Float32Array(total).fill(-5), 3).setUsage(DynamicDrawUsage)
  const slabNor = new BufferAttribute(new Float32Array(total).fill(0.5), 3).setUsage(DynamicDrawUsage)
  const slabGeo = new BufferGeometry()
  slabGeo.setAttribute('position', slabPos)
  slabGeo.setAttribute('normal', slabNor)
  slabGeo.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
  const slabMesh = new Mesh(slabGeo, slabMat)
  slabMesh.receiveShadow = slabMesh.castShadow = true
  slabMesh.frustumCulled = false
  root.add(slabMesh)

  const M = new Matrix4()
  const P = new Vector3()
  const Q = new Quaternion()
  const Q2 = new Quaternion()
  const S = new Vector3()
  const zero = new Matrix4().makeScale(0, 0, 0)
  return {
    root,
    update(t) {
      chunks.forEach((c, i) => {
        const f = chunkFrame(c, t)
        if (f < 0) {
          mesh.setMatrixAt(i, zero)
          return
        }
        const a = Math.floor(f)
        const b = Math.min(a + 1, c.frames - 1)
        const k = f - a
        P.fromArray(c.path, a * 3).lerp(S.fromArray(c.path, b * 3), k)
        Q.fromArray(c.turn, a * 4).slerp(Q2.fromArray(c.turn, b * 4), k)
        mesh.setMatrixAt(i, M.compose(P, Q, S.set(c.size.x, c.size.y, c.size.z)))
      })
      mesh.instanceMatrix.needsUpdate = true
      let moved = false
      for (const s of slabs) {
        const age = Math.min(0.3, Math.max(0, t - STEPS[s.p.step].t - s.p.delay))
        if (age === s.shown) continue
        s.shown = age
        moved = true
        const pos = slabPos.array
        const nor = slabNor.array
        if (age === 0) {
          pos.fill(-5, s.first, s.first + s.rest.length)
          continue
        }
        const e = smooth(age / 0.12)
        const hop = Math.sin((age / 0.3) * Math.PI) * 0.05 * (1 + s.p.lift * 3)
        Q.setFromAxisAngle(s.axis, s.angle * e)
        const y = -0.08 + (0.07 + s.p.lift) * e + hop
        for (let i = 0; i < s.rest.length; i += 3) {
          P.fromArray(s.rest, i).applyQuaternion(Q)
          pos[s.first + i] = P.x + s.p.centre[0]
          pos[s.first + i + 1] = P.y + y
          pos[s.first + i + 2] = P.z + s.p.centre[1]
          P.fromArray(s.facing, i)
            .applyQuaternion(Q)
            .toArray(nor, s.first + i)
        }
      }
      if (moved) slabPos.needsUpdate = slabNor.needsUpdate = true
    },
  }
}
