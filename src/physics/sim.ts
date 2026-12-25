// Bilardo fizik motoru.
//  - Çuha teması: kayma, yuvarlanma ve dikey eksen dönüşü evreleri analitik ivmelerle ilerletilir.
//  - Çarpışma anları adım içinde kök bulma ile hassas olarak çözülür (tünelleme olmaz).
//  - Top-top: hıza bağlı sürtünmeli itki (Alciatore verisi), kesme atışı ve spin aktarımı içerir.
//  - Bant: Mathavan, Jackson ve Parkin (2010) modeli, burun ve çuhada aynı anda sürtünmeli itki integrasyonu.
//  - Istaka: açısal etkili kütle, squirt (falsoda sapma), masse ve zıplatma.
import type { TableSpec } from './table';

export const REST = 0, SLIDE = 1, ROLL = 2, SPIN = 3, AIR = 4, GONE = 5;

export type EvType = 'strike' | 'ball' | 'cushion' | 'pocket' | 'off' | 'bed' | 'miscue' | 'rattle';
export interface SimEvent {
  t: number; type: EvType; a: number; b: number; speed: number; x: number; z: number;
}
export interface Shot {
  cue: number;     // vurulan top
  phi: number;     // yatay yön (radyan)
  theta: number;   // ıstaka eğimi (radyan)
  a: number;       // sağ (+) / sol (-) falso, R cinsinden
  b: number;       // üst (+) / alt (-), R cinsinden
  speed: number;   // ıstaka hızı m/s
}
export interface BallState { pos: Float64Array; q: Float64Array; on: Uint8Array }

export function newState(n: number): BallState {
  const q = new Float64Array(n * 4);
  for (let i = 0; i < n; i++) q[i * 4 + 3] = 1;
  return { pos: new Float64Array(n * 3), q, on: new Uint8Array(n) };
}
export function cloneState(s: BallState): BallState {
  return { pos: s.pos.slice(), q: s.q.slice(), on: s.on.slice() };
}

/** Kaydedilmiş vuruş: istenen her ana göre örneklenebilir, tekrar oynatma bedavadır. */
export class Timeline {
  times: number[] = [];
  frames: Float32Array[] = [];
  events: SimEvent[] = [];
  duration = 0;
  final!: BallState;
  constructor(public n: number) {}
  private hint = 0;
  /** out: her top için 7 değer (konum xyz, dördey xyzw) */
  sample(t: number, out: Float32Array) {
    const T = this.times, m = T.length;
    if (t >= T[m - 1]) { out.set(this.frames[m - 1]); return; }
    if (t <= T[0]) { out.set(this.frames[0]); return; }
    let i = this.hint;
    if (i >= m - 1 || T[i] > t) i = 0;
    if (T[i + 1] <= t) {
      let lo = i, hi = m - 1;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (T[mid] <= t) lo = mid; else hi = mid; }
      i = lo;
    }
    this.hint = i;
    const k = (t - T[i]) / Math.max(1e-9, T[i + 1] - T[i]);
    const A = this.frames[i], B = this.frames[i + 1];
    for (let b = 0; b < this.n; b++) {
      const o = b * 7;
      out[o] = A[o] + (B[o] - A[o]) * k;
      out[o + 1] = A[o + 1] + (B[o + 1] - A[o + 1]) * k;
      out[o + 2] = A[o + 2] + (B[o + 2] - A[o + 2]) * k;
      let d = A[o + 3] * B[o + 3] + A[o + 4] * B[o + 4] + A[o + 5] * B[o + 5] + A[o + 6] * B[o + 6];
      const s = d < 0 ? -1 : 1;
      let x = A[o + 3] + (s * B[o + 3] - A[o + 3]) * k, y = A[o + 4] + (s * B[o + 4] - A[o + 4]) * k;
      let z = A[o + 5] + (s * B[o + 5] - A[o + 5]) * k, w = A[o + 6] + (s * B[o + 6] - A[o + 6]) * k;
      d = 1 / Math.hypot(x, y, z, w);
      out[o + 3] = x * d; out[o + 4] = y * d; out[o + 5] = z * d; out[o + 6] = w * d;
    }
  }
}

export interface RunOpts { record?: boolean; maxT?: number; stop?: (ev: SimEvent) => boolean }

/** Bant sürtünmesi kayma hızıyla artar: ters falso açıyı belirgin kısaltır, sert vuruşta bant daha kısa çıkar */
const MU_SLIP = 0.4;
const TWO7 = 2 / 7;

export class Sim {
  n: number;
  px: Float64Array; py: Float64Array; pz: Float64Array;
  vx: Float64Array; vy: Float64Array; vz: Float64Array;
  wx: Float64Array; wy: Float64Array; wz: Float64Array;
  ax: Float64Array; ay: Float64Array; az: Float64Array;
  bx: Float64Array; bz: Float64Array;             // açısal ivme (yatay)
  q: Float64Array;
  mode: Uint8Array;
  offT: Float64Array;
  events: SimEvent[] = [];
  t = 0;
  private act: number[] = [];

  constructor(public spec: TableSpec, n: number) {
    this.n = n;
    const f = () => new Float64Array(n);
    this.px = f(); this.py = f(); this.pz = f();
    this.vx = f(); this.vy = f(); this.vz = f();
    this.wx = f(); this.wy = f(); this.wz = f();
    this.ax = f(); this.ay = f(); this.az = f();
    this.bx = f(); this.bz = f(); this.offT = f();
    this.q = new Float64Array(n * 4);
    this.mode = new Uint8Array(n);
  }

  load(s: BallState) {
    const R = this.spec.R;
    for (let i = 0; i < this.n; i++) {
      this.px[i] = s.pos[i * 3]; this.py[i] = R; this.pz[i] = s.pos[i * 3 + 2];
      this.vx[i] = this.vy[i] = this.vz[i] = this.wx[i] = this.wy[i] = this.wz[i] = 0;
      this.ax[i] = this.ay[i] = this.az[i] = this.bx[i] = this.bz[i] = this.offT[i] = 0;
      this.mode[i] = s.on[i] ? REST : GONE;
      if (!s.on[i]) this.py[i] = -1;
    }
    this.q.set(s.q);
    this.events = [];
    this.t = 0;
  }

  state(): BallState {
    const s = newState(this.n);
    for (let i = 0; i < this.n; i++) {
      s.pos[i * 3] = this.px[i]; s.pos[i * 3 + 1] = this.py[i]; s.pos[i * 3 + 2] = this.pz[i];
      s.on[i] = this.mode[i] === GONE ? 0 : 1;
    }
    s.q.set(this.q);
    return s;
  }

  private ev(type: EvType, a: number, b: number, speed: number) {
    const e = { t: this.t, type, a, b, speed, x: this.px[a], z: this.pz[a] };
    this.events.push(e);
    return e;
  }

  // ---------------------------------------------------------------- ıstaka
  strike(s: Shot) {
    const { R, m, phys } = this.spec, i = s.cue;
    let { a, b, speed } = s;
    let off = Math.hypot(a, b), tipE = phys.tipE, miss = 0;
    if (off > 0.95) { a *= 0.95 / off; b *= 0.95 / off; off = 0.95; }
    if (off > 0.56) { miss = Math.min(1, (off - 0.56) / 0.12 + 0.35); tipE *= 1 - 0.75 * miss; speed *= 1 - 0.72 * miss; }
    // squirt: uç kütlesinin yanal itkisi topu falsonun ters yönüne saptırır
    const c2 = Math.max(0, 1 - a * a);
    let sq = Math.atan((2.5 * a * Math.sqrt(c2)) / (1 + 24 + 2.5 * c2));
    if (miss) sq += a * 0.55 * miss;
    const ct = Math.cos(s.theta), st = Math.sin(s.theta);
    // Bakış yönünün sağı: (-sin, 0, cos)
    const cp = Math.cos(s.phi), sp = Math.sin(s.phi);
    const dx = ct * cp, dy = -st, dz = ct * sp;
    const rx = -sp, rz = cp;
    const ux = st * cp, uy = ct, uz = st * sp;
    const k = Math.sqrt(Math.max(0, 1 - a * a - b * b));
    const cx = R * (a * rx + b * ux - k * dx), cy = R * (b * uy - k * dy), cz = R * (a * rz + b * uz - k * dz);
    let tx = cy * dz - cz * dy, ty = cz * dx - cx * dz, tz = cx * dy - cy * dx;
    const I = 0.4 * m * R * R;
    const J = ((1 + tipE) * speed) / (1 / phys.cueMass + 1 / m + (tx * tx + ty * ty + tz * tz) / I);
    const sd = miss ? 0.45 : 1;
    tx *= (J / I) * sd; ty *= (J / I) * sd; tz *= (J / I) * sd;
    const p2 = s.phi - sq, v = J / m;
    this.vx[i] = v * ct * Math.cos(p2); this.vy[i] = -v * st; this.vz[i] = v * ct * Math.sin(p2);
    this.wx[i] = tx; this.wy[i] = ty; this.wz[i] = tz;
    this.ev(miss ? 'miscue' : 'strike', i, -1, v);
    this.bedImpact(i);
    this.classify(i);
  }

  // ------------------------------------------------------------ yardımcılar
  /** Top çuhadayken hızlara bakıp hareket evresini belirler. */
  private classify(i: number) {
    const R = this.spec.R;
    if (this.mode[i] === GONE) return;
    if (this.vy[i] > 0 || this.py[i] > R + 1e-7) { this.mode[i] = AIR; return; }
    this.py[i] = R; this.vy[i] = 0;
    const ux = this.vx[i] + R * this.wz[i], uz = this.vz[i] - R * this.wx[i];
    if (ux * ux + uz * uz > 1e-8) { this.mode[i] = SLIDE; return; }
    if (this.vx[i] ** 2 + this.vz[i] ** 2 > 4e-8) {
      this.wz[i] = -this.vx[i] / R; this.wx[i] = this.vz[i] / R;
      this.mode[i] = ROLL; return;
    }
    this.vx[i] = this.vz[i] = this.wx[i] = this.wz[i] = 0;
    this.mode[i] = Math.abs(this.wy[i]) > 0.02 ? SPIN : REST;
    if (this.mode[i] === REST) this.wy[i] = 0;
  }

  /** Çuhaya (veya ahşaba) düşey çarpma. */
  private bedImpact(i: number) {
    const { R, phys } = this.spec, vn = this.vy[i];
    if (vn >= 0) return;
    const e = vn < -0.18 ? phys.eBed : 0;
    const p = -vn * (1 + e);
    this.vy[i] = -vn * e;
    if (this.vy[i] < 0.06) this.vy[i] = 0;
    const ux = this.vx[i] + R * this.wz[i], uz = this.vz[i] - R * this.wx[i];
    const u = Math.hypot(ux, uz);
    if (u > 1e-9) {
      const j = Math.min(phys.muS * p, TWO7 * u), fx = (-j * ux) / u, fz = (-j * uz) / u;
      this.vx[i] += fx; this.vz[i] += fz;
      const c = 2.5 / R;
      this.wx[i] += -c * fz; this.wz[i] += c * fx;
    }
    if (vn < -0.25) this.ev('bed', i, -1, -vn);
  }

  /**
   * Birbirine değen üç veya daha çok topun çarpışması. Tek tek itki yerine Hertz temas
   * kuvvetleri mikrosaniye adımlarla integre edilir; açılışta enerji gerçekteki gibi dağılır.
   */
  private hitCluster(i0: number, j0: number, vn: number): boolean {
    const { R, m, phys } = this.spec, D = 2 * R, n = this.n;
    const set: number[] = [i0, j0];
    const near = (D + 0.0003) ** 2;
    for (let k = 0; k < set.length; k++) {
      const a = set[k];
      for (let b = 0; b < n; b++) {
        if (this.mode[b] === GONE || set.includes(b)) continue;
        const x = this.px[a] - this.px[b], y = this.py[a] - this.py[b], z = this.pz[a] - this.pz[b];
        if (x * x + y * y + z * z < near) set.push(b);
      }
    }
    if (set.length < 3) return false;
    const pairs: [number, number][] = [];
    const reach = (D + 0.004) ** 2;
    for (let a = 0; a < set.length; a++) for (let b = a + 1; b < set.length; b++) {
      const x = this.px[set[a]] - this.px[set[b]], z = this.pz[set[a]] - this.pz[set[b]];
      if (x * x + z * z < reach) pairs.push([set[a], set[b]]);
    }
    const pk = new Float64Array(pairs.length);
    const kH = 5.2e8 * Math.sqrt(R / 0.0286), tc = 2.87 * Math.pow((m * m) / 4 / (kH * kH * 0.36 * vn), 0.2);
    const dt = Math.min(6e-6, tc / 36), alpha = (1 - phys.eBall) / Math.max(0.3, vn), c = 2.5 / R;
    let t = 0, idle = 0;
    while (t < 0.005 && idle < 6) {
      let any = false;
      for (let p = 0; p < pairs.length; p++) {
        const i = pairs[p][0], j = pairs[p][1];
        let nx = this.px[j] - this.px[i], ny = this.py[j] - this.py[i], nz = this.pz[j] - this.pz[i];
        const d2 = nx * nx + ny * ny + nz * nz;
        if (d2 >= D * D) continue;
        any = true;
        const d = Math.sqrt(d2), del = D - d;
        nx /= d; ny /= d; nz /= d;
        let rx = this.vx[i] - this.vx[j], ry = this.vy[i] - this.vy[j], rz = this.vz[i] - this.vz[j];
        const v = rx * nx + ry * ny + rz * nz;
        if (v > pk[p]) pk[p] = v;
        const F = Math.max(0, kH * del * Math.sqrt(del) * (1 + 1.5 * alpha * v)), jn = (F * dt) / m;
        const sx = this.wx[i] + this.wx[j], sy = this.wy[i] + this.wy[j], sz = this.wz[i] + this.wz[j];
        rx += R * (sy * nz - sz * ny) - v * nx; ry += R * (sz * nx - sx * nz) - v * ny; rz += R * (sx * ny - sy * nx) - v * nz;
        const u = Math.hypot(rx, ry, rz);
        let fx = 0, fy = 0, fz = 0;
        if (u > 1e-9) {
          const q = Math.min((0.00995 + 0.108 * Math.exp(-1.088 * u)) * jn, u / 7) / u;
          fx = -q * rx; fy = -q * ry; fz = -q * rz;
        }
        this.vx[i] += fx - jn * nx; this.vy[i] += fy - jn * ny; this.vz[i] += fz - jn * nz;
        this.vx[j] -= fx - jn * nx; this.vy[j] -= fy - jn * ny; this.vz[j] -= fz - jn * nz;
        const tx = c * (ny * fz - nz * fy), ty = c * (nz * fx - nx * fz), tz = c * (nx * fy - ny * fx);
        this.wx[i] += tx; this.wy[i] += ty; this.wz[i] += tz; this.wx[j] += tx; this.wy[j] += ty; this.wz[j] += tz;
      }
      for (const k of set) {
        this.px[k] += this.vx[k] * dt; this.pz[k] += this.vz[k] * dt;
        if (this.mode[k] === AIR) this.py[k] += this.vy[k] * dt;
      }
      t += dt;
      idle = any ? 0 : idle + 1;
    }
    for (let k = 0; k < n; k++) if (!set.includes(k)) this.advance(k, t, true);
    for (const k of set) if (this.mode[k] !== AIR) {
      if (this.vy[k] < 0.1) this.vy[k] = 0;
      this.classify(k);
    }
    this.ev('ball', i0, j0, vn);
    this.t += t;
    pairs.forEach(([a, b], p) => { if (pk[p] > 0.01 && !(a === i0 && b === j0) && !(a === j0 && b === i0)) this.ev('ball', a, b, pk[p]); });
    return true;
  }

  private hitBalls(i: number, j: number) {
    const { R, phys } = this.spec;
    let nx = this.px[j] - this.px[i], ny = this.py[j] - this.py[i], nz = this.pz[j] - this.pz[i];
    const d = Math.hypot(nx, ny, nz) || 1;
    nx /= d; ny /= d; nz /= d;
    const flat = this.mode[i] !== AIR && this.mode[j] !== AIR;
    // iç içe geçmeyi temizle
    if (d < 2 * R) {
      const c = (2 * R - d) / 2 + 1e-9;
      this.px[i] -= nx * c; this.pz[i] -= nz * c; this.px[j] += nx * c; this.pz[j] += nz * c;
      if (!flat) { this.py[i] -= ny * c; this.py[j] += ny * c; }
    }
    // temas noktasında bağıl hız (i - j)
    let rx = this.vx[i] - this.vx[j], ry = this.vy[i] - this.vy[j], rz = this.vz[i] - this.vz[j];
    const vn = rx * nx + ry * ny + rz * nz;
    if (vn <= 0) return;
    if (vn > 0.03 && this.hitCluster(i, j, vn)) return;
    const sx = this.wx[i] + this.wx[j], sy = this.wy[i] + this.wy[j], sz = this.wz[i] + this.wz[j];
    rx += R * (sy * nz - sz * ny) - vn * nx;
    ry += R * (sz * nx - sx * nz) - vn * ny;
    rz += R * (sx * ny - sy * nx) - vn * nz;
    const u = Math.hypot(rx, ry, rz);
    const e = vn < 0.004 ? 0 : phys.eBall;
    const jn = 0.5 * (1 + e) * vn;
    let fx = 0, fy = 0, fz = 0;
    if (u > 1e-9) {
      const mu = 0.00995 + 0.108 * Math.exp(-1.088 * u);
      const jt = Math.min(mu * jn, u / 7);
      fx = (-jt * rx) / u; fy = (-jt * ry) / u; fz = (-jt * rz) / u;
    }
    this.vx[i] += fx - jn * nx; this.vy[i] += fy - jn * ny; this.vz[i] += fz - jn * nz;
    this.vx[j] -= fx - jn * nx; this.vy[j] -= fy - jn * ny; this.vz[j] -= fz - jn * nz;
    const c = 2.5 / R;
    const tx = c * (ny * fz - nz * fy), ty = c * (nz * fx - nx * fz), tz = c * (nx * fy - ny * fx);
    this.wx[i] += tx; this.wy[i] += ty; this.wz[i] += tz;
    this.wx[j] += tx; this.wy[j] += ty; this.wz[j] += tz;
    if (flat) {
      for (const k of [i, j]) if (this.vy[k] < 0.1) this.vy[k] = 0;
    } else {
      for (const k of [i, j]) if (this.mode[k] !== AIR && this.vy[k] < 0) this.bedImpact(k);
    }
    if (this.mode[i] !== AIR || this.vy[i] > 0) this.classify(i);
    if (this.mode[j] !== AIR || this.vy[j] > 0) this.classify(j);
    this.ev('ball', i, j, vn);
  }

  /** Bant teması: n banttan top merkezine birim vektör. İki temas noktalı itki integrasyonu. */
  private hitCushion(i: number, nx: number, ny: number, nz: number, seg: number, jaw: boolean) {
    const { R, phys } = this.spec;
    let vx = this.vx[i], vy = this.vy[i], vz = this.vz[i];
    let wx = this.wx[i], wy = this.wy[i], wz = this.wz[i];
    let vn = vx * nx + vy * ny + vz * nz;
    if (vn >= 0) return;
    const v0 = -vn;
    const e = v0 < 0.01 ? 0 : Math.max(0.5, phys.eCushion - phys.eCushionSlope * v0) * (jaw ? 0.94 : 1);
    const muC = phys.muCushion, muB = phys.muS;
    const onBed = this.mode[i] !== AIR || this.py[i] < R + 1e-5;
    const dP = v0 / 70, c = 2.5 / R;
    let wc = 0, wr = 0, comp = true;
    for (let k = 0; k < 900; k++) {
      // burun temasında kayma
      const rx = -R * nx, ry = -R * ny, rz = -R * nz;
      let sx = vx + wy * rz - wz * ry, sy = vy + wz * rx - wx * rz, sz = vz + wx * ry - wy * rx;
      const sn = sx * nx + sy * ny + sz * nz;
      sx -= sn * nx; sy -= sn * ny; sz -= sn * nz;
      const s = Math.hypot(sx, sy, sz);
      let jx = dP * nx, jy = dP * ny, jz = dP * nz;
      if (s > 1e-9) {
        const f = Math.min(muC * Math.min(1.9, Math.max(0.75, Math.pow(s, MU_SLIP))) * dP, TWO7 * s) / s;
        const fx = -f * sx, fy = -f * sy, fz = -f * sz;
        jx += fx; jy += fy; jz += fz;
        wx += c * (-ny * fz + nz * fy); wy += c * (-nz * fx + nx * fz); wz += c * (-nx * fy + ny * fx);
      }
      vx += jx; vy += jy; vz += jz;
      if (onBed && vy < 0) {
        // bant topu çuhaya bastırır: tepki ve çuha sürtünmesi
        const N = -vy; vy = 0;
        const ux = vx + R * wz, uz = vz - R * wx, u = Math.hypot(ux, uz);
        if (u > 1e-9) {
          const f = Math.min(muB * N, TWO7 * u) / u, fx = -f * ux, fz = -f * uz;
          vx += fx; vz += fz; wx += -c * fz; wz += c * fx;
        }
      }
      const vnn = vx * nx + vy * ny + vz * nz;
      const w = dP * 0.5 * (vn + vnn);
      vn = vnn;
      if (comp) { wc -= w; if (vn >= 0) { comp = false; if (e === 0) break; } }
      else { wr += w; if (wr >= e * e * wc) break; }
    }
    if (onBed && vy < 0.16) vy = 0;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.wx[i] = wx; this.wy[i] = wy; this.wz[i] = wz;
    if (onBed) { this.py[i] = R; this.classify(i); }
    this.ev(jaw ? 'rattle' : 'cushion', i, seg, v0);
  }

  // ------------------------------------------------------------- geometri
  pocketAt(x: number, z: number): number {
    const P = this.spec.pockets;
    for (let k = 0; k < P.length; k++) {
      const dx = x - P[k].x, dz = z - P[k].z;
      if (dx * dx + dz * dz < P[k].r * P[k].r) return k;
    }
    return -1;
  }
  private nearPocket(x: number, z: number, pad: number): number {
    const P = this.spec.pockets;
    for (let k = 0; k < P.length; k++) {
      const dx = x - P[k].x, dz = z - P[k].z, r = P[k].r + pad;
      if (dx * dx + dz * dz < r * r) return k;
    }
    return -1;
  }
  private inCushion(x: number, z: number): boolean {
    for (const p of this.spec.pieces) {
      let inside = false;
      const v = p.pts, n = v.length;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const [xi, zi] = v[i], [xj, zj] = v[j];
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
      }
      if (inside) return true;
    }
    return false;
  }
  /** (x,z) altındaki destek yüzeyinin yüksekliği */
  private surfaceY(x: number, z: number): number {
    const S = this.spec, hx = S.L / 2, hz = S.W / 2;
    const ax = Math.abs(x), az = Math.abs(z);
    if (this.pocketAt(x, z) >= 0) return -9;
    if (ax <= hx && az <= hz) return 0;
    const o = S.cushionW + S.railW;
    if (ax > hx + o || az > hz + o) return -9;
    if (this.nearPocket(x, z, 0.07) >= 0 && !this.inCushion(x, z)) {
      if (ax < hx + S.cushionW * 0.8 && az < hz + S.cushionW * 0.8) return 0;
    }
    return S.railTop;
  }

  // --------------------------------------------------------------- döngü
  private accel(i: number) {
    const { R, phys } = this.spec, g = phys.g;
    this.ax[i] = this.ay[i] = this.az[i] = this.bx[i] = this.bz[i] = 0;
    switch (this.mode[i]) {
      case SLIDE: {
        const ux = this.vx[i] + R * this.wz[i], uz = this.vz[i] - R * this.wx[i];
        const k = (phys.muS * g) / Math.hypot(ux, uz);
        this.ax[i] = -k * ux; this.az[i] = -k * uz;
        const c = 2.5 / R;
        this.bz[i] = c * this.ax[i]; this.bx[i] = -c * this.az[i];
        break;
      }
      case ROLL: {
        const k = (phys.muR * g) / Math.hypot(this.vx[i], this.vz[i]);
        this.ax[i] = -k * this.vx[i]; this.az[i] = -k * this.vz[i];
        break;
      }
      case AIR: this.ay[i] = -g;
    }
  }

  /** Bir sonraki evre geçişine kalan süre */
  private horizon(i: number): number {
    const { R, phys } = this.spec, g = phys.g;
    switch (this.mode[i]) {
      case SLIDE: return (2 * Math.hypot(this.vx[i] + R * this.wz[i], this.vz[i] - R * this.wx[i])) / (7 * phys.muS * g);
      case ROLL: return Math.hypot(this.vx[i], this.vz[i]) / (phys.muR * g);
      case SPIN: return Math.abs(this.wy[i]) / phys.spinDecel;
      case AIR: return this.nearPocket(this.px[i], this.pz[i], 0.02) >= 0 ? 0.0008 : 0.002;
    }
    return 1;
  }

  private advance(i: number, h: number, rec: boolean) {
    const { R, phys } = this.spec, m = this.mode[i];
    if (m === REST || m === GONE) return;
    const h2 = 0.5 * h * h;
    this.px[i] += this.vx[i] * h + this.ax[i] * h2;
    this.pz[i] += this.vz[i] * h + this.az[i] * h2;
    if (m === AIR) this.py[i] += this.vy[i] * h + this.ay[i] * h2;
    const ox = this.wx[i], oy = this.wy[i], oz = this.wz[i];
    this.vx[i] += this.ax[i] * h; this.vy[i] += this.ay[i] * h; this.vz[i] += this.az[i] * h;
    if (m === SLIDE) { this.wx[i] += this.bx[i] * h; this.wz[i] += this.bz[i] * h; }
    else if (m === ROLL) { this.wz[i] = -this.vx[i] / R; this.wx[i] = this.vz[i] / R; }
    if (m !== AIR && this.wy[i] !== 0) {
      const d = phys.spinDecel * h;
      this.wy[i] = Math.abs(this.wy[i]) <= d ? 0 : this.wy[i] - Math.sign(this.wy[i]) * d;
    }
    if (rec) {
      const ex = 0.5 * (ox + this.wx[i]), ey = 0.5 * (oy + this.wy[i]), ez = 0.5 * (oz + this.wz[i]);
      const w = Math.hypot(ex, ey, ez);
      if (w > 1e-6) {
        const s = Math.sin((w * h) / 2) / w, c = Math.cos((w * h) / 2);
        const ax = ex * s, ay = ey * s, az = ez * s, o = i * 4, q = this.q;
        const x = q[o], y = q[o + 1], z = q[o + 2], r = q[o + 3];
        q[o] = c * x + ax * r + ay * z - az * y;
        q[o + 1] = c * y - ax * z + ay * r + az * x;
        q[o + 2] = c * z + ax * y - ay * x + az * r;
        q[o + 3] = c * r - ax * x - ay * y - az * z;
        const k = 1 / Math.hypot(q[o], q[o + 1], q[o + 2], q[o + 3]);
        q[o] *= k; q[o + 1] *= k; q[o + 2] *= k; q[o + 3] *= k;
      }
    }
  }

  /** İki topun uzaklığının karesi eksi (2R)^2, t anında */
  private gap(i: number, j: number, t: number): number {
    const h = 0.5 * t * t, D = 2 * this.spec.R;
    const x = this.px[j] - this.px[i] + (this.vx[j] - this.vx[i]) * t + (this.ax[j] - this.ax[i]) * h;
    const y = this.py[j] - this.py[i] + (this.vy[j] - this.vy[i]) * t + (this.ay[j] - this.ay[i]) * h;
    const z = this.pz[j] - this.pz[i] + (this.vz[j] - this.vz[i]) * t + (this.az[j] - this.az[i]) * h;
    return x * x + y * y + z * z - D * D;
  }

  /** [0,h] içinde i ve j topunun ilk teması; yoksa -1 */
  private toiBalls(i: number, j: number, h: number): number {
    const R = this.spec.R;
    const dx = this.px[j] - this.px[i], dy = this.py[j] - this.py[i], dz = this.pz[j] - this.pz[i];
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > 7.6 * R * R) return -1;
    const wx = this.vx[j] - this.vx[i], wy = this.vy[j] - this.vy[i], wz = this.vz[j] - this.vz[i];
    const b = dx * wx + dy * wy + dz * wz;
    const f0 = d2 - 4 * R * R;
    if (f0 <= 1e-10) return b < -1e-9 ? 0 : (this.gap(i, j, h) < f0 - 1e-11 && f0 < 0 ? this.touchAccel(i, j, h) : -1);
    let hi = h;
    if (this.gap(i, j, h) > 0) {
      if (b >= 0) return -1;
      const w2 = wx * wx + wy * wy + wz * wz;
      const tm = -b / w2;
      if (tm >= h || this.gap(i, j, tm) > 0) return -1;
      hi = tm;
    }
    let lo = 0;
    for (let k = 0; k < 40 && hi - lo > 1e-10; k++) {
      const m = 0.5 * (lo + hi);
      if (this.gap(i, j, m) > 0) lo = m; else hi = m;
    }
    return lo;
  }
  /** Temas halindeki topa ivmeyle bastırma (ör. üst falsolu top): küçük adım sonra çarpıştır */
  private touchAccel(i: number, j: number, h: number): number {
    const nx = this.px[j] - this.px[i], nz = this.pz[j] - this.pz[i];
    const a = (this.ax[j] - this.ax[i]) * nx + (this.az[j] - this.az[i]) * nz;
    return a < 0 ? Math.min(h, 0.0015) : -1;
  }

  run(opts: RunOpts = {}): Timeline {
    const S = this.spec, { R } = S, n = this.n, rec = !!opts.record, maxT = opts.maxT ?? 40;
    const hx = S.L / 2, hz = S.W / 2, segs = S.segs, H = S.cushionH;
    const nh2 = (H - R) * (H - R), flatReach = Math.sqrt(R * R - nh2);
    const tl = new Timeline(n);
    let lastRec = -1;
    const snap = (force: boolean) => {
      if (!rec || (!force && this.t - lastRec < 0.0039)) return;
      if (force && tl.times.length && this.t - lastRec < 1e-6) { tl.times.pop(); tl.frames.pop(); }
      const f = new Float32Array(n * 7);
      for (let i = 0; i < n; i++) {
        const o = i * 7;
        f[o] = this.px[i]; f[o + 1] = this.mode[i] === GONE ? -1 : this.py[i]; f[o + 2] = this.pz[i];
        f[o + 3] = this.q[i * 4]; f[o + 4] = this.q[i * 4 + 1]; f[o + 5] = this.q[i * 4 + 2]; f[o + 6] = this.q[i * 4 + 3];
      }
      tl.times.push(this.t); tl.frames.push(f); lastRec = this.t;
    };
    snap(true);
    const act = this.act;
    let stop = false, zero = 0;
    while (this.t < maxT && !stop) {
      act.length = 0;
      let vmax = 0, h = 0.006;
      for (let i = 0; i < n; i++) {
        const m = this.mode[i];
        if (m === REST || m === GONE) continue;
        act.push(i);
        this.accel(i);
        const v = Math.sqrt(this.vx[i] ** 2 + this.vy[i] ** 2 + this.vz[i] ** 2);
        if (v > vmax) vmax = v;
        const q = this.horizon(i);
        if (q < h) h = q;
      }
      if (!act.length) break;
      if (vmax > 0) h = Math.min(h, (0.3 * R) / vmax);
      if (h < 1e-9) h = 1e-9;

      // ilk çarpışmayı bul
      let tc = h, kind = 0, ci = -1, cj = -1, nx = 0, ny = 0, nz = 0;
      for (let k = 0; k < act.length; k++) {
        const i = act[k], air = this.mode[i] === AIR;
        if (this.mode[i] === SPIN) continue;
        for (let j = 0; j < n; j++) {
          if (j === i || this.mode[j] === GONE) continue;
          if (j < i && this.mode[j] !== REST && this.mode[j] !== SPIN) continue;
          const t = this.toiBalls(i, j, tc);
          if (t >= 0 && t < tc) { tc = t; kind = 1; ci = i; cj = j; }
        }
        // bantlar
        const x0 = this.px[i], z0 = this.pz[i];
        const reach = R + 0.012;
        if (Math.abs(x0) > hx - reach || Math.abs(z0) > hz - reach) {
          for (let s = 0; s < segs.length; s++) {
            const sg = segs[s], ex = (sg.bx - sg.ax) / sg.len, ez = (sg.bz - sg.az) / sg.len;
            const u0 = (x0 - sg.ax) * ex + (z0 - sg.az) * ez;
            if (u0 < -0.05 || u0 > sg.len + 0.05) continue;
            const side = (x0 - sg.ax) * -ez + (z0 - sg.az) * ex;
            if (side > 0.05 || side < -0.05) continue;
            const f = (t: number, out: boolean): number => {
              const hh = 0.5 * t * t;
              const x = x0 + this.vx[i] * t + this.ax[i] * hh, z = z0 + this.vz[i] * t + this.az[i] * hh;
              const y = (air ? this.py[i] + this.vy[i] * t + this.ay[i] * hh : R) - H;
              let u = (x - sg.ax) * ex + (z - sg.az) * ez;
              u = u < 0 ? 0 : u > sg.len ? sg.len : u;
              const qx = x - sg.ax - u * ex, qz = z - sg.az - u * ez;
              const d = Math.sqrt(qx * qx + qz * qz + y * y);
              if (out) { nx = qx / d; ny = y / d; nz = qz / d; }
              return d - R;
            };
            if (f(tc, false) > 0) continue;
            const f0 = f(0, false);
            let lo = 0;
            if (f0 > 0) {
              let hi = tc;
              for (let q = 0; q < 34 && hi - lo > 1e-10; q++) { const m = 0.5 * (lo + hi); if (f(m, false) > 0) lo = m; else hi = m; }
            }
            // yaklaşıyor mu?
            const sx = nx, sy = ny, sz = nz;
            f(lo, true);
            const app = this.vx[i] * nx + (air ? this.vy[i] * ny : 0) + this.vz[i] * nz;
            if (app < -1e-7) { tc = lo; kind = 2; ci = i; cj = s; }
            else { nx = sx; ny = sy; nz = sz; }
          }
        }
        // düşey temas
        if (air) {
          const sy = this.surfaceY(this.px[i], this.pz[i]);
          if (sy > -1) {
            const c = this.py[i] - R - sy, v = this.vy[i], g = S.phys.g;
            if (c <= 0) { if (v < 0) { tc = 0; kind = 3; ci = i; } }
            else {
              const t = (v + Math.sqrt(v * v + 2 * g * c)) / g;
              if (t < tc) { tc = t; kind = 3; ci = i; }
            }
          }
        }
      }

      for (const i of act) this.advance(i, tc, rec);
      this.t += tc;
      zero = tc < 1e-9 ? zero + 1 : 0;

      const ne = this.events.length;
      if (kind === 1) {
        // çarpışma öncesi evreleri etkin say
        this.hitBalls(ci, cj);
      } else if (kind === 2) {
        if (this.mode[ci] === AIR && this.py[ci] < R + 1e-6) this.py[ci] = R;
        this.hitCushion(ci, nx, ny, nz, segs[cj].piece, segs[cj].jaw);
        this.px[ci] += nx * 2e-8; this.pz[ci] += nz * 2e-8;
      } else if (kind === 3) {
        const sy = this.surfaceY(this.px[ci], this.pz[ci]);
        this.py[ci] = sy + R;
        this.bedImpact(ci);
        if (sy === 0) this.classify(ci);
        else if (this.vy[ci] < 0.05) this.vy[ci] = 0.05;   // ahşap üstünde kayarak devam eder
      }

      // evre geçişleri, delikler ve masa dışı
      for (const i of act) {
        const m = this.mode[i];
        if (m === GONE) continue;
        if (m !== AIR) {
          this.classify(i);
          if (S.pockets.length && (Math.abs(this.pz[i]) > hz - 0.03 || Math.abs(this.px[i]) > hx - 0.05)
            && this.pocketAt(this.px[i], this.pz[i]) >= 0) {
            this.mode[i] = AIR;
          }
        } else {
          this.pocketContact(i, tc);
          if (this.py[i] < -0.19) {
            const p = this.nearPocket(this.px[i], this.pz[i], 0.03);
            this.ev(p >= 0 ? 'pocket' : 'off', i, p, Math.hypot(this.vx[i], this.vy[i], this.vz[i]));
            this.mode[i] = GONE;
          } else if (this.py[i] > R + 0.01 || Math.abs(this.px[i]) > hx + 0.01 || Math.abs(this.pz[i]) > hz + 0.01) {
            // ahşap üstünde oyalanıyorsa masa dışı say
            if (this.surfaceY(this.px[i], this.pz[i]) === S.railTop) this.offT[i] += tc;
            if (this.offT[i] > 1.6) { this.ev('off', i, -1, 0); this.mode[i] = GONE; }
          }
        }
      }
      if (this.events.length > ne) {
        snap(true);
        if (opts.stop) for (let k = ne; k < this.events.length; k++) if (opts.stop(this.events[k])) stop = true;
      } else snap(false);
      if (zero > 400) { // sayısal kilitlenmeye karşı emniyet
        for (const i of act) { this.vx[i] *= 0.9; this.vz[i] *= 0.9; }
        zero = 0;
      }
    }
    snap(true);
    tl.events = this.events;
    tl.duration = this.t;
    tl.final = this.state();
    return tl;
  }

  /** Delik ağzı ve iç duvar teması (küçük adımda yerleştirmeli). */
  private pocketContact(i: number, _h: number) {
    const S = this.spec, R = S.R;
    const k = this.nearPocket(this.px[i], this.pz[i], 0.004);
    if (k < 0 || this.py[i] > S.railTop + R) return;
    const P = S.pockets[k];
    const dx = this.px[i] - P.x, dz = this.pz[i] - P.z, d = Math.hypot(dx, dz) || 1e-9;
    const ux = dx / d, uz = dz / d, y = this.py[i];
    const solve = (qx: number, qy: number, qz: number, e: number, mu: number) => {
      let nx = this.px[i] - qx, ny = this.py[i] - qy, nz = this.pz[i] - qz;
      const l = Math.hypot(nx, ny, nz);
      if (l >= R || l < 1e-9) return;
      nx /= l; ny /= l; nz /= l;
      const vn = this.vx[i] * nx + this.vy[i] * ny + this.vz[i] * nz;
      if (vn < 0) {
        const jn = -vn * (1 + (vn < -0.15 ? e : 0));
        const rx = -R * nx, ry = -R * ny, rz = -R * nz;
        let sx = this.vx[i] + this.wy[i] * rz - this.wz[i] * ry - vn * nx;
        let sy = this.vy[i] + this.wz[i] * rx - this.wx[i] * rz - vn * ny;
        let sz = this.vz[i] + this.wx[i] * ry - this.wy[i] * rx - vn * nz;
        const s = Math.hypot(sx, sy, sz);
        this.vx[i] += jn * nx; this.vy[i] += jn * ny; this.vz[i] += jn * nz;
        if (s > 1e-9) {
          const f = Math.min(mu * jn, TWO7 * s) / s;
          sx *= -f; sy *= -f; sz *= -f;
          this.vx[i] += sx; this.vy[i] += sy; this.vz[i] += sz;
          const c = 2.5 / R;
          this.wx[i] += c * (-ny * sz + nz * sy); this.wy[i] += c * (-nz * sx + nx * sz); this.wz[i] += c * (-nx * sy + ny * sx);
        }
        if (vn < -0.4) this.ev('rattle', i, k, -vn);
      }
      const p = R - l;
      this.px[i] += nx * p; this.py[i] += ny * p; this.pz[i] += nz * p;
    };
    const out = ux * P.ox + uz * P.oz;
    if (d < P.r) {
      const qy = Math.min(y, 0);
      solve(P.x + ux * P.r, qy, P.z + uz * P.r, 0.2, 0.18);
    }
    if (out > -0.1 && y > 0) {
      // cep astarı içe eğimlidir, topu aşağı yönlendirir
      const w = P.wallR;
      solve(P.x + ux * w, Math.min(y + 0.35 * R, S.railTop), P.z + uz * w, 0.12, 0.08);
    }
  }
}
