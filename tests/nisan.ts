// Falso verince bilye nişan alınan yere değiyor mu: npx tsx tests/nisan.ts
import { Sim, newState, type Shot } from '../src/physics/sim'; import { compensate, lineHit } from '../src/physics/aim'; import { makeRules } from '../src/rules/rules';
let bad = 0; const mm = (v: number) => (v * 1000).toFixed(1).padStart(7);
for (const mode of ['uc-bant', 'sekiz', 'snooker'] as const) {
  const S = makeRules(mode, { target: 1, reds: 15 }).spec, R = S.R; console.log(`\n${mode}: top yarıçapı ${mm(R)} mm. Yarım top nişanı, uzaklık 1,2 m. Hedef topta değme yerinin kayması (mm)`); console.log('falso  hız    düzeltmesiz  düzeltmeli  ıstaka açısı');
  let worst = 0, tms = 0, cnt = 0;
  for (const a of [0.15, 0.3, 0.45, -0.45]) for (const b of [0.2, -0.3]) for (const v of [0.7, 1.5, 3, 5]) for (const D of [0.35, 1.2, 1.7]) {
    const st = newState(2); st.on.fill(1); st.pos.set([-S.L / 2 + 0.35, R, 0.11, -S.L / 2 + 0.35 + D, R, 0.11 + R]); const shot: Shot = { cue: 0, phi: 0, theta: 0.03, a, b, speed: v };
    const at = (phi: number) => { const s = new Sim(S, 2); s.load(st); s.strike({ ...shot, phi }); let hit = false; const tl = s.run({ record: true, maxT: 12, stop: e => (e.type === 'ball' ? (hit = true) : e.type === 'cushion') }), f = tl.frames.at(-1)!; return hit ? (f[2] - 0.11) : NaN; };
    const t0 = performance.now(), k = compensate(S, st, shot); tms += performance.now() - t0; cnt++; const raw = at(0), cor = at(k); if (Number.isNaN(cor)) { const lim = lineHit(S, st, 0, 0); if (lim && v > 0.75) { bad++; console.log('HATA değmedi', a, b, v, D); } } else worst = Math.max(worst, Math.abs(cor));
    if (D === 1.2 && b > 0) console.log(`${a.toFixed(2).padStart(5)} ${v.toFixed(1)} m/s ${Number.isNaN(raw) ? '  ıskalar' : mm(raw)}     ${mm(cor)}      ${(k * 57.3).toFixed(2)}°`);
  }
  console.log(`en büyük sapma ${mm(worst)} mm, ortalama süre ${(tms / cnt).toFixed(1)} ms`); if (worst > 0.001) bad++;
}
console.log(bad ? `\n${bad} HATA` : '\nhepsi geçti'); process.exit(bad ? 1 : 0);
