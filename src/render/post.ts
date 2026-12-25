import * as THREE from 'three';

const VS = 'out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
const H = 'precision highp float; in vec2 vUv; layout(location=0) out vec4 oC; uniform sampler2D tA; uniform vec2 uPx;';
const DOWN = H + /* glsl */`uniform float uFirst;
vec3 s(vec2 o){ vec3 c=texture(tA,vUv+o*uPx).rgb; return min(c,vec3(40.)); }
float kw(vec3 c){ return 1./(1.+max(c.r,max(c.g,c.b))*uFirst); }
void main(){
  vec3 a=s(vec2(-1,-1)),b=s(vec2(1,-1)),c=s(vec2(-1,1)),d=s(vec2(1,1)),e=s(vec2(0));
  vec3 f=s(vec2(-2,0)),g=s(vec2(2,0)),h=s(vec2(0,-2)),i=s(vec2(0,2)),j=s(vec2(-2,-2)),k=s(vec2(2,-2)),l=s(vec2(-2,2)),m=s(vec2(2,2));
  vec3 g0=(a+b+c+d)*.25,g1=(j+h+f+e)*.25,g2=(h+k+e+g)*.25,g3=(f+e+l+i)*.25,g4=(e+g+i+m)*.25;
  float w0=.5*kw(g0),w1=.125*kw(g1),w2=.125*kw(g2),w3=.125*kw(g3),w4=.125*kw(g4);
  vec3 r=(g0*w0+g1*w1+g2*w2+g3*w3+g4*w4)/(w0+w1+w2+w3+w4);
  if(uFirst>.5){ float q=max(r.r,max(r.g,r.b)); r*=smoothstep(.75,2.2,q); }
  oC=vec4(r,1.);
}`;
const UP = H + /* glsl */`uniform float uW;
void main(){ vec3 r=vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ float w=(2.-abs(float(x)))*(2.-abs(float(y)))/16.; r+=texture(tA,vUv+vec2(x,y)*uPx).rgb*w; } oC=vec4(r*uW,1.); }`;
const DOF = H + /* glsl */`uniform highp sampler2D tD; uniform float uNear,uFar,uFocus,uAper; uniform vec2 uAsp;
float lin(float z){ return uNear*uFar/(uFar-z*(uFar-uNear)); }
float coc(vec2 u){ float d=lin(texture(tD,u).r); return clamp(abs(d-uFocus)/d*uAper,0.,1.); }
void main(){
  float c0=coc(vUv); vec3 col=texture(tA,vUv).rgb; float tot=1.; float d0=lin(texture(tD,vUv).r);
  float rad=.6; 
  for(int i=0;i<44;i++){ float fi=float(i)+.5; float r=sqrt(fi/44.); float a=fi*2.39996; vec2 o=vec2(cos(a),sin(a))*r; vec2 u=vUv+o*uAsp;
    float c=coc(u); float d=lin(texture(tD,u).r); if(d>d0) c=min(c,c0*1.6); float m=smoothstep(r-.12,r+.02,c); vec3 s=min(texture(tA,u).rgb,vec3(12.)); col+=s*m; tot+=m; }
  oC=vec4(col/tot,1.);
}`;
const FINAL = H + /* glsl */`uniform sampler2D tB; uniform float uExp,uBloom,uTime,uVig,uGrain;
vec3 aces(vec3 v){
  const mat3 A=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777);
  const mat3 B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
  v=A*v; vec3 a=v*(v+.0245786)-.000090537, b=v*(.983729*v+.4329510)+.238081; return clamp(B*(a/b),0.,1.);
}
float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
void main(){
  vec2 q=vUv-.5; float r2=dot(q,q);
  vec3 c; vec2 ca=q*r2*.0035; c.r=texture(tA,vUv+ca).r; c.g=texture(tA,vUv).g; c.b=texture(tA,vUv-ca).b;
  c+=texture(tB,vUv).rgb*uBloom;
  c*=uExp*mix(1.,1.-r2*1.25,uVig);
  c=aces(c*1.35);
  float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.10);
  c=mix(c*12.92,1.055*pow(max(c,vec3(.0031308)),vec3(1./2.4))-.055,step(.0031308,c));
  c+=(h(gl_FragCoord.xy+fract(uTime)*91.7)-.5)*uGrain;
  oC=vec4(c,1.);
}`;

export class Post {
  hdr!: THREE.WebGLRenderTarget; private dofRT: THREE.WebGLRenderTarget | null = null;
  private mips: THREE.WebGLRenderTarget[] = [];
  private scene = new THREE.Scene(); private cam = new THREE.Camera(); private quad: THREE.Mesh;
  private mDown; private mUp; private mFinal; private mDof;
  dof = false; focus = 1.5; aperture = 0.02; exposure = 1.12; bloom = 0.055;
  constructor(private r: THREE.WebGLRenderer) {
    const mk = (f: string, u: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: f, uniforms: { tA: { value: null }, uPx: { value: new THREE.Vector2() }, ...u }, depthTest: false, depthWrite: false });
    this.mDown = mk(DOWN, { uFirst: { value: 0 } });
    this.mUp = mk(UP, { uW: { value: 1 } }); this.mUp.blending = THREE.AdditiveBlending; this.mUp.transparent = true;
    this.mDof = mk(DOF, { tD: { value: null }, uNear: { value: 0 }, uFar: { value: 1 }, uFocus: { value: 1 }, uAper: { value: 0 }, uAsp: { value: new THREE.Vector2() } });
    this.mFinal = mk(FINAL, { tB: { value: null }, uExp: { value: 1 }, uBloom: { value: 0 }, uTime: { value: 0 }, uVig: { value: 1 }, uGrain: { value: 0.012 } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.quad = new THREE.Mesh(g, this.mFinal); this.quad.frustumCulled = false; this.scene.add(this.quad);
  }
  resize(w: number, h: number, samples: number) {
    this.hdr?.depthTexture?.dispose(); this.hdr?.dispose(); this.dofRT?.dispose(); this.mips.forEach(m => m.dispose()); this.mips = [];
    const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } as const;
    this.hdr = new THREE.WebGLRenderTarget(w, h, { ...o, samples, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    this.dofRT = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: false });
    let a = w, b = h;
    for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push(new THREE.WebGLRenderTarget(a, b, { ...o, depthBuffer: false })); }
  }
  private pass(m: THREE.ShaderMaterial, src: THREE.WebGLRenderTarget, dst: THREE.WebGLRenderTarget | null) {
    m.uniforms.tA.value = src.texture; (m.uniforms.uPx.value as THREE.Vector2).set(1 / src.width, 1 / src.height);
    this.quad.material = m; this.r.setRenderTarget(dst); this.r.render(this.scene, this.cam);
  }
  render(cam: THREE.PerspectiveCamera, t: number) {
    let src = this.hdr;
    if (this.dof && this.dofRT) {
      const u = this.mDof.uniforms; u.tD.value = this.hdr.depthTexture; u.uNear.value = cam.near; u.uFar.value = cam.far; u.uFocus.value = this.focus; u.uAper.value = 1;
      (u.uAsp.value as THREE.Vector2).set((this.aperture * this.hdr.height) / this.hdr.width, this.aperture);
      this.pass(this.mDof, this.hdr, this.dofRT); src = this.dofRT;
    }
    const M = this.mips, ac = this.r.autoClear; this.r.autoClear = false;
    this.mDown.uniforms.uFirst.value = 1; this.pass(this.mDown, src, M[0]);
    this.mDown.uniforms.uFirst.value = 0; for (let i = 1; i < M.length; i++) this.pass(this.mDown, M[i - 1], M[i]);
    for (let i = M.length - 1; i > 0; i--) { this.mUp.uniforms.uW.value = 0.9; this.pass(this.mUp, M[i], M[i - 1]); }
    const f = this.mFinal.uniforms; f.tB.value = M[0].texture; f.uExp.value = this.exposure; f.uBloom.value = this.bloom; f.uTime.value = t;
    this.pass(this.mFinal, src, null);
    this.r.autoClear = ac;
  }
}
