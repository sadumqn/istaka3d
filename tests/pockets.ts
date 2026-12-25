import { makeRules, rng } from '../src/rules/rules';
import { Sim } from '../src/physics/sim';
// Açılışlar ve cep davranışı
for (const mode of ['sekiz', 'dokuz', 'snooker'] as const) {
  let ms = 0, pot = 0, off = 0, maxMs = 0; const N = 40;
  for (let k = 0; k < N; k++) {
    const r = makeRules(mode, { target: 1, reds: 15 }); const rn = rng(k + 1);
    const st = r.rack(rn); const sim = new Sim(r.spec, r.n);
    sim.load(st);
    const tx = mode === 'snooker' ? 1.15 : r.spec.L / 4, tz = mode === 'snooker' ? 0.13 : 0;
    const phi = Math.atan2(tz - st.pos[2], tx - st.pos[0]) + (rn() - 0.5) * 0.004;
    sim.strike({ cue: 0, phi, theta: 0.04, a: 0, b: 0.05, speed: mode === 'snooker' ? 3 : 8 });
    const t0 = performance.now(); const tl = sim.run({ record: true }); const d = performance.now() - t0; ms += d; maxMs = Math.max(maxMs, d);
    pot += tl.events.filter(e => e.type === 'pocket').length; off += tl.events.filter(e => e.type === 'off').length;
    if (k < 3) { const o = r.apply(tl, st, -1); console.log(mode, k, 'sure', tl.duration.toFixed(1), 'kare', tl.frames.length, 'olay', tl.events.length, '->', o.note, o.potted.join(',')); }
  }
  console.log(mode, 'ort ms', (ms / N).toFixed(1), 'max', maxMs.toFixed(1), 'ort cep', (pot / N).toFixed(2), 'masa disi', off);
}
// cep toleransı: 1 m mesafeden düz atışta giren açı penceresi
for (const mode of ['sekiz', 'snooker'] as const) {
  const r = makeRules(mode, { target: 1, reds: 15 });
  for (const p of [r.spec.pockets[3], r.spec.pockets[4]]) for (const v of [1.2, 3.5]) {
    const st = r.rack(rng(1)); st.on.fill(0);
    const dist = 1.0, ang = p.corner ? Math.atan2(p.oz, p.ox) : Math.PI / 2 * p.oz;
    r.put(st, 0, p.mx - Math.cos(ang) * dist, Math.max(-0.6, Math.min(0.6, p.mz - Math.sin(ang) * dist)));
    let ok = 0, lo = 9, hi = -9;
    const base = Math.atan2(p.z - st.pos[2], p.x - st.pos[0]);
    for (let d = -5; d <= 5; d += 0.1) {
      const sim = new Sim(r.spec, r.n); sim.load(st); sim.strike({ cue: 0, phi: base + d * Math.PI / 180, theta: 0, a: 0, b: 0.3, speed: v });
      const tl = sim.run({ stop: e => e.type === 'pocket' });
      const e = tl.events.find(e => e.type === 'pocket');
      if (e && e.b === p.id && tl.events.filter(e => e.type === 'cushion').length === 0) { ok++; lo = Math.min(lo, d); hi = Math.max(hi, d); }
    }
    console.log(mode, p.name, 'v', v, 'giren', ok, 'aralik', lo.toFixed(1), hi.toFixed(1));
  }
}
