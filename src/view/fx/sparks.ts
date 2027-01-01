import { DynamicDrawUsage } from 'three'
import type { IUniform, InstancedBufferAttribute, Mesh } from 'three'
import { SPARKS } from '../../sim/lamps.ts'
import { v3 } from '../../sim/math.ts'
import type { Triple, V3 } from '../../sim/math.ts'
import { CUES, STEPS, perform } from '../../sim/motion.ts'
import type { Motion } from '../../sim/motion.ts'
import { dice } from '../../sim/random.ts'
import { anchor, createMachine } from '../../sim/rig.ts'
import { WAKE, channels } from '../../sim/systems.ts'
import type { Fire } from '../../sim/types.ts'
import { HOT } from '../glsl.ts'
import { cards, overlay } from './common.ts'

const VERT = `
attribute vec4 iA,iB,iC;
uniform float clock;uniform vec2 screen;
${HOT}
varying vec2 vO;varying vec3 vC;varying float vDeep;
void main(){
  float kind=iC.z;float life=iB.w;float t=clock-iA.w;
  if(kind<.5)t=mod(t,life);
  if(t<0.||t>life){gl_Position=vec4(2.,2.,2.,1.);return;}
  float u=t/life;vec3 p,v;
  float seed=iC.w;
  if(kind<.5){
    vec3 sw=vec3(sin(t*1.3+seed*40.),sin(t*.9+seed*17.)*.4,cos(t*1.1+seed*23.));
    p=iA.xyz+iB.xyz*t+sw*(.3+t*.25);v=iB.xyz+sw;
  }else{
    float k=iC.y;float e=exp(-k*t);vec3 g=vec3(0.,-9.81,0.)/k;
    p=iA.xyz+(iB.xyz-g)*(1.-e)/k+g*t;v=(iB.xyz-g)*e+g;
    if(p.y<.03){p.y=.03+abs(p.y)*.08;v.y=abs(v.y)*.2;v.xz*=.3;}
  }
  vec4 c=viewMatrix*vec4(p,1.);
  vec3 vv=(viewMatrix*vec4(v,0.)).xyz;
  float sp=length(vv.xy);vec2 dir=sp>1e-3?vv.xy/sp:vec2(0.,1.);
  float px=-c.z*2./(projectionMatrix[1][1]*screen.y);
  float w=max(iC.x,px*1.2);
  float len=w+min(sp*(kind<.5?.05:.04),3.);
  c.xy+=dir*position.y*len+vec2(-dir.y,dir.x)*position.x*w;
  vO=position.xy*2.;vDeep=-c.z;
  float energy=min(1.,iC.x/w*1.5);
  float tw=.6+.4*sin(clock*(8.+seed*10.)+seed*90.);
  if(kind<.5)vC=hot(.5+.3*seed)*tw*smoothstep(0.,.1,u)*(1.-smoothstep(.5,1.,u))*1.5;
  else if(kind<1.5)vC=hot(.8-.45*u)*(1.-u*u)*2.4;
  else vC=mix(vec3(.6,.75,1.),vec3(1.,.55,.2),smoothstep(0.,.35,u))*(1.-u)*3.5;
  vC*=energy*smoothstep(1.,5.,-c.z);
  gl_Position=projectionMatrix*c;
}`
const FRAG = `
varying vec2 vO;varying vec3 vC;varying float vDeep;
void main(){float r=dot(vO,vO);if(r>1.||behind()<vDeep)discard;float k=(1.-r)*(1.-r);gl_FragColor=vec4(vC*k,0.);}`

export function createSparks(shared: Record<string, IUniform>, fires: readonly Fire[], motion: Motion | null): Mesh {
  const r = dice(1234)
  const rows = { iA: [] as number[], iB: [] as number[], iC: [] as number[] }
  const put = (p: V3, v: V3, born: number, life: number, size: number, drag: number, kind: number): void => {
    rows.iA.push(p.x, p.y, p.z, born)
    rows.iB.push(v.x, v.y, v.z, life)
    rows.iC.push(size, drag, kind, r())
  }
  for (const f of fires) {
    if (f.power === 0) continue
    const n = Math.round(f.size * 6 * Math.min(1.5, f.power))
    for (let i = 0; i < n; i++) {
      const life = r(2.5, 6)
      put(
        v3(f.at[0] + r(-0.5, 0.5) * f.size, f.at[1] + r(0, 0.8) * f.size, f.at[2] + r(-0.5, 0.5) * f.size),
        v3(r(0.2, 1.8), r(1.5, 4.5), r(-0.8, 0.8)),
        r(0, life),
        life,
        r(0.025, 0.06),
        0,
        0,
      )
    }
  }
  for (let i = 0; i < 160; i++) {
    const life = r(6, 12)
    put(
      v3(r(-18, 14), r(0, 18), r(-25, 55)),
      v3(r(0.5, 2.5), r(-0.3, 1.2), r(-0.6, 1)),
      r(0, life),
      life,
      r(0.025, 0.06),
      0,
      0,
    )
  }
  const spray = (
    at: V3,
    t: number,
    n: number,
    speed: number,
    kind: number,
    dir: V3,
    spread: number,
    span = 0.15,
  ): void => {
    for (let i = 0; i < n; i++) {
      const v = v3(
        (dir.x + r(-spread, spread)) * speed,
        (dir.y + r(-spread, spread)) * speed,
        (dir.z + r(-spread, spread)) * speed,
      )
      const k = r(0.3, 1.2)
      put(at, v3(v.x * k, v.y * k, v.z * k), t + r(0, span) * r(), r(0.5, 1.8), r(0.03, 0.07), r(0.5, 1.5), kind)
    }
  }
  if (!motion) {
    for (let i = 0; i < 260; i++) {
      const life = r(6, 12)
      put(
        v3(r(-18, 14), r(0, 24), r(40, 220)),
        v3(r(0.5, 2.5), r(-0.3, 1.2), r(-0.6, 1)),
        r(0, life),
        life,
        r(0.03, 0.07),
        0,
        0,
      )
    }
    return cards(rows, overlay(shared, VERT, FRAG), 4)
  }
  for (const a of SPARKS)
    spray(a.at, a.t, Math.round(70 * a.power), 7, 2, v3(-Math.sign(a.at.x) * 0.5, 0.2, 0), 0.9, 0.35)
  for (const s of STEPS)
    for (let i = 0; i < 80 * s.power; i++) {
      const a = r(0, 6.283)
      const sp = r(4, 16)
      put(
        v3(s.at.x + Math.cos(a) * 1.4, 0.2, s.at.z + Math.sin(a) * 2.2),
        v3(Math.cos(a) * sp, r(2, 11), Math.sin(a) * sp),
        s.t + r(0, 0.1),
        r(0.6, 2),
        r(0.03, 0.06),
        r(0.6, 1.4),
        1,
      )
    }
  const m = createMachine()
  const on = (t: number, link: string, at: Triple, n: number, kind: number, dir: V3): void => {
    perform(motion, m, t, channels(t))
    spray(anchor(m, link, at), t, Math.round(n * 0.6), 6, kind, dir, 0.8, 0.3)
  }
  on(WAKE.core, 'chest', [0, 2.9, 3.2], 90, 2, v3(0, -0.3, 0.8))
  on(WAKE.spine + 0.2, 'chest', [1.5, 1, 1.5], 60, 1, v3(0.5, -0.5, 0.5))
  on(WAKE.legs, 'shinL', [1, 0, 0.5], 70, 1, v3(0.8, 0.3, 0.3))
  on(WAKE.arms, 'foreR', [-0.8, 0, 0], 70, 1, v3(-0.8, 0.3, 0.3))
  on(WAKE.shoulders, 'shoulderL', [0.5, -0.5, 0.8], 70, 2, v3(0.6, 0, 0.6))
  on(CUES.rise + 0.5, 'hipR', [-1, 0, 0.5], 80, 1, v3(-0.8, 0.2, 0.4))
  on(CUES.rise + 2.7, 'shinR', [0, 0, 1], 120, 1, v3(0, 0.6, 0.5))
  on(CUES.release, 'handR', [0, -2, 0], 80, 1, v3(0, 0.8, 0))
  return cards(rows, overlay(shared, VERT, FRAG), 4)
}

interface Embers {
  mesh: Mesh
  put(p: V3, v: V3, born: number, life: number, size: number, drag: number, kind: number): void
  flush(): void
}

export function createEmbers(shared: Record<string, IUniform>, n: number): Embers {
  const blank = (): number[] => new Array<number>(n * 4).fill(0)
  const a = blank()
  const b = blank()
  for (let i = 0; i < n; i++) {
    a[i * 4 + 3] = -1e6
    b[i * 4 + 3] = 1
  }
  const c = blank().map((_, i) => (i % 4 === 2 || i % 4 === 1 ? 1 : 0))
  const mesh = cards({ iA: a, iB: b, iC: c }, overlay(shared, VERT, FRAG), 5)
  const [A, B, C] = ['iA', 'iB', 'iC'].map((k) =>
    (mesh.geometry.getAttribute(k) as InstancedBufferAttribute).setUsage(DynamicDrawUsage),
  )
  const r = dice(77)
  let i = 0
  let dirty = false
  return {
    mesh,
    put(p, v, born, life, size, drag, kind) {
      A.setXYZW(i, p.x, p.y, p.z, born)
      B.setXYZW(i, v.x, v.y, v.z, life)
      C.setXYZW(i, size, drag, kind, r())
      i = (i + 1) % n
      dirty = true
    },
    flush() {
      if (dirty) A.needsUpdate = B.needsUpdate = C.needsUpdate = true
      dirty = false
    },
  }
}
