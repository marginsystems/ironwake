import { BufferAttribute, BufferGeometry, Mesh, MeshStandardMaterial } from 'three'
import { STOREY } from '../../sim/site.ts'
import type { Facades } from '../../world/facades.ts'
import type { Maps, Textured } from '../city.ts'
import { HOT } from '../glsl.ts'
import type { Extra, Lighting } from '../light.ts'
import { SPRAWL } from '../sprawl.ts'

const HEAD = `${HOT}${SPRAWL}
uniform sampler2D wallMap,roofMap;
varying vec4 vFace;varying vec4 vLook;
float pane,glass;vec3 shine;
float band(float x,float a,float b,float w){return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x));}
vec3 wallTone(float s){
  if(s<.5)return vec3(.30,.29,.28);
  if(s<1.5)return vec3(.22,.23,.25);
  if(s<2.5)return vec3(.30,.17,.12);
  if(s<3.5)return vec3(.34,.30,.25);
  if(s<4.5)return vec3(.16,.18,.21);
  return vec3(.27,.26,.25);
}`

const COLOR = `
float seed=vLook.x;float burn=min(vLook.y,1.);float style=vLook.z;float tone=vLook.w;
shine=vec3(0.);pane=0.;glass=0.;
if(geoN.y>.5){
  vec2 q=vFace.xy;vec2 ext=vFace.zw;
  vec3 tex=texture2D(roofMap,worldP.xz/6.).rgb;
  float edge=min(min(q.x,ext.x-q.x),min(q.y,ext.y-q.y));
  float rim=1.-smoothstep(.5,.9,edge);
  float n=cloud(worldP.xz*.15+seed);
  vec3 c=mix(vec3(dot(tex,vec3(.33))),tex,.4)*1.1*tone*(.6+.7*n);
  vec2 cell=floor(q/5.);float hc=hash2(cell+seed);
  vec2 cf=fract(q/5.);
  float unit=step(.72,hc)*band(cf.x,.2,.7,.05)*band(cf.y,.25,.65,.05)*step(2.,edge);
  c*=1.+unit*.6+rim*.5;
  if(vLook.y>1.2){
    vec2 m=(q/ext-.5)*2.;
    float hole=1.-smoothstep(.35,.95,length(m)+(cloud(worldP.xz*.25)-.5)*.8);
    c*=1.-hole*.75;
    float e=cloud(worldP.xz*.7+vec2(clock*.2,0.))*cloud(worldP.xz*1.9-clock*.3);
    shine=hot(.35+.4*e)*smoothstep(.22,.45,e)*hole*.9+fireTone*hole*.04;
  }else if(hc<.78&&hc>.75&&edge>2.){
    shine=vec3(1.,.6,.3)*band(cf.x,.3,.6,.05)*band(cf.y,.3,.6,.05)*.12;
  }
  diffuseColor.rgb=c;
}else{
  vec2 q=vFace.xy;float W=vFace.z;float top=vFace.w;
  float bay=style>3.5?2.6:style>1.5?3.6:4.2;
  float cols=max(1.,floor(W/bay));
  vec2 g=vec2(q.x/W*cols,q.y/${STOREY.toFixed(2)});
  vec2 id=floor(g);vec2 f=fract(g);
  vec2 fw=fwidth(g);float aa=max(fw.x,fw.y);
  float lod=smoothstep(.25,.7,aa);
  vec4 win=style<.5?vec4(.12,.88,.28,.86):style<1.5?vec4(.06,.94,.2,.9):style<3.5?vec4(.28,.72,.26,.8):style<4.5?vec4(.05,.95,.08,.95):vec4(.2,.8,.05,.95);
  float cover=(win.y-win.x)*(win.w-win.z);
  float w=band(f.x,win.x,win.y,fw.x)*band(f.y,win.z,win.w,fw.y);
  float mull=style<1.5?1.-band(f.x,.48,.52,fw.x)*.8:1.;
  w*=mix(mull,1.,lod);
  w*=step(1.,g.y)*step(q.y,top-.8);
  pane=mix(w,cover,lod);
  float side=dot(geoN,vec3(1.,0.,3.));
  vec2 key=id+vec2(seed*13.1,side*7.3+seed);
  float h=hash2(key);
  float row=hash2(vec2(id.y,seed*3.7+side));
  float grp=hash2(floor(id/vec2(4.,2.))+seed+side);
  vec3 tex=texture2D(wallMap,q/5.).rgb;
  float lum=dot(tex,vec3(.33));
  vec3 wall=wallTone(style)*tone*(.5+lum*1.8)*.8;
  float macro=cloud(vec2(q.x*.08+seed,q.y*.05));
  wall*=mix(.6,1.2,macro);
  float slab=(1.-smoothstep(.06,.06+fw.y+.02,f.y))*(1.-lod);
  wall*=1.+slab*.35;
  float zone=cloud(vec2(q.x*.06+seed*1.7+side,q.y*.07+seed));
  float fire=smoothstep(.63,.78,zone+burn*.14)*step(.01,burn);
  float soot=smoothstep(.55,.75,cloud(vec2(q.x*.06+seed*1.7+side,q.y*.07+seed-.5))+burn*.12)*step(.01,burn);
  wall*=1.-soot*.6;
  float lit=step(.955-.1*grp*grp,h)*step(.35,row);
  float litAvg=.04;
  vec3 lamp=mix(vec3(1.,.62,.3),vec3(.65,.8,1.),step(.7,hash2(vec2(seed,3.))))*(.4+fract(h*91.)*.6)*.16;
  float fl=.75+.25*soft(vec2(clock*4.,h*40.+seed));
  float flame=fire*step(.35,h);
  vec3 ember=hot(.4+.35*(1.-f.y)*h)*(.25+.4*fl)*(.4+.8*(1.-f.y));
  vec3 near=lamp*lit*(1.-fire)+ember*flame;
  vec3 avg=lamp*litAvg*(1.-fire)+hot(.55)*.2*fire*.65;
  shine=mix(near*w,avg*cover,lod);
  shine+=fireTone*fire*.008;
  if(style>3.5&&top>80.){
    float crown=smoothstep(top-14.,top-2.,q.y);
    vec3 ct=hash2(vec2(seed,9.))>.5?vec3(1.,.5,.2):vec3(.3,.6,1.);
    shine+=ct*crown*.03*(.4+pane);
  }
  glass=pane*(style>3.5?1.:.6);
  diffuseColor.rgb=mix(wall,vec3(.02,.022,.026),pane);
  float low=exp(-worldP.y/14.);
  if(low>.02)shine+=cityGlow(worldP.xz+geoN.xz*8.)*low*diffuseColor.rgb*1.4;
  diffuseColor.rgb*=mix(.55,1.,smoothstep(0.,18.,worldP.y));
}`

export function facadeMesh(f: Facades, light: Lighting, maps: Map<Textured, Maps>): Mesh {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(f.position), 3))
  g.setAttribute('normal', new BufferAttribute(new Float32Array(f.normal), 3))
  g.setAttribute('face', new BufferAttribute(new Float32Array(f.face), 4))
  g.setAttribute('clad', new BufferAttribute(new Float32Array(f.look), 4))
  g.setIndex(f.index)
  g.computeBoundingSphere()
  const m = new MeshStandardMaterial({ roughness: 0.85, metalness: 0 })
  const extra: Extra = {
    key: 'facades',
    uniforms: {
      wallMap: { value: (maps.get('concrete') as Maps)[0] },
      roofMap: { value: (maps.get('floor') as Maps)[0] },
    },
    vertexHead: 'attribute vec4 face,clad;varying vec4 vFace;varying vec4 vLook;',
    vertex: 'vFace=face;vLook=clad;',
    head: HEAD,
    color: COLOR,
    rough: 'roughnessFactor=mix(.85,.25,glass);metalnessFactor=glass*.5;',
    glow: 'totalEmissiveRadiance+=shine;',
  }
  light.apply(m, 'still', extra)
  const mesh = new Mesh(g, m)
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.matrixAutoUpdate = false
  return mesh
}
