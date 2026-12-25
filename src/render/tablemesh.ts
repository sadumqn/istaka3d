import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TableSpec } from '../physics/table';

export type MatKind = 'cloth' | 'rail' | 'body' | 'casting' | 'liner' | 'metal' | 'dark' | 'net';
export type Parts = Partial<Record<MatKind, THREE.BufferGeometry[]>>;

const V2 = THREE.Vector2;

/** Şekli (x,z) düzleminde alıp yukarıdan aşağı kalınlaştırır. */
function slab(shape: THREE.Shape, top: number, bottom: number, bevel: number, seg = 24, bs = 3): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(shape, { depth: top - bottom - 2 * bevel, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: bs, curveSegments: seg });
  g.translate(0, 0, bevel); g.rotateX(Math.PI / 2); g.translate(0, top, 0);
  return bevel > 0 ? toCreasedNormals(g, 0.7) : g;
}
function rrect(x0: number, z0: number, x1: number, z1: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(x0 + r, z0); s.lineTo(x1 - r, z0); s.absarc(x1 - r, z0 + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x1, z1 - r); s.absarc(x1 - r, z1 - r, r, 0, Math.PI / 2, false);
  s.lineTo(x0 + r, z1); s.absarc(x0 + r, z1 - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x0, z0 + r); s.absarc(x0 + r, z0 + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** Bant arkasını izleyen, ceplerde dışa bombeli iç hat */
function innerPath(t: TableSpec): THREE.Vector2[] {
  const hx = t.L / 2 + t.cushionW - 0.0005, hz = t.W / 2 + t.cushionW - 0.0005, out: THREE.Vector2[] = [];
  if (!t.pockets.length) return [new V2(-hx, -hz), new V2(hx, -hz), new V2(hx, hz), new V2(-hx, hz)];
  const arc = (p: { x: number; z: number; r: number }, ax: number, az: number, bx: number, bz: number) => {
    let a = Math.atan2(az - p.z, ax - p.x), b = Math.atan2(bz - p.z, bx - p.x);
    while (b < a) b += Math.PI * 2;
    for (let i = 0; i <= 28; i++) { const q = a + ((b - a) * i) / 28; out.push(new V2(p.x + Math.cos(q) * p.r, p.z + Math.sin(q) * p.r)); }
  };
  const P = (x: number, z: number) => t.pockets.find(p => (p.corner ? Math.sign(p.x) : 0) === x && Math.sign(p.z) === z)!;
  const cut = (d: number, r: number) => Math.sqrt(Math.max(0, r * r - d * d));
  // saat yönünün tersine: alt kenar (z-) soldan sağa
  const order: [number, number][] = [[-1, -1], [0, -1], [1, -1], [1, 1], [0, 1], [-1, 1]];
  for (const [sx, sz] of order) {
    const p = P(sx, sz);
    const dz = cut(hx - Math.abs(p.x), p.r), dx = cut(hz - Math.abs(p.z), p.r);
    if (sx === 0) { if (sz < 0) arc(p, p.x - dx, -hz, p.x + dx, -hz); else arc(p, p.x + dx, hz, p.x - dx, hz); }
    else {
      const onX: [number, number] = [sx * hx, p.z - sz * dz], onZ: [number, number] = [p.x - sx * dx, sz * hz];
      if (sx * sz > 0) arc(p, ...onX, ...onZ); else arc(p, ...onZ, ...onX);
      if (sx * sz > 0 && sx < 0) { /* sol alt: x kenarından z kenarına */ }
    }
  }
  return out;
}

/** Tek bant parçasını burun çizgisi boyunca süpürerek kurar. */
function cushion(t: TableSpec, k: number): THREE.BufferGeometry {
  const pc = t.pieces[k], h = t.cushionH, top = t.railTop, cw = t.cushionW;
  // düz kısımları gölgelendirme için böl
  const P: [number, number][] = [];
  for (let i = 0; i < pc.pts.length; i++) {
    P.push(pc.pts[i]);
    if (i + 1 < pc.pts.length) {
      const [ax, az] = pc.pts[i], [bx, bz] = pc.pts[i + 1], n = Math.floor(Math.hypot(bx - ax, bz - az) / 0.12);
      for (let j = 1; j < n; j++) P.push([ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n]);
    }
  }
  const alongX = pc.nz !== 0, nose = (p: [number, number]) => (alongX ? Math.abs(p[1]) - t.W / 2 : Math.abs(p[0]) - t.L / 2);
  const back = (p: [number, number]): [number, number] => alongX ? [p[0], -pc.nz * (pc.back + 0.0078)] : [-pc.nx * (pc.back + 0.0078), p[1]];
  const prof: [number, number][] = [[0.024, 0.001], [0.0075, h - 0.0105], [0.0022, h - 0.0045], [0.0004, h - 0.0018], [0, h], [-1, 0.03], [-1, 0.14], [-1, 0.5], [-1, 1]];
  const rows: THREE.Vector3[][] = [];
  P.forEach((p, i) => {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)];
    let nx = b[1] - a[1], nz = -(b[0] - a[0]); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    // dış yön: masadan uzağa
    if (nx * -pc.nx + nz * -pc.nz < -1e-3 || (Math.abs(nx * pc.nx + nz * pc.nz) < 1e-3 && ((back(p)[0] - p[0]) * nx + (back(p)[1] - p[1]) * nz) < 0)) { nx = -nx; nz = -nz; }
    const tight = t.kind === 'pool' && nose(p) > 1e-6 ? 0.16 : 1, q = back(p), d = Math.max(0, nose(p)), rise = (top - h) * Math.min(1, d / cw);
    rows.push(prof.map(([o, y]) => {
      if (o >= 0) return new THREE.Vector3(p[0] + nx * o * tight, y + (y > 0.01 ? rise : 0), p[1] + nz * o * tight);
      const w = Math.min(1, y), yy = h + rise + (top + 0.0006 - h - rise) * Math.min(1, w * 1.6) + (w < 0.05 ? 0.0012 : w < 1 ? 0.0010 * (1 - w) : 0);
      return new THREE.Vector3(p[0] + (q[0] - p[0]) * w, yy, p[1] + (q[1] - p[1]) * w);
    }));
  });
  const pos: number[] = [], idx: number[] = [], m = prof.length;
  for (const r of rows) for (const v of r) pos.push(v.x, v.y, v.z);
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < m; j++) {
    const a = i * m + j, b = a + 1, c = a + m, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  // üst yüzeyin normali yukarı bakmalı
  const N = g.getAttribute('normal') as THREE.BufferAttribute; let up = 0;
  for (let i = m - 2; i < N.count; i += m) up += N.getY(i);
  if (up < 0) { for (let i = 0; i < idx.length; i += 3) { const q = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = q; } g.setIndex(idx); g.computeVertexNormals(); }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(rows.length * m * 2), 2));
  return g;
}

/** Yuvarlatılmış kenarlı, aşağı doğru daralan/genişleyen kutu */
export function taper(w0: number, d0: number, w1: number, d1: number, y0: number, y1: number, r = 0.012, bevel = 0.006): THREE.BufferGeometry {
  const g = slab(rrect(-0.5, -0.5, 0.5, 0.5, 0.001), y1, y0, 0, 4);
  void r; void bevel;
  const b = new THREE.BoxGeometry(1, y1 - y0, 1, 1, 1, 1); g.dispose();
  b.translate(0, (y0 + y1) / 2, 0);
  const p = b.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const k = (p.getY(i) - y0) / (y1 - y0);
    p.setX(i, p.getX(i) * (w0 + (w1 - w0) * k)); p.setZ(i, p.getZ(i) * (d0 + (d1 - d0) * k));
  }
  b.computeVertexNormals();
  // ahşap damarı dikey aksın
  const uv = b.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getY(i), p.getX(i) + p.getZ(i));
  return b;
}
const lathe = (pts: [number, number][], seg = 32, a = 0, l = Math.PI * 2) => new THREE.LatheGeometry(pts.map(([r, y]) => new V2(r, y)), seg, a, l);
const planarUV = (g: THREE.BufferGeometry) => {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)) > 0.7; uv[i * 2] = ax ? p.getZ(i) : p.getX(i); uv[i * 2 + 1] = p.getY(i) + (Math.abs(n.getY(i)) > 0.7 ? p.getZ(i) : 0); }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
};

export function buildTable(t: TableSpec): Parts {
  const parts: Parts = {};
  const add = (k: MatKind, g: THREE.BufferGeometry) => { (parts[k] ??= []).push(g.index ? g.toNonIndexed() : g); };
  const hx = t.L / 2, hz = t.W / 2, o = t.cushionW + t.railW, ox = hx + o, oz = hz + o, snk = t.kind === 'snooker', pool = t.kind === 'pool';

  // çuha yatağı, delikleriyle
  const bed = rrect(-hx - 0.16, -hz - 0.16, hx + 0.16, hz + 0.16, 0.001);
  for (const p of t.pockets) { const h = new THREE.Path(); h.absarc(p.x, p.z, p.r, 0, Math.PI * 2, true); bed.holes.push(h); }
  const bg = new THREE.ShapeGeometry(bed, 40); bg.rotateX(Math.PI / 2);
  const bi = bg.index!; for (let i = 0; i < bi.count; i += 3) { const a = bi.getX(i); bi.setX(i, bi.getX(i + 1)); bi.setX(i + 1, a); }
  bg.computeVertexNormals();
  { const n = bg.getAttribute('normal') as THREE.BufferAttribute; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0); }
  add('cloth', bg);
  t.pieces.forEach((_, k) => add('cloth', cushion(t, k)));

  // küpeşte
  const rail = rrect(-ox, -oz, ox, oz, t.pockets.length ? 0.055 : 0.03);
  const hole = new THREE.Path(innerPath(t)); rail.holes.push(hole);
  add('rail', slab(rail, t.railTop, -0.062, 0.007, 20, 4));

  // cepler
  for (const p of t.pockets) {
    const at = (g: THREE.BufferGeometry) => { g.translate(p.x, 0, p.z); return g; };
    const base = Math.atan2(p.oz, p.ox), half = p.corner ? (snk ? 1.95 : 1.92) : (snk ? 1.62 : 1.42);
    // çuhanın deliğe kıvrılan kenarı
    add('cloth', at(lathe([[p.r + 0.0001, 0], [p.r - 0.002, -0.0008], [p.r - 0.0042, -0.0032], [p.r - 0.0052, -0.0075], [p.r - 0.0055, -0.03]], 56, Math.atan2(-p.ox, -p.oz) - (Math.PI - half), 2 * (Math.PI - half))));
    // iç astar
    const a0 = base - half - 0.05, L = 40, pos: number[] = [], ind: number[] = [], span = (half + 0.05) * 2;
    const ys: [number, number][] = [[p.wallR - 0.001, t.railTop - 0.001], [p.wallR - 0.0035, t.railTop * 0.55], [p.wallR - 0.002, 0], [p.wallR - 0.003, -0.05], [p.wallR - 0.006, -0.13], [p.wallR - 0.014, -0.20]];
    for (let i = 0; i <= L; i++) { const q = a0 + (span * i) / L; for (const [r, y] of ys) pos.push(p.x + Math.cos(q) * r, y, p.z + Math.sin(q) * r); }
    for (let i = 0; i < L; i++) for (let j = 0; j + 1 < ys.length; j++) { const a = i * ys.length + j; ind.push(a, a + ys.length, a + 1, a + 1, a + ys.length, a + ys.length + 1); }
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); lg.setIndex(ind); lg.computeVertexNormals();
    lg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2).map((_, i) => (i % 2 ? pos[(i >> 1) * 3 + 1] * 6 : (i >> 1) / 40)), 2));
    add('liner', lg);
    add('liner', at(lathe([[p.r - 0.006, -0.02], [p.r - 0.008, -0.2], [0.0001, -0.21]], 40)));
    // üst halka (döküm veya deri kaplı pirinç)
    const w = snk ? 0.017 : 0.021, r0 = p.r - 0.0012, s = new THREE.Shape();
    s.absarc(p.x, p.z, r0 + w, base - half, base + half, false); s.absarc(p.x, p.z, r0, base + half, base - half, true); s.closePath();
    add('casting', slab(s, t.railTop + 0.0030, -0.03, 0.0026, 40, 4));
    if (snk) {
      // file torba
      const net: [number, number][] = [[p.r + 0.006, -0.062], [p.r + 0.002, -0.10], [p.r - 0.004, -0.15], [p.r - 0.016, -0.19], [0.012, -0.215]];
      add('net', at(lathe(net, 24)));
      add('metal', at(new THREE.TorusGeometry(p.r + 0.007, 0.004, 8, 36).rotateX(Math.PI / 2).translate(0, -0.064, 0)));
    }
  }

  // gövde ve ayaklar
  const fl = -t.bedHeight;
  const frame = (inset: number, y0: number, y1: number, k: MatKind, th = 0.03, r = 0.03) => {
    const s = rrect(-ox + inset, -oz + inset, ox - inset, oz - inset, r), h = new THREE.Path(rrect(-ox + inset + th, -oz + inset + th, ox - inset - th, oz - inset - th, Math.max(0.002, r - th)).getPoints(6)); s.holes.push(h);
    add(k, planarUV(slab(s, y1, y0, 0.004, 10, 2)));
  };
  if (snk) {
    frame(0.045, -0.235, -0.058, 'body', 0.02); frame(0.036, -0.247, -0.228, 'body'); frame(0.036, -0.078, -0.058, 'body');
    const leg: [number, number][] = [[0, fl], [0.052, fl], [0.055, fl + 0.02], [0.046, fl + 0.045], [0.036, fl + 0.06], [0.05, fl + 0.085], [0.052, fl + 0.10], [0.040, fl + 0.12], [0.046, fl + 0.20], [0.064, fl + 0.36], [0.070, fl + 0.43], [0.066, fl + 0.455], [0.048, fl + 0.475], [0.062, fl + 0.495], [0.064, fl + 0.51], [0.05, fl + 0.525]];
    for (const x of [-1, -0.34, 0.34, 1]) for (const z of [-1, 1]) {
      const X = x * (ox - 0.17), Z = z * (oz - 0.17);
      const g = lathe(leg, 40); const uv = g.getAttribute('uv') as THREE.BufferAttribute, pp = g.getAttribute('position');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, pp.getY(i), uv.getX(i) * 0.35);
      add('body', g.translate(X, 0, Z)); add('body', taper(0.135, 0.135, 0.135, 0.135, fl + 0.52, -0.2).translate(X, 0, Z));
      add('metal', lathe([[0.0, fl + 0.001], [0.056, fl + 0.001], [0.057, fl + 0.018], [0.05, fl + 0.022]], 32).translate(X, 0, Z));
    }
    for (const z of [-1, 1]) add('body', planarUV(new THREE.BoxGeometry(2 * ox - 0.5, 0.07, 0.05).translate(0, -0.27, z * (oz - 0.17))));
  } else if (pool) {
    frame(0.012, -0.20, -0.055, 'body', 0.02); frame(0.006, -0.208, -0.194, 'metal', 0.02);
    frame(0.09, -0.30, -0.212, 'dark', 0.04);
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      const X = x * (ox - 0.30), Z = z * (oz - 0.24);
      add('body', taper(0.17, 0.17, 0.25, 0.25, fl + 0.05, -0.2).translate(X, 0, Z)); add('metal', taper(0.182, 0.182, 0.178, 0.178, fl + 0.035, fl + 0.055).translate(X, 0, Z));
      add('dark', taper(0.12, 0.12, 0.12, 0.12, fl, fl + 0.036).translate(X, 0, Z));
    }
  } else {
    frame(0.035, -0.175, -0.055, 'body'); frame(0.028, -0.185, -0.17, 'metal', 0.02);
    frame(0.10, -0.25, -0.17, 'dark', 0.05);
    for (const x of [-1, 1]) {
      const X = x * (ox - 0.52);
      add('body', taper(0.30, 1.02, 0.42, 1.24, fl + 0.07, -0.21).translate(X, 0, 0)); add('metal', taper(0.36, 1.10, 0.34, 1.08, fl + 0.045, fl + 0.07).translate(X, 0, 0)); add('dark', taper(0.30, 1.0, 0.30, 1.0, fl, fl + 0.046).translate(X, 0, 0));
      for (const z of [-1, 1]) add('metal', taper(0.012, 0.012, 0.012, 0.012, fl + 0.08, -0.215).translate(X + x * 0.185, 0, z * 0.42));
    }
  }
  return parts;
}

export function merged(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = list.map(g => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); if (!n.getAttribute('uv')) n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n.getAttribute('position').count * 2), 2)); return n; });
  return mergeGeometries(clean, false)!;
}

/** Istaka: uçtan (0) dip kısma (1.45 m) doğru +y ekseninde. uv.y metre cinsinden uzaklık. */
export function cueGeometry(): THREE.BufferGeometry {
  const len = 1.45, pts: [number, number][] = [[0.0001, 0], [0.0032, 0.0004], [0.0052, 0.0018], [0.0061, 0.0045], [0.0062, 0.0085], [0.0063, 0.03]];
  for (let i = 1; i <= 26; i++) { const s = 0.03 + ((len - 0.05) * i) / 26; pts.push([0.0063 + 0.0082 * Math.pow(s / len, 1.15), s]); }
  pts.push([0.0146, len - 0.012], [0.0128, len - 0.003], [0.0001, len]);
  const g = lathe(pts, 28), uv = g.getAttribute('uv') as THREE.BufferAttribute, p = g.getAttribute('position');
  for (let i = 0; i < uv.count; i++) uv.setY(i, p.getY(i));
  return g;
}
