import { DynamicDrawUsage, InstancedInterleavedBuffer, InterleavedBufferAttribute } from 'three'
import type { Camera, IUniform, Mesh, Texture } from 'three'
import type { Triple, V3 } from '../../sim/math.ts'
import { HOT } from '../glsl.ts'
import type { Loader } from '../load.ts'
import { GATHER, cards, overlay } from './common.ts'

export const BURST = 0
export const ROLL = 1
export const WISP = 2
export const JET = 3

export interface Puff {
  kind: number
  at: V3
  vel: V3
  born: number
  life: number
  loop?: boolean
  size: [number, number]
  drag: number
  lift: number
  solid: number
  tint: Triple
  heat?: number
  under?: number
  turn: number
  spin?: number
  from?: number
  aim?: boolean
  stretch?: number
  tear?: number
}

const STRIDE = 28

const VERT = `
attribute vec4 iA,iB,iC,iD,iE,iF,iG;
uniform float clock;uniform vec3 toMoon,moonTone,skyTone;uniform vec4 mist;
${GATHER}
varying vec4 vCell,vQ;varying vec3 vR,vL,vT,vB,vF,vK,vP;varying vec4 vS;varying vec3 vZ;
vec3 side(vec3 p,vec3 n){vec3 l=lampsOn(p,n,.4)*mist.y;l=l/(1.+l*1.6);
  vec3 amb=mix(vec3(.09,.04,.018),skyTone*.8,n.y*.5+.5)*mist.x;
  return amb+moonTone*max(dot(n,toMoon)*.8+.2,0.)*.12+l;}
vec2 cell(float n){return n<23.5?vec2(mod(n,8.)/8.,floor(n/8.)*.25):vec2(mod(n-24.,16.)/16.,.75+floor((n-24.)/16.)*.125);}
void main(){
  float kind=iD.x,life=iB.w;float flags=iE.w;float loop=mod(flags,2.),aim=floor(flags/2.);
  float t=clock-iA.w;if(loop>.5)t=mod(t,life);
  float u=t/life;
  float e=(1.-exp(-iE.x*t))/iE.x;
  vec3 p=iA.xyz+iB.xyz*e+vec3(.6,iE.y,0.)*t*t/(1.+t*.5);
  float s=mix(iC.x,iC.y,1.-pow(1.-clamp(u,0.,1.),2.4));
  vec3 eye=normalize(cameraPosition-p);
  vec3 right=normalize(cross(vec3(0.,1.,0.),eye)+vec3(1e-5,0.,0.));vec3 up=cross(eye,right);
  float a=iC.z+iC.w*e;float flip=1.;
  vec2 from=vec2(.5);vec2 ext=vec2(1.);
  if(kind<.5){from.x=.33;if(aim>.5){vec2 d=vec2(dot(iB.xyz,right),dot(iB.xyz,up));a=atan(d.y,d.x)+iC.z*.15;}}
  if(kind>2.5){vec2 d=vec2(dot(iB.xyz,right),dot(iB.xyz,up));float dl=length(d)/max(length(iB.xyz),1e-3);
    a=atan(d.y,d.x)+iC.z*.2;float st=1.+(iG.x-1.)*dl*(1.-smoothstep(0.,.6,u));ext=vec2(st,1./sqrt(st));from.x=.4;}
  vec3 x=right*cos(a)+up*sin(a),y=up*cos(a)-right*sin(a);
  if(kind>.5&&kind<1.5){from=vec2(.2,0.);ext=vec2(1.,.5);up=vec3(0.,1.,0.);y=up;flip=dot(iB.xyz,right)<0.?-1.:1.;x=right*flip;}
  else if(kind>1.5&&kind<2.5&&fract(iC.z*7.3)<.5){x=-x;flip=-1.;}
  float first=kind<.5?0.:kind<1.5?24.:40.;float last=kind<.5?23.:15.;
  float pace=kind<.5?.57:kind<1.5?.67:kind>2.5?.6:1.;
  float f=min(iE.z+pow(clamp(u,0.,1.),pace)*(last-iE.z),last-.001);float n=floor(f);
  vec2 q=position.xy+.5;
  vec3 w=p+(x*(q.x-from.x)*ext.x+y*(q.y-from.y)*ext.y)*s;
  vec4 mv=viewMatrix*vec4(w,1.);
  vCell=vec4(cell(first+n),cell(first+n+1.));
  vQ=vec4(q,f-n,kind);
  float fade=smoothstep(0.,loop>.5?.15:kind>2.5?.02:.05,u)*(1.-smoothstep(loop>.5?.55:kind>2.5?.3:.5,1.,u));
  fade*=smoothstep(s*.2+1.5,s*.7+5.,-(viewMatrix*vec4(p,1.)).z);
  vS=vec4(iD.y*fade,u,iD.z,iD.w);
  vZ=vec3(-mv.z,s,iG.y);vP=w;
  vR=side(p,x)*iF.rgb;vL=side(p,-x)*iF.rgb;vT=side(p,y)*iF.rgb;vB=side(p,-y)*iF.rgb;vF=side(p,eye)*iF.rgb;vK=side(p,-eye)*iF.rgb;
  vB+=vec3(1.,.38,.1)*iF.w*iF.rgb*(1.-smoothstep(0.,.5,u));
  gl_Position=projectionMatrix*mv;
}`

const FRAG = `
${HOT}
uniform sampler2D solidBook,lightBook,grain;
varying vec4 vCell,vQ;varying vec3 vR,vL,vT,vB,vF,vK,vP;varying vec4 vS;varying vec3 vZ;uniform vec4 mist;
float S(vec2 c){return texture2D(solidBook,vec2(c.x,c.y*.5)).r;}
float H(vec2 c){return texture2D(solidBook,vec2(c.x,.5+c.y*.5)).r;}
float Lt(vec2 c,vec2 o){float v=texture2D(lightBook,(c+o)/vec2(3.,2.)).r;return v*v;}
void main(){
  float kind=vQ.w;
  vec2 size=kind<.5?vec2(.125,.25):vec2(.0625,.125);
  vec2 q=vec2(vQ.x,1.-vQ.y);
  if(kind>.5&&kind<1.5)q.y=.5+q.y*.5;
  vec3 nz=texture2D(grain,vQ.xy*.8+vS.w*vec2(3.1,1.7)+vS.y*.2).rgb;
  q=clamp(q+(nz.xy-.5)*.05,.01,.99);
  vec2 c0=vCell.xy+q*size,c1=vCell.zw+q*size;
  float a=mix(S(c0),S(c1),vQ.z);a*=a;
  float tear=vS.y*(.6+vZ.z)-.25+vZ.z*.3;
  float body=a*smoothstep(tear,tear+.6,sqrt(a)+(nz.z-.5)*(.35+vZ.z*.5)+.25);
  float alpha=(1.-exp(-body*vS.x*1.8*mist.z))*soften(vZ.x+vZ.y*.1,vZ.y*.2+.4);
  if(alpha<.004)discard;
  vec2 c=vQ.z<.5?c0:c1;
  float r=Lt(c,vec2(0,0)),l=Lt(c,vec2(1,0)),t=Lt(c,vec2(2,0)),f=Lt(c,vec2(0,1)),k=Lt(c,vec2(1,1)),b=Lt(c,vec2(2,1));
  vec3 col=(vR*r*r+vL*l*l+vT*t*t+vB*b*b+vF*f*f*.8+vK*k*k*.8)*mist.w;
  vec3 fire=vec3(0.);
  if(vS.z>0.){float h=kind<.5?mix(H(c0),H(c1),vQ.z):a*(.4+nz.x);h*=h;float hh=h*1.6*(1.-smoothstep(.1,.7,vS.y));fire=hot(min(.25+hh*1.1,.9))*smoothstep(.05,.4,hh)*vS.z*1.2;}
  vec3 sight=normalize(vP-cameraPosition);
  col=mix(airTone(sight),col,airKeep(cameraPosition,vP));
  gl_FragColor=vec4(col*alpha+fire*alpha,alpha);
}`

export interface Smoke {
  mesh: Mesh
  count: number
  emit(p: Puff): void
  update(t: number, camera: Camera): void
}

export async function createSmoke(
  load: Loader,
  shared: Record<string, IUniform>,
  puffs: Puff[],
  spare = 0,
): Promise<Smoke> {
  const books: Texture[] = await Promise.all([load.texture('fx/smoke.webp'), load.texture('fx/smoke-light.webp')])
  const [solid, light] = books
  for (const t of books) {
    t.flipY = false
    t.needsUpdate = true
  }
  const n = puffs.length + spare
  const data = new Float32Array(n * STRIDE)
  for (let i = puffs.length; i < n; i++) data.set([0, 0, 0, -1e6, 0, 0, 0, 1], i * STRIDE)
  let next = 0
  const write = (p: Puff, i: number): void => {
    data.set(
      [
        p.at.x,
        p.at.y,
        p.at.z,
        p.born,
        p.vel.x,
        p.vel.y,
        p.vel.z,
        p.life,
        p.size[0],
        p.size[1],
        p.turn,
        p.spin ?? 0,
        p.kind,
        p.solid,
        p.heat ?? 0,
        (i * 0.618 + (spare ? p.born * 0.37 : 0)) % 1,
        p.drag,
        p.lift,
        p.from ?? 0,
        (p.loop ? 1 : 0) + (p.aim ? 2 : 0),
        p.tint[0],
        p.tint[1],
        p.tint[2],
        p.under ?? 0,
        p.stretch ?? 1,
        p.tear ?? 0,
        0,
        0,
      ],
      i * STRIDE,
    )
  }
  puffs.forEach(write)
  const mat = overlay({ ...shared, solidBook: { value: solid }, lightBook: { value: light } }, VERT, FRAG)
  const mesh = cards({}, mat, 3)
  const live = new InstancedInterleavedBuffer(new Float32Array(n * STRIDE), STRIDE).setUsage(DynamicDrawUsage)
  ;['iA', 'iB', 'iC', 'iD', 'iE', 'iF', 'iG'].forEach((k, i) =>
    mesh.geometry.setAttribute(k, new InterleavedBufferAttribute(live, 4, i * 4)),
  )
  const keys = new Float32Array(n)
  const order: number[] = []
  const out = live.array as Float32Array
  return {
    mesh,
    count: n,
    emit(p) {
      if (!spare) return
      write(p, puffs.length + next)
      next = (next + 1) % spare
    },
    update(t, camera) {
      const e = camera.matrixWorldInverse.elements
      order.length = 0
      for (let i = 0; i < n; i++) {
        const o = i * STRIDE
        const life = data[o + 7]
        let a = t - data[o + 3]
        if (data[o + 19] % 2 === 1) a = ((a % life) + life) % life
        else if (a < 0 || a >= life) continue
        const k = (1 - Math.exp(-data[o + 16] * a)) / data[o + 16]
        const d = (a * a) / (1 + a * 0.5)
        const x = data[o] + data[o + 4] * k + 0.6 * d
        const y = data[o + 1] + data[o + 5] * k + data[o + 17] * d
        const z = data[o + 2] + data[o + 6] * k
        keys[i] = e[2] * x + e[6] * y + e[10] * z + e[14]
        if (keys[i] > data[o + 9] * data[o + 24]) continue
        order.push(i)
      }
      order.sort((a, b) => keys[a] - keys[b])
      order.forEach((i, j) => out.set(data.subarray(i * STRIDE, i * STRIDE + STRIDE), j * STRIDE))
      live.clearUpdateRanges()
      live.addUpdateRange(0, Math.max(1, order.length) * STRIDE)
      live.needsUpdate = true
      mesh.geometry.instanceCount = order.length
    },
  }
}
