import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, Vector3 } from 'three'
import type { IUniform } from 'three'
import type { Triple, V3 } from '../../sim/math.ts'
import { overlay } from '../fx/common.ts'

const VERT = `
attribute vec3 way;attribute vec4 info;
uniform vec4 form;
varying vec4 vI;varying float vDeep;varying float vEnd;
void main(){
  vec3 toEye=normalize(cameraPosition-position);
  vec3 ax=normalize(way+vec3(1e-5));
  vec3 sd=cross(ax,toEye);float l=length(sd);sd=l>1e-3?sd/l:vec3(1.,0.,0.);
  float w=form.x*(1.+sqrt(info.y)*form.y);
  vec4 c=viewMatrix*vec4(position+sd*info.x*w,1.);
  vI=info;vDeep=-c.z;vEnd=l;
  gl_Position=projectionMatrix*c;
}`
const FRAG = `
uniform vec3 tone;uniform sampler2D grain;uniform vec4 form;
varying vec4 vI;varying float vDeep;varying float vEnd;
void main(){
  float x=vI.x;float age=vI.y;
  float n=texture2D(grain,vec2(x*.18+vI.w*.37,vI.w*.05)).g;
  float n2=texture2D(grain,vec2(x*.35,vI.w*.13+.3)).r;
  float d=abs(x)+(n-.5)*.6*age;
  float prof=exp(-d*d*3.5)*(1.-smoothstep(.6,1.,abs(x)));
  float fade=vI.z*smoothstep(0.,.04,age)*(1.-smoothstep(.5,1.,age))*smoothstep(8.,30.,vDeep)*soften(vDeep,3.);
  fade*=mix(.35,1.,smoothstep(.1,.5,vEnd));
  float heat=exp(-age*12.)*form.z;
  vec3 fire=mix(tone,vec3(1.,.7,.45),exp(-age*30.)*.6)*heat*prof*fade*(.5+n2);
  float smoke=prof*fade*form.w*smoothstep(.2,.8,n*.7+n2*.5+.3-age*.5)*smoothstep(.02,.25,age);
  vec3 haze=vec3(.05,.045,.045)+tone*heat*.3;
  gl_FragColor=vec4(fire+haze*smoke,smoke*.6);
}`

interface Knot {
  p: V3
  t: number
  k: number
  s: number
}

interface Trail {
  mesh: Mesh
  push(p: V3, t: number, k: number): void
  draw(t: number): void
}

interface TrailLook {
  tone: Triple
  width: number
  grow: number
  life: number
  heat: number
  haze: number
}

export function createTrail(shared: Record<string, IUniform>, look: TrailLook): Trail {
  const N = 80
  const { life } = look
  const knots: Knot[] = []
  const pos = new BufferAttribute(new Float32Array(N * 6), 3).setUsage(DynamicDrawUsage)
  const way = new BufferAttribute(new Float32Array(N * 6), 3).setUsage(DynamicDrawUsage)
  const info = new BufferAttribute(new Float32Array(N * 8), 4).setUsage(DynamicDrawUsage)
  const g = new BufferGeometry()
  g.setAttribute('position', pos)
  g.setAttribute('way', way)
  g.setAttribute('info', info)
  const idx: number[] = []
  for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  g.setIndex(idx)
  const mesh = new Mesh(
    g,
    overlay(
      {
        ...shared,
        tone: { value: new Vector3(...look.tone) },
        form: { value: [look.width, look.grow, look.heat, look.haze] },
      },
      VERT,
      FRAG,
    ),
  )
  mesh.frustumCulled = false
  mesh.renderOrder = 5
  let run = 0
  return {
    mesh,
    push(p, t, k) {
      if (k <= 0 && !knots.some((q) => q.k > 0)) {
        knots.length = 0
        return
      }
      const prev = knots[0]
      if (prev) run += Math.hypot(p.x - prev.p.x, p.y - prev.p.y, p.z - prev.p.z)
      const knot = { p: { ...p }, t, k, s: run }
      if (knots.length > 1 && t - knots[1].t < life / (N - 2)) knots[0] = knot
      else {
        knots.unshift(knot)
        if (knots.length > N) knots.pop()
      }
    },
    draw(t) {
      while (knots.length && t - knots[knots.length - 1].t > life) knots.pop()
      const n = knots.length
      g.setDrawRange(0, Math.max(0, n - 1) * 6)
      mesh.visible = n > 1
      if (n < 2) return
      for (let i = 0; i < n; i++) {
        const a = knots[Math.max(0, i - 2)].p
        const b = knots[Math.min(n - 1, i + 2)].p
        const q = knots[i]
        const age = Math.min(1, Math.max(0, (t - q.t) / life))
        const k = q.k * (i === n - 1 ? 0 : 1)
        for (let s = 0; s < 2; s++) {
          pos.setXYZ(i * 2 + s, q.p.x, q.p.y, q.p.z)
          way.setXYZ(i * 2 + s, b.x - a.x, b.y - a.y, b.z - a.z)
          info.setXYZW(i * 2 + s, s ? 1 : -1, age, k, q.s)
        }
      }
      pos.needsUpdate = way.needsUpdate = info.needsUpdate = true
    },
  }
}
