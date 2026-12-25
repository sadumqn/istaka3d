import { makeTable } from '../src/physics/table';
import { Sim, newState } from '../src/physics/sim';
const t = makeTable('carom');
const ov = process.argv[2] ? JSON.parse(process.argv[2]) : {}; Object.assign(t.phys, ov);
const d = 0.094, D = t.L / 8;
for (const a of [0.35, 0.5]) for (const V of [2.6, 3.4]) {
  let out = '';
  for (const [cueN, first] of [[50, 20], [50, 30], [50, 40], [40, 20], [40, 30], [30, 15]]) {
    const cx = cueN >= 50 ? -t.L / 2 - d*0.7 : -t.L / 2 + (50 - cueN) / 5 * D, cz = t.W / 2 + d;
    const fx = t.L / 2 - (first / 10) * D, fz = -t.W / 2 - d;
    const phi = Math.atan2(fz - cz, fx - cx), k = 0.3;
    const s = newState(1); s.on[0] = 1; s.pos[1] = t.R; s.pos[0] = cx + (fx - cx) * k; s.pos[2] = cz + (fz - cz) * k;
    const sim = new Sim(t, 1); sim.load(s);
    // squirt telafisi
    const sq = Math.atan((2.5 * a * Math.sqrt(1 - a * a)) / (25 + 2.5 * (1 - a * a)));
    sim.strike({ cue: 0, phi: phi + sq, theta: 0.03, a, b: 0.2, speed: V });
    const tl = sim.run();
    const c = tl.events.filter(e => e.type === 'cushion');
    out += ` ${cueN}-${first}: bekl ${cueN - first} bulunan ${c[2] ? ((t.L / 2 - c[2].x) / D * 10).toFixed(1) : '-'} (${c.length}b) |`;
  }
  console.log('a', a, 'V', V, out);
}
for (const k of ['carom', 'pool', 'snooker'] as const) {
  const T = makeTable(k); if (k === 'carom') Object.assign(T.phys, ov);
  const s = newState(1); s.on[0] = 1; s.pos[1] = T.R; s.pos[0] = 0; const sim = new Sim(T, 1);
  let o = k;
  for (const v of [3, 5, 7]) { sim.load(s); sim.mode[0] = 2; sim.vx[0] = v; sim.wz[0] = -v / T.R; const tl = sim.run(); let L = 0, p = 0; for (const e of tl.events) { L += Math.abs(e.x - p); p = e.x; } L += Math.abs(sim.px[0] - p); o += `  ${v} m/s: ${(L / T.L).toFixed(1)} boy`; }
  console.log(o);
}
