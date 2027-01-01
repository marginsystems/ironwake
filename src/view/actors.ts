import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  RepeatWrapping,
  Skeleton,
  SkinnedMesh,
  Vector3,
} from 'three'
import type { InterleavedBufferAttribute, Object3D, Texture } from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { GLOW_COLOR } from '../sim/lamps.ts'
import type { Pose } from '../sim/math.ts'
import { LINKS, PIECES } from '../sim/rig.ts'
import type { Machine } from '../sim/rig.ts'
import { GLOWS } from '../sim/systems.ts'
import type { Extra, Lighting } from './light.ts'
import type { Loader } from './load.ts'

interface Mech {
  root: Group
  mesh: SkinnedMesh
  triangles: number
  place(m: Machine, glow: Float32Array): void
}

const SHINE: Record<string, number> = { core: 5, eyes: 7, vents: 5, lamps: 7, beacon: 12 }

type Attr = BufferAttribute | InterleavedBufferAttribute

export function source(root: Object3D, name: string): BufferGeometry {
  const o = root.getObjectByName(name)
  if (!(o instanceof Mesh)) throw Error(`mech.glb has no part ${name}`)
  return o.geometry as BufferGeometry
}

function copy(from: Attr, to: Float32Array, at: number, n: number): void {
  for (let i = 0; i < from.count; i++) for (let k = 0; k < n; k++) to[(at + i) * n + k] = from.getComponent(i, k)
}

function checkAxes(root: Object3D): void {
  const want: [string, number[]][] = [
    ['axis_x', [1, 0, 0]],
    ['axis_y', [0, 2, 0]],
    ['axis_z', [0, 0, 3]],
  ]
  for (const [n, p] of want) {
    const o = root.getObjectByName(n)
    if (!o || o.position.distanceTo(new Vector3(...p)) > 1e-4) throw Error(`mech.glb: ${n} is out of place`)
  }
}

interface Grain {
  detail: Texture
  grain: Texture
}

interface Skin {
  root: Group
  mesh: SkinnedMesh
  bones: Bone[]
  tones: Vector3[]
  triangles: number
}

export async function loadGrain(load: Loader, sharp: number): Promise<Grain> {
  const [detail, grain] = await Promise.all([load.texture('mech/detail.webp'), load.texture('mech/detail_normal.webp')])
  for (const t of [detail, grain]) {
    t.wrapS = t.wrapT = RepeatWrapping
    t.anisotropy = sharp
  }
  return { detail, grain }
}

interface Hurt {
  per: number
  slots: number
  values: number[]
}

export function skin(
  gltf: GLTF,
  shapes: string[],
  circuits: number,
  light: Lighting,
  maps: Grain,
  sharp: number,
  hurt?: Hurt,
): Skin {
  checkAxes(gltf.scene)
  const { detail, grain } = maps
  const parts = shapes.map((s) => source(gltf.scene, s))
  const nv = parts.reduce((n, g) => n + g.getAttribute('position').count, 0)
  const ni = parts.reduce((n, g) => n + (g.index?.count ?? 0), 0)
  const pos = new Float32Array(nv * 3)
  const nor = new Float32Array(nv * 3)
  const uv = new Float32Array(nv * 2)
  const glow = new Float32Array(nv)
  const skin = new Uint16Array(nv * 4)
  const weight = new Float32Array(nv * 4)
  const index = new Uint32Array(ni)
  let v = 0
  let f = 0
  parts.forEach((g, b) => {
    const p = g.getAttribute('position')
    copy(p, pos, v, 3)
    copy(g.getAttribute('normal'), nor, v, 3)
    copy(g.getAttribute('uv'), uv, v, 2)
    copy(g.getAttribute('_glow'), glow, v, 1)
    for (let i = 0; i < p.count; i++) {
      skin[(v + i) * 4] = b
      weight[(v + i) * 4] = 1
    }
    const idx = g.index
    if (idx) for (let i = 0; i < idx.count; i++) index[f++] = idx.getX(i) + v
    v += p.count
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(pos, 3))
  g.setAttribute('normal', new BufferAttribute(nor, 3))
  g.setAttribute('uv', new BufferAttribute(uv, 2))
  g.setAttribute('circuit', new BufferAttribute(glow, 1))
  g.setAttribute('skinIndex', new BufferAttribute(skin, 4))
  g.setAttribute('skinWeight', new BufferAttribute(weight, 4))
  g.setIndex(new BufferAttribute(index, 1))

  const first = gltf.scene.getObjectByName(shapes[0]) as Mesh
  const src = first.material as MeshStandardMaterial
  const mat = new MeshStandardMaterial({
    map: src.map,
    normalMap: src.normalMap,
    roughnessMap: src.roughnessMap,
    metalnessMap: src.metalnessMap,
    aoMap: src.aoMap,
    roughness: 1,
    metalness: 1,
  })
  mat.normalScale.copy(src.normalScale)
  for (const t of [mat.map, mat.normalMap, mat.roughnessMap]) if (t) t.anisotropy = sharp

  const tones = Array.from({ length: circuits + 1 }, () => new Vector3())
  const extra: Extra = {
    key: hurt ? `foes${hurt.slots}` : circuits === GLOWS.length ? 'mech' : `mech${circuits}`,
    body: !hurt,
    uniforms: {
      circuits: { value: tones },
      detail: { value: detail },
      grain: { value: grain },
      ...(hurt ? { hurt: { value: hurt.values } } : {}),
    },
    vertexHead: `attribute float circuit;varying float vCircuit;${hurt ? `uniform float hurt[${hurt.slots}];varying float vHurt;` : ''}`,
    vertex: `vCircuit=circuit;${hurt ? `vHurt=hurt[int(skinIndex.x+.5)/${hurt.per}];` : ''}`,
    head: `uniform vec3 circuits[${tones.length}];uniform sampler2D detail,grain;varying float vCircuit;vec3 tw;vec3 tn;vec3 dt;${hurt ? 'varying float vHurt;' : ''}`,
    color: `tn=normalize(localN);tw=pow(abs(tn),vec3(4.));tw/=dot(tw,vec3(1.));
      vec3 tp=localP*.9;
      dt=texture2D(detail,tp.zy).rgb*tw.x+texture2D(detail,tp.xz).rgb*tw.y+texture2D(detail,tp.xy).rgb*tw.z;
      diffuseColor.rgb*=.62+.5*dt.r;`,
    rough: `roughnessFactor=clamp(roughnessFactor*.85+(dt.b-.45)*.25+(dt.r-.35)*.3,.06,1.);
      if(vCircuit>.5){diffuseColor.rgb=vec3(.02);roughnessFactor=.2;metalnessFactor=0.;}`,
    normal: `vec2 gx=texture2D(grain,tp.zy).xy*2.-1.,gy=texture2D(grain,tp.xz).xy*2.-1.,gz=texture2D(grain,tp.xy).xy*2.-1.;
      vec2 bump=(gx*tw.x+gy*tw.y+gz*tw.z)*.35;
      normal=normalize(normal+vec3(bump,0.));`,
    glow: `int ci=int(vCircuit+.5);if(ci>0){float face=clamp(dot(normal,normalize(vViewPosition)),0.,1.);totalEmissiveRadiance+=circuits[ci]*(.75+.5*dt.r)*(.55+.6*face);}${hurt ? 'float rim=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);totalEmissiveRadiance+=vec3(1.,.55,.3)*vHurt*1.6+vec3(.9,.12,.05)*rim*rim*.7+vec3(.05,.012,.008);' : ''}`,
  }
  light.apply(mat, 'moving', extra)

  const bones = shapes.map(() => new Bone())
  const mesh = new SkinnedMesh(g, mat)
  const root = new Group()
  root.add(mesh, ...bones)
  mesh.bind(
    new Skeleton(
      bones,
      bones.map(() => new Matrix4()),
    ),
    new Matrix4(),
  )
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  return { root, mesh, bones, tones, triangles: ni / 3 }
}

export function put(b: Object3D, p: Pose): void {
  b.position.set(p.p.x, p.p.y, p.p.z)
  b.quaternion.set(p.q.x, p.q.y, p.q.z, p.q.w)
}

export async function loadMech(load: Loader, light: Lighting, sharp: number): Promise<Mech> {
  const [gltf, maps] = await Promise.all([load.model('mech/mech.glb'), loadGrain(load, sharp)])
  const shapes = [...LINKS.map((l) => l.shape), ...PIECES.map((p) => p.shape)]
  const { root, mesh, bones, tones, triangles } = skin(gltf, shapes, GLOWS.length, light, maps, sharp)
  const base = GLOWS.map((n) => new Vector3(...GLOW_COLOR[n]).multiplyScalar(SHINE[n] ?? 3.5))

  return {
    root,
    mesh,
    triangles,
    place(m, lit) {
      for (let i = 0; i < bones.length; i++) put(bones[i], i < LINKS.length ? m.poses[i] : m.parts[i - LINKS.length])
      base.forEach((c, i) => tones[i + 1].copy(c).multiplyScalar(lit[i]))
    },
  }
}
