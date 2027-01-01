import { DynamicDrawUsage } from 'three'
import type { IUniform, InstancedBufferAttribute, Mesh } from 'three'
import type { Triple, V3 } from '../../sim/math.ts'
import { cards, overlay } from '../fx/common.ts'
import { HOT } from '../glsl.ts'

export const STREAK = 0
export const FLARE = 1
export const RING = 2
export const PLUME = 4

const VERT = `
attribute vec4 gA,gB,gC,gD;
uniform vec2 screen;
varying vec2 vQ;varying vec3 vC;varying vec4 vK;varying vec3 vP;varying float vEnd;
void main(){
  float kind=gD.x;vEnd=0.;vec3 a=gA.xyz;vec3 b=gB.xyz;float w=gA.w;
  vec4 ca=viewMatrix*vec4(a,1.);vec4 cb=viewMatrix*vec4(b,1.);
  vec2 q=position.xy*2.;vQ=q;vC=gC.rgb*gC.a;vK=vec4(kind,gB.w,gD.y,gD.z);
  vec4 c;
  if(kind<.5||kind>3.5){
    if(ca.z>-1.&&cb.z>-1.){gl_Position=vec4(2.,2.,2.,1.);return;}
    if(ca.z>-1.)ca=mix(ca,cb,(-1.-ca.z)/(cb.z-ca.z));
    if(cb.z>-1.)cb=mix(cb,ca,(-1.-cb.z)/(ca.z-cb.z));
    vec3 ax=cb.xyz-ca.xyz;float L=length(ax);
    vec3 mid=mix(ca.xyz,cb.xyz,.5);
    vec3 sd=cross(ax,mid);float sl=length(sd);sd=sl>1e-4?sd/sl:vec3(1.,0.,0.);
    float t=q.y*.5+.5;
    c=mix(ca,cb,t);
    float px=-c.z*2./(projectionMatrix[1][1]*screen.y);
    float ww=max(w,px*1.5);
    vC*=min(1.,w/ww*1.3);
    vec3 along=L>1e-4?ax/L:vec3(0.,1.,0.);
    c.xyz+=sd*q.x*ww+(kind<.5?along*q.y*ww:vec3(0.));
    vK.y=L/max(ww,1e-3);
    vEnd=abs(dot(along,normalize(mid)));
  }else if(kind>1.5&&kind<2.5){
    vec3 p=a+vec3(q.x,0.,q.y)*w;
    c=viewMatrix*vec4(p,1.);
  }else{
    c=ca;c.xy+=q*w;
  }
  vP=c.xyz;
  gl_Position=projectionMatrix*c;
}`

const FRAG = `
${HOT}
uniform sampler2D grain;uniform float clock;
varying vec2 vQ;varying vec3 vC;varying vec4 vK;varying vec3 vP;varying float vEnd;
float sq(float x){return x*x;}
void main(){
  float kind=vK.x;float deep=-vP.z;vec3 o=vec3(0.);
  if(kind<.5){
    float t=vQ.y*.5+.5;float x=abs(vQ.x);
    float core=exp(-x*x*22.);float halo=exp(-x*x*4.)*.25*(1.-x);
    float tail=smoothstep(0.,.9,t)*(1.-smoothstep(.93,1.,t));
    o=(vC*(halo+core)+vec3(core)*length(vC)*.2)*tail;
    if(behind()<deep-.5)discard;
  }else if(kind<1.5){
    float r=length(vQ);if(r>1.)discard;
    float a=atan(vQ.y,vQ.x)+vK.z;
    float rays=pow(abs(cos(a*3.)),24.)*.8+pow(abs(cos(a*2.+1.)),40.)*.6;
    float g=exp(-r*r*16.)*1.6+exp(-r*5.)*.35+rays*exp(-r*4.)*vK.w;
    o=(vC*g+vec3(exp(-r*r*60.))*length(vC)*.3)*(1.-r*r);
    o*=soften(deep-2.,3.);
  }else if(kind<2.5){
    float r=length(vQ);if(r>1.)discard;
    vec2 dir=vQ/max(r,1e-3);
    float n=texture2D(grain,dir*.35+vK.z+r*.2).r;
    float n2=texture2D(grain,vQ*1.3+vK.z).b;
    float e=vK.y;
    float d=r-e+(n-.5)*.18;
    float front=exp(-sq(d/(.03+.035*e)));
    float wake=d<0.?exp(d/(.05+.05*e)):0.;
    float brk=smoothstep(.25,.75,n2*.6+n*.6);
    o=vC*(front+wake*.3)*(.35+brk)*(1.-smoothstep(.85,1.,r));
    o*=soften(deep-1.,1.5);
  }else{
    float t=vQ.y*.5+.5;float x=abs(vQ.x);
    float n=texture2D(grain,vec2(vQ.x*.25+vK.z,t*.9-clock*3.5)).g;
    float n2=texture2D(grain,vec2(vQ.x*.4-vK.z,t*2.-clock*6.)).r;
    float prof=mix(.42,.62,smoothstep(0.,.25,t))*(1.-smoothstep(.2,1.,t)*.75);
    float d=x/prof+(n-.5)*.7*t;
    float body=exp(-d*d*2.5)*(1.-smoothstep(.25,1.,t+(n2-.5)*.4))*smoothstep(0.,.03,t);
    float diamonds=.55+.45*pow(.5+.5*cos(t*34.),2.);
    float core=exp(-d*d*9.)*(1.-smoothstep(.05,.6,t))*diamonds;
    float lvl=length(vC);
    vec3 fire=hot(.35+.45*body*(1.-t*.7))*body*(.5+.9*n2);
    vec3 hotc=mix(vec3(.45,.7,1.5),vec3(1.4,.9,.5),smoothstep(0.,.3,t));
    o=(fire*.8+hotc*core*1.3)*lvl*(1.-smoothstep(.8,1.,x));
    o*=mix(1.,.45,smoothstep(.75,1.,vEnd));
    o*=soften(deep-1.,2.);
  }
  o*=kind>1.5&&kind<2.5?1.:smoothstep(5.,22.,deep);
  gl_FragColor=vec4(o,0.);
}`

interface Glow {
  mesh: Mesh
  begin(): void
  add(
    kind: number,
    a: V3,
    b: V3,
    w: number,
    color: Triple,
    gain: number,
    k?: number,
    seed?: number,
    extra?: number,
  ): void
  end(): void
}

export function createGlow(shared: Record<string, IUniform>, n: number): Glow {
  const rows = Object.fromEntries(['gA', 'gB', 'gC', 'gD'].map((k) => [k, new Array<number>(n * 4).fill(0)]))
  const mesh = cards(rows, overlay(shared, VERT, FRAG), 6)
  const [A, B, C, D] = Object.keys(rows).map((k) =>
    (mesh.geometry.getAttribute(k) as InstancedBufferAttribute).setUsage(DynamicDrawUsage),
  )
  let i = 0
  return {
    mesh,
    begin() {
      i = 0
    },
    add(kind, a, b, w, color, gain, k = 0, seed = 0, extra = 1) {
      if (i >= n || gain <= 0.001) return
      A.setXYZW(i, a.x, a.y, a.z, w)
      B.setXYZW(i, b.x, b.y, b.z, k)
      C.setXYZW(i, color[0], color[1], color[2], gain)
      D.setXYZW(i, kind, seed, extra, 0)
      i++
    },
    end() {
      mesh.geometry.instanceCount = i
      for (const at of [A, B, C, D]) {
        at.clearUpdateRanges()
        at.addUpdateRange(0, Math.max(1, i) * 4)
        at.needsUpdate = true
      }
    },
  }
}
