import { PerspectiveCamera, Scene, Vector3 } from 'three'
import type { IUniform, Object3D } from 'three'
import { MECH } from '../sim/generated/mech.ts'
import { clamp, ramp, rotate, v3 } from '../sim/math.ts'
import type { V3 } from '../sim/math.ts'
import { LENGTH, readMotion } from '../sim/motion.ts'
import type { Motion } from '../sim/motion.ts'
import { anchor, joint } from '../sim/rig.ts'
import { GLOWS } from '../sim/systems.ts'
import type { Fire, Shot } from '../sim/types.ts'
import type { World } from '../sim/world.ts'
import { buildWorld } from '../world/build.ts'
import type { Built } from '../world/build.ts'
import { loadMech } from './actors.ts'
import { createCity, loadMaps } from './city.ts'
import type { Maps, Textured } from './city.ts'
import { createDebris } from './debris.ts'
import { noiseTexture } from './fx/common.ts'
import { createFire } from './fx/fire.ts'
import { plumes } from './fx/plumes.ts'
import { createSmoke } from './fx/smoke.ts'
import type { Smoke } from './fx/smoke.ts'
import { createSparks } from './fx/sparks.ts'
import { createLoader } from './load.ts'
import type { Loader } from './load.ts'
import { loadLighting } from './light.ts'
import type { Lighting } from './light.ts'
import { createOptics } from './optics.ts'
import type { Optics } from './optics.ts'
import { loadSky } from './sky.ts'
import type { Sky } from './sky.ts'
import { createStreet } from './street.ts'
import type { Scars } from './street.ts'

export interface Bench {
  loader: Loader
  light: Lighting
  maps: Map<Textured, Maps>
  shared: Record<string, IUniform>
  smoke: Smoke
  scene: Scene
  fx: Scene
  sharp: number
}

export interface Live {
  fires: Fire[]
  trim(world: Built): Built
  scars: Scars
  spare: number
  attach(b: Bench): Promise<void>
  focus(): V3
  beams(): number
  fade(): number
  before(): void
}

interface Loaded {
  world: Built
  motion: Motion
  stage(w: World): Stage
}

export interface Stats {
  calls: number
  triangles: number
  samples: number
  size: [number, number]
  mechTriangles: number
  puffs: number
  baked: boolean
  renderer: string
}

export interface Stage {
  optics: Optics
  light: Lighting
  sky: Sky
  camera: PerspectiveCamera
  layers: Record<string, Object3D>
  exposure: number
  resize(w: number, h: number): void
  draw(w: World, view?: Shot): void
  stats(): Stats
}

const toV = (v: V3, o = new Vector3()): Vector3 => o.set(v.x, v.y, v.z)

export async function loadScene(
  canvas: HTMLCanvasElement,
  base: string,
  progress: (k: number) => void,
  live?: Live,
): Promise<Loaded> {
  const loader = createLoader(base, progress)
  const optics = createOptics(canvas)
  const scene = new Scene()
  const fx = new Scene()
  const camera = new PerspectiveCamera(40, 16 / 9, 0.3, 2500)
  const sharp = Math.min(16, optics.renderer.capabilities.getMaxAnisotropy())
  const built = buildWorld()
  const world = live ? live.trim(built) : built
  const [bytes, sky, maps] = await Promise.all([
    loader.bytes('mech/motion.bin'),
    loadSky(loader, optics.renderer, scene),
    loadMaps(loader, sharp),
  ])
  const motion = readMotion(bytes)
  const light = await loadLighting(loader, sky, world.stamp, !!live)
  const grain = noiseTexture()
  const shared = {
    ...light.uniforms,
    ...optics.shared,
    grain: { value: grain },
    toMoon: { value: sky.toMoon },
    moonTone: { value: new Vector3(sky.moonLight.r, sky.moonLight.g, sky.moonLight.b) },
    skyTone: { value: new Vector3(...sky.info.skyIrradiance).multiplyScalar(0.6) },
  }
  optics.bind(shared, sky.moon)
  const fires = live ? [...world.fires, ...live.fires] : world.fires
  const script = live ? null : motion
  const [mech, city, fire, smoke] = await Promise.all([
    loadMech(loader, light, sharp),
    createCity(loader, light, world, maps),
    createFire(loader, shared, fires, !live),
    createSmoke(loader, shared, plumes(fires, script), live?.spare ?? 0),
  ])
  const street = createStreet(light, maps, optics.reflection, optics.mirror, live?.scars)
  scene.add(mech.root, city.root, street)
  const sparks = createSparks(shared, fires, script)
  fx.add(fire, smoke.mesh, sparks)
  if (live) await live.attach({ loader, light, maps, shared, smoke, scene, fx, sharp })

  return {
    world,
    motion,
    stage(w) {
      const debris = createDebris(light, maps, w.debris, w.plates)
      scene.add(debris.root)
      const focus = new Vector3()
      const feet = [joint('footL'), joint('footR')]
      const chest = joint('chest')
      const heads = MECH.lamps.filter((l) => l.glow === 'lamps')
      const lampIndex = GLOWS.indexOf('lamps')
      const gl = optics.renderer.getContext()
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER))
      const stage: Stage = {
        optics,
        light,
        sky,
        camera,
        layers: { mech: mech.root, city: city.root, street, fire, smoke: smoke.mesh, sparks, debris: debris.root },
        exposure: 1.6,
        resize(width, height) {
          optics.resize(width, height)
          camera.aspect = width / height
          camera.updateProjectionMatrix()
        },
        draw(now, view) {
          const s = view ?? now.shot
          toV(s.eye, camera.position)
          camera.up.set(0, 1, 0)
          camera.lookAt(toV(s.target))
          camera.rotateZ(s.roll)
          const aspect = camera.aspect
          camera.fov =
            aspect < 16 / 9 ? (Math.atan((Math.tan((s.fov * Math.PI) / 360) * 16) / 9 / aspect) * 360) / Math.PI : s.fov
          camera.updateProjectionMatrix()
          camera.updateMatrixWorld()
          mech.place(now.machine, now.glow)
          city.update(now.t)
          debris.update(now.t)
          const hip = now.machine.poses[0].p
          sky.follow(toV(hip, focus))
          light.shine(
            now.lamps,
            live ? live.focus() : v3(hip.x * 0.5 + s.target.x * 0.5, 6, hip.z * 0.6 + s.eye.z * 0.4),
            now.t,
          )
          feet.forEach((f, i) => {
            const p = now.machine.poses[f].p
            const o = live ? rotate(now.machine.poses[f].q, v3(0, 0, 0.7)) : v3(0, 0, 0.7)
            light.touch[i].set(p.x + o.x, 0, p.z + o.z, 0.7 * clamp(1 - (p.y - 1.5) / 3))
          })
          light.touch[2].set(hip.x, 0, hip.z, live ? 0.45 * clamp(1 - (hip.y - 10) / 10) : 0.45)
          light.body.set(hip.x, hip.y + 2, hip.z + 1, 10)
          const on = now.glow[lampIndex] * (live ? live.beams() : 1)
          heads.forEach((h, i) => {
            const p = anchor(now.machine, h.link, h.at)
            const way = rotate(now.machine.poses[chest].q, v3(Math.sign(h.at[0]) * 0.3, -0.5, 1))
            optics.beams.at[i].set(p.x, p.y, p.z, on * 0.5)
            const d = new Vector3(way.x, way.y, way.z).normalize()
            optics.beams.way[i].set(d.x, d.y, d.z, 0.965)
          })
          live?.before()
          smoke.update(now.t, camera)
          optics.draw(scene, fx, camera, street, {
            focus: s.focus,
            aperture: s.aperture,
            exposure: stage.exposure * s.exposure,
            fade: live ? live.fade() : view ? 0 : Math.max(1 - ramp(0, 1.2, now.t), ramp(LENGTH - 0.8, LENGTH, now.t)),
            shock: Math.min(1, now.quake),
            time: now.t,
            frame: Math.floor(now.t * 60),
          })
        },
        stats() {
          const i = optics.renderer.info.render
          return {
            calls: i.calls,
            triangles: i.triangles,
            samples: optics.samples,
            size: [optics.size.x, optics.size.y],
            mechTriangles: mech.triangles,
            puffs: smoke.count,
            baked: !!light.info,
            renderer: name,
          }
        },
      }
      optics.resize(640, 360)
      stage.draw(w)
      return stage
    },
  }
}
