import * as THREE from 'three';
import { NB, NL, VERT, COMMON, BALL_FRAG, CLOTH_FRAG, SOLID_FRAG, CUE_FRAG, FLOOR_FRAG, EMIT_FRAG } from './glsl';
import { buildTable, cueGeometry, merged, type MatKind } from './tablemesh';
import { buildRoom, roomLights } from './room';
import { levhaTexture } from './levha';
import { noiseTexture, clothTexture, woodTexture, floorTexture, digitTexture, cityTexture, posterTexture } from './textures';
import { Post } from './post';
import type { TableSpec } from '../physics/table';
import type { BallDef } from '../rules/rules';

export type ClothName = 'mavi' | 'yesil' | 'bordo' | 'gri';
export const CLOTHS: Record<ClothName, { name: string; hex: string; lin: [number, number, number] }> = {
  mavi: { name: 'Mavi', hex: '#1d6fb5', lin: [0.010, 0.135, 0.400] },
  yesil: { name: 'Yeşil', hex: '#17733b', lin: [0.018, 0.225, 0.070] },
  bordo: { name: 'Bordo', hex: '#7d1526', lin: [0.200, 0.010, 0.022] },
  gri: { name: 'Antrasit', hex: '#4b5663', lin: [0.062, 0.078, 0.100] },
};
export type Quality = 'dusuk' | 'orta' | 'yuksek' | 'ultra';
const Q: Record<Quality, { dpr: number; samples: number; patches: number; hi: boolean }> = {
  dusuk: { dpr: 0.75, samples: 2, patches: 3, hi: false },
  orta: { dpr: 1, samples: 2, patches: 6, hi: false },
  yuksek: { dpr: 1.5, samples: 4, patches: 8, hi: true },
  ultra: { dpr: 2, samples: 4, patches: 8, hi: true },
};

const lin = (hex: string) => { const c = new THREE.Color(hex); return c; };
const LINE_V = `in vec4 aCol; in vec2 aUv; in vec3 aN; uniform vec3 uPxW; out vec4 vC; out vec2 vU;
void main(){ vC=aCol; vU=aUv; mat4 M=projectionMatrix*viewMatrix; vec4 c0=M*vec4(position,1.); vec3 o=vec3(aN.x,0.,aN.y);
  vec4 c1=M*vec4(position+o*aN.z,1.); vec2 q=(c1.xy/max(c1.w,1e-3)-c0.xy/max(c0.w,1e-3))*uPxW.xy; float k=c0.w>.02?clamp(uPxW.z/max(length(q),1e-4),1.,9.):1.;
  gl_Position=M*vec4(position+o*aN.z*k*aUv.x,1.); gl_Position.z-=.00004*gl_Position.w; }`;
const LINE_F = 'precision highp float; in vec4 vC; in vec2 vU; layout(location=0) out vec4 oC; void main(){ float f=fwidth(vU.x)+1e-4; float a=clamp((1.-abs(vU.x))/(f*1.15),0.,1.); if(vU.y>=0.) a*=smoothstep(.0,.12,fract(vU.y))*(1.-smoothstep(.52,.64,fract(vU.y))); oC=vec4(vC.rgb,vC.a*a); }';

/** Çuhaya yapışık çizgiler: nişan yardımı ve top yolları */
export class Ribbons {
  mesh: THREE.Mesh; private pos: Float32Array; private col: Float32Array; private uv: Float32Array; private nr: Float32Array; private n = 0; private cap: number;
  constructor(cap = 30000) {
    this.cap = cap; this.pos = new Float32Array(cap * 3); this.col = new Float32Array(cap * 4); this.uv = new Float32Array(cap * 2); this.nr = new Float32Array(cap * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aCol', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aN', new THREE.BufferAttribute(this.nr, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aUv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uPxW: { value: new THREE.Vector3(500, 300, 1.5) } }, glslVersion: THREE.GLSL3, vertexShader: LINE_V, fragmentShader: LINE_F, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  clear() { this.n = 0; }
  private v(x: number, y: number, z: number, nx: number, nz: number, w: number, c: number[], a: number, s: number, l: number) {
    if (this.n >= this.cap) return; const i = this.n++;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.col[i * 4] = c[0]; this.col[i * 4 + 1] = c[1]; this.col[i * 4 + 2] = c[2]; this.col[i * 4 + 3] = a; this.uv[i * 2] = s; this.uv[i * 2 + 1] = l; this.nr[i * 3] = nx; this.nr[i * 3 + 1] = nz; this.nr[i * 3 + 2] = w;
  }
  line(p: number[][], w: number, c: number[], a0: number, a1 = a0, dash = 0, y = 0.0014) {
    let L = 0; const m = p.length; if (m < 2) return;
    const nrm = p.map((_, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(m - 1, i + 1)]; const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [-dz / l, dx / l]; });
    for (let i = 0; i + 1 < m; i++) {
      const A = p[i], B = p[i + 1], s = Math.hypot(B[0] - A[0], B[1] - A[1]), u0 = dash ? L / dash : -1, u1 = dash ? (L + s) / dash : -1; L += s;
      const ca = a0 + ((a1 - a0) * i) / (m - 1), cb = a0 + ((a1 - a0) * (i + 1)) / (m - 1), n0 = nrm[i], n1 = nrm[i + 1], ya = A[2] ?? y, yb = B[2] ?? y;
      const q = (P: number[], n: number[], s: number, aa: number, u: number, yy: number) => this.v(P[0], yy, P[1], n[0], n[1], w, c, aa, s, u);
      q(A, n0, 1, ca, u0, ya); q(A, n0, -1, ca, u0, ya); q(B, n1, 1, cb, u1, yb); q(B, n1, 1, cb, u1, yb); q(A, n0, -1, ca, u0, ya); q(B, n1, -1, cb, u1, yb);
    }
  }
  ring(x: number, z: number, r: number, w: number, c: number[], a: number, y = 0.0014, dash = 0) {
    const p: number[][] = []; for (let i = 0; i <= 48; i++) { const q = (i / 48) * Math.PI * 2; p.push([x + Math.cos(q) * r, z + Math.sin(q) * r]); }
    this.line(p, w, c, a, a, dash, y);
  }
  commit() { const g = this.mesh.geometry; g.setDrawRange(0, this.n); for (const k of ['position', 'aCol', 'aUv', 'aN']) g.getAttribute(k).needsUpdate = true; this.mesh.visible = this.n > 0; }
}

export class Gfx {
  r: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(38, 1.6, 0.03, 40);
  post: Post; guides = new Ribbons(12000); trails = new Ribbons(60000);
  quality: Quality = 'yuksek'; scale = 1; spec!: TableSpec;
  private U: Record<string, THREE.IUniform>; private ballMesh!: THREE.Mesh; private cue!: THREE.Mesh; private tableG = new THREE.Group(); private roomG: THREE.Group | null = null; private lamp = new THREE.Group();
  private tex; private cubeRT; private cubeCam; private mats: THREE.Material[] = []; private roomFor = 0;
  board: HTMLCanvasElement; private boardTex: THREE.CanvasTexture; private clothU: Record<string, THREE.IUniform> | null = null;
  lampLift = 0; private w = 1; private h = 1;

  constructor(canvas: HTMLCanvasElement, q: Quality) {
    this.quality = q;
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
    this.r.info.autoReset = true; this.r.toneMapping = THREE.NoToneMapping; this.r.outputColorSpace = THREE.LinearSRGBColorSpace;
    THREE.ColorManagement.enabled = true;
    const hi = Q[q].hi;
    this.board = document.createElement('canvas'); this.board.width = 1024; this.board.height = 584;
    this.boardTex = new THREE.CanvasTexture(this.board); this.boardTex.anisotropy = 4;
    this.tex = { noise: noiseTexture(), cloth: clothTexture(), wood: woodTexture(this.r, hi), floor: floorTexture(this.r, hi), digits: digitTexture(), city: cityTexture(), posters: [0, 1, 2].map(posterTexture), levha: levhaTexture() };
    this.cubeRT = new THREE.WebGLCubeRenderTarget(hi ? 512 : 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.cubeCam = new THREE.CubeCamera(0.05, 40, this.cubeRT); this.cubeCam.position.set(0, 0.35, 0);
    const v4 = (n: number) => Array.from({ length: n }, () => new THREE.Vector4());
    const v3 = (n: number) => Array.from({ length: n }, () => new THREE.Vector3());
    const u = (value: unknown) => ({ value });
    const quat = v4(NB); quat.forEach(k => k.set(0, 0, 0, 1));
    this.U = {
      uBall: u(v4(NB)), uBallQ: u(quat), uBallC: u(v4(NB)), uBallM: u(v4(NB)), uBallN: u(0), uR: u(0.03),
      uLP: u(v3(NL)), uLN: u(0), uLHalf: u(new THREE.Vector2()), uLCol: u(new THREE.Vector3()), uLampOn: u(1), uPanel: u(v4(3)), uPanelN: u(0), uLampY: u(1), uHousing: u(new THREE.Vector4()),
      uCueA: u(new THREE.Vector3()), uCueB: u(new THREE.Vector3(1, 0, 0)), uCueOn: u(0), uEnv: u(null), uEnvI: u(0), uSpecBoost: u(1),
      uTable: u(new THREE.Vector4()), uRailTop: u(0.04), uPk: u(v4(6)), uPkN: u(0), uClothC: u(new THREE.Vector3()), uWoodC: u(new THREE.Vector3(0.2, 0.07, 0.03)), uFloorY: u(-0.8),
      uRLp: u(v3(8)), uRLc: u(v3(8)), uRLn: u(0), uDigits: u(this.tex.digits), uWoodT: u(this.tex.wood), uClothT: u(this.tex.cloth), uNoiseT: u(this.tex.noise), uFloorT: u(this.tex.floor), uTime: u(0), uSpots: u(1),
    };
    this.post = new Post(this.r);
    this.scene.add(this.tableG, this.lamp, this.guides.mesh, this.trails.mesh);
    // toplar
    const sg = new THREE.SphereGeometry(1, 72, 48), ig = new THREE.InstancedBufferGeometry(); ig.index = sg.index; ig.setAttribute('position', sg.getAttribute('position')); ig.setAttribute('normal', sg.getAttribute('normal')); ig.setAttribute('uv', sg.getAttribute('uv'));
    ig.setAttribute('iid', new THREE.InstancedBufferAttribute(new Float32Array(NB).map((_, i) => i), 1)); ig.instanceCount = 0;
    this.ballMesh = new THREE.Mesh(ig, this.mat(BALL_FRAG, {}, { INST: '' }, true)); this.ballMesh.frustumCulled = false; this.scene.add(this.ballMesh);
    this.cue = new THREE.Mesh(cueGeometry(), this.mat(CUE_FRAG, { uCueWood: { value: new THREE.Vector3(0.42, 0.10, 0.045) }, uCueInlay: { value: new THREE.Vector3(0.02, 0.05, 0.12) } }, {}, true)); this.cue.frustumCulled = false; this.scene.add(this.cue);
  }

  private mat(frag: string, extra: Record<string, THREE.IUniform>, defines: Record<string, string> = {}, keep = false, side: THREE.Side = THREE.FrontSide): THREE.ShaderMaterial {
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: COMMON + frag, uniforms: { ...this.U, ...extra }, defines, side });
    if (!keep) this.mats.push(m);
    return m;
  }
  private solid(o: { alb: [number, number, number]; rough?: number; metal?: number; coat?: number; tex?: number; scale?: number; emis?: number; ao?: boolean; trace?: boolean; sight?: THREE.Vector4; side?: THREE.Side; room?: boolean; map?: THREE.Texture }) {
    const d: Record<string, string> = {}; if (o.trace) d.TRACE = ''; if (o.room) { d.NOSHADOW = ''; }
    return this.mat(SOLID_FRAG, { uAlb: { value: new THREE.Vector3(...o.alb) }, uRough: { value: o.rough ?? 0.5 }, uMetal: { value: o.metal ?? 0 }, uCoat: { value: o.coat ?? 0 }, uTex: { value: o.map ? 6 : o.tex ?? 0 }, uMap: { value: o.map ?? null }, uScale: { value: o.scale ?? 1 }, uEmis: { value: o.emis ?? 0 }, uSight: { value: o.sight ?? new THREE.Vector4() }, uAOY: { value: o.ao ? 1 : -99 } }, d, false, o.side ?? THREE.FrontSide);
  }

  setTable(t: TableSpec, cloth: ClothName) {
    this.spec = t;
    for (const m of this.mats) m.dispose(); this.mats = [];
    const drop = (g: THREE.Object3D) => { g.traverse(o => (o as THREE.Mesh).geometry?.dispose()); g.clear(); };
    drop(this.tableG); drop(this.lamp); if (this.roomG) { drop(this.roomG); this.scene.remove(this.roomG); }
    const U = this.U, snk = t.kind === 'snooker', pool = t.kind === 'pool';
    U.uR.value = t.R; (U.uTable.value as THREE.Vector4).set(t.L / 2, t.W / 2, t.cushionW, t.railW); U.uRailTop.value = t.railTop; U.uFloorY.value = -t.bedHeight;
    U.uPkN.value = t.pockets.length; t.pockets.forEach((p, i) => (U.uPk.value as THREE.Vector4[])[i].set(p.x, p.z, p.r, 0));
    const woodT: [number, number, number] = snk ? [0.78, 0.36, 0.22] : pool ? [0.62, 0.36, 0.24] : [0.40, 0.27, 0.21];
    (U.uWoodC.value as THREE.Vector3).set(woodT[0] * 0.40, woodT[1] * 0.2, woodT[2] * 0.09);

    // lamba
    const lampY = snk ? 1.02 : 0.98; U.uLampY.value = lampY;
    const few = Q[this.quality].patches <= 3, pn = 3, ph: [number, number] = snk ? [0.54, 0.40] : [0.39, 0.175], step = snk ? 1.20 : t.L / 2.9, nx = snk || few ? 1 : 2, nz = snk && !few ? 2 : 1;
    U.uPanelN.value = pn; let k = 0;
    const P = U.uLP.value as THREE.Vector3[];
    for (let i = 0; i < pn; i++) {
      const cx = (i - (pn - 1) / 2) * step; (U.uPanel.value as THREE.Vector4[])[i].set(cx, 0, ph[0], ph[1]);
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) P[k++].set(cx + ((a + 0.5) / nx - 0.5) * 2 * ph[0], lampY, ((b + 0.5) / nz - 0.5) * 2 * ph[1]);
    }
    U.uLN.value = k; (U.uLHalf.value as THREE.Vector2).set(ph[0] / nx, ph[1] / nz);
    const hX = ((pn - 1) / 2) * step + ph[0] + 0.05, hZ = ph[1] + 0.05; (U.uHousing.value as THREE.Vector4).set(0, 0, hX, hZ);
    let e0 = 0; const area = (4 * ph[0] * ph[1]) / (nx * nz); for (let i = 0; i < k; i++) { const d2 = P[i].x ** 2 + lampY ** 2 + P[i].z ** 2; e0 += ((lampY * lampY) / d2 / d2) * area; }
    const L = 3.7 / e0; (U.uLCol.value as THREE.Vector3).set(L, L * 0.965, L * 0.90); U.uSpecBoost.value = 15 / L;
    const housing = this.solid({ alb: [0.02, 0.02, 0.022], rough: 0.35, coat: 0.6, room: true });
    const hs: THREE.BufferGeometry[] = [];
    const bx = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    hs.push(bx(2 * hX, 0.05, 2 * hZ, 0, lampY + 0.032, 0));
    for (const s of [-1, 1]) { hs.push(bx(2 * hX, 0.03, 0.012, 0, lampY - 0.002, s * (hZ - 0.006)), bx(0.012, 0.03, 2 * hZ, s * (hX - 0.006), lampY - 0.002, 0)); for (const q of [-1, 1]) hs.push(new THREE.CylinderGeometry(0.0022, 0.0022, 2.4 - t.bedHeight + 0.7, 6).translate(s * hX * 0.75, lampY + 0.05 + (2.4 - t.bedHeight + 0.7) / 2, q * hZ * 0.6)); }
    this.lamp.add(new THREE.Mesh(merged(hs), housing));
    const em = this.mat(EMIT_FRAG, { uAlb: { value: new THREE.Vector3(1, 0.965, 0.9) }, uEmis: { value: 13 }, uMap: { value: null }, uUseMap: { value: 0 } });
    for (let i = 0; i < pn; i++) this.lamp.add(new THREE.Mesh(new THREE.PlaneGeometry(2 * ph[0], 2 * ph[1]).rotateX(Math.PI / 2).translate((i - (pn - 1) / 2) * step, lampY + 0.004, 0), em));

    // masa
    const marks = new THREE.Vector4(0, 0, 0, 0), spots = Array.from({ length: 7 }, () => new THREE.Vector4()); let sn = 0;
    const sp = (x: number, z: number, r: number, dark = 0) => spots[sn++].set(x, z, r, dark);
    if (snk) { const b = -t.L / 2 + 0.737; marks.set(b, 0.292, 0, 1); for (const [x, z] of [[b, 0.292], [b, -0.292], [b, 0], [0, 0], [t.L / 4, 0], [t.L / 2 - 0.324, 0]]) sp(x, z, 0.0042, 1); }
    else if (pool) { marks.set(-t.L / 4, 0, 0, 1); sp(t.L / 4, 0, 0.006, 1); sp(-t.L / 4, 0, 0.0035, 1); }
    else for (const [x, z] of [[t.L / 4, 0], [0, 0], [-t.L / 4, 0], [-t.L / 4, 0.1825], [-t.L / 4, -0.1825]]) sp(x, z, 0.0032, 1);
    this.clothU = { uMarks: { value: marks }, uSpot: { value: spots }, uSpotN: { value: sn }, uNap: { value: snk ? 1 : 0 }, uH: { value: t.cushionH } };
    const M: Record<MatKind, THREE.Material> = {
      cloth: this.mat(CLOTH_FRAG, this.clothU, {}, false, THREE.DoubleSide),
      rail: this.solid({ alb: woodT, rough: 0.10, coat: 1, tex: 1, trace: true, sight: new THREE.Vector4(0.094, snk ? 0 : t.pockets.length ? 3.5 : 3.5, snk ? 0 : 1.5, pool ? 1 : 0) }),
      body: this.solid({ alb: woodT, rough: 0.22, coat: 0.9, tex: 2, scale: 0.9, room: true, ao: true }),
      casting: snk ? this.solid({ alb: [0.80, 0.58, 0.27], rough: 0.24, metal: 1, trace: true }) : this.solid({ alb: [0.020, 0.020, 0.022], rough: 0.30, coat: 1, trace: true }),
      liner: this.solid({ alb: snk ? [0.055, 0.022, 0.012] : [0.012, 0.012, 0.013], rough: 0.6, tex: 3, scale: 5, side: THREE.DoubleSide }),
      metal: this.solid({ alb: snk ? [0.80, 0.58, 0.27] : [0.62, 0.62, 0.64], rough: 0.25, metal: 1, room: true, ao: true }),
      dark: this.solid({ alb: [0.012, 0.012, 0.013], rough: 0.5, room: true, ao: true }),
      net: this.solid({ alb: [0.32, 0.25, 0.14], rough: 0.8, tex: 3, scale: 14, side: THREE.DoubleSide, room: true }),
    };
    const parts = buildTable(t);
    for (const [k2, g] of Object.entries(parts)) this.tableG.add(new THREE.Mesh(merged(g!), M[k2 as MatKind]));
    // küpeştede tebeşir
    const chalk = this.solid({ alb: [0.05, 0.19, 0.40], rough: 0.9, tex: 4, scale: 9 }), label = this.solid({ alb: [0.02, 0.05, 0.10], rough: 0.5 });
    for (const [x, z, a] of [[t.L * 0.19, -(t.W / 2 + 0.118), 0.3], [-t.L * 0.31, t.W / 2 + 0.122, -0.5]] as const) {
      const g = new THREE.BoxGeometry(0.0222, 0.0150, 0.0222).translate(0, 0.0075, 0).rotateY(a).translate(x, t.railTop, z), g2 = new THREE.BoxGeometry(0.0226, 0.0135, 0.0226).translate(0, 0.00675, 0).rotateY(a).translate(x, t.railTop + 0.0002, z);
      this.tableG.add(new THREE.Mesh(g, chalk), new THREE.Mesh(g2, label));
    }

    // oda
    const fy = -t.bedHeight, rl = roomLights(fy); U.uRLn.value = rl.p.length; rl.p.forEach((p, i) => { (U.uRLp.value as THREE.Vector3[])[i].copy(p); (U.uRLc.value as THREE.Vector3[])[i].copy(rl.c[i]); });
    const boxes = Array.from({ length: 10 }, () => new THREE.Vector4()); let bn = 0; const bb = (x: number, z: number, a: number, b: number) => boxes[bn++].set(x, z, a, b);
    for (const z of [-2.65, 2.55]) bb(-5.6 + 0.6, z, 0.45, 0.98); for (const z of [-2.9, 2.75]) bb(4.65, z, 0.24, 0.24);
    if (snk) for (const x of [-1, -0.34, 0.34, 1]) boxes[bn++].set(x * (t.L / 2 + 0.0), 0, 0.05, t.W / 2); else if (!pool) for (const x of [-1, 1]) bb(x * (t.L / 2 + 0.175 - 0.52), 0, 0.17, 0.52); else for (const x of [-1, 1]) for (const z of [-1, 1]) bb(x * (t.L / 2 + 0.168 - 0.3), z * (t.W / 2 + 0.168 - 0.24), 0.08, 0.08);
    const floor = this.mat(FLOOR_FRAG, { uBox: { value: boxes }, uBoxN: { value: bn } }, { NOSHADOW: '', TABLE_SHADOW: '-0.05' });
    this.roomG = buildRoom({ solid: o => this.solid({ ...o, room: true }), emit: (c, e, map) => this.mat(EMIT_FRAG, { uAlb: { value: new THREE.Vector3(...c) }, uEmis: { value: e }, uMap: { value: map ?? null }, uUseMap: { value: map ? 1 : 0 } }), floor, city: this.tex.city, posters: this.tex.posters, board: this.boardTex, levha: this.tex.levha }, fy);
    this.scene.add(this.roomG);
    this.setCloth(cloth);
  }

  setCloth(c: ClothName) { (this.U.uClothC.value as THREE.Vector3).set(...CLOTHS[c].lin); this.capture(); }
  /** Odayı küp haritasına çeker: toplardaki ve lakedeki uzak yansımalar buradan gelir. */
  capture() {
    const vis = [this.tableG, this.lamp, this.ballMesh, this.cue, this.guides.mesh, this.trails.mesh].map(o => { const v = o.visible; o.visible = false; return [o, v] as const; });
    const U = this.U; U.uEnv.value = null; U.uEnvI.value = 0;
    for (let i = 0; i < 2; i++) { this.cubeCam.update(this.r, this.scene); if (i === 0) { break; } }
    U.uEnv.value = this.cubeRT.texture; U.uEnvI.value = 1;
    vis.forEach(([o, v]) => (o.visible = v));
  }
  /** Menü paneli için görüntü merkezini kaydırır (piksel) */
  shift(x: number, y: number) { const c = this.cam; if (!x && !y) { if (c.view) c.clearViewOffset(); } else c.setViewOffset(this.w, this.h, x, y, this.w, this.h); }
  updateBoard() { this.boardTex.needsUpdate = true; }

  setBalls(defs: BallDef[]) {
    this.U.uBallN.value = defs.length; (this.ballMesh.geometry as THREE.InstancedBufferGeometry).instanceCount = defs.length;
    defs.forEach((d, i) => {
      const c = lin(d.color); (this.U.uBallC.value as THREE.Vector4[])[i].set(c.r, c.g, c.b, 1);
      (this.U.uBallM.value as THREE.Vector4[])[i].set(d.num, d.stripe ? 1 : 0, d.style === 'pool' ? 1 : d.style === 'carom' ? 3 : d.style === 'cue' ? 4 : 2, d.style === 'carom' && i === 2 || i === 3 && d.style === 'carom' ? 1 : 0);
    });
  }
  /** f: her top için 7 değer */
  poseBalls(f: Float32Array, n: number) {
    const B = this.U.uBall.value as THREE.Vector4[], q = this.U.uBallQ.value as THREE.Vector4[];
    for (let i = 0; i < n; i++) { const o = i * 7; B[i].set(f[o], f[o + 1], f[o + 2], f[o + 1] > -0.2 ? 1 : 0); q[i].set(f[o + 3], f[o + 4], f[o + 5], f[o + 6]); }
  }
  poseCue(on: boolean, tip?: THREE.Vector3, back?: THREE.Vector3) {
    this.cue.visible = on; this.U.uCueOn.value = on ? 1 : 0;
    if (!on || !tip || !back) return;
    this.cue.position.copy(tip); this.cue.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), back);
    (this.U.uCueA.value as THREE.Vector3).copy(tip); (this.U.uCueB.value as THREE.Vector3).copy(tip).addScaledVector(back, 1.45);
  }
  set spots(v: boolean) { this.U.uSpots.value = v ? 1 : 0; }

  resize(w: number, h: number) {
    this.w = w; this.h = h; const c = Q[this.quality], dpr = Math.min(window.devicePixelRatio || 1, c.dpr) * (c.dpr < 1 ? c.dpr : 1) * this.scale;
    this.r.setPixelRatio(1); this.r.setSize(Math.max(2, Math.round(w * dpr)), Math.max(2, Math.round(h * dpr)), false);
    this.post.resize(this.r.domElement.width, this.r.domElement.height, c.samples);
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }
  setScale(s: number) { if (Math.abs(s - this.scale) > 0.01) { this.scale = s; this.resize(this.w, this.h); } }
  render(t: number) {
    this.U.uTime.value = t; const el = this.r.domElement;
    for (const r of [this.guides, this.trails]) ((r.mesh.material as THREE.ShaderMaterial).uniforms.uPxW.value as THREE.Vector3).set(el.width / 2, el.height / 2, 1.05 + 0.45 * Math.min(1.6, el.height / Math.max(1, this.h)));
    this.lamp.visible = this.cam.position.y < (this.U.uLampY.value as number) - 0.10;
    this.r.setRenderTarget(this.post.hdr); this.r.clear(); this.r.render(this.scene, this.cam);
    this.post.render(this.cam, t);
  }
}
