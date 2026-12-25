import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { merged } from './tablemesh';
import type { RoomDeps } from './room';

/** Salonun levhası. Harfler Abril Fatface'ten (SIL OFL 1.1) alınmış çizgiler: [genişlik, yol], 1000 birim = 1 em. */
const HARF: Record<string, [number, string]> = {
  B: [659, 'M21 700L320 700Q459 700 528 662Q598 625 598 536Q598 399 433 372L433 370Q633 345 633 196Q633 87 551 44Q469 0 315 0L21 0L21 19L86 19L86 681L21 681ZM281 354L281 19L328 19Q383 19 405 57Q427 95 427 169L427 222Q427 288 400 321Q373 354 304 354ZM281 681L281 373L307 373Q359 373 380 404Q400 436 400 501L400 548Q400 622 382 652Q364 681 313 681Z'],
  U: [683, 'M586 229L586 681L521 681L521 700L667 700L667 681L612 681L612 236Q612 112 557 51Q502 -10 362 -10Q223 -10 150 48Q76 106 76 247L76 681L21 681L21 700L336 700L336 681L271 681L271 213Q271 121 302 72Q334 23 416 23Q498 23 542 74Q586 125 586 229Z'],
  L: [596, 'M21 700L381 700L381 678L275 678L275 22L311 22Q396 22 446 74Q497 126 549 234L570 234L551 0L21 0L21 22L80 22L80 678L21 678Z'],
  Ş: [600, 'M325 11Q375 11 414 38Q452 65 452 120Q452 174 410 203Q369 232 292 254Q216 275 182 291Q147 307 116 333Q54 385 54 494Q54 583 118 647Q181 711 291 711Q344 711 402 696Q459 680 473 680Q487 680 498 700L509 700L516 498L500 498Q452 585 400 638Q347 690 286 690Q224 690 190 662Q156 633 156 586Q156 538 196 512Q237 487 296 471Q355 455 374 449Q392 443 420 432Q447 422 464 410Q482 399 502 382Q521 364 532 343Q559 295 559 229Q559 121 492 56Q424 -10 314 -10L301 -10L272 -59Q293 -56 305 -56Q410 -56 410 -145Q410 -186 377 -218Q344 -249 274 -249Q228 -249 200 -230Q171 -212 171 -187Q171 -162 183 -150Q195 -138 214 -138Q248 -138 260 -176L234 -196Q234 -210 242 -222Q250 -233 268 -233Q287 -233 296 -216Q304 -198 304 -162Q304 -125 302 -110Q299 -74 272 -74Q258 -74 242 -78L239 -69L275 -8Q230 -5 172 8Q114 20 104 20Q94 20 88 13Q82 6 75 -10L61 -10L51 228L68 228Q112 141 180 76Q249 11 325 11Z'],
  K: [734, 'M25 700L330 700L330 681L275 681L275 365L283 367L565 681L486 681L486 700L661 700L661 681L601 681L429 489L669 19L723 19L723 0L402 0L402 19L449 19L284 338L275 336L275 19L330 19L330 0L25 0L25 19L80 19L80 681L25 681Z'],
  I: [355, 'M25 700L330 700L330 681L275 681L275 19L330 19L330 0L25 0L25 19L80 19L80 681L25 681Z'],
  R: [716, 'M328 354L275 354L275 19L340 19L340 0L15 0L15 19L80 19L80 681L15 681L15 700L317 700Q447 700 502 686Q556 673 578 654Q626 615 626 530Q626 445 584 408Q542 372 456 365L456 362Q537 351 569 314Q601 277 601 190L601 137Q601 85 606 67Q612 49 630 49Q648 49 658 66Q669 82 678 135L695 133Q684 48 656 19Q629 -10 547 -10Q465 -10 430 28Q396 67 396 173L396 246Q396 302 382 328Q367 354 328 354ZM275 681L275 373L307 373Q364 373 392 408Q419 443 419 522L419 551Q419 630 392 656Q366 681 308 681Z'],
  A: [694, 'M432 19L359 235L161 235L84 19L159 19L159 0L6 0L6 19L53 19L308 706L390 706L642 19L688 19L688 0L361 0L361 19ZM264 519L170 257L351 257Z'],
  T: [683, 'M636 700L646 449L627 449Q583 582 549 630Q515 679 451 679L439 679L439 21L524 21L524 0L159 0L159 21L244 21L244 679L231 679Q167 679 132 628Q97 578 55 449L36 449L46 700Z'],
  H: [749, 'M21 700L333 700L333 681L275 681L275 371L474 371L474 681L415 681L415 700L728 700L728 681L669 681L669 19L728 19L728 0L415 0L415 19L474 19L474 345L275 345L275 19L333 19L333 0L21 0L21 19L80 19L80 681L21 681Z'],
  N: [670, 'M590 681L590 0L450 0L107 647L107 19L162 19L162 0L25 0L25 19L80 19L80 681L25 681L25 700L301 700L563 198L563 681L508 681L508 700L645 700L645 681Z'],
  E: [624, 'M21 700L541 700L551 502L533 502Q491 603 445 640Q399 678 310 678L275 678L275 369L309 369Q356 369 388 404Q420 440 433 500L448 500L448 204L431 204Q413 279 382 311Q352 343 299 343L275 343L275 22L313 22Q405 22 470 77Q534 132 558 218L578 218L570 0L21 0L21 22L80 22L80 678L21 678Z'],
  S: [600, 'M325 11Q375 11 414 38Q452 65 452 120Q452 174 410 203Q369 232 292 254Q216 275 182 291Q147 307 116 333Q54 385 54 494Q54 583 118 647Q181 711 291 711Q344 711 402 696Q459 680 473 680Q487 680 498 700L509 700L516 498L500 498Q452 585 400 638Q347 690 286 690Q224 690 190 662Q156 633 156 586Q156 538 196 512Q237 487 296 471Q355 455 374 449Q392 443 420 432Q447 422 464 410Q482 399 502 382Q521 364 532 343Q559 295 559 229Q559 121 492 56Q424 -10 314 -10Q257 -10 184 5Q110 20 102 20Q88 20 75 -10L61 -10L51 228L68 228Q112 141 180 76Q249 11 325 11Z'],
  İ: [355, 'M25 700L330 700L330 681L275 681L275 19L330 19L330 0L25 0L25 19L80 19L80 681L25 681ZM175 753Q122 753 100 780Q77 807 77 847Q77 887 102 913Q126 939 176 939Q226 939 252 916Q278 892 278 848Q278 805 253 779Q228 753 175 753Z'],
};
const GOLD = '#d9ab55';
export const LEVHA = { w: 2.86, h: 1.06 };
interface Satir { t: string; em: number; y: number; ls: number }
const SATIR: Satir[] = [{ t: 'BULUŞ', em: 0.47, y: 0.042, ls: 0.05 }, { t: 'KIRAATHANESİ', em: 0.292, y: -0.345, ls: 0.045 }];
/** Her harfin sol alt köşesi, levhanın ortasına göre metre */
function diz(s: Satir) { const w = [...s.t].map(c => (HARF[c][0] / 1000 + s.ls) * s.em), tot = w.reduce((a, b) => a + b, 0) - s.ls * s.em; let x = -tot / 2; return [...s.t].map((c, i) => { const o = { c, x, y: s.y, k: s.em / 1000 }; x += w[i]; return o; }); }

function shapes(d: string): THREE.Shape[] {
  const P = new THREE.ShapePath();
  for (const m of d.matchAll(/([MLCQZ])([^MLCQZ]*)/g)) { const v = m[2].trim().split(/\s+/).map(Number); if (m[1] === 'M') P.moveTo(v[0], v[1]); else if (m[1] === 'L') P.lineTo(v[0], v[1]); else if (m[1] === 'Q') P.quadraticCurveTo(v[0], v[1], v[2], v[3]); else if (m[1] === 'C') P.bezierCurveTo(v[0], v[1], v[2], v[3], v[4], v[5]); }
  return P.toShapes(false);
}

/** Boyalı zemin: emaye yeşil, altın çerçeve çizgisi, ince belli çay, üç bant topları ve harflerin gölgesi */
export function levhaTexture(): THREE.Texture {
  const PX = 700, W = Math.round(LEVHA.w * PX), H = Math.round(LEVHA.h * PX), c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0d4433'; g.fillRect(0, 0, W, H);
  let q = g.createRadialGradient(W / 2, H * 0.3, 60, W / 2, H * 0.45, W * 0.6); q.addColorStop(0, 'rgba(60,150,112,.38)'); q.addColorStop(1, 'rgba(0,14,10,.5)'); g.fillStyle = q; g.fillRect(0, 0, W, H);
  // fırça izi ve yılların tozu
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.012)' : 'rgba(0,0,0,.022)'; g.fillRect(rnd() * W - 200, rnd() * H, 200 + rnd() * 700, 1 + rnd() * 2); }
  // çift çizgi, içe dönük köşeler
  const cer = (m: number, r: number, lw: number) => { g.lineWidth = lw; g.strokeStyle = GOLD; g.beginPath(); g.moveTo(m + r, m); g.lineTo(W - m - r, m); g.arc(W - m, m, r, Math.PI, Math.PI / 2, true); g.lineTo(W - m, H - m - r); g.arc(W - m, H - m, r, -Math.PI / 2, Math.PI, true); g.lineTo(m + r, H - m); g.arc(m, H - m, r, 0, -Math.PI / 2, true); g.lineTo(m, m + r); g.arc(m, m, r, Math.PI / 2, 0, true); g.closePath(); g.stroke(); };
  cer(36, 44, 7); cer(52, 44, 2.5);
  for (const [x, y] of [[50, 50], [W - 50, 50], [50, H - 50], [W - 50, H - 50]]) { g.fillStyle = GOLD; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); }
  // harf gölgesi
  g.save(); g.shadowColor = 'rgba(0,0,0,.75)'; g.shadowBlur = 16; g.shadowOffsetY = 13; g.fillStyle = '#06241b';
  for (const st of SATIR) for (const o of diz(st)) { g.save(); g.translate(W / 2 + o.x * PX, H / 2 - o.y * PX); g.scale(o.k * PX, -o.k * PX); g.fill(new Path2D(HARF[o.c][1])); g.restore(); }
  g.restore();
  cay(g, W / 2 - 1.09 * PX, H / 2 - 0.175 * PX, 0.86); toplar(g, W / 2 + 1.09 * PX, H / 2 - 0.2 * PX, 0.9);
  // üç lambanın boyaya düşen ışığı
  g.globalCompositeOperation = 'soft-light'; for (const u of [-0.33, 0, 0.33]) { g.save(); g.translate(W * (0.5 + u), 0); g.scale(1, 1.15); q = g.createRadialGradient(0, -20, 20, 0, 0, 620); q.addColorStop(0, 'rgba(255,226,170,.7)'); q.addColorStop(0.4, 'rgba(255,214,150,.26)'); q.addColorStop(1, 'rgba(255,200,130,0)'); g.fillStyle = q; g.fillRect(-W, -20, 2 * W, H); g.restore(); } g.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c); t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t;
}
function cay(g: CanvasRenderingContext2D, x: number, y: number, k: number) {
  g.save(); g.translate(x, y); g.scale(k, k);
  const cam = new Path2D('M-52 -112C-50 -66 -30 -44 -30 -10C-30 22 -50 34 -48 66C-47 88 -34 96 0 96C34 96 47 88 48 66C50 34 30 22 30 -10C30 -44 50 -66 52 -112Z'), cayi = new Path2D('M-48 -84C-44 -56 -26 -40 -26 -10C-26 24 -45 36 -43 64C-42 82 -30 88 0 88C30 88 42 82 43 64C45 36 26 24 26 -10C26 -40 44 -56 48 -84Z');
  g.fillStyle = '#e8dcc2'; g.beginPath(); g.ellipse(0, 100, 104, 21, 0, 0, 7); g.fill(); g.strokeStyle = '#b3271e'; g.lineWidth = 5; g.beginPath(); g.ellipse(0, 99, 88, 15, 0, 0, 7); g.stroke();
  g.fillStyle = 'rgba(214,232,222,.28)'; g.fill(cam);
  const q = g.createLinearGradient(-48, 0, 48, 0); q.addColorStop(0, '#7d1407'); q.addColorStop(0.35, '#c93a10'); q.addColorStop(0.6, '#a5230b'); q.addColorStop(1, '#5e0d05'); g.fillStyle = q; g.fill(cayi);
  g.strokeStyle = '#e9d9ae'; g.lineWidth = 4.5; g.stroke(cam); g.beginPath(); g.ellipse(0, -112, 52, 8, 0, 0, 7); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(-34, -74); g.bezierCurveTo(-28, -50, -16, -36, -16, -8); g.stroke();
  g.strokeStyle = 'rgba(233,217,174,.75)'; g.lineWidth = 5; for (const u of [-20, 14]) { g.beginPath(); g.moveTo(u, -134); g.bezierCurveTo(u - 20, -154, u + 22, -168, u + 2, -192); g.stroke(); }
  g.restore();
}
function toplar(g: CanvasRenderingContext2D, x: number, y: number, k: number) {
  g.save(); g.translate(x, y); g.scale(k, k);
  // çapraz ıstakalar
  for (const s of [-1, 1]) { g.save(); g.scale(s, 1); g.translate(0, -30); g.rotate(-0.72); const L = 190; g.fillStyle = '#d8b27a'; g.beginPath(); g.moveTo(-L, -3.2); g.lineTo(30, -6.5); g.lineTo(30, 6.5); g.lineTo(-L, 3.2); g.fill(); g.fillStyle = '#4a2118'; g.beginPath(); g.moveTo(30, -6.5); g.lineTo(L, -9.5); g.lineTo(L, 9.5); g.lineTo(30, 6.5); g.fill(); g.fillStyle = GOLD; g.fillRect(26, -7, 7, 14); g.fillStyle = '#f3ead6'; g.fillRect(-L, -3.6, 9, 7.2); g.fillStyle = '#2c6db0'; g.fillRect(-L - 5, -3.6, 5, 7.2); g.restore(); }
  for (const [bx, by, c, d] of [[-54, 56, '#f4ecd8', '#b9ab8c'], [54, 56, '#f0b51c', '#a56a05'], [0, -30, '#cf1f1c', '#74090a']] as const) {
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.arc(bx + 3, by + 8, 51, 0, 7); g.fill();
    const q = g.createRadialGradient(bx - 16, by - 20, 4, bx, by, 52); q.addColorStop(0, '#fff'); q.addColorStop(0.16, c); q.addColorStop(0.6, c); q.addColorStop(1, d); g.fillStyle = q; g.beginPath(); g.arc(bx, by, 50, 0, 7); g.fill();
  }
  g.restore();
}

/** Levha: yüzü +z'ye bakar, ortası (0,0,0). Çağıran döndürüp duvara asar. */
export function buildLevha(d: RoomDeps, tex: THREE.Texture): THREE.Group {
  const G = new THREE.Group(), { w, h } = LEVHA, mesh = (g: THREE.BufferGeometry[], m: THREE.Material) => G.add(new THREE.Mesh(merged(g), m));
  const bar = (bw: number, bh: number, x: number, y: number) => { const g = new RoundedBoxGeometry(bw, bh, 0.07, 3, 0.016).translate(x, y, 0.035), uv = g.getAttribute('uv') as THREE.BufferAttribute, p = g.getAttribute('position'), v = bh > bw; for (let i = 0; i < uv.count; i++) uv.setXY(i, v ? p.getY(i) : p.getX(i), (v ? p.getX(i) : p.getY(i)) + p.getZ(i)); return g; };
  mesh([bar(w + 0.15, 0.075, 0, h / 2 + 0.0375), bar(w + 0.15, 0.075, 0, -h / 2 - 0.0375), bar(0.075, h, -w / 2 - 0.0375, 0), bar(0.075, h, w / 2 + 0.0375, 0)], d.solid({ alb: [0.46, 0.27, 0.20], rough: 0.28, tex: 2, scale: 0.7, coat: 1 }));
  const brass = d.solid({ alb: [0.80, 0.56, 0.24], rough: 0.26, metal: 0.85, emis: 0.10 }), b = (bw: number, bh: number, x: number, y: number) => new THREE.BoxGeometry(bw, bh, 0.016).translate(x, y, 0.040);
  mesh([b(w, 0.012, 0, h / 2 - 0.006), b(w, 0.012, 0, -h / 2 + 0.006), b(0.012, h, -w / 2 + 0.006, 0), b(0.012, h, w / 2 - 0.006, 0)], brass);
  mesh([new THREE.PlaneGeometry(w, h).translate(0, 0, 0.034)], d.solid({ alb: [1, 1, 1], rough: 0.3, coat: 1, map: tex, emis: 0.13 }));
  // kabartma pirinç harfler
  const L: THREE.BufferGeometry[] = [];
  for (const s of SATIR) for (const o of diz(s)) L.push(new THREE.ExtrudeGeometry(shapes(HARF[o.c][1]), { depth: 16, bevelEnabled: true, bevelThickness: 9, bevelSize: 6, bevelOffset: -4, bevelSegments: 2, curveSegments: 7 }).scale(o.k, o.k, 0.001).translate(o.x, o.y, 0.036));
  mesh(L, d.solid({ alb: [0.92, 0.53, 0.14], rough: 0.24, metal: 0.4, emis: 0.17 }));
  // üstte üç pirinç resim lambası
  const A: THREE.BufferGeometry[] = [], lit: THREE.BufferGeometry[] = [];
  for (const x of [-w * 0.33, 0, w * 0.33]) {
    A.push(new THREE.TorusGeometry(0.10, 0.008, 10, 28, Math.PI).rotateY(-Math.PI / 2).translate(x, h / 2 + 0.09, 0.105), new THREE.CylinderGeometry(0.03, 0.03, 0.02, 24).rotateX(Math.PI / 2).translate(x, h / 2 + 0.09, 0.01));
    A.push(new THREE.CylinderGeometry(0.04, 0.04, 0.44, 28, 1, true, -0.55, 3.5).rotateZ(Math.PI / 2).translate(x, h / 2 + 0.085, 0.205));
    lit.push(new THREE.CylinderGeometry(0.015, 0.015, 0.38, 12).rotateZ(Math.PI / 2).translate(x, h / 2 + 0.068, 0.195));
  }
  mesh(A, d.solid({ alb: [0.80, 0.52, 0.20], rough: 0.25, metal: 0.8, emis: 0.03, side: THREE.DoubleSide })); mesh(lit, d.emit([1, 0.74, 0.44], 6));
  return G;
}
