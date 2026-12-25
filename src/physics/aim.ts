import { Sim, type BallState, type Shot } from './sim';
import type { TableSpec } from './table';
import { squirt } from './cue';

/** Nişan çizgisinin ilk değdiği top ve oraya kadar bilyenin alacağı yol. Falso hesaba katılmaz. */
export function lineHit(spec: TableSpec, st: BallState, cue: number, phi: number): { i: number; d: number } | null {
  const { R } = spec, c = Math.cos(phi), s = Math.sin(phi), x = st.pos[cue * 3], z = st.pos[cue * 3 + 2]; let best: { i: number; d: number } | null = null;
  for (let i = 0; i < st.on.length; i++) {
    if (i === cue || !st.on[i]) continue; const px = st.pos[i * 3] - x, pz = st.pos[i * 3 + 2] - z, t = px * c + pz * s, l = Math.abs(pz * c - px * s); if (t <= 0 || l >= 2 * R) continue;
    const d = t - Math.sqrt(4 * R * R - l * l); if (d > 1e-4 && (!best || d < best.d)) best = { i, d };
  }
  // araya bant giriyorsa top sayılmaz
  if (best) { const gx = x + c * best.d, gz = z + s * best.d; if (Math.abs(gx) > spec.L / 2 - R || Math.abs(gz) > spec.W / 2 - R) return null; }
  return best;
}

/**
 * Falso bilyeyi ıstakanın yönünden saptırır, eğik ıstaka da yolda biraz kavis verir.
 * Bilyenin nişan çizgisindeki topa aynı yerden değmesi için ıstakanın döndürülmesi gereken açı (radyan).
 */
export function compensate(spec: TableSpec, st: BallState, shot: Shot): number {
  if (Math.abs(shot.a) < 1e-6) return 0;
  let cor = squirt(shot.a); const h = lineHit(spec, st, shot.cue, shot.phi);
  if (!h || shot.theta > 0.16 || h.d < 0.03) return cor; // dik ıstakada kavis bilerek istenir
  const n = st.on.length, alone: BallState = { pos: st.pos, q: st.q, on: new Uint8Array(n) }; alone.on[shot.cue] = 1;
  const c = Math.cos(shot.phi), s = Math.sin(shot.phi), x = st.pos[shot.cue * 3], z = st.pos[shot.cue * 3 + 2], o = shot.cue * 7;
  for (let k = 0; k < 3; k++) {
    const sim = new Sim(spec, n); sim.load(alone); sim.strike({ ...shot, phi: shot.phi + cor });
    const tl = sim.run({ record: true, maxT: Math.min(8, (3 * h.d) / Math.max(0.1, shot.speed) + 0.4), stop: e => e.type === 'cushion' }); let lat = 0, u0 = 0, l0 = 0;
    for (const f of tl.frames) { const dx = f[o] - x, dz = f[o + 2] - z, u = dx * c + dz * s, l = dz * c - dx * s; if (u >= h.d) { lat = l0 + ((l - l0) * (h.d - u0)) / Math.max(1e-9, u - u0); break; } lat = l; u0 = u; l0 = l; }
    cor -= lat / h.d; if (Math.abs(lat) < 2e-5) break;
  }
  return Math.abs(cor) < 0.12 ? cor : squirt(shot.a);
}
