// Seviye başına sayı yüzdesi: rastgele dizilişlerde tek vuruş
import { makeRules, rng } from '../src/rules/rules';
import { Sim, newState } from '../src/physics/sim';
import { think } from '../src/ai/ai';
const mode = process.argv[2] as any, lv = +process.argv[3], N = +(process.argv[4] ?? 24);
const rn = rng(5); let ok = 0;
for (let k = 0; k < N; k++) {
  const R = makeRules(mode, { target: 99, reds: 15 }); const st = newState(R.n);
  for (let i = 0; i < R.n; i++) for (;;) { const x = (rn() - .5) * 2.6 * R.spec.L / 2.84, z = (rn() - .5) * 1.25 * R.spec.W / 1.42; if (R.free(st, x, z, i, 0.05)) { R.put(st, i, x, z); break; } }
  const d = think(R, st, lv, k + 1); const sim = new Sim(R.spec, R.n); sim.load(st); sim.strike(d.shot); const o = R.apply(sim.run(), st, -1); ok += o.points;
}
console.log(mode, 'seviye', lv, 'basari %', (100 * ok / N).toFixed(0));
