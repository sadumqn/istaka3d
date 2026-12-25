import { makeRules, rng, Snooker } from '../src/rules/rules';
import { Sim } from '../src/physics/sim';
import { think } from '../src/ai/ai';
import { cloneState } from '../src/physics/sim';
const mode = (process.argv[2] ?? 'uc-bant') as any, lv = +(process.argv[3] ?? 2), maxShots = +(process.argv[4] ?? 40), verbose = process.argv[5] === 'v';
const target = mode === 'uc-bant' ? 15 : mode === 'serbest' || mode==='dort-top'||mode==='tek-bant' ? 40 : 2;
const R = makeRules(mode, { target, reds: 15 }), rn = rng(7);
let st = R.rack(rn), shots = 0, ms = 0, fouls = 0;
while (R.over === null && shots < maxShots) {
  const me = R.turn, t0 = performance.now();
  const d = think(R, st, lv, 1000 + shots); ms += performance.now() - t0;
  st = cloneState(st);
  if (d.place) R.put(st, 0, ...d.place);
  if (R instanceof Snooker) R.nominated = d.nominate;
  const sim = new Sim(R.spec, R.n); sim.load(st); sim.strike(d.shot);
  const tl = sim.run({ record: false });
  const o = R.apply(tl, st, d.call);
  if (o.foul) fouls++;
  if (verbose) console.log(shots, 'P' + me, d.note, 'n' + d.tries, 'v' + d.shot.speed.toFixed(1), '->', o.note, R instanceof Snooker ? R.frame.join('-') : R.stats.map(s => s.points).join('-'));
  for (let i = 0; i < R.n; i++) if (o.state.on[i] && (Math.abs(o.state.pos[i*3]) > R.spec.L/2 + 0.02 || Math.abs(o.state.pos[i*3+2]) > R.spec.W/2+0.02 || Number.isNaN(o.state.pos[i*3]))) console.log('!! gecersiz konum', i, o.state.pos.slice(i*3,i*3+3));
  st = o.rackOver !== null && o.gameOver === null ? R.rack(rn) : o.state;
  shots++;
}
console.log(mode, 'seviye', lv, 'vurus', shots, 'faul', fouls, 'ort dusunme ms', (ms / shots).toFixed(0), JSON.stringify(R.stats.map(s => ({ p: s.points, i: s.innings, best: s.best, r: s.racks }))), 'kazanan', R.over);
