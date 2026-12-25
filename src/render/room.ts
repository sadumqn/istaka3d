import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { merged } from './tablemesh';
import { buildLevha } from './levha';

/** Oda: x ±5.6, z ±4.3, tavan 3.2 m. Zemin y = floorY. */
export interface RoomDeps {
  solid: (o: { alb: [number, number, number]; rough?: number; metal?: number; coat?: number; tex?: number; scale?: number; emis?: number; ao?: boolean; map?: THREE.Texture; side?: THREE.Side }) => THREE.Material;
  emit: (c: [number, number, number], e: number, map?: THREE.Texture) => THREE.Material;
  floor: THREE.Material; city: THREE.Texture; posters: THREE.Texture[]; board: THREE.Texture; levha: THREE.Texture;
}
export const ROOM = { x: 5.6, z: 4.3, h: 3.2 };

export function buildRoom(d: RoomDeps, fy: number): THREE.Group {
  const G = new THREE.Group(), { x: X, z: Z, h: H } = ROOM;
  const mesh = (g: THREE.BufferGeometry | THREE.BufferGeometry[], m: THREE.Material) => { const k = new THREE.Mesh(Array.isArray(g) ? merged(g) : g, m); G.add(k); return k; };
  const box = (w: number, h: number, dd: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, dd).translate(x, fy + y, z);
  const rbox = (w: number, h: number, dd: number, x: number, y: number, z: number, r = 0.04) => new RoundedBoxGeometry(w, h, dd, 4, r).translate(x, fy + y, z);

  mesh(new THREE.PlaneGeometry(2 * X, 2 * Z).rotateX(-Math.PI / 2).translate(0, fy, 0), d.floor);
  mesh(new THREE.PlaneGeometry(2 * X, 2 * Z).rotateX(Math.PI / 2).translate(0, fy + H, 0), d.solid({ alb: [0.035, 0.034, 0.036], rough: 0.95 }));

  // kuzey duvarı: ahşap çıtalar
  mesh(new THREE.PlaneGeometry(2 * X, H).translate(0, fy + H / 2, -Z), d.solid({ alb: [0.012, 0.012, 0.013], rough: 0.95 }));
  const slats: THREE.BufferGeometry[] = [];
  for (let x = -X + 0.04; x < X; x += 0.066) { if (Math.abs(x) < 1.32) { slats.push(box(0.036, 0.62, 0.035, x, 0.31 + 0.1, -Z + 0.03), box(0.036, H - 2.32, 0.035, x, 2.32 + (H - 2.32) / 2, -Z + 0.03)); } else slats.push(box(0.036, H - 0.1, 0.035, x, 0.1 + (H - 0.1) / 2, -Z + 0.03)); }
  for (const g of slats) { const uv = g.getAttribute('uv') as THREE.BufferAttribute, p = g.getAttribute('position'); for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getY(i) * 0.6 + Math.floor(p.getX(i) / 0.066) * 0.37, uv.getX(i) * 0.05 + Math.floor(p.getX(i) / 0.066) * 0.13); }
  mesh(slats, d.solid({ alb: [0.62, 0.52, 0.44], rough: 0.5, tex: 2, scale: 1 }));
  // skor ekranı
  mesh(rbox(2.5, 1.46, 0.07, 0, 1.47, -Z + 0.05, 0.02), d.solid({ alb: [0.01, 0.01, 0.011], rough: 0.25, coat: 1 }));
  mesh(new THREE.PlaneGeometry(2.42, 1.38).translate(0, fy + 1.47, -Z + 0.09), d.emit([1, 1, 1], 0.95, d.board));
  // tavan ışık kanalı
  mesh([box(2 * X - 0.3, 0.03, 0.03, 0, H - 0.06, -Z + 0.12), box(2 * X - 0.3, 0.012, 0.02, 0, 0.09, -Z + 0.06)], d.emit([1, 0.62, 0.3], 5));

  // güney duvarı: pencereler
  const wall = d.solid({ alb: [0.075, 0.105, 0.120], rough: 0.85, tex: 4, scale: 0.35 });
  const winW = 2.5, gap = 0.35, n = 4, tot = n * winW + (n - 1) * gap, x0 = -tot / 2;
  const S: THREE.BufferGeometry[] = [box(2 * X, 0.55, 0.12, 0, 0.275, Z), box(2 * X, 0.42, 0.12, 0, H - 0.21, Z)], fr: THREE.BufferGeometry[] = [];
  S.push(box((2 * X - tot) / 2, H, 0.12, -X + (2 * X - tot) / 4, H / 2, Z), box((2 * X - tot) / 2, H, 0.12, X - (2 * X - tot) / 4, H / 2, Z));
  for (let i = 0; i < n; i++) {
    const cx = x0 + winW / 2 + i * (winW + gap);
    if (i < n - 1) S.push(box(gap, H, 0.12, cx + winW / 2 + gap / 2, H / 2, Z));
    for (const q of [-winW / 2, 0, winW / 2]) fr.push(box(0.035, 2.24, 0.06, cx + q, 1.66, Z - 0.05));
    for (const y of [0.56, 1.2, 2.77]) fr.push(box(winW, 0.035, 0.06, cx, y, Z - 0.05));
  }
  mesh(S, wall); mesh(fr, d.solid({ alb: [0.012, 0.012, 0.013], rough: 0.4 }));
  mesh(new THREE.PlaneGeometry(16, 5.2).rotateY(Math.PI).translate(0, fy + 1.55, Z + 2.2), d.emit([1, 1, 1], 1.15, d.city));
  mesh(box(2 * X - 1, 0.04, 0.3, 0, 0.57, Z - 0.16), d.solid({ alb: [0.6, 0.5, 0.42], rough: 0.3, tex: 2, scale: 1, coat: 1 }));

  // doğu ve batı duvarları: boya ve lambri
  for (const s of [-1, 1]) {
    mesh(new THREE.PlaneGeometry(2 * Z, H).rotateY(-s * Math.PI / 2).translate(s * X, fy + H / 2, 0), wall);
    const pn: THREE.BufferGeometry[] = [box(0.03, 0.12, 2 * Z, s * (X - 0.015), 0.06, 0), box(0.045, 0.05, 2 * Z, s * (X - 0.02), 1.02, 0)];
    for (let z = -Z + 0.5; z < Z; z += 0.86) { pn.push(box(0.022, 0.72, 0.035, s * (X - 0.012), 0.55, z - 0.36), box(0.022, 0.72, 0.035, s * (X - 0.012), 0.55, z + 0.36), box(0.022, 0.035, 0.72, s * (X - 0.012), 0.92, z), box(0.022, 0.035, 0.72, s * (X - 0.012), 0.19, z)); }
    mesh(pn, d.solid({ alb: [0.085, 0.12, 0.135], rough: 0.45, coat: 0.6 }));
    mesh([box(0.03, 0.03, 2 * Z - 0.3, s * (X - 0.12), H - 0.06, 0)], d.emit([1, 0.66, 0.36], 4.2));
  }
  // levha: doğu duvarında, uzun eksende nişan alırken karşıda
  { const L = buildLevha(d, d.levha); L.rotation.y = -Math.PI / 2; L.position.set(X - 0.005, fy + 1.84, 0); G.add(L); }
  // afişler: levhanın iki yanında ve batıda koltuğun üstünde
  ([[1, -3.1], [1, 3.1], [-1, 2.55]] as const).forEach(([s, z], i) => {
    const t = d.posters[[0, 2, 1][i]];
    mesh(rbox(0.035, 1.06, 0.78, s * (X - 0.03), 1.78, z, 0.008), d.solid({ alb: [0.012, 0.011, 0.01], rough: 0.3 }));
    mesh(new THREE.PlaneGeometry(0.68, 0.956).rotateY((-s * Math.PI) / 2).translate(s * (X - 0.052), fy + 1.78, z), d.solid({ alb: [1, 1, 1], rough: 0.35, map: t }));
    mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.42, 12).rotateX(Math.PI / 2).translate(s * (X - 0.17), fy + 2.42, z), d.solid({ alb: [0.7, 0.55, 0.3], rough: 0.25, metal: 1 }));
  });
  // ıstakalık
  const rk: THREE.BufferGeometry[] = [rbox(0.06, 0.16, 1.7, -X + 0.05, 2.02, 0, 0.015), rbox(0.16, 0.05, 1.7, -X + 0.09, 0.62, 0, 0.015)];
  for (const g of rk) { const uv = g.getAttribute('uv') as THREE.BufferAttribute, p = g.getAttribute('position'); for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getZ(i), p.getY(i) + p.getX(i)); }
  mesh(rk, d.solid({ alb: [0.7, 0.5, 0.42], rough: 0.25, tex: 2, scale: 0.6, coat: 1 }));
  const shaft: THREE.BufferGeometry[] = [], butt: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) { const z = -0.72 + i * 0.18; shaft.push(new THREE.CylinderGeometry(0.0062, 0.010, 0.74, 14).translate(-X + 0.11, fy + 1.74, z)); butt.push(new THREE.CylinderGeometry(0.010, 0.0148, 0.72, 14).translate(-X + 0.11, fy + 1.01, z)); }
  mesh(shaft, d.solid({ alb: [0.62, 0.44, 0.25], rough: 0.2, coat: 1 })); mesh(butt, d.solid({ alb: [0.11, 0.03, 0.015], rough: 0.15, coat: 1 }));

  // koltuklar (batı), bistro masası ve tabureler (doğu)
  const leather = d.solid({ alb: [0.13, 0.042, 0.022], rough: 0.42, tex: 3, scale: 9, ao: true });
  for (const z of [-2.65, 2.55]) {
    const L: THREE.BufferGeometry[] = [rbox(0.86, 0.24, 1.7, -X + 0.62, 0.28, z, 0.05), rbox(0.24, 0.74, 1.7, -X + 0.24, 0.5, z, 0.09), rbox(0.86, 0.5, 0.22, -X + 0.62, 0.38, z - 0.87, 0.09), rbox(0.86, 0.5, 0.22, -X + 0.62, 0.38, z + 0.87, 0.09)];
    for (const q of [-0.4, 0.4]) L.push(rbox(0.68, 0.17, 0.77, -X + 0.7, 0.46, z + q, 0.06), rbox(0.2, 0.46, 0.76, -X + 0.42, 0.74, z + q, 0.08));
    mesh(L, leather);
    mesh([box(0.05, 0.16, 0.05, -X + 0.28, 0.08, z - 0.86), box(0.05, 0.16, 0.05, -X + 0.98, 0.08, z - 0.86), box(0.05, 0.16, 0.05, -X + 0.28, 0.08, z + 0.86), box(0.05, 0.16, 0.05, -X + 0.98, 0.08, z + 0.86)], d.solid({ alb: [0.02, 0.012, 0.01], rough: 0.4 }));
  }
  const steel = d.solid({ alb: [0.03, 0.03, 0.032], rough: 0.35, metal: 0.4 }), top = d.solid({ alb: [0.62, 0.5, 0.42], rough: 0.22, tex: 2, scale: 1.4, coat: 1 });
  for (const z of [-2.9, 2.75]) {
    const cx = X - 0.95;
    mesh([new THREE.CylinderGeometry(0.33, 0.33, 0.035, 40).translate(cx, fy + 1.05, z)], top);
    mesh([new THREE.CylinderGeometry(0.03, 0.03, 1.02, 16).translate(cx, fy + 0.53, z), new THREE.CylinderGeometry(0.24, 0.26, 0.025, 36).translate(cx, fy + 0.0125, z)], steel);
    for (const s of [-1, 1]) {
      mesh([new THREE.CylinderGeometry(0.18, 0.17, 0.07, 32).translate(cx - 0.05, fy + 0.76, z + s * 0.62)], leather);
      const lg: THREE.BufferGeometry[] = [new THREE.TorusGeometry(0.15, 0.009, 8, 32).rotateX(Math.PI / 2).translate(cx - 0.05, fy + 0.28, z + s * 0.62)];
      for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + (k * Math.PI) / 2; const c = new THREE.CylinderGeometry(0.011, 0.011, 0.76, 10); c.rotateZ(Math.cos(a) * 0.13); c.rotateX(-Math.sin(a) * 0.13); c.translate(cx - 0.05 + Math.cos(a) * 0.13, fy + 0.37, z + s * 0.62 + Math.sin(a) * 0.13); lg.push(c); }
      mesh(lg, steel);
    }
  }
  // aplikler
  const br = d.solid({ alb: [0.75, 0.55, 0.28], rough: 0.25, metal: 1 }), glow = d.emit([1, 0.72, 0.42], 7);
  for (const [x, z] of [[-X + 0.09, -1.35], [-X + 0.09, 1.35], [X - 0.09, -2.25], [X - 0.09, 2.2]] as const) {
    mesh([new THREE.CylinderGeometry(0.045, 0.045, 0.24, 24, 1, true).translate(x, fy + 1.98, z)], br);
    mesh([new THREE.CylinderGeometry(0.036, 0.036, 0.2, 20).translate(x, fy + 1.98, z)], glow);
  }
  return G;
}
/** Oda ışıkları: konum ve renk (yaklaşık, gölgesiz) */
export function roomLights(fy: number): { p: THREE.Vector3[]; c: THREE.Vector3[] } {
  const { x: X, z: Z, h: H } = ROOM, p: THREE.Vector3[] = [], c: THREE.Vector3[] = [];
  const add = (x: number, y: number, z: number, r: number, g: number, b: number) => { p.push(new THREE.Vector3(x, fy + y, z)); c.push(new THREE.Vector3(r, g, b)); };
  add(-2.8, H - 0.25, -Z + 0.75, 8.5, 5.2, 2.8); add(2.8, H - 0.25, -Z + 0.75, 8.5, 5.2, 2.8);
  add(-X + 0.42, 2.15, -1.35, 4.2, 2.5, 1.25); add(-X + 0.42, 2.15, 1.35, 4.2, 2.5, 1.25);
  add(X - 0.62, 2.45, -1.25, 6.4, 4.0, 2.2); add(X - 0.62, 2.45, 1.25, 6.4, 4.0, 2.2);
  add(-2.2, 1.9, Z - 0.5, 0.9, 1.4, 2.9); add(2.2, 1.9, Z - 0.5, 0.9, 1.4, 2.9);
  return { p, c };
}
