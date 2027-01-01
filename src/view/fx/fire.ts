import { LinearFilter, Vector2, Vector3, Vector4 } from 'three'
import type { IUniform, Mesh } from 'three'
import { STEPS } from '../../sim/motion.ts'
import { dice } from '../../sim/random.ts'
import type { Fire } from '../../sim/types.ts'
import { HOT } from '../glsl.ts'
import type { Loader } from '../load.ts'
import { cards, overlay } from './common.ts'
import B from './fire.json' with { type: 'json' }

const N = B.frames.toFixed(1)

const VERT = `
attribute vec4 aFoot,aForm,aWhen;
uniform float clock;uniform vec4 uPic[2],uMove[2];uniform vec3 uView[2];uniform vec4 steps[${STEPS.length}];
varying vec2 vUv;varying vec3 vP;flat varying vec4 vCell,vShift;flat varying vec3 vPic;varying float vMix,vGain,vDeep,vSize;
void main(){
  int k=int(aFoot.w+.5);vec4 pic=uPic[k],mov=uMove[k];vec3 view=uView[k];
  vec3 foot=aFoot.xyz;float size=aForm.x;float gain=aForm.w;
  if(aWhen.x>0.){float a=clock-aWhen.x;gain*=smoothstep(0.,.25,a)*(.35+.65*exp(-max(a,0.)*.5));size*=.6+.4*smoothstep(0.,.4,a);}
  else if(foot.y<1.)for(int i=0;i<${STEPS.length};i++){float a=clock-steps[i].z;if(a<0.)continue;
    float near=1.-smoothstep(2.,7.,length(foot.xz-steps[i].xy));
    gain*=1.-near*.85;size*=1.+near*.6*exp(-a*3.);}
  vec2 to=cameraPosition.xz-foot.xz;to/=max(length(to),.01);
  vec2 q=position.xy+vec2(0.,.5);
  vec3 p=foot+vec3(to.y,0.,-to.x)*position.x*view.x*size+vec3(0.,(q.y*view.y-${B.low.toFixed(3)}-.08)*size*aForm.z,0.);
  p.x+=q.y*q.y*size*.25;
  float n=clock*${B.fps.toFixed(1)}/sqrt(max(size,.5))*1.3+aForm.y*${N},i=floor(n),a=mod(i,${N}),b=mod(i+1.,${N});
  vMix=n-i;vPic=vec3(pic.xy,view.z);
  vCell=vec4(mod(a,pic.w)*pic.x,pic.z+floor(a/pic.w)*pic.y,mod(b,pic.w)*pic.x,pic.z+floor(b/pic.w)*pic.y);
  vShift=vec4(mod(a,mov.w)*mov.x*2.,mov.z+floor(a/mov.w)*mov.y,mov.xy);
  vUv=vec2(position.x*aWhen.y+.5,q.y);vP=p;vGain=gain;vSize=size;
  vec4 mv=viewMatrix*vec4(p,1.);vDeep=-mv.z;
  gl_Position=gain<.01?vec4(2.,2.,2.,1.):projectionMatrix*mv;
}`

const FRAG = `
${HOT}
uniform sampler2D book;uniform vec2 bookSize;uniform float blaze;
varying vec2 vUv;varying vec3 vP;flat varying vec4 vCell,vShift;flat varying vec3 vPic;varying float vMix,vGain,vDeep,vSize;
float at(vec2 cell,vec2 q,vec2 size){return texture2D(book,(cell+clamp(vec2(q.x,1.-q.y)*size,vec2(1.),size-1.))/bookSize).r;}
void main(){
  vec2 m=(vec2(at(vShift.xy,vUv,vShift.zw),at(vShift.xy+vec2(vShift.z,0.),vUv,vShift.zw))*2.-1.)*vPic.z;
  float g=mix(at(vCell.xy,vUv-m*vMix,vPic.xy),at(vCell.zw,vUv+m*(1.-vMix),vPic.xy),vMix);
  g*=smoothstep(0.,.06,vUv.x)*smoothstep(1.,.94,vUv.x)*smoothstep(1.,.82,vUv.y)*smoothstep(0.,.12,vUv.y);
  g*=min(vGain,1.)*soften(vDeep+vSize*.3,vSize*.5+.3)*smoothstep(1.,5.,vDeep);
  if(g<.02)discard;
  float keep=mix(1.,airKeep(cameraPosition,vP),.7);
  gl_FragColor=vec4(hot(.14+.74*g)*smoothstep(.04,.32,g)*blaze*keep*max(vGain,.6),.6*g*g*keep);
}`

export async function createFire(
  load: Loader,
  shared: Record<string, IUniform>,
  fires: readonly Fire[],
  scripted = true,
): Promise<Mesh> {
  const book = await load.texture('fx/fire.webp')
  book.flipY = false
  book.generateMipmaps = false
  book.minFilter = LinearFilter
  book.needsUpdate = true
  const rows = { aFoot: [] as number[], aForm: [] as number[], aWhen: [] as number[] }
  const r = dice(404)
  const add = (
    kind: number,
    x: number,
    y: number,
    z: number,
    size: number,
    tall: number,
    gain: number,
    when = 0,
  ): void => {
    rows.aFoot.push(x, y, z, kind)
    rows.aForm.push(size, r(), tall, gain)
    rows.aWhen.push(when, r() < 0.5 ? -1 : 1, 0, 0)
  }
  for (const f of fires) {
    const [x, y, z] = f.at
    const s = f.size / 1.5
    const spread = (f.spread ?? 1) * f.size * 0.4
    if (f.power === 0) {
      add(0, x, y - 4, z, s * 1.3, 1.1, 0.9)
      continue
    }
    const ground = y < 0.1 && (f.spread ?? 1) > 2
    const inside = Math.abs(x) > 17
    const count = ground ? 6 : inside ? 2 : Math.round(2 + (f.spread ?? 1) * 2)
    if (!ground) add(0, x, y, z, s * (inside ? 1 : 1.3), 1.15, 1)
    for (let i = 0; i < count; i++) {
      const a = r(0, 6.28)
      const d = Math.sqrt(r()) * spread * (ground ? 1.8 : 1)
      const tongue = r() < 0.4
      const k = 1 - (d / (spread * 2)) * 0.6
      add(
        tongue ? 1 : 0,
        x + Math.cos(a) * d * (inside ? 0.3 : 1),
        y,
        z + Math.sin(a) * d * (ground ? 0.7 : 1),
        (tongue ? s * r(1.1, 1.9) : s * r(0.55, 0.95)) * k * (ground ? 0.65 : 1),
        r(0.9, 1.3),
        r(0.6, 1),
      )
    }
  }
  for (const st of scripted ? STEPS : [])
    for (let i = 0; i < 4; i++) {
      const a = r(0, 6.28)
      add(
        1,
        st.at.x + Math.cos(a) * r(2, 3),
        0,
        st.at.z + Math.sin(a) * r(3, 4),
        r(1, 1.6) * st.power,
        1.1,
        0.6,
        st.t + r(0, 0.2),
      )
    }
  const of = <T>(how: (o: typeof B.wide) => T): T[] => [B.wide, B.tongue].map(how)
  const mat = overlay(
    {
      ...shared,
      book: { value: book },
      bookSize: { value: new Vector2(B.size[0], B.size[1]) },
      blaze: { value: 1.0 },
      uPic: { value: of((o) => new Vector4(o.pic[0], o.pic[1], o.at, o.cols)) },
      uMove: { value: of((o) => new Vector4(o.movePic[0], o.movePic[1], o.moveAt, o.moveCols)) },
      uView: { value: of((o) => new Vector3(o.view[0], o.view[1], o.move)) },
      steps: { value: STEPS.map((s) => new Vector4(s.at.x, s.at.z, scripted ? s.t : 1e9, s.power)) },
    },
    VERT,
    FRAG,
  )
  return cards(rows, mat, 2)
}
