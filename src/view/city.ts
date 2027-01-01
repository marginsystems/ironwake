import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  RepeatWrapping,
  SRGBColorSpace,
  SphereGeometry,
  Vector2,
} from 'three'
import type { Material, Texture } from 'three'
import { signal } from '../sim/lamps.ts'
import { PROPS, SIGNALS } from '../sim/site.ts'
import type { Prop, PropKind } from '../sim/types.ts'
import type { Built, Part } from '../world/build.ts'
import type { Surface } from '../world/mesh.ts'
import { HOT } from './glsl.ts'
import type { Extra, Lighting } from './light.ts'
import type { Loader } from './load.ts'

export type Maps = [Texture, Texture, Texture]
export type Textured = Exclude<Surface, 'dark' | 'pane' | 'ember'> | 'asphalt' | 'broken'

interface Look {
  gain: number
  grey?: number
  bump?: number
  metal?: number
}

const LOOKS: Record<Textured, Look> = {
  asphalt: { gain: 1 },
  broken: { gain: 1 },
  concrete: { gain: 2.2, grey: 0.6, bump: 1.3 },
  facade: { gain: 0.9, grey: 0.6 },
  brick: { gain: 0.75, grey: 0.45, bump: 1.3 },
  plaster: { gain: 1.5, grey: 0.5 },
  paving: { gain: 1, grey: 0.5 },
  rubble: { gain: 0.8, grey: 0.4, bump: 1.5 },
  grit: { gain: 0.9, grey: 0.4, bump: 1.4 },
  floor: { gain: 2.2, grey: 0.5 },
  rust: { gain: 1.6, grey: 0.2, metal: 0.4 },
  steel: { gain: 1.8, grey: 0.6, metal: 0.6 },
  sheet: { gain: 2.5, grey: 0.6, metal: 0.3 },
  shutter: { gain: 3, grey: 0.3, metal: 0.4 },
  scorch: { gain: 1 },
}

export async function loadMaps(load: Loader, sharp: number): Promise<Map<Textured, Maps>> {
  const one = async (path: string, color: boolean): Promise<Texture> => {
    const t = await load.texture(path)
    t.wrapS = t.wrapT = RepeatWrapping
    t.anisotropy = sharp
    if (color) t.colorSpace = SRGBColorSpace
    return t
  }
  const names = Object.keys(LOOKS) as Textured[]
  const sets = await Promise.all(
    names.map((n) =>
      Promise.all([
        one(`world/surfaces/${n}_color.webp`, true),
        one(`world/surfaces/${n}_normal.webp`, false),
        one(`world/surfaces/${n}_arm.webp`, false),
      ]),
    ),
  )
  return new Map(names.map((n, i) => [n, sets[i]]))
}

export function surface(maps: Map<Textured, Maps>, s: Textured): MeshStandardMaterial {
  const look = LOOKS[s]
  const [map, normalMap, arm] = maps.get(s) as Maps
  const m = new MeshStandardMaterial({
    map,
    normalMap,
    roughnessMap: arm,
    aoMap: arm,
    aoMapIntensity: 0.7,
    roughness: 1,
    metalness: look.metal ?? 0,
    color: new Color(look.gain, look.gain, look.gain),
  })
  m.normalScale = new Vector2(look.bump ?? 1, look.bump ?? 1)
  m.name = s
  return m
}

const WEATHER = `
float lum=dot(diffuseColor.rgb,vec3(.3,.59,.11));
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(lum),grey);
vec2 wp2=vec2(worldP.x+worldP.z,worldP.y);
float macro=cloud(wp2*.12+worldP.zx*.05);
float run=cloud(vec2(wp2.x*.9,wp2.y*.07));
diffuseColor.rgb*=mix(.55,1.25,macro)*mix(.7,1.05,smoothstep(.3,.65,run));`

const DAMP = `roughnessFactor=mix(roughnessFactor,.35,.45*(1.-smoothstep(0.,6.,worldP.y)));`

const EMBER: Extra = {
  key: 'ember',
  head: HOT,
  color: 'vec3 heat=vColor.rgb;diffuseColor.rgb=vec3(0.);',
  glow: `vec2 q=vec2(worldP.x+worldP.z,worldP.y);
    float n=cloud(q*.9+vec2(0.,-clock*1.6))*.65+cloud(q*2.7+vec2(3.,-clock*2.8))*.35;
    float lvl=max(heat.r,max(heat.g,heat.b));
    if(heat.b>heat.r*1.5)totalEmissiveRadiance=vec3(.5,.36,.22)*min(lvl,1.2)*.35*(.8+.2*sin(clock*3.+worldP.x));
    else if(heat.g<heat.r*.2)totalEmissiveRadiance=heat*1.6*smoothstep(.2,.8,sin(clock*2.5+worldP.x));
    else{float low=fract(worldP.y/3.8);float body=smoothstep(.25,.75,n)*(1.25-low*.7);
      totalEmissiveRadiance=hot(.3+.5*body*min(lvl,1.2))*(.25+1.1*body)*lvl;}`,
}

function geometry(p: Part): BufferGeometry {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(p.position, 3))
  g.setAttribute('normal', new BufferAttribute(p.normal, 3))
  g.setAttribute('uv', new BufferAttribute(p.uv, 2))
  g.setAttribute('color', new BufferAttribute(p.tint, 3))
  if (p.light.length) g.setAttribute('bakeUv', new BufferAttribute(p.light, 2))
  g.setIndex(new BufferAttribute(p.index, 1))
  return g
}

interface City {
  root: Group
  update(t: number): void
}

function plain(m: Material): MeshStandardMaterial {
  const s = m as MeshStandardMaterial
  const out = new MeshStandardMaterial({
    name: s.name,
    map: s.map,
    normalMap: s.normalMap,
    roughnessMap: s.roughnessMap,
    metalnessMap: s.metalnessMap,
    aoMap: s.aoMap,
    color: s.color,
    roughness: s.roughness,
    metalness: s.metalness,
    side: s.side,
  })
  if (s.normalScale) out.normalScale.copy(s.normalScale)
  return out
}

const CHAR: Extra = {
  key: 'char',
  head: HOT,
  color: `float ch=cloud(localP.xz*2.5+localP.y*3.);diffuseColor.rgb=mix(diffuseColor.rgb*.12,vec3(.05,.03,.02),ch*.6);`,
  rough: 'roughnessFactor=.8;metalnessFactor=.2;',
  glow: `float em=smoothstep(.62,.8,cloud(localP.zy*5.+clock*.3))*smoothstep(.3,1.,localP.y);totalEmissiveRadiance+=hot(.5)*em*.8;`,
}

async function props(load: Loader, light: Lighting, root: Group): Promise<void> {
  const kinds = [...new Set(PROPS.map((p) => p.kind))]
  const models = new Map(
    await Promise.all(kinds.map(async (k) => [k, (await load.model(`world/models/${k}.glb`)).scene] as const)),
  )
  const shared = new Map<Material, MeshStandardMaterial>()
  const reuse = (m: Material): MeshStandardMaterial => {
    let s = shared.get(m)
    if (!s) {
      s = plain(m)
      light.apply(s, 'still')
      shared.set(m, s)
    }
    return s
  }
  const holder = new Object3D()
  const put = (o: Object3D, p: Prop): void => {
    o.position.set(...p.at)
    o.rotation.set(p.pitch ?? 0, p.yaw, p.roll ?? 0, 'YXZ')
    o.updateMatrixWorld(true)
  }
  const many = new Map<PropKind, Prop[]>()
  for (const p of PROPS) {
    const model = models.get(p.kind) as Object3D
    if (p.kind !== 'sedan' && p.kind !== 'police') {
      many.set(p.kind, [...(many.get(p.kind) ?? []), p])
      continue
    }
    const car = model.clone(true)
    const burnt = p.burnt ?? 0
    car.traverse((o) => {
      if (!(o instanceof Mesh)) return
      const src = o.material as Material
      o.castShadow = o.receiveShadow = true
      if (src.name === 'Glass' && burnt > 0.6) {
        o.visible = false
        return
      }
      if (burnt > 0.6) {
        const m = plain(src)
        light.apply(m, 'still', CHAR)
        o.material = m
      } else if (src.name === 'Body' && (p.tint || burnt > 0)) {
        const m = plain(src)
        if (p.tint) m.color.setRGB(...p.tint).multiplyScalar(1.6)
        m.color.multiplyScalar(1 - burnt * 0.8)
        light.apply(m, 'still')
        o.material = m
      } else if (src.name === 'Glass') {
        const m = plain(src)
        m.color.setRGB(0.05, 0.05, 0.06)
        m.roughness = 0.08
        m.metalness = 0.6
        light.apply(m, 'still')
        o.material = m
      } else o.material = reuse(src)
    })
    put(car, p)
    root.add(car)
  }
  const mat = new Matrix4()
  for (const [k, list] of many) {
    const model = models.get(k) as Object3D
    model.updateMatrixWorld(true)
    model.traverse((o) => {
      if (!(o instanceof Mesh)) return
      const im = new InstancedMesh(o.geometry as BufferGeometry, reuse(o.material as Material), list.length)
      list.forEach((p, i) => {
        put(holder, p)
        im.setMatrixAt(i, mat.multiplyMatrices(holder.matrixWorld, o.matrixWorld))
      })
      im.castShadow = im.receiveShadow = true
      im.frustumCulled = false
      root.add(im)
    })
  }
}

export function shellMesh(p: Part, fixed: boolean, light: Lighting, maps: Map<Textured, Maps>): Mesh {
  let m: MeshStandardMaterial
  const lit = fixed ? 'atlas' : 'still'
  if (p.surface === 'ember') {
    m = new MeshStandardMaterial({ roughness: 1 })
    light.apply(m, 'still', EMBER)
  } else if (p.surface === 'dark') {
    m = new MeshStandardMaterial({ color: new Color(0.01, 0.01, 0.01), roughness: 1 })
    light.apply(m, lit)
  } else if (p.surface === 'pane') {
    m = new MeshStandardMaterial({
      color: new Color(0.02, 0.022, 0.025),
      roughness: 0.12,
      metalness: 0.7,
      side: DoubleSide,
    })
    light.apply(m, lit)
  } else {
    m = surface(maps, p.surface)
    const grey = LOOKS[p.surface].grey ?? 0
    light.apply(m, lit, {
      key: 'wall',
      head: 'uniform float grey;',
      uniforms: { grey: { value: grey } },
      color: WEATHER,
      rough: DAMP,
    })
  }
  m.vertexColors = true
  m.shadowSide = DoubleSide
  const mesh = new Mesh(geometry(p), m)
  mesh.castShadow = p.surface !== 'ember' && p.surface !== 'pane'
  mesh.receiveShadow = true
  mesh.matrixAutoUpdate = false
  return mesh
}

export async function createCity(
  load: Loader,
  light: Lighting,
  world: Built,
  maps: Map<Textured, Maps>,
): Promise<City> {
  const root = new Group()
  world.shell.forEach((p) => root.add(shellMesh(p, true, light, maps)))
  world.trim.forEach((p) => root.add(shellMesh(p, false, light, maps)))
  await props(load, light, root)

  const bulbs = SIGNALS.map((s) => {
    const g =
      s.kind === 'police'
        ? new BoxGeometry(0.46, 0.11, 0.17)
        : s.kind === 'lamp'
          ? new BoxGeometry(0.7, 0.06, 0.3)
          : s.kind === 'sign'
            ? new BoxGeometry(0.15, 1.2, 5)
            : new SphereGeometry(0.25, 12, 8)
    const m = new MeshBasicMaterial({ color: new Color(...s.color) })
    const mesh = new Mesh(g, m)
    mesh.position.set(...s.at)
    if (s.kind === 'police') {
      const car = PROPS.find((p) => p.kind === 'police' && Math.hypot(p.at[0] - s.at[0], p.at[2] - s.at[2]) < 1)
      mesh.rotation.y = car?.yaw ?? 0
    }
    if (s.kind === 'sign') {
      m.blending = AdditiveBlending
      m.transparent = true
    }
    root.add(mesh)
    return { s, m }
  })
  return {
    root,
    update(t) {
      for (const { s, m } of bulbs)
        m.color.setRGB(...s.color).multiplyScalar(0.02 + signal(s, t) * (s.kind === 'sign' ? 2 : 10))
    },
  }
}
