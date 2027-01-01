import {
  BufferAttribute,
  CustomBlending,
  DataTexture,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  RGBAFormat,
  RepeatWrapping,
  ShaderMaterial,
} from 'three'
import type { IUniform } from 'three'
import { lerp, smooth } from '../../sim/math.ts'
import { dice } from '../../sim/random.ts'
import { AIR } from '../glsl.ts'
import { LAMP_GLSL } from '../light.ts'
import { DEPTH } from '../volume.ts'

export function noiseTexture(): DataTexture {
  const n = 256
  const roll = dice(9)
  const data = new Uint8Array(n * n * 4)
  const field = (cells: number, f: (u: number, v: number) => number): Float32Array =>
    Float32Array.from({ length: n * n }, (_, k) => f(((k % n) / n) * cells, (Math.floor(k / n) / n) * cells))
  const layer = (cells: number): Float32Array => {
    const g = Float32Array.from({ length: cells * cells }, () => roll())
    const at = (p: number, q: number): number => g[(q % cells) * cells + (p % cells)]
    return field(cells, (u, v) => {
      const i = Math.floor(u)
      const j = Math.floor(v)
      const a = smooth(u - i)
      const b = smooth(v - j)
      return lerp(lerp(at(i, j), at(i + 1, j), a), lerp(at(i, j + 1), at(i + 1, j + 1), a), b)
    })
  }
  const puffs = (cells: number): Float32Array => {
    const pts = Float32Array.from({ length: cells * cells * 2 }, () => roll())
    return field(cells, (u, v) => {
      let best = 9
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          const i = Math.floor(u) + di
          const j = Math.floor(v) + dj
          const k = (((j + cells) % cells) * cells + ((i + cells) % cells)) * 2
          best = Math.min(best, Math.hypot(i + pts[k] - u, j + pts[k + 1] - v))
        }
      return 1 - Math.min(1, best)
    })
  }
  const mixOf = (parts: [Float32Array, number][]): Float32Array => {
    const out = new Float32Array(n * n)
    for (const [l, w] of parts) for (let i = 0; i < out.length; i++) out[i] += l[i] * w
    let lo = 9
    let hi = -9
    for (const v of out) {
      lo = Math.min(lo, v)
      hi = Math.max(hi, v)
    }
    return out.map((v) => (v - lo) / (hi - lo))
  }
  const a = mixOf([
    [puffs(4), 0.45],
    [puffs(8), 0.25],
    [puffs(16), 0.12],
    [layer(8), 0.2],
    [layer(32), 0.1],
  ])
  const b = mixOf([
    [layer(4), 0.5],
    [layer(8), 0.25],
    [layer(16), 0.15],
    [layer(64), 0.1],
  ])
  const c = mixOf([
    [puffs(6), 0.4],
    [puffs(12), 0.3],
    [layer(24), 0.2],
    [layer(48), 0.1],
  ])
  for (let i = 0; i < n * n; i++) data.set([a[i] * 255, b[i] * 255, c[i] * 255, 255], i * 4)
  const t = new DataTexture(data, n, n, RGBAFormat)
  t.wrapS = t.wrapT = RepeatWrapping
  t.magFilter = LinearFilter
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

const SOFT = `
${DEPTH}
uniform vec2 screen;uniform float mirrored;
float behind(){return mirrored>.5?1e5:away(gl_FragCoord.xy/screen);}
float soften(float deep,float span){return clamp((behind()-deep)/span,0.,1.);}`

export const GATHER = `
${LAMP_GLSL}
vec3 lampsOn(vec3 p,vec3 n,float wrap){
  vec3 c=vec3(0.);
  for(int i=0;i<lampCount;i++){vec4 L=lampAt[i];if(L.w<=0.)continue;vec3 d=L.xyz-p;float d2=dot(d,d);if(d2>L.w*L.w)continue;
    float k=max((dot(n,d*inversesqrt(d2))+wrap)/(1.+wrap),0.);c+=lampTone[i].rgb*lampFall(d2,L.w)*k;}
  return c;
}`

export function overlay(
  uniforms: Record<string, IUniform>,
  vertexShader: string,
  fragmentShader: string,
): ShaderMaterial {
  return new ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader: `${SOFT}${AIR}\n${fragmentShader}`,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: DoubleSide,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: OneFactor,
    blendDstAlpha: OneMinusSrcAlphaFactor,
  })
}

export function cards(
  rows: Record<string, number[]>,
  material: ShaderMaterial,
  order: number,
): Mesh<InstancedBufferGeometry, ShaderMaterial> {
  const g = new InstancedBufferGeometry()
  g.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3),
  )
  g.setIndex([0, 1, 2, 0, 2, 3])
  let n = 0
  for (const [k, v] of Object.entries(rows)) {
    g.setAttribute(k, new InstancedBufferAttribute(new Float32Array(v), 4))
    n = v.length / 4
  }
  g.instanceCount = n
  const m = new Mesh(g, material)
  m.frustumCulled = false
  m.renderOrder = order
  return m
}
