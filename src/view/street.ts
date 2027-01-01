import { Mesh, MeshStandardMaterial, PlaneGeometry, Vector4 } from 'three'
import type { Matrix4, Texture } from 'three'
import { STEPS } from '../sim/motion.ts'
import { CROSS, FIRES, ROAD } from '../sim/site.ts'
import type { Maps, Textured } from './city.ts'
import { HOT } from './glsl.ts'
import type { Lighting } from './light.ts'
import { SPRAWL } from './sprawl.ts'

const SCARS = STEPS.length
const BURNS = FIRES.filter((f) => f.at[1] < 1 && Math.abs(f.at[0]) < ROAD).slice(0, 10)

const head = (n: number): string => `
${HOT}
uniform sampler2D mirrorMap,tornMap,tornN,charMap;uniform mat4 mirror;uniform vec4 scars[${n}];uniform vec4 scarWay[${n}];uniform vec3 burns[${BURNS.length}];
vec2 hash22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float cells(vec2 p,out vec2 id){
  vec2 i=floor(p),f=fract(p);float a=8.,b=8.;id=i;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=vec2(x,y);vec2 r=o+hash22(i+o)-f;float d=dot(r,r);if(d<a){b=a;a=d;id=i+o;}else if(d<b)b=d;}
  return sqrt(b)-sqrt(a);
}
float pool,wet,crack,glowC,dent;vec2 tiltC;`

const color = (n: number, live: boolean): string => `
vec2 g=worldP.xz;float px=min(length(fwidth(g))*.8,.3);
vec2 su=g/3.2;
vec4 arm=texture2D(roughnessMap,su);
vec3 asp=texture2D(map,su).rgb;
vec3 asp2=texture2D(map,mat2(.8,.6,-.6,.8)*g/11.).rgb;
asp=mix(asp,asp2,.4);
float broad=cloud(g*.07);
float mid=cloud(g*.45+4.);
float worn=smoothstep(.52,.68,cloud(g*.11+17.)+(mid-.5)*.3);
vec3 torn=texture2D(tornMap,g/3.5).rgb;torn=mix(vec3(dot(torn,vec3(.33))),torn,.3)*1.3;
vec3 col=mix(asp,torn,worn*.8)*mix(.7,1.2,broad);
float inRoad=step(${CROSS[1].toFixed(1)},g.y)+step(g.y,${CROSS[0].toFixed(1)});
float lane=abs(g.x);
float paint=(1.-smoothstep(.07,.1,abs(lane-.18)))*inRoad;
paint=max(paint,(1.-smoothstep(.07,.1,abs(mod(lane,4.2)-2.1)))*step(.5,fract(g.y/9.))*step(lane,10.)*inRoad);
float zebra=step(.5,fract(g.x/1.2))*step(abs(g.y-(${(CROSS[1] + 3).toFixed(1)})),2.)*step(lane,12.);
paint=max(paint*.8,zebra*.8)*smoothstep(.25,.6,mid+arm.b*.3)*(1.-worn);
col=mix(col,abs(g.x)<.5&&zebra<.5?vec3(.45,.3,.06):vec3(.42),paint*.8);
float burn=0.;
for(int i=0;i<${BURNS.length};i++)burn=max(burn,1.-smoothstep(burns[i].z*.4,burns[i].z*1.3,length(g-burns[i].xy)+(mid-.5)*3.));
col=mix(col,texture2D(charMap,g/3.).rgb*.35,burn*.85);

crack=0.;glowC=0.;dent=0.;tiltC=vec2(0.);
vec2 slope=vec2(0.);
for(int i=0;i<${n};i++){
  vec4 s=scars[i];float age=clock-s.z;if(age<0.)continue;
  vec2 d=g-s.xy;float r=length(d);${live ? 'float big=scarWay[i].z;float id0=scarWay[i].w;' : ''}
  if(r<${live ? '40.*big' : '40.'}&&age<5.){float front=r-age*9.${live ? '*big' : ''}-2.;float env=exp(-front*front/6.)*exp(-age*.9)*s.w;slope+=d/(r+.01)*cos(front*2.2)*env*.35;}
  if(r>${live ? '11.*big' : '11.'})continue;
  vec2 w=scarWay[i].xy;vec2 l=vec2(d.x*w.x-d.y*w.y,d.x*w.y+d.y*w.x);
  vec2 e=l/${live ? 'mix(vec2(1.6,2.6),vec2(2.1),step(1.3,big))/big' : 'vec2(1.6,2.6)'};float q=length(e);
  float grow=1.-exp(-age*14.);
  float reach=(2.2+1.6*s.w)*grow;
  float ang=atan(e.y,e.x);
  vec2 warp=vec2(cloud(g*1.3),cloud(g*1.3+9.))-.5;
  vec2 id;float c=cells(vec2(ang*1.9+${live ? 'id0' : 'float(i)'}*7.,q*2.2)+warp*.7,id);
  vec2 id2;float c2=cells(g*3.2+warp,id2);
  float fall=1.-smoothstep(reach*.45,reach,q+(mid-.5)*1.2);
  float rays=11.;float ra=(ang/6.2832+.5)*rays+${live ? 'id0' : 'float(i)'}*.37;
  float ri=floor(ra);  float jag=(soft(vec2(q*5.,ri*3.1))-.5)*${live ? '.5' : '.25'}+(soft(vec2(q*17.,ri))-.5)*.12;
  float rd=abs(fract(ra)-.5+(hash2(vec2(ri,${live ? 'id0' : 'float(i)'}))-.5)*.3+jag)*6.2832/rays*r;
  float rl=reach*(.6+.6*hash2(vec2(ri,${live ? 'id0' : 'float(i)'}+9.)));
  float rf=1.-smoothstep(rl*.5,rl,q);
  float rw=(.04+.2*rf*rf)*(.4+s.w*.6)+px;
  float ray=(1.-smoothstep(rw*.3,rw,rd))*rf${live ? '*(big>1.3?.35:.6)' : ''};
  float width=.05+.12*fall+px;
  float net=(1.-smoothstep(width*.3,width,c))*smoothstep(.35,.8,fall);
  float k=max(ray,net*.9);
  k=max(k,(1.-smoothstep(0.,.08+px*2.,c2))*smoothstep(.7,1.,fall)*.7);
  crack=max(crack,k);
  dent=max(dent,fall);
  float core=(1.-smoothstep(0.,rw*.6+width*.3,min(rd,c*2.)));
  glowC=max(glowC,max(ray,net*.6)*(.35+.65*core)*(${live ? '.1+1.1*exp(-age*1.2)' : '.2+1.3*exp(-age*.9)'})*(1.-smoothstep(1.,2.8,q))*s.w);
  tiltC+=(hash22(id)-.5)*fall*.5;
}
col=mix(col,torn*.7,dent*.8);
col*=1.-crack*.95;

float low=cloud(g*.09+31.)*.7+cloud(g*.6)*.3;
float gutter=smoothstep(9.,13.,lane)*.12*inRoad;
pool=smoothstep(.53,.6,low+gutter+(arm.b-.5)*-.15)*(1.-burn)*(1.-dent*.8);
wet=clamp(.55+smoothstep(.35,.55,low)*.45,0.,1.)*(1.-burn*.9)*(1.-dent*.6);
col*=mix(1.,.45,wet)*mix(1.,.6,pool);
diffuseColor.rgb=col;`

const ROUGH = `roughnessFactor=mix(mix(.85,.32+(arm.g-.5)*.3,wet),.04,pool);roughnessFactor=mix(roughnessFactor,.8,dent);`

const NORMAL = `
vec2 n1=texture2D(normalMap,su).xy*2.-1.;
vec2 n2=texture2D(tornN,g/3.5).xy*2.-1.;
vec2 nn=mix(n1,n2,max(worn*.8,dent))*(1.-pool*.95);
vec2 rip=vec2(soft(g*3.+clock*.7),soft(g*3.7-clock*.6))-.5;
nn=nn*.8+(rip*.03)*pool-slope*(.3+.7*pool)+tiltC;
vec3 sn=normalize(vec3(nn.x,1.,nn.y));
normal=normalize((viewMatrix*vec4(sn,0.)).xyz);`

const GLOW = `totalEmissiveRadiance+=hot(.38+.35*min(glowC,1.3))*glowC*1.8;
totalEmissiveRadiance+=hot(.45)*burn*smoothstep(.6,.8,cloud(g*1.7+clock*.2))*.7;`

const OUTSIDE = `
{float o=sprawl(g);vec3 dots=streetDots(g);if(o>0.)totalEmissiveRadiance+=o*(cityGlow(g)*(col*2.5+.012)+dots);}`

const AFTER = `
{
  vec3 V=normalize(cameraPosition-worldP);
  float far=length(cameraPosition-worldP);
  vec4 mc=mirror*vec4(worldP,1.);
  vec2 mu=mc.xy/mc.w;
  float rough=1.-pool;
  vec2 bend=sn.xz*mix(.05,.12,rough)*clamp(25./far,.3,1.5);
  vec3 refl=vec3(0.);float wsum=0.;
  float len=mix(.003,.07,rough);
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  for(int i=0;i<10;i++){
    float f=(float(i)+j)/10.;float w=1.-f*.7;
    refl+=min(texture2D(mirrorMap,clamp(mu+bend+vec2(0.,(f-.25)*len),.001,.999)).rgb,vec3(20.))*w;wsum+=w;
  }
  refl/=wsum;
  float nv=clamp(dot(sn,V),0.,1.);
  float F=.03+.97*pow(1.-nv,5.);
  float amt=mix(F*.55*wet*(.5+.7*arm.b),max(F,.05)+.03,pool);
  amt*=(1.-crack)*(1.-dent*.8);
  reflectedLight.indirectSpecular=refl*amt*tune.w;
  reflectedLight.directSpecular*=mix(1.,.3,pool);
  reflectedLight.indirectDiffuse*=1.-pool*.7;reflectedLight.directDiffuse*=1.-pool*.6;
}`

export interface Scars {
  at: Vector4[]
  way: Vector4[]
}

export const createScars = (n: number): Scars => ({
  at: Array.from({ length: n }, () => new Vector4(0, 0, 1e9, 0)),
  way: Array.from({ length: n }, () => new Vector4(1, 0, 1, 0)),
})

export function createStreet(
  light: Lighting,
  maps: Map<Textured, Maps>,
  reflection: Texture,
  mirror: Matrix4,
  live?: Scars,
): Mesh {
  const [map, normalMap, arm] = maps.get('asphalt') as Maps
  const [tornMap, tornN] = maps.get('broken') as Maps
  const [charMap] = maps.get('scorch') as Maps
  const m = new MeshStandardMaterial({ map, normalMap, roughnessMap: arm, roughness: 1, metalness: 0 })
  light.apply(m, 'floor', {
    key: live ? 'street-live' : 'street',
    head: head(live ? live.at.length : SCARS) + (live ? SPRAWL : ''),
    color: color(live ? live.at.length : SCARS, !!live),
    rough: ROUGH,
    normal: NORMAL,
    glow: live ? GLOW + OUTSIDE : GLOW,
    after: AFTER,
    swap: [
      ['#include <map_fragment>', ''],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor=roughness;'],
      ['#include <normal_fragment_maps>', ''],
    ],
    uniforms: {
      mirrorMap: { value: reflection },
      mirror: { value: mirror },
      tornMap: { value: tornMap },
      tornN: { value: tornN },
      charMap: { value: charMap },
      scars: { value: live?.at ?? STEPS.map((s) => new Vector4(s.at.x, s.at.z, s.t, s.power)) },
      scarWay: { value: live?.way ?? STEPS.map((s) => new Vector4(Math.cos(s.yaw), Math.sin(s.yaw), 0, 0)) },
      burns: { value: BURNS.flatMap((f) => [f.at[0], f.at[2], f.size * (f.spread ?? 1) * 0.8]) },
    },
  })
  const g = new PlaneGeometry(live ? 4400 : 900, live ? 4400 : 900).rotateX(-Math.PI / 2)
  const mesh = new Mesh(g, m)
  mesh.receiveShadow = true
  return mesh
}
