import {
  BackSide,
  Color,
  DirectionalLight,
  EquirectangularReflectionMapping,
  Mesh,
  PMREMGenerator,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  Vector4,
} from 'three'
import type { IUniform, Scene, WebGLRenderer } from 'three'
import type { Triple } from '../sim/math.ts'
import { AIR, NOISE } from './glsl.ts'
import type { Loader } from './load.ts'

export interface SkyInfo {
  range: number
  moon: Triple
  moonColor: Triple
  moonEnergy: number
  skyIrradiance: Triple
  horizon: Triple[]
}

export interface Sky {
  info: SkyInfo
  toMoon: Vector3
  moon: DirectionalLight
  moonLight: Color
  air: Record<string, IUniform>
  follow(at: Vector3): void
}

const MOON_GAIN = 3.2
const REACH = 42
const MAP = 4096

const DOME = `
varying vec3 way;
uniform sampler2D photo;uniform float range;uniform vec3 moonLight,toMoon;uniform vec4 dusk;
${AIR}${NOISE}
void main(){
  vec3 d=normalize(way);
  vec2 uv=vec2(atan(d.z,d.x)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.14159265+.5);
  vec2 dx=dFdx(uv),dy=dFdy(uv);
  dx.x-=floor(dx.x+.5);dy.x-=floor(dy.x+.5);
  vec3 c=textureGrad(photo,uv,dx,dy).rgb;
  c=c*c*range;
  float l=dot(c,vec3(.2126,.7152,.0722));
  c*=dusk.x*pow(max(l,.004)/.08,dusk.y);
  float s=max(dot(d,toMoon),0.);
  vec3 tx=normalize(cross(toMoon,vec3(0.,1.,0.)));vec3 ty=cross(tx,toMoon);
  vec2 mq=vec2(dot(d,tx),dot(d,ty))/.017;
  float mr=length(mq);
  float veil=clamp(1.25-l*9.,.25,1.);
  float disc=(1.-smoothstep(.93,1.,mr))*step(.9,s);
  float maria=.62+.5*cloud(mq*2.2+4.)-.25*smoothstep(.45,.7,cloud(mq*4.+9.));
  c+=moonLight*(disc*maria*(.75+.25*sqrt(max(1.-mr*mr,0.)))*1.5*veil+pow(s,900.)*.12+pow(s,60.)*.025);
  float keep=airKeep(vec3(0.,2.,0.),vec3(0.,2.,0.)+d*600.);
  gl_FragColor=vec4(mix(airTone(d),c,keep),1.);
}`

export async function loadSky(load: Loader, renderer: WebGLRenderer, scene: Scene): Promise<Sky> {
  const [info, photo, env] = await Promise.all([
    load.json<SkyInfo>('world/sky.json'),
    load.texture('world/sky.webp'),
    load.hdr('world/sky.hdr'),
  ])
  photo.wrapS = RepeatWrapping
  photo.anisotropy = 4
  env.mapping = EquirectangularReflectionMapping
  const pmrem = new PMREMGenerator(renderer)
  scene.environment = pmrem.fromEquirectangular(env).texture
  pmrem.dispose()
  env.dispose()

  const toMoon = new Vector3(...info.moon).normalize()
  const moon = new DirectionalLight(new Color(...info.moonColor), info.moonEnergy * MOON_GAIN)
  moon.castShadow = true
  moon.shadow.mapSize.set(MAP, MAP)
  Object.assign(moon.shadow.camera, { left: -REACH, right: REACH, top: REACH, bottom: -REACH, near: 1, far: 260 })
  moon.shadow.camera.updateProjectionMatrix()
  moon.shadow.bias = -0.0004
  moon.shadow.normalBias = 0.06
  moon.shadow.radius = 2
  scene.add(moon, moon.target)
  const moonLight = new Color(...info.moonColor).multiplyScalar(info.moonEnergy * MOON_GAIN)

  const air: Record<string, IUniform> = {
    air: { value: new Vector4(0.011, 0.045, 0.0012, 0) },
    airLow: { value: new Vector3(0.042, 0.019, 0.011) },
    airHigh: { value: new Vector3(0.012, 0.015, 0.026) },
    dusk: { value: new Vector4(0.55, 0.45, 0, 0) },
  }

  const dome = new Mesh(
    new SphereGeometry(1500, 48, 24),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: {
        ...air,
        photo: { value: photo },
        range: { value: info.range },
        moonLight: { value: moonLight },
        toMoon: { value: toMoon },
      },
      vertexShader: `varying vec3 way;void main(){way=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;}`,
      fragmentShader: DOME,
    }),
  )
  dome.frustumCulled = false
  dome.renderOrder = 10
  scene.add(dome)

  const right = new Vector3().crossVectors(new Vector3(0, 1, 0), toMoon).normalize()
  const up = new Vector3().crossVectors(toMoon, right)
  const texel = (2 * REACH) / MAP
  const c = new Vector3()
  return {
    info,
    toMoon,
    moon,
    moonLight,
    air,
    follow(at) {
      const a = Math.round(at.dot(right) / texel) * texel
      const b = Math.round(at.dot(up) / texel) * texel
      c.copy(right).multiplyScalar(a).addScaledVector(up, b).addScaledVector(toMoon, at.dot(toMoon))
      moon.target.position.copy(c)
      moon.position.copy(c).addScaledVector(toMoon, 140)
      moon.target.updateMatrixWorld()
    },
  }
}
