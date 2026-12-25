import type { TableSpec } from './table';
import type { BallState } from './sim';

/** Istaka ekseninden s kadar gerideki yarıçap */
export const cueRadius = (s: number) => 0.0062 + Math.min(1, s / 1.45) * 0.0085;

/** Istakanın bant, ahşap ve diğer toplara çarpmaması için gereken en küçük eğim. */
export function minElevation(spec: TableSpec, st: BallState, cue: number, phi: number, b: number): number {
  const { R, L, W, railTop, cushionW, railW } = spec;
  const x = st.pos[cue * 3], z = st.pos[cue * 3 + 2];
  const dx = -Math.cos(phi), dz = -Math.sin(phi);       // geriye doğru
  const y0 = R + b * R, back = R * Math.sqrt(Math.max(0.05, 1 - b * b));
  let th = 0.03;
  // bant burnuna uzaklık
  const tx = dx > 1e-6 ? (L / 2 - x) / dx : dx < -1e-6 ? (-L / 2 - x) / dx : 99;
  const tz = dz > 1e-6 ? (W / 2 - z) / dz : dz < -1e-6 ? (-W / 2 - z) / dz : 99;
  const s1 = Math.min(tx, tz), s2 = s1 + cushionW + railW;
  if (s1 < 1.4) {
    const near = Math.max(0.008, s1 - back);
    th = Math.max(th, Math.atan2(railTop + 0.002 + cueRadius(near) - y0, near));
    const far = Math.max(0.03, Math.min(1.4, s2) - back);
    th = Math.max(th, Math.atan2(railTop + 0.002 + cueRadius(far) - y0, far));
  }
  for (let i = 0; i < st.on.length; i++) {
    if (i === cue || !st.on[i]) continue;
    const px = st.pos[i * 3] - x, pz = st.pos[i * 3 + 2] - z;
    const s = px * dx + pz * dz;
    if (s < 0 || s > 1.45) continue;
    const lat = Math.abs(px * dz - pz * dx), rc = cueRadius(s) + 0.001;
    if (lat > R + rc) continue;
    const top = R + Math.sqrt(Math.max(0, (R + rc) ** 2 - lat * lat));
    const d = Math.max(0.01, s - back);
    th = Math.max(th, Math.atan2(top - y0, d));
  }
  return Math.min(th, 1.4);
}

/** Yan falso kullanınca topun gerçekte gideceği yönün sapması (radyan) */
export const squirt = (a: number) => Math.atan((2.5 * a * Math.sqrt(1 - a * a)) / (25 + 2.5 * (1 - a * a)));
