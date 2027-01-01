import { Data3DTexture, LinearFilter, Mesh, MeshStandardMaterial, SRGBColorSpace, Vector3, Vector4 } from 'three'
import type { IUniform, Material, Object3D, Texture, WebGLProgramParametersWithUniforms } from 'three'
import { FIRE_COLOR, strongest } from '../sim/lamps.ts'
import type { Triple, V3 } from '../sim/math.ts'
import type { Lamp } from '../sim/types.ts'
import { FLOOR } from '../world/build.ts'
import type { Grid } from '../world/build.ts'
import { AIR, NOISE } from './glsl.ts'
import type { Loader } from './load.ts'
import type { Sky } from './sky.ts'

export interface BakeInfo extends Grid {
  stamp: string
  atlas: number
  texelsPerMetre: number
  range: number
  fireRange: number
  scale: number
  fireScale: number
  bounceScale: number
  tint: Triple
  open: number
}

export type Lit = 'atlas' | 'floor' | 'still' | 'moving'

export interface Extra {
  key: string
  head?: string
  color?: string
  rough?: string
  normal?: string
  glow?: string
  after?: string
  body?: boolean
  swap?: [string, string][]
  vertexHead?: string
  vertex?: string
  uniforms?: Record<string, IUniform>
}

const LAMPS = 16

export interface Lighting {
  info: BakeInfo | null
  uniforms: Record<string, IUniform>
  apply(material: MeshStandardMaterial, lit: Lit, extra?: Extra): void
  applyAll(root: Object3D, lit: Lit, extra?: Extra): void
  shine(lamps: Lamp[], focus: V3, t: number): void
  touch: Vector4[]
  body: Vector4
}

export const LAMP_GLSL = `
uniform vec4 lampAt[${LAMPS}];uniform vec4 lampTone[${LAMPS}];uniform int lampCount;
float lampFall(float d2,float reach){float w=clamp(1.-pow(d2/(reach*reach),2.),0.,1.);return w*w/(d2+2.);}`

const COMMON = `
uniform float clock;uniform float liveFire;uniform vec4 gains;uniform vec4 tune;uniform vec4 shape;uniform vec3 fireTone;uniform vec4 touch[3];uniform vec4 bodyAt;
float flick(vec3 p){return .78+.3*soft(p.xz*.08+vec2(clock*2.1,clock*1.3))+.16*(soft(p.zy*.2+clock*5.)-.5);}
float contact(vec3 p){
  float s=1.;
  for(int i=0;i<3;i++){vec3 d=p-touch[i].xyz;float r=length(d.xz*vec2(1.,.7));
    float k=i==2?7.:2.6;s*=1.-touch[i].w*(1.-smoothstep(k*.3,k*1.3,r))*(1.-smoothstep(.5,3.,abs(d.y)));}
  return s;
}`

const FIELD = `
uniform highp sampler3D probeA,probeB,probeC,probeD;
uniform vec3 gridOrigin,gridSpacing,gridCounts,ambientTint;uniform vec4 scales;
vec3 cellOf(vec3 p){return (clamp((p-gridOrigin)/gridSpacing,vec3(0.),gridCounts-1.)+.5)/gridCounts;}
vec3 fieldAt(vec3 p,vec3 n,float direct,out vec3 warm,out float sky){
  vec3 u=cellOf(p);
  vec4 a=texture(probeA,u),b=texture(probeB,u),c=texture(probeC,u),d=texture(probeD,u);
  b*=b;d*=d;
  vec3 way=a.xyz*2.-1.;vec3 fw=c.xyz*2.-1.;float f=dot(n,fw);
  float bounce=max(c.w*c.w+d.z*f,0.)*scales.z;
  float lit=max(d.x+d.y*f,0.)*scales.y;
  warm=fireTone*(bounce+lit);
  vec3 amb=max(b.a*ambientTint+b.rgb*dot(n,way),vec3(0.));
  sky=dot(amb,vec3(.2126,.7152,.0722))/tune.z;
  return amb*scales.x*tune.y+fireTone*(bounce*gains.z+lit*direct)*gains.y*flick(p);
}`

const LIVE = (still: boolean, body: boolean): string => `
{
  float occ=1.;
  #ifdef USE_AOMAP
  occ=mix(1.,texture2D(aoMap,vAoMapUv).r,${body ? 'shape.x' : '.5'});
  #endif
  mat3 toView=mat3(viewMatrix);
  vec3 dif=vec3(0.),spe=vec3(0.),bnc=vec3(0.);
  for(int i=0;i<lampCount;i++){
    vec4 L=lampAt[i];
    vec3 dv=L.xyz-worldP;float d2=dot(dv,dv);if(d2>L.w*L.w)continue;
    vec4 T=lampTone[i];
    vec3 dir=dv*inversesqrt(max(d2,1e-4));
    bool fire=T.a>.5;
    vec3 col=T.rgb*lampFall(d2,L.w)*(fire?liveFire:1.);
    ${
      body
        ? `if(fire){vec3 off=worldP-bodyAt.xyz;
    float through=dot(off,dir);
    col*=mix(1.,smoothstep(-3.5,1.5,through+.8),shape.y*(1.-smoothstep(bodyAt.w*.6,bodyAt.w,length(off.xz))));}`
        : ''
    }
    vec3 vd=toView*dir;
    float nl=dot(geometryNormal,vd);
    if(nl>0.){
      vec3 e=col*nl;
      spe+=min(e*BRDF_GGX(vd,geometryViewDir,geometryNormal,material),vec3(30.));
      ${still ? 'if(!fire)' : ''}dif+=e;
    }
    if(!fire){
      vec3 up=normalize(vec3(dv.x,-abs(dv.y)-2.,dv.z));
      float wrap=.35+.65*max(dot(worldN,up)*.5+.5,0.);
      bnc+=T.rgb*(wrap/(d2*.5+12.))*clamp(1.-d2/(L.w*L.w),0.,1.);
    }
  }
  vec3 alb=RECIPROCAL_PI*material.diffuseColor;
  reflectedLight.directSpecular+=spe*occ;
  reflectedLight.directDiffuse+=dif*alb*occ;
  reflectedLight.indirectDiffuse+=bnc*vec3(1.,.85,.75)*.16*gains.w*alb;
}`

function volume(data: ArrayBuffer, i: number, counts: Triple): Data3DTexture {
  const [x, y, z] = counts
  const n = x * y * z * 4
  const t = new Data3DTexture(new Uint8Array(data, i * n, n), x, y, z)
  t.minFilter = t.magFilter = LinearFilter
  t.needsUpdate = true
  return t
}

interface Bake {
  info: BakeInfo
  maps: Texture[]
  data: ArrayBuffer
}

async function loadBake(load: Loader, stamp: string): Promise<Bake | null> {
  try {
    const info = await load.json<BakeInfo>('world/light.json')
    if (info.stamp !== stamp) console.warn('The baked light is older than the city. Run tools/bake/build.sh.')
    const names = ['light', 'fire', 'floor', 'floorfire']
    const [maps, data] = await Promise.all([
      Promise.all(names.map((n) => load.texture(`world/${n}.webp`))),
      load.bytes('world/probes.bin'),
    ])
    const [x, y, z] = info.counts
    if (data.byteLength !== x * y * z * 16) throw Error('probes.bin has the wrong size')
    maps.forEach((m, i) => {
      if (i % 2 === 0) m.colorSpace = SRGBColorSpace
      m.generateMipmaps = false
      m.minFilter = LinearFilter
    })
    return { info, maps, data }
  } catch (e) {
    console.warn('No baked light:', e instanceof Error ? e.message : e)
    return null
  }
}

const OPEN = `
vec3 fieldAt(vec3 p,vec3 n,float direct,out vec3 warm,out float sky){
  vec3 c=fieldIn(p,n,direct,warm,sky);
  vec3 hi=gridOrigin+gridSpacing*(gridCounts-1.);
  vec3 o=max(max(gridOrigin-p,p-hi),vec3(0.));o.y=max(p.y-hi.y,0.);
  float k=smoothstep(0.,30.,length(o*vec3(1.5,1.,1.)));
  float low=exp(-max(p.y,0.)/45.);
  vec3 glowOut=fireTone*(.05+.1*low)*(.4+.6*clamp(.5-n.y*.5,0.,1.));
  vec3 amb=ambientTint*tune.z*(.55+.45*n.y)*scales.x*tune.y;
  warm=mix(warm,glowOut,k);sky=mix(sky,.8,k);
  return mix(c,amb+glowOut*gains.y*(.5+.5*direct),k);
}`

export async function loadLighting(load: Loader, sky: Sky, stamp: string, wide = false): Promise<Lighting> {
  const bake = await loadBake(load, stamp)
  const info = bake?.info ?? null
  const lampAt = Array.from({ length: LAMPS }, () => new Vector4())
  const lampTone = Array.from({ length: LAMPS }, () => new Vector4())
  const touch = [0, 1, 2].map(() => new Vector4(0, -100, 0, 0))
  const clock = { value: 0 }
  const lampCount = { value: 0 }
  const body = new Vector4(0, 8, 0, 9)
  const uniforms: Record<string, IUniform> = {
    ...sky.air,
    clock,
    liveFire: { value: 0.6 },
    lampCount,
    bodyAt: { value: body },
    mist: { value: new Vector4(1, 0.16, 1, 0.75) },
    shape: { value: new Vector4(0.8, 0.6, 0.75, 0.7) },
    lampAt: { value: lampAt },
    lampTone: { value: lampTone },
    touch: { value: touch },
    gains: { value: new Vector4(0.8, 0.7, 1.2, 0.8) },
    tune: { value: new Vector4(1, 1, info?.open ?? 0.07, 1) },
    fireTone: { value: new Vector3(...FIRE_COLOR) },
  }
  if (bake && info)
    Object.assign(uniforms, {
      probeA: { value: volume(bake.data, 0, info.counts) },
      probeB: { value: volume(bake.data, 1, info.counts) },
      probeC: { value: volume(bake.data, 2, info.counts) },
      probeD: { value: volume(bake.data, 3, info.counts) },
      gridOrigin: { value: new Vector3(...info.origin) },
      gridSpacing: { value: new Vector3(...info.spacing) },
      gridCounts: { value: new Vector3(...info.counts) },
      ambientTint: { value: new Vector3(...info.tint) },
      scales: { value: new Vector4(info.scale * 1.2, info.fireScale, info.bounceScale, info.fireRange) },
      baseMap: { value: bake.maps[0] },
      fireMap: { value: bake.maps[1] },
      floorMap: { value: bake.maps[2] },
      floorFire: { value: bake.maps[3] },
      floorBox: { value: new Vector4(FLOOR.x, FLOOR.z, FLOOR.w, FLOOR.d) },
    })
  const done = new Set<Material>()

  const apply = (m: MeshStandardMaterial, lit: Lit, extra?: Extra): void => {
    if (done.has(m)) return
    done.add(m)
    const mapped = lit === 'atlas' || lit === 'floor'
    const still = !!bake && lit !== 'moving'
    let gather = `vec3 warm=vec3(0.);iblIrradiance*=gains.x;`
    let head = ''
    if (bake && info) {
      head = wide ? FIELD.replace('vec3 fieldAt(', 'vec3 fieldIn(') + OPEN : FIELD
      if (mapped) {
        head += `uniform sampler2D baseMap,fireMap,floorMap,floorFire;uniform vec4 floorBox;varying vec2 vBake;`
        const read =
          lit === 'atlas'
            ? `vec3 base=texture2D(baseMap,vBake).rgb;vec2 fl=texture2D(fireMap,vBake).rg;`
            : `vec2 fu=(worldP.xz-floorBox.xy)/floorBox.zw;vec3 base=texture2D(floorMap,fu).rgb;vec2 fl=texture2D(floorFire,fu).rg;
               float inside=step(0.,fu.x)*step(fu.x,1.)*step(0.,fu.y)*step(fu.y,1.);base=mix(vec3(tune.z)*ambientTint*.6,base,inside);fl*=inside;`
        gather = `${read}
          base*=${info.range.toFixed(5)};fl=fl*fl*scales.w;
          float seen=clamp(dot(base,vec3(.2126,.7152,.0722))/tune.z,0.,1.);
          float shade=contact(worldP);
          vec3 relief=vec3(clamp(.55+.6*dot(worldN,normalize(geoN+vec3(0.,.6,0.))),.4,1.3));
          vec3 warm=fireTone*(fl.x+fl.y);
          vec3 baked=(base*gains.x*tune.x+fireTone*(fl.x+fl.y*gains.z)*gains.y*flick(worldP))*relief;
          irradiance=baked*PI*shade;iblIrradiance=vec3(0.);
          radiance=radiance*mix(.2,.8,seen)*shade+warm*.12*gains.y;`
      } else
        gather = `vec3 warm;float sky;
          vec3 baked=fieldAt(worldP+geoN*1.2,worldN,${lit === 'still' ? '1.' : '0.'},warm,sky);
          float seen=clamp(sky,0.,1.);
          vec3 rv=inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix);
          vec3 w2;float s2;vec3 around=fieldAt(worldP+geoN*1.2,rv,0.,w2,s2);
          irradiance=baked*PI${extra?.body ? '*shape.z' : ''};iblIrradiance=vec3(0.);
          radiance=(radiance*mix(.35,1.,seen)+around*.4+w2*.04*gains.y)${extra?.body ? '*shape.w' : ''};`
    }
    m.customProgramCacheKey = () => `ironwake|${bake ? lit : 'open'}|${extra?.key ?? ''}`
    m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
      Object.assign(s.uniforms, uniforms, extra?.uniforms)
      const uv = bake && mapped
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 worldP;varying vec3 localP;varying vec3 localN;varying vec3 geoN;\n${uv ? 'attribute vec2 bakeUv;varying vec2 vBake;' : ''}\n${extra?.vertexHead ?? ''}`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\n${extra?.vertex ?? ''}\nlocalP=transformed;localN=objectNormal;${uv ? 'vBake=bakeUv;' : ''}`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          vec4 wp=vec4(transformed,1.);
          #ifdef USE_INSTANCING
          wp=instanceMatrix*wp;
          #endif
          worldP=(modelMatrix*wp).xyz;geoN=inverseTransformDirection(transformedNormal,viewMatrix);`,
        )
      let f = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 worldP;varying vec3 localP;varying vec3 localN;varying vec3 geoN;\n${NOISE}\n${AIR}\n${LAMP_GLSL}\n${COMMON}\n${head}\n${extra?.head ?? ''}`,
        )
        .replace('#include <color_fragment>', `#include <color_fragment>\n${extra?.color ?? ''}`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${extra?.rough ?? ''}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${extra?.normal ?? ''}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${extra?.glow ?? ''}`)
        .replace(
          '#include <lights_fragment_maps>',
          `#include <lights_fragment_maps>\nvec3 worldN=inverseTransformDirection(normal,viewMatrix);\n${gather}\n${LIVE(still, !!extra?.body)}`,
        )
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${extra?.after ?? ''}`)
        .replace(
          '#include <fog_fragment>',
          `{vec3 sight=normalize(worldP-cameraPosition);gl_FragColor.rgb=mix(airTone(sight),gl_FragColor.rgb,airKeep(cameraPosition,worldP));}`,
        )
      for (const [a, b] of extra?.swap ?? []) f = f.replace(a, b)
      s.fragmentShader = f
    }
    m.needsUpdate = true
  }

  return {
    info,
    uniforms,
    touch,
    body,
    apply,
    applyAll(root, lit, extra) {
      root.traverse((o) => {
        if (!(o instanceof Mesh)) return
        const list = (Array.isArray(o.material) ? o.material : [o.material]) as Material[]
        for (const m of list) if (m instanceof MeshStandardMaterial) apply(m, lit, extra)
      })
    },
    shine(lamps, focus, t) {
      clock.value = t
      const pick = strongest(lamps, focus, LAMPS)
      lampCount.value = pick.length
      for (let i = 0; i < LAMPS; i++) {
        const l = pick[i]
        if (!l) {
          lampAt[i].set(0, 0, 0, 0)
          lampTone[i].set(0, 0, 0, 0)
          continue
        }
        lampAt[i].set(l.at.x, l.at.y, l.at.z, l.reach)
        lampTone[i].set(l.color[0] * l.power, l.color[1] * l.power, l.color[2] * l.power, l.fixed ? 1 : 0)
      }
    },
  }
}
