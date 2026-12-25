import * as THREE from 'three';

/** Döşenebilir değer gürültüsü üreten küçük yardımcı (CPU). */
function fbmTile(size: number, base: number, oct: number, seed: number, gain = 0.5): Float32Array {
  const out = new Float32Array(size * size);
  let amp = 1, sum = 0, f = base, s = seed;
  for (let o = 0; o < oct && f <= size; o++, f *= 2, amp *= gain) {
    const g = new Float32Array(f * f);
    for (let i = 0; i < g.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; g[i] = s / 4294967296; }
    for (let y = 0; y < size; y++) {
      const v = (y / size) * f, y0 = Math.floor(v), ty = v - y0, wy = ty * ty * (3 - 2 * ty), a = (y0 % f) * f, b = ((y0 + 1) % f) * f;
      for (let x = 0; x < size; x++) {
        const u = (x / size) * f, x0 = Math.floor(u), tx = u - x0, wx = tx * tx * (3 - 2 * tx), c = x0 % f, d = (x0 + 1) % f;
        const p = g[a + c] + (g[a + d] - g[a + c]) * wx, q = g[b + c] + (g[b + d] - g[b + c]) * wx;
        out[y * size + x] += (p + (q - p) * wy) * amp;
      }
    }
    sum += amp;
  }
  for (let i = 0; i < out.length; i++) out[i] = Math.min(1, Math.max(0, (out[i] / sum - 0.5) * 1.7 + 0.5));
  return out;
}

function dataTex(d: Uint8Array, s: number): THREE.DataTexture {
  const t = new THREE.DataTexture(d as unknown as BufferSource as Uint8Array<ArrayBuffer>, s, s, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

export function noiseTexture(): THREE.Texture {
  const S = 512, a = fbmTile(S, 4, 7, 11), b = fbmTile(S, 8, 6, 23), c = fbmTile(S, 16, 5, 37, 0.65), d = fbmTile(S, 64, 3, 51, 0.8);
  const o = new Uint8Array(S * S * 4);
  for (let i = 0; i < S * S; i++) { o[i * 4] = a[i] * 255; o[i * 4 + 1] = b[i] * 255; o[i * 4 + 2] = c[i] * 255; o[i * 4 + 3] = d[i] * 255; }
  return dataTex(o, S);
}

/** Kamgarn çuha dokusu: normal.xy, yükseklik, lif */
export function clothTexture(): THREE.Texture {
  const S = 512, yarn = 64, h = new Float32Array(S * S);
  const fib = fbmTile(S, 128, 3, 5, 0.8), low = fbmTile(S, 16, 4, 9);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x / S) * yarn + (low[y * S + x] - 0.5) * 0.5, v = (y / S) * yarn + (low[x * S + y] - 0.5) * 0.5;
    const iu = Math.floor(u), iv = Math.floor(v), fu = u - iu - 0.5, fv = v - iv - 0.5;
    const over = ((iu + iv) & 3) < 2;                     // 2/2 dimi örgü
    const p = over ? Math.cos(fv * Math.PI) * (0.75 + 0.25 * Math.cos(fu * 2)) : Math.cos(fu * Math.PI) * (0.72 + 0.25 * Math.cos(fv * 2));
    h[y * S + x] = p * 0.62 + fib[y * S + x] * 0.55;
  }
  const o = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, dx = h[y * S + ((x + 1) % S)] - h[y * S + ((x + S - 1) % S)], dy = h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x];
    o[i * 4] = Math.min(255, Math.max(0, 127.5 - dx * 170)); o[i * 4 + 1] = Math.min(255, Math.max(0, 127.5 - dy * 170));
    o[i * 4 + 2] = Math.min(255, h[i] * 210); o[i * 4 + 3] = fib[i] * 255;
  }
  return dataTex(o, S);
}

const BAKE_HEAD = /* glsl */`
precision highp float; in vec2 vUv; layout(location=0) out vec4 oC;
float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p, vec2 per){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); vec2 a=mod(i,per), b=mod(i+1.,per);
  return mix(mix(h2(a),h2(vec2(b.x,a.y)),f.x),mix(h2(vec2(a.x,b.y)),h2(b),f.x),f.y); }
float fbm(vec2 p, vec2 per, int o){ float s=0.,a=.5,n=0.; for(int i=0;i<o;i++){ s+=a*vn(p,per); n+=a; p*=2.; per*=2.; a*=.5; } return s/n; }
`;
// ahşap damarı: uzun yönde gerilmiş gürültü, yıllık halkalar ve gözenekler. Renk karekök kodlanır.
const WOOD = BAKE_HEAD + /* glsl */`
void main(){
  vec2 u=vUv;
  float w=fbm(u*vec2(3.,5.),vec2(3.,5.),4);
  float bend=fbm(u*vec2(2.,3.)+7.,vec2(2.,3.),3);
  float r=u.y*14.+bend*5.5+w*2.6;
  float ring=.5+.5*sin(6.2831*r); ring=pow(ring,2.2);
  float fine=fbm(u*vec2(12.,240.),vec2(12.,240.),4);
  float fib=fbm(u*vec2(30.,700.),vec2(30.,700.),2);
  float pore=smoothstep(.66,.80,vn(u*vec2(70.,640.),vec2(70.,640.)))*(.35+.65*ring);
  float fig=fbm(u*vec2(26.,4.)+bend*3.,vec2(26.,4.),3);           // dalga (figür)
  float t=.46+.30*(ring-.5)+.46*(fine-.5)+.16*(fib-.5)+.24*(w-.5)+.16*(fig-.5);
  vec3 c=mix(vec3(.20,.075,.028),vec3(.78,.43,.20),clamp(t,0.,1.));
  c=mix(c,vec3(.05,.018,.010),pore*.62);
  oC=vec4(sqrt(clamp(c,0.,1.)),clamp(.5+.5*(fine-.5)-pore*.4+.2*fig,0.,1.));
}`;
// balıksırtı parke: 2m karo, 20 hücre
const FLOOR = BAKE_HEAD + /* glsl */`
void main(){
  vec2 g=vUv*20.; vec2 c=floor(g), f=fract(g); float n=5.; float k=mod(c.x-c.y,2.*n);
  vec2 id; vec2 p; float along,across;
  if(k<n){ id=vec2(c.x-k,c.y); along=(k+f.x)/n; across=f.y; id=mod(id,20.); }
  else { float j=mod(c.y-c.x-1.,2.*n); id=vec2(c.x,c.y-j)+.5; along=(j+f.y)/n; across=f.x; id=mod(id,20.)+100.; }
  float s=h2(id*.173+3.1), s2=h2(id*.377+9.7);
  vec2 u=vec2(along*.9+s*13.,across*.35+s2*7.);
  float fine=fbm(u*vec2(6.,150.),vec2(4096.),4), w=fbm(u*vec2(3.,9.),vec2(4096.),4);
  float ring=pow(.5+.5*sin(6.2831*(u.y*9.+w*4.)),2.);
  float t=.40+.32*(ring-.5)+.5*(fine-.5)+.34*(s-.5);
  vec3 col=mix(vec3(.035,.018,.010),vec3(.30,.165,.085),clamp(t,0.,1.));
  float e=min(min(across,1.-across)*.1,min(along,1.-along)*.5);
  float gap=smoothstep(.0004,.0018,e);
  col*=mix(.22,1.,gap);
  oC=vec4(sqrt(col),clamp(.5+(s2-.5)*.6+(fine-.5)*.5,0.,1.)*gap);
}`;

function bake(r: THREE.WebGLRenderer, frag: string, w: number, h: number): THREE.Texture {
  const rt = new THREE.WebGLRenderTarget(w, h, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false, anisotropy: 8 });
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'out vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: frag, depthTest: false, depthWrite: false });
  const s = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q);
  r.setRenderTarget(rt); r.render(s, new THREE.Camera()); r.setRenderTarget(null);
  m.dispose(); q.geometry.dispose();
  return rt.texture;
}
export const woodTexture = (r: THREE.WebGLRenderer, hi: boolean) => bake(r, WOOD, hi ? 2048 : 1024, hi ? 2048 : 1024);
export const floorTexture = (r: THREE.WebGLRenderer, hi: boolean) => bake(r, FLOOR, hi ? 2048 : 1024, hi ? 2048 : 1024);

const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const; };
const texOf = (c: HTMLCanvasElement, aniso = 8) => { const t = new THREE.CanvasTexture(c); t.anisotropy = aniso; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };

export function digitTexture(): THREE.Texture {
  const [c, g] = canvas(2048, 512);
  g.fillStyle = '#000'; g.fillRect(0, 0, 2048, 512); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  for (let i = 0; i < 16; i++) {
    const n = i + 1, x = (i % 8) * 256 + 128, y = Math.floor(i / 8) * 256 + 128, two = n > 9;
    g.font = `700 ${two ? 150 : 176}px "Sofia Sans", Arial, sans-serif`;
    const m = g.measureText(String(n)), hgt = m.actualBoundingBoxAscent;
    g.save(); g.translate(x, y + hgt / 2); if (two) g.scale(0.86, 1); g.fillText(String(n), 0, 0); g.restore();
    if (n === 6 || n === 9) g.fillRect(x - 40, y + hgt / 2 + 14, 80, 11);
  }
  return texOf(c, 4);
}

/** Pencereden görünen gece şehri */
export function cityTexture(): THREE.Texture {
  const W = 2048, H = 1024, [c, g] = canvas(W, H);
  let s = 77; const r = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#0a1430'); sky.addColorStop(0.45, '#1d2a52'); sky.addColorStop(0.66, '#4b3f62'); sky.addColorStop(0.78, '#8a5a55');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  for (let layer = 0; layer < 4; layer++) {
    const y0 = H * (0.62 + layer * 0.075), shade = ['#2b2f52', '#1c2140', '#12162c', '#0a0d1b'][layer];
    let x = -40;
    while (x < W) {
      const w = 46 + r() * 110, h = (90 + r() * r() * 420) * (1 - layer * 0.12);
      g.fillStyle = shade; g.fillRect(x, y0 - h, w, H);
      if (r() < 0.25) g.fillRect(x + w * 0.45, y0 - h - 50 - r() * 60, 5, 120);
      const cw = 9 + layer * 2, ch = 13 + layer * 3;
      for (let yy = y0 - h + 10; yy < y0 + 160; yy += ch) for (let xx = x + 6; xx < x + w - cw; xx += cw) if (r() < 0.2 + layer * 0.03) {
        g.globalAlpha = 0.25 + r() * 0.65; g.fillStyle = r() < 0.72 ? '#ffce8a' : r() < 0.6 ? '#dfeaff' : '#ff9d6b';
        g.fillRect(xx, yy, cw * 0.5, ch * 0.5);
      }
      g.globalAlpha = 1; x += w + r() * 14;
    }
  }
  // cadde ışıkları, bokeh
  for (let i = 0; i < 260; i++) {
    const x = r() * W, y = H * (0.84 + r() * 0.16), q = 4 + r() * 12;
    g.globalAlpha = 0.10 + r() * 0.4; g.fillStyle = ['#ffb463', '#ff5a3c', '#fff0d0', '#78b4ff'][Math.floor(r() * 4)];
    g.beginPath(); g.arc(x, y, q, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
  return texOf(c);
}

/** Duvar afişleri: bilardo geometrisinden soyut baskılar */
export function posterTexture(k: number): THREE.Texture {
  const [c, g] = canvas(512, 720);
  if (k === 0) {
    g.fillStyle = '#e9e1cd'; g.fillRect(0, 0, 512, 720); g.fillStyle = '#1b4f8f'; g.fillRect(46, 60, 420, 440);
    g.strokeStyle = '#e9e1cd'; g.lineWidth = 5; g.beginPath(); g.moveTo(90, 460); g.lineTo(430, 250); g.lineTo(250, 92); g.lineTo(86, 250); g.lineTo(300, 440); g.stroke();
    for (const [x, y, col, r] of [[90, 460, '#f4efe2', 26], [300, 440, '#c4161c', 26], [330, 190, '#f1b40a', 26]] as const) { g.fillStyle = col; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
    g.fillStyle = '#16202e'; g.font = '800 104px "Sofia Sans Extra Condensed", sans-serif'; g.fillText('ÜÇ BANT', 46, 640);
  } else if (k === 1) {
    g.fillStyle = '#0c5b3c'; g.fillRect(0, 0, 512, 720); const R = 34;
    for (let row = 0; row < 5; row++) for (let j = 0; j <= row; j++) { g.fillStyle = '#b5121b'; g.beginPath(); g.arc(256 + (j - row / 2) * R * 2.06, 200 + row * R * 1.79, R, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(256 + (j - row / 2) * R * 2.06 - 10, 188 + row * R * 1.79, 6, 0, 7); g.fill(); }
    g.fillStyle = '#ee7f9d'; g.beginPath(); g.arc(256, 128, R, 0, 7); g.fill();
    g.fillStyle = '#f2ead6'; g.font = '800 132px "Sofia Sans Extra Condensed", sans-serif'; g.textAlign = 'center'; g.fillText('147', 256, 610);
  } else {
    g.fillStyle = '#c4281c'; g.fillRect(0, 0, 512, 720); g.fillStyle = '#121212'; g.beginPath(); g.arc(256, 320, 200, 0, 7); g.fill();
    g.fillStyle = '#f2ead6'; g.beginPath(); g.arc(256, 320, 96, 0, 7); g.fill(); g.fillStyle = '#121212'; g.textAlign = 'center'; g.font = '800 170px "Sofia Sans", sans-serif'; g.fillText('8', 256, 380);
  }
  return texOf(c, 4);
}
