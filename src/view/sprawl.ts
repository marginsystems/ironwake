export const SPRAWL = `
float sprawl(vec2 g){return smoothstep(0.,60.,length(max(vec2(abs(g.x)-36.,abs(g.y-60.)-230.),vec2(0.))));}
vec3 cityGlow(vec2 g){
  vec2 c=g/70.;vec2 i=floor(c);vec3 sum=vec3(0.);
  for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++){
    vec2 k=i+vec2(float(a),float(b));
    float h=hash2(k*1.37+3.1);
    vec2 o=(k+vec2(hash2(k+7.7),hash2(k+1.9))*.7+.15)*70.;
    float d=length(g-o);
    float on=step(.35,h);
    vec3 tone=h>.86?vec3(1.,.75,.45):h>.8?vec3(.9,.12,.08):fireTone;
    float fl=h>.8&&h<.86?.5+.5*sin(clock*7.+h*90.):.8+.2*sin(clock*3.+h*50.);
    sum+=tone*on*fl*exp(-d*d/(h>.8?160.:520.))*(.5+h);
  }
  return sum;
}
vec3 streetDots(vec2 g){
  vec2 c=g/16.;vec2 i=floor(c);float h=hash2(i+5.3);
  vec2 o=fract(c)-.5-(vec2(hash2(i+2.),hash2(i+8.))-.5)*.5;
  float px=length(fwidth(c));
  float r=max(.06,px);
  float k=(1.-smoothstep(r*.4,r*1.4,length(o)))*min(1.,.012/(r*r));
  return (h>.9?vec3(1.,.25,.12):vec3(1.,.7,.4))*k*step(.8,h)*.8;
}`
