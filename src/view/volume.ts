import { AIR, NOISE } from './glsl.ts'
import { LAMP_GLSL } from './light.ts'

export const BEAMS = 2

export const DEPTH = `
uniform sampler2D depthMap;uniform vec2 planes;
float away(vec2 q){float z=texture2D(depthMap,q).x;return planes.x*planes.y/mix(planes.y,planes.x,z);}`

export const VOLUME = `
#include <packing>
varying vec2 vUv;
${DEPTH}${AIR}${NOISE}${LAMP_GLSL}
uniform mat4 unproject,toWorldM,shadeM;uniform sampler2D shadeMap,grain;uniform vec3 eye,toMoon,moonTone;
uniform float clock,frame;uniform vec4 beamAt[${BEAMS}];uniform vec4 beamWay[${BEAMS}];uniform vec3 beamTone;
float lit(vec3 p){
  vec4 s=shadeM*vec4(p,1.);s.xyz/=s.w;
  if(s.x<0.||s.x>1.||s.y<0.||s.y>1.||s.z>1.)return 1.;
  return step(s.z-.002,unpackRGBAToDepth(texture2D(shadeMap,s.xy)));
}
float phase(float c,float g){float g2=g*g;return (1.-g2)/pow(1.+g2-2.*g*c,1.5)*.25;}
float haze(vec3 p){
  vec3 q=p*.035+vec3(clock*.03,-clock*.02,clock*.01);
  float n=texture2D(grain,q.xz+q.y*.37).r*.6+texture2D(grain,q.zy*2.3+q.x*.21).g*.4;
  return (air.x*exp(-max(p.y,0.)*air.y)+air.z)*(.25+1.7*n*n*1.6);
}
void main(){
  float d=min(away(vUv),220.);
  vec4 v=unproject*vec4(vUv*2.-1.,1.,1.);v/=v.w;
  vec3 vd=normalize(v.xyz);
  vec3 rd=normalize((toWorldM*vec4(vd,0.)).xyz);
  float len=min(d/-vd.z,220.);
  float j=fract(52.9829189*fract(dot(gl_FragCoord.xy+frame*5.588,vec2(.06711056,.00583715))));
  vec3 sum=vec3(0.);
  float ph=phase(dot(rd,toMoon),.6);
  const int N=28;
  float prev=0.;
  for(int i=0;i<N;i++){
    float u=(float(i)+j)/float(N);
    float t=len*u*u;float nx=(float(i)+1.)/float(N);float seg=len*nx*nx-prev;prev=len*nx*nx;
    vec3 p=eye+rd*t;
    float h=haze(p);
    float tr=exp(-t*(air.x*.6+air.z));
    sum+=moonTone*lit(p)*ph*h*seg*exp(-t*.02)*.035;
    for(int b=0;b<${BEAMS};b++){
      if(beamAt[b].w<=0.)continue;
      vec3 l=p-beamAt[b].xyz;float r=length(l);vec3 ln=l/r;
      float cone=smoothstep(beamWay[b].w,beamWay[b].w+.03,dot(ln,beamWay[b].xyz));
      sum+=beamTone*beamAt[b].w*cone*(h+.003)*seg*tr*6./(r*r*.04+5.)*(.7+min(phase(-dot(rd,ln),.3),.8)*.4)*(1.-smoothstep(18.,36.,r));
    }
  }
  for(int i=0;i<lampCount;i++){
    vec4 L=lampAt[i];
    vec3 o=L.xyz-eye;float tc=dot(o,rd);float h2=max(dot(o,o)-tc*tc,0.);
    float fire=step(.5,lampTone[i].a);
    float R=min(L.w*.4,mix(16.,22.,fire));if(h2>R*R)continue;
    float hh=sqrt(h2+6.);
    float a=(atan((len-tc)/hh)-atan(-tc/hh))/hh;
    float w=1.-h2/(R*R);
    vec3 p=eye+rd*clamp(tc,0.,len);
    float n=.5+texture2D(grain,p.xz*.05+vec2(p.y*.06,clock*.05)).r;
    sum+=lampTone[i].rgb*a*w*w*w*(air.x*exp(-max(p.y,0.)*air.y)+air.z)*n*mix(.003,.0016,fire)*exp(-max(tc,0.)*.008);
  }
  gl_FragColor=vec4(min(sum,vec3(20.)),d);
}`
