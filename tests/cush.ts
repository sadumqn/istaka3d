import { makeTable } from '../src/physics/table';
import { Sim, newState } from '../src/physics/sim';
const deg = Math.PI / 180;
const t = makeTable('carom');
for (const inc of [20, 45, 65]) for (const sp of [-1, -0.5, 0, 0.5, 1]) {
  const s = newState(1); s.on[0] = 1; s.pos[1] = t.R;
  const sim = new Sim(t, 1); sim.load(s);
  const v = 2; // yuvarlanan top + yan spin (v/R katı)
  sim.pz[0] = 0.6;
  sim.vx[0] = v * Math.sin(inc * deg); sim.vz[0] = v * Math.cos(inc * deg);
  sim.wz[0] = -sim.vx[0] / t.R; sim.wx[0] = sim.vz[0] / t.R; sim.wy[0] = sp * v / t.R; sim.mode[0] = 2;
  let out = '';
  sim.run({ stop: e => { if (e.type === 'cushion') { out = `anlik cikis ${(Math.atan2(sim.vx[0], -sim.vz[0]) / deg).toFixed(1)} hiz ${Math.hypot(sim.vx[0], sim.vz[0]).toFixed(2)} spin ${(sim.wy[0] * t.R / v).toFixed(2)}`; return true; } return false; } });
  sim.run({ maxT: sim.t + 0.4 });
  console.log('giris', inc, 'yan spin', sp, out, '| oturmus aci', (Math.atan2(sim.vx[0], -sim.vz[0]) / deg).toFixed(1), 'hiz', Math.hypot(sim.vx[0], sim.vz[0]).toFixed(2));
}
