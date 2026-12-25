import { makeRules, rng } from '../src/rules/rules';
import { Sim } from '../src/physics/sim';
for (let k = 0; k < 6; k++) {
  const r = makeRules('sekiz', { target: 1, reds: 15 }); const rn = rng(k + 1);
  const st = r.rack(rn); const sim = new Sim(r.spec, r.n); sim.load(st);
  const phi = Math.atan2(0 - st.pos[2], r.spec.L / 4 - st.pos[0]) + (rn()-0.5)*0.004;
  sim.strike({ cue: 0, phi, theta: 0.04, a: 0, b: 0.05, speed: 8 });
  const E = () => { let e = 0; for (let i = 0; i < sim.n; i++) e += sim.vx[i] ** 2 + sim.vy[i] ** 2 + sim.vz[i] ** 2; return e; };
  const e0 = E(); sim.run({ maxT: 0.16 });
  const sp = [...Array(16).keys()].map(i => Math.hypot(sim.vx[i], sim.vz[i]).toFixed(1)).join(' ');
  const mid = sim.events.length, first = sim.events.filter(e => e.type === 'ball')[0];
  console.log(k, 'E0', e0.toFixed(0), 'E', E().toFixed(1), 'ilk', first?.a, first?.b, first?.speed.toFixed(1), 'olay', mid, '|', sp);
}
