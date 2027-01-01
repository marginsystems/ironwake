export const NOISE = `
float hash2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float soft(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash2(i),hash2(i+vec2(1,0)),f.x),mix(hash2(i+vec2(0,1)),hash2(i+vec2(1,1)),f.x),f.y);}
float cloud(vec2 p){return soft(p)*.55+soft(p*2.3+7.)*.3+soft(p*5.1+3.)*.15;}`

export const HOT = `
vec3 hot(float t){t=max(t,0.);float r=4.6*pow(t,2.4),h=pow(t,9.);return vec3(r,min(2.2*pow(t,3.6)+1.35*h,r*.96),min(.3*pow(t,5.)+1.75*h*t,r*.9));}`

export const AIR = `
uniform vec4 air;uniform vec3 airLow,airHigh;
float airDepth(vec3 a,vec3 b){
  float d=length(b-a);float k=air.y;
  float ya=max(a.y,0.),yb=max(b.y,0.);float dy=yb-ya;
  float h=abs(dy)<.01?exp(-ya*k):(exp(-ya*k)-exp(-yb*k))/(dy*k);
  return d*(air.x*h+air.z);
}
float airKeep(vec3 a,vec3 b){return exp(-airDepth(a,b));}
vec3 airTone(vec3 d){return mix(airLow,airHigh,smoothstep(-.05,.6,d.y));}`

export const SCREEN = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`
