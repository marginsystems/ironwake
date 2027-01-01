import {
  DataTexture,
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  OrthographicCamera,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  UnsignedIntType,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three'
import type { DirectionalLight, IUniform, Material, Object3D, Texture } from 'three'
import { SCREEN } from './glsl.ts'
import { BEAMS, DEPTH, VOLUME } from './volume.ts'

export interface Lens {
  focus: number
  aperture: number
  exposure: number
  fade: number
  shock: number
  time: number
  frame: number
}

export interface Optics {
  renderer: WebGLRenderer
  reflection: Texture
  mirror: Matrix4
  samples: number
  size: Vector2
  shared: Record<string, IUniform>
  fogGain: IUniform<number>
  look: IUniform<Vector4>
  beams: { at: Vector4[]; way: Vector4[]; tone: Vector3 }
  bind(u: Record<string, IUniform>, moon: DirectionalLight): void
  resize(width: number, height: number): void
  draw(scene: Scene, fx: Scene, camera: PerspectiveCamera, hidden: Object3D, lens: Lens): void
}

const COMPOSE = `
varying vec2 vUv;uniform sampler2D frameMap,fogMap;uniform vec2 fogPx;uniform float fogGain;${DEPTH}
void main(){
  float d=min(away(vUv),220.);vec3 s=vec3(0.);float w=0.;
  for(int i=0;i<9;i++){vec2 o=vec2(float(i%3-1),float(i/3-1))*fogPx*1.2;vec4 f=texture2D(fogMap,vUv+o);
    float k=exp(-abs(f.a-d)/(d*.08+.5))+1e-3;s+=f.rgb*k;w+=k;}
  gl_FragColor=vec4(min(texture2D(frameMap,vUv).rgb,vec3(200.))+s/w*fogGain,1.);
}`

const DOWN = `
varying vec2 vUv;uniform sampler2D src;uniform vec2 px;uniform float first;
vec3 tap(vec2 o){return texture2D(src,vUv+o*px).rgb;}
void main(){
  vec3 c=tap(vec2(0))*4.+tap(vec2(-1,-1))+tap(vec2(1,-1))+tap(vec2(-1,1))+tap(vec2(1,1));c/=8.;
  if(first>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(.6,2.5,l)/(1.+l*.02);}
  gl_FragColor=vec4(c,1.);
}`
const UP = `
varying vec2 vUv;uniform sampler2D src,low;uniform vec2 px;
void main(){
  vec3 c=vec3(0.);
  for(int i=0;i<4;i++){vec2 o=vec2(i<2?-1.:1.,(i%2==0)?-1.:1.)*px;c+=texture2D(low,vUv+o).rgb;}
  gl_FragColor=vec4(texture2D(src,vUv).rgb+c*.25,1.);
}`

const GRADE = `
varying vec2 vUv;uniform sampler2D frameMap,glowMap;uniform vec2 pixel;
uniform float focus,aperture,exposure,fade,shock,time;uniform vec4 look;
${DEPTH}
vec3 film(vec3 x){
  const mat3 i=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777);
  const mat3 o=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
  x=i*(x/.6);x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);return clamp(o*x,0.,1.);
}
float coc(float d){return clamp(abs(d-focus)/max(d,.1)*aperture*(d<focus?1.4:.8)-.08,0.,1.);}
float rnd(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){
  vec2 p=vUv-.5;float r=dot(p,p);
  vec2 asp=vec2(pixel.x/pixel.y,1.);
  vec2 ca=p*r*(.005+shock*.012);
  float d=away(vUv);float c0=coc(d);
  vec3 c=vec3(texture2D(frameMap,vUv-ca).r,texture2D(frameMap,vUv).g,texture2D(frameMap,vUv+ca).b);
  float R=c0*9./1080.;
  if(c0>.03){
    vec3 acc=c;float w=1.;float a0=rnd(gl_FragCoord.xy)*6.28;
    for(int i=0;i<16;i++){float f=(float(i)+.5)/16.;float a=a0+f*40.;vec2 q=vUv+vec2(cos(a),sin(a))*sqrt(f)*R*asp;
      float k=clamp(coc(away(q))*1.5+.15,0.,1.);acc+=min(texture2D(frameMap,q).rgb,vec3(30.))*k;w+=k;}
    c=acc/w;
  }
  vec3 g=texture2D(glowMap,vUv).rgb;
  vec3 streak=vec3(0.);
  for(int i=-12;i<=12;i++){float f=float(i)/12.;float w=1.-abs(f);streak+=max(texture2D(glowMap,vUv+vec2(f*.07,0.)).rgb-4.,0.)*w*w;}
  c+=g*look.z+min(streak,vec3(20.))*vec3(.5,.7,1.)*.004;
  c*=exposure;
  float cl=max(dot(c,vec3(.2126,.7152,.0722)),1e-5);c*=pow(cl/.1,look.x-1.);
  c=film(c);
  float l=dot(c,vec3(.2126,.7152,.0722));
  c=max(mix(vec3(l),c,look.y),0.);
  c*=mix(vec3(.94,1.,1.07),vec3(1.04,1.,.95),smoothstep(.05,.6,l));
  c*=1.-look.w*smoothstep(.08,.75,r*1.3);
  c*=1.-fade;
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
  float n=rnd(gl_FragCoord.xy+fract(time*7.13)*100.)-.5;
  gl_FragColor.rgb+=n*.03*(1.-l*.6);
}`

export function createOptics(canvas: HTMLCanvasElement): Optics {
  const renderer = new WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: false, stencil: false })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false
  renderer.info.autoReset = false
  renderer.autoClear = false
  const gl = renderer.getContext() as WebGL2RenderingContext
  const four = [gl.RGBA16F, gl.DEPTH_COMPONENT24].every((f) =>
    Array.from((gl.getInternalformatParameter(gl.RENDERBUFFER, f, gl.SAMPLES) as Int32Array | null) ?? []).includes(4),
  )
  const samples = four ? 4 : 0
  const scale = four ? 1 : 2
  const reflection = new WebGLRenderTarget(1, 1, { samples, type: HalfFloatType })
  reflection.resolveDepthBuffer = false
  const depth = new DepthTexture(1, 1, UnsignedIntType)
  const main = new WebGLRenderTarget(1, 1, { samples, type: HalfFloatType, depthTexture: depth })
  const flat = (): WebGLRenderTarget =>
    new WebGLRenderTarget(1, 1, {
      type: HalfFloatType,
      depthBuffer: false,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
    })
  const fog = flat()
  const lit = flat()
  const down = Array.from({ length: 6 }, flat)
  const up = Array.from({ length: 5 }, flat)

  const size = new Vector2()
  const shared: Record<string, IUniform> = {
    depthMap: { value: depth },
    planes: { value: new Vector2() },
    screen: { value: new Vector2() },
    mirrored: { value: 0 },
  }
  const beams = {
    at: Array.from({ length: BEAMS }, () => new Vector4()),
    way: Array.from({ length: BEAMS }, () => new Vector4(0, 0, 1, 0.9)),
    tone: new Vector3(0.8, 0.9, 1),
  }
  const make = (fragmentShader: string, uniforms: Record<string, IUniform>): ShaderMaterial =>
    new ShaderMaterial({ uniforms, vertexShader: SCREEN, fragmentShader, depthTest: false, depthWrite: false })
  const vol = make(VOLUME, {
    ...shared,
    unproject: { value: new Matrix4() },
    toWorldM: { value: new Matrix4() },
    shadeM: { value: new Matrix4() },
    shadeMap: { value: null },
    eye: { value: new Vector3() },
    frame: { value: 0 },
    beamAt: { value: beams.at },
    beamWay: { value: beams.way },
    beamTone: { value: beams.tone },
  })
  const fogGain: IUniform<number> = { value: 1 }
  const compose = make(COMPOSE, {
    ...shared,
    frameMap: { value: main.texture },
    fogMap: { value: fog.texture },
    fogPx: { value: new Vector2() },
    fogGain,
  })
  const dn = make(DOWN, { src: { value: null }, px: { value: new Vector2() }, first: { value: 0 } })
  const upm = make(UP, { src: { value: null }, low: { value: null }, px: { value: new Vector2() } })
  const look: IUniform<Vector4> = { value: new Vector4(1.12, 1.12, 0.05, 0.6) }
  const grade = make(GRADE, {
    look,
    ...shared,
    frameMap: { value: lit.texture },
    glowMap: { value: up[0].texture },
    pixel: { value: new Vector2() },
    focus: { value: 10 },
    aperture: { value: 0.5 },
    exposure: { value: 1 },
    fade: { value: 0 },
    shock: { value: 0 },
    time: { value: 0 },
  })
  const quad = new Mesh<PlaneGeometry, ShaderMaterial>(new PlaneGeometry(2, 2), grade)
  quad.frustumCulled = false
  const post = new Scene()
  post.add(quad)
  const screen = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const pass = (m: ShaderMaterial, to: WebGLRenderTarget | null): void => {
    quad.material = m
    renderer.setRenderTarget(to)
    renderer.render(post, screen)
  }
  const eye = new PerspectiveCamera()
  const mirror = new Matrix4()
  const bias = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
  const dir = new Vector3()
  const clip = new Plane()
  const ground = new Plane(new Vector3(0, 1, 0), 0.02)
  const cut = new Vector4()
  const q = new Vector4()
  let moon: DirectionalLight | null = null
  const set = (m: ShaderMaterial, k: string, v: unknown): void => {
    m.uniforms[k].value = v
  }
  const blank = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
  blank.needsUpdate = true
  const mode = (fx: Scene, mirror: boolean): void => {
    shared.mirrored.value = mirror ? 1 : 0
    shared.depthMap.value = mirror ? blank : depth
    fx.traverse((o) => {
      if (o instanceof Mesh) (o.material as Material).depthTest = mirror
    })
  }

  return {
    renderer,
    reflection: reflection.texture,
    mirror,
    samples,
    size,
    shared,
    fogGain,
    look,
    beams,
    bind(u, light) {
      Object.assign(vol.uniforms, u)
      moon = light
    },
    resize(w, h) {
      size.set(w, h)
      renderer.setSize(w, h, false)
      main.setSize(w * scale, h * scale)
      reflection.setSize(w * scale, h * scale)
      lit.setSize(w * scale, h * scale)
      fog.setSize(Math.ceil(w / 2), Math.ceil(h / 2))
      down.forEach((t, i) => t.setSize(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))))
      up.forEach((t, i) => t.setSize(down[i].width, down[i].height))
      ;(shared.screen.value as Vector2).set(w * scale, h * scale)
      ;(compose.uniforms.fogPx.value as Vector2).set(1 / fog.width, 1 / fog.height)
      ;(grade.uniforms.pixel.value as Vector2).set(1 / w, 1 / h)
    },
    draw(scene, fx, camera, hidden, lens) {
      renderer.info.reset()
      camera.updateMatrixWorld()
      ;(shared.planes.value as Vector2).set(camera.near, camera.far)
      eye.copy(camera, false)
      eye.position.y = -camera.position.y
      camera.getWorldDirection(dir)
      dir.y = -dir.y
      eye.up.setFromMatrixColumn(camera.matrixWorld, 1)
      eye.up.y = -eye.up.y
      eye.lookAt(dir.add(eye.position))
      eye.updateMatrixWorld()
      mirror.multiplyMatrices(bias, eye.projectionMatrix).multiply(eye.matrixWorldInverse)

      renderer.shadowMap.needsUpdate = true
      hidden.visible = false
      mode(fx, true)
      try {
        clip.copy(ground).applyMatrix4(eye.matrixWorldInverse)
        cut.set(clip.normal.x, clip.normal.y, clip.normal.z, clip.constant)
        const e = eye.projectionMatrix.elements
        q.set((Math.sign(cut.x) + e[8]) / e[0], (Math.sign(cut.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14])
        cut.multiplyScalar(2 / cut.dot(q))
        e[2] = cut.x
        e[6] = cut.y
        e[10] = cut.z + 1
        e[14] = cut.w
        renderer.setRenderTarget(reflection)
        renderer.clear()
        renderer.render(scene, eye)
        eye.projectionMatrix.copy(camera.projectionMatrix)
        renderer.render(fx, eye)
      } finally {
        hidden.visible = true
        mode(fx, false)
      }
      renderer.setRenderTarget(main)
      renderer.clear()
      renderer.render(scene, camera)

      set(vol, 'unproject', camera.projectionMatrixInverse)
      set(vol, 'toWorldM', camera.matrixWorld)
      set(vol, 'eye', camera.position)
      set(vol, 'frame', lens.frame % 64)
      if (moon?.shadow.map) {
        set(vol, 'shadeMap', moon.shadow.map.texture)
        set(vol, 'shadeM', moon.shadow.matrix)
      }
      pass(vol, fog)
      pass(compose, lit)
      renderer.setRenderTarget(lit)
      renderer.render(fx, camera)

      let src: WebGLRenderTarget = lit
      down.forEach((t, i) => {
        set(dn, 'src', src.texture)
        ;(dn.uniforms.px.value as Vector2).set(1 / src.width, 1 / src.height)
        set(dn, 'first', i === 0 ? 1 : 0)
        pass(dn, t)
        src = t
      })
      for (let i = up.length - 1; i >= 0; i--) {
        set(upm, 'src', down[i].texture)
        set(upm, 'low', src.texture)
        ;(upm.uniforms.px.value as Vector2).set(1 / src.width, 1 / src.height)
        pass(upm, up[i])
        src = up[i]
      }
      set(grade, 'focus', lens.focus)
      set(grade, 'aperture', lens.aperture)
      set(grade, 'exposure', lens.exposure)
      set(grade, 'fade', lens.fade)
      set(grade, 'shock', lens.shock)
      set(grade, 'time', lens.time)
      pass(grade, null)
    },
  }
}
