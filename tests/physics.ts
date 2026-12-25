import { makeTable } from '../src/physics/table';
import { Sim, newState } from '../src/physics/sim';
const deg = Math.PI / 180;
function one(kind: any, balls: [number, number][], shot: any, rec = false) {
  const t = makeTable(kind), s = newState(balls.length);
  balls.forEach(([x, z], i) => { s.pos[i * 3] = x; s.pos[i * 3 + 1] = t.R; s.pos[i * 3 + 2] = z; s.on[i] = 1; });
  const sim = new Sim(t, balls.length);
  sim.load(s); sim.strike({ cue: 0, theta: 0, a: 0, b: 0, ...shot });
  const t0 = performance.now();
  const tl = sim.run({ record: rec });
  return { tl, sim, ms: performance.now() - t0, t };
}
// 1) Sürat ve toplam boy sayısı
for (const k of ['carom', 'pool', 'snooker']) for (const v of [2, 4, makeTable(k as any).phys.maxCue]) {
  const r = one(k, [[0, 0.1]], { phi: 0, speed: v, b: 0.2 });
  const c = r.tl.events.filter(e => e.type === 'cushion');
  let d = 0, px = 0; for (const e of c) { d += Math.abs(e.x - px); px = e.x; } d += Math.abs(r.sim.px[0] - px);
  console.log(k, 'v', v, 'ball', r.tl.events[0].speed.toFixed(2), 'boy', (d / r.t.L).toFixed(2), 'sure', r.tl.duration.toFixed(1), 'ms', r.ms.toFixed(1), 'cush speeds', c.slice(0, 4).map(e => e.speed.toFixed(2)).join(' '));
}
// 2) Kesme açısı: 30 derece kuralı (yarım top, yuvarlanan)
{
  const R = 0.028575;
  const g = [0, 0], cut = 30 * deg;
  // hedef top orijinde, vuruş +x yönünde
  const cue: [number, number] = [-2 * R * Math.cos(cut) - 0.8, 2 * R * Math.sin(cut)];
  const r = one('pool', [cue, [0, 0]], { phi: 0, speed: 1.3, b: 0.35 }, true);
  const e = r.tl.events.find(e => e.type === 'ball')!;
  const o = new Float32Array(14);
  r.tl.sample(e.t + 0.02, o); const o2 = new Float32Array(14); r.tl.sample(e.t + 0.45, o2); const o3 = new Float32Array(14); r.tl.sample(e.t + 0.5, o3);
  console.log('yarim top, sapma (beklenen ~34):', (Math.atan2(o3[2] - o2[2], o3[0] - o2[0]) / deg).toFixed(1), 'hedef top yonu (30 - throw):', (Math.atan2(o2[9] - o[9], o2[7] - o[7]) / deg).toFixed(2));
}
// 3) Stop / follow / draw
for (const b of [-0.5, -0.25, 0, 0.4]) {
  const r = one('pool', [[-0.6, 0], [0, 0]], { phi: 0, speed: 3, b });
  console.log('b', b, 'isteka topu son x', r.sim.px[0].toFixed(3));
}
// 4) Zıplatma, masse
{
  const r = one('pool', [[-0.6, 0]], { phi: 0, speed: 6, theta: 45 * deg }, true);
  let my = 0; for (const f of r.tl.frames) my = Math.max(my, f[1]);
  console.log('jump max yukseklik cm', (my * 100).toFixed(1));
  const m = one('carom', [[-0.3, 0]], { phi: 0, speed: 3.0, theta: 65 * deg, a: 0.45, b: -0.1 }, true);
  const o = new Float32Array(7); const p: string[] = [];
  for (let t = 0; t < 2.4; t += 0.3) { m.tl.sample(t, o); p.push(`${o[0].toFixed(2)},${o[2].toFixed(2)}`); }
  console.log('masse yolu', p.join(' '));
}
// 5) enerji artışı yok / falsolu bant
for (const a of [-0.5, 0, 0.5]) {
  const r = one('carom', [[0, 0]], { phi: 45 * deg, speed: 2.5, a }, true);
  const e = r.tl.events.find(e => e.type === 'cushion')!;
  const A = new Float32Array(7), B = new Float32Array(7);
  r.tl.sample(e.t + 0.15, A); r.tl.sample(e.t + 0.25, B);
  console.log('45 giris, falso', a, 'cikis acisi (normalden)', (Math.atan2(B[0] - A[0], -(B[2] - A[2])) / deg).toFixed(1));
}
