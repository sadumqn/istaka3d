// Vuruş seslerinin fiziksel sentezi. Tarayıcıdan bağımsız, saf hesap.
//  - Top sesi: Hertz teması sırasında iki topun ani ivmelenmesinin havaya yaydığı basınç (küresel ivme gürültüsü).
//    Topun kendi titreşimleri 20 kHz üstünde kaldığı için duyulan şey bu kısa darbedir: 1,5-2 kHz, 2 ms'de söner.
//  - Istaka, bant, cep: temas kuvveti darbesiyle sürülen sönümlü titreşim kipleri.
export type Rand = () => number;
type Mode = [freq: number, decay: number, amp: number];
const OS = 4, C = 343;

/** Hertz temas süresi (sn). Sert vuruşta kısalır, ses parlaklaşır. */
export function contactTime(v: number, R: number, m: number) { const E = 5.4e9; return 2.87 * Math.pow(((m / 2) ** 2) / ((R / 2) * E * E * Math.max(0.02, v)), 0.2); }

/** Düz hatta ivmelenen kürenin uzak alan basıncı: H(s) = ts / (t²s² + 2ts + 2), t = R/c */
function sphere(acc: Float64Array, R: number, sr: number) {
  const t = R / C, k = 2 * sr * t, a0 = k * k + 2 * k + 2, a1 = (4 - 2 * k * k) / a0, a2 = (k * k - 2 * k + 2) / a0, b0 = k / a0, y = new Float64Array(acc.length);
  for (let i = 0; i < y.length; i++) y[i] = b0 * (acc[i] - (i > 1 ? acc[i - 2] : 0)) - a1 * (i > 0 ? y[i - 1] : 0) - a2 * (i > 1 ? y[i - 2] : 0);
  return y;
}
const pulse = (n: number, sr: number, T: number, p: number, t0 = 0) => { const f = new Float64Array(n); for (let i = 0; i < n; i++) { const u = (i / sr - t0) / T; if (u > 0 && u < 1) f[i] = Math.pow(Math.sin(Math.PI * u), p); } return f; };
/** Üst örneklenmiş sinyali indirger (yumuşak alçak geçiren) */
function down(x: Float64Array) { const n = Math.floor(x.length / OS), o = new Float32Array(n), K = OS * 2; for (let i = 0; i < n; i++) { let s = 0, w = 0; for (let k = -K; k <= K; k++) { const j = i * OS + k; if (j < 0 || j >= x.length) continue; const q = 0.5 + 0.5 * Math.cos((Math.PI * k) / (K + 1)); s += x[j] * q; w += q; } o[i] = s / w; } return o; }
const norm = (x: Float32Array, pk = 1) => { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); if (m > 0) for (let i = 0; i < x.length; i++) x[i] *= pk / m; const n = x.length, f = Math.min(200, n >> 2); for (let i = 0; i < f; i++) x[n - 1 - i] *= i / f; return x; };
/** Kuvvet darbesiyle sürülen kipler */
function modal(f: Float64Array, sr: number, modes: Mode[], out: Float64Array, g = 1) {
  for (const [hz, dc, a] of modes) { const r = Math.exp(-1 / (dc * sr)), w = (2 * Math.PI * hz) / sr, c1 = 2 * r * Math.cos(w), c2 = -r * r, k = a * g * Math.sin(w); let y1 = 0, y2 = 0; for (let i = 0; i < f.length; i++) { const y = k * f[i] + c1 * y1 + c2 * y2; y2 = y1; y1 = y; out[i] += y; } }
}
function hiss(out: Float64Array, sr: number, r: Rand, amp: number, dc: number, lo: number, hi: number, t0 = 0, att = 0.0006) { let a = 0, b = 0; const kh = 1 - Math.exp((-2 * Math.PI * hi) / sr), kl = 1 - Math.exp((-2 * Math.PI * lo) / sr); for (let i = Math.floor(t0 * sr); i < out.length; i++) { const t = i / sr - t0; a += (r() * 2 - 1 - a) * kh; b += (a - b) * kl; out[i] += (a - b) * amp * Math.min(1, t / att) * Math.exp(-t / dc) * Math.sqrt(OS); } }
const wob = (m: Mode[], r: Rand, k = 0.05): Mode[] => m.map(([f, d, a]) => [f * (1 + (r() - 0.5) * k), d * (0.9 + r() * 0.2), a * (0.8 + r() * 0.4)]);

/** Top topa. cosA: dinleyicinin merkezler doğrultusuna açısı */
export function ballHit(sr0: number, v: number, R: number, m: number, cosA: number, r: Rand) {
  const sr = sr0 * OS, n = Math.floor(sr * 0.016), T = contactTime(v, R, m), y = sphere(pulse(n, sr, T, 1.5, 0.0002), R, sr), o = new Float64Array(n);
  // ikinci top ters yönde ivmelenir ve biraz geride durur; çuhadan yansıma gecikmeli gelir
  const d = ((2 * R * cosA) / C) * sr, bed = ((2 * R * (0.55 + 0.25 * r())) / C) * sr, at = (x: number) => { const i = Math.floor(x), f = x - i; return i < 0 ? 0 : y[i] * (1 - f) + (y[i + 1] ?? 0) * f; };
  for (let i = 0; i < n; i++) { const p = (q: number) => at(q) - 0.42 * at(q - d); o[i] = p(i) + 0.75 * p(i - bed); }
  let k = 0; for (const q of o) k = Math.max(k, Math.abs(q));
  // masanın ve komşu yüzeylerin kısa tınısı
  modal(pulse(n, sr, T, 1.2, 0.0002), sr, wob([[1480 * (0.0286 / R), 0.0013, 1], [880, 0.0026, 0.32], [430, 0.005, 0.16]], r, 0.1), o, (k * 0.62) / (T * sr));
  return norm(down(o));
}
/** Istaka ucu topa: deri uç, yüksük ve gövdenin boyuna kipleri */
export function cueHit(sr0: number, v: number, R: number, r: Rand) {
  const sr = sr0 * OS, n = Math.floor(sr * 0.075), T = 0.00062 * Math.pow(Math.max(0.3, v) / 2, -0.2), F = pulse(n, sr, T, 1.3, 0.0002), o = new Float64Array(n), h = Math.min(1, v / 6);
  modal(F, sr, wob([[735, 0.0030, 0.8], [1080, 0.0028, 0.5], [1560, 0.0042, 0.8 + 0.2 * h], [2850, 0.0042, 4 + 1.5 * h], [4300, 0.0022, 1.2 * h], [250, 0.009, 0.09]], r), o, 1 / (T * sr));
  const y = sphere(F, R, sr); for (let i = 0; i < n; i++) o[i] += y[i] * 0.5; hiss(o, sr, r, 0.05 + 0.05 * h, 0.0022, 600, 5200, 0.0002);
  return norm(down(o));
}
/** Bant: kauçuk ve ahşap gövde, çuha sürtünmesi */
export function cushionHit(sr0: number, v: number, r: Rand) {
  const sr = sr0 * OS, n = Math.floor(sr * 0.2), h = Math.min(1, v / 5), T = 0.0017 - 0.0008 * h, F = pulse(n, sr, T, 1.4, 0.0002), o = new Float64Array(n);
  modal(F, sr, wob([[122, 0.016, 0.38], [196, 0.013, 0.8], [322, 0.0095, 1.15 + 0.2 * h], [515, 0.006, 1.1 + 0.4 * h], [880, 0.0035, 0.9 + 0.6 * h], [1450, 0.002, 0.7 + 0.8 * h]], r, 0.09), o, 1 / (T * sr));
  hiss(o, sr, r, 0.05 + 0.10 * h, 0.006, 300, 1900, 0.0004, 0.0012);
  return norm(down(o));
}
/** Cebe düşüş: ağza çarpma, düşüp dibe oturma. Snooker'da file yumuşatır */
export function pocketHit(sr0: number, net: boolean, r: Rand) {
  const sr = sr0 * OS, n = Math.floor(sr * 0.5), o = new Float64Array(n); const hit = (t: number, g: number, T: number, m: Mode[]) => modal(pulse(n, sr, T, 1.3, t), sr, wob(m, r, 0.12), o, g / (T * sr));
  const wall: Mode[] = net ? [[205, 0.014, 0.8], [390, 0.010, 0.8], [900, 0.005, 0.7], [1700, 0.002, 0.4]] : [[230, 0.012, 0.7], [420, 0.010, 0.9], [910, 0.007, 1], [1650, 0.004, 0.9], [2750, 0.002, 0.7]];
  hit(0.0002, 1, net ? 0.0009 : 0.00055, wall); hit(0.045 + r() * 0.03, 0.35 + r() * 0.2, 0.0008, wall);
  const t2 = 0.12 + r() * 0.05, bot: Mode[] = net ? [[150, 0.030, 1], [260, 0.018, 0.5]] : [[165, 0.028, 1], [300, 0.016, 0.7], [640, 0.006, 0.35]];
  hit(t2, net ? 0.55 : 0.85, net ? 0.002 : 0.0009, bot); hit(t2 + 0.075 + r() * 0.03, 0.25, 0.0014, bot); hiss(o, sr, r, 0.035, 0.05, 250, 1400, t2 - 0.05, 0.03);
  return norm(down(o));
}
/** Zıplayan topun kayrak masaya düşmesi */
export function bedHit(sr0: number, r: Rand) { const sr = sr0 * OS, n = Math.floor(sr * 0.16), T = 0.0007, F = pulse(n, sr, T, 1.4, 0.0002), o = new Float64Array(n); modal(F, sr, wob([[135, 0.020, 0.6], [255, 0.013, 1], [520, 0.006, 0.9], [1150, 0.0025, 0.9]], r), o, 1 / (T * sr)); hiss(o, sr, r, 0.06, 0.004, 400, 2500); return norm(down(o)); }
/** Cep çenesi: kauçuk ucu ve sert dudak */
export function jawHit(sr0: number, r: Rand) { const sr = sr0 * OS, n = Math.floor(sr * 0.12), T = 0.0007, F = pulse(n, sr, T, 1.3, 0.0002), o = new Float64Array(n); modal(F, sr, wob([[210, 0.013, 0.8], [430, 0.008, 1], [820, 0.005, 0.7], [1500, 0.003, 0.4]], r, 0.1), o, 1 / (T * sr)); hiss(o, sr, r, 0.05, 0.003, 400, 2600); return norm(down(o)); }
/** Iska: deri ucun toptan sıyrılması */
export function missHit(sr0: number, r: Rand) { const sr = sr0 * OS, n = Math.floor(sr * 0.14), T = 0.00035, F = pulse(n, sr, T, 1.2, 0.0002), o = new Float64Array(n); modal(F, sr, wob([[1560, 0.009, 1], [2850, 0.008, 0.9], [640, 0.006, 0.5]], r), o, 1 / (T * sr)); hiss(o, sr, r, 0.35, 0.010, 1200, 6500, 0.0006); return norm(down(o)); }

/** Salon yankısı: bantlar, lamba, zemin, duvarlar ve sönen kuyruk */
export function roomIR(sr: number, ch: number, r: Rand) {
  const n = Math.floor(sr * 0.55), d = new Float32Array(n), put = (ms: number, g: number, w: number) => { const i0 = (ms / 1000) * sr; for (let k = -w; k <= w; k++) { const i = Math.round(i0) + k; if (i >= 0 && i < n) d[i] += (g * (1 + Math.cos((Math.PI * k) / (w + 1)))) / (2 * w + 2); } };
  const s = ch ? 1.13 : 1; for (const [ms, g, w] of [[2.6, 0.5, 2], [4.1, 0.55, 3], [5.6, 0.62, 2], [7.9, 0.36, 4], [11.3, 0.34, 4], [14.8, 0.3, 5], [18.6, 0.26, 6], [23.5, 0.22, 7], [31, 0.18, 8]] as const) put(ms * s * (0.97 + r() * 0.06), g * (r() < 0.35 ? -1 : 1), w);
  let a = 0, b = 0; for (let i = Math.floor(0.009 * sr); i < n; i++) { const t = i / sr, k = 0.62 * Math.exp(-t * 9) + 0.10; a += (r() * 2 - 1 - a) * k; b += (a - b) * 0.012; d[i] += (a - b) * 0.115 * Math.min(1, (t - 0.009) / 0.02) * Math.exp(-t * 13); }
  return d;
}
