// Yapay zeka: aday vuruşları fizik motorunda dener, hata payına dayanıklı olanı seçer.
import { Sim, cloneState, type BallState, type Shot } from '../physics/sim';
import { minElevation, squirt } from '../physics/cue';
import { makeRules, rng, Carom, Snooker, type ModeId, type Options, type Rules, type Rng } from '../rules/rules';

export interface Decision { shot: Shot; call: number; nominate: number; place: [number, number] | null; note: string; tries: number }
export interface Level { name: string; angC: number; speedC: number; ang: number; speed: number; spin: number; width: number; budget: number }
export const LEVELS: Level[] = [
  { name: 'Çırak', angC: 1.1, speedC: 0.1, ang: 0.5, speed: 0.09, spin: 0.05, width: 0.45, budget: 900 },
  { name: 'Usta', angC: 0.85, speedC: 0.05, ang: 0.17, speed: 0.045, spin: 0.025, width: 0.75, budget: 1800 },
  { name: 'Şampiyon', angC: 0.3, speedC: 0.025, ang: 0.045, speed: 0.018, spin: 0.01, width: 1, budget: 3600 },
];

const DEG = Math.PI / 180;
const gauss = (r: Rng) => Math.sqrt(-2 * Math.log(1 - r() * 0.9999)) * Math.cos(2 * Math.PI * r());
const erf = (x: number) => { const t = 1 / (1 + 0.3275911 * x); return 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); };

export function clearPath(rules: Rules, st: BallState, ax: number, az: number, bx: number, bz: number, skip: number[], w = 2): boolean {
  const D = w * rules.spec.R, dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz) || 1e-9, ux = dx / L, uz = dz / L;
  for (let i = 0; i < rules.n; i++) {
    if (!st.on[i] || skip.includes(i)) continue;
    const px = st.pos[i * 3] - ax, pz = st.pos[i * 3 + 2] - az, t = px * ux + pz * uz;
    if (t < -D * 0.2 || t > L + D * 0.2) continue;
    const c = Math.max(0, Math.min(L, t));
    if (Math.hypot(px - c * ux, pz - c * uz) < D) return false;
  }
  return true;
}

interface Cand { b: number; p: number; phi: number; cut: number; dc: number; dob: number; tol: number; prob: number; gx: number; gz: number; val: number }

/** Geometrik cep adayları, kolaylıktan zorluğa */
export function potCandidates(rules: Rules, st: BallState, cx: number, cz: number, sigma: number): Cand[] {
  const { R } = rules.spec, out: Cand[] = [], cue = rules.cueBall();
  for (const b of rules.targets(st)) {
    const bx = st.pos[b * 3], bz = st.pos[b * 3 + 2];
    for (const P of rules.spec.pockets) {
      let tx = P.x - P.ox * P.r * 0.55, tz = P.z - P.oz * P.r * 0.55;
      const dx = tx - bx, dz = tz - bz, dob = Math.hypot(dx, dz), ux = dx / dob, uz = dz / dob;
      const entry = ux * P.ox + uz * P.oz;
      if (entry < (P.corner ? 0.62 : 0.42)) continue;
      const gx = bx - ux * 2 * R, gz = bz - uz * 2 * R;
      if (Math.abs(gx) > rules.spec.L / 2 - R || Math.abs(gz) > rules.spec.W / 2 - R) continue;
      const ex = gx - cx, ez = gz - cz, dc = Math.hypot(ex, ez);
      const cos = dc < 1e-4 ? 0 : (ex * ux + ez * uz) / dc;
      if (cos < 0.2) continue;
      if (!clearPath(rules, st, bx, bz, tx, tz, [b, cue], 1.96)) continue;
      if (!clearPath(rules, st, cx, cz, gx, gz, [b, cue], 1.98)) continue;
      const half = Math.max(0.004, (P.mouth * (P.corner ? 1 : 0.35 + 0.65 * entry)) / 2 - R * 0.95);
      const tolOb = Math.atan2(half, dob);
      const tol = (tolOb * 2 * R * cos) / Math.max(0.12, dc);
      out.push({ b, p: P.id, phi: Math.atan2(ez, ex), cut: Math.acos(Math.min(1, cos)), dc, dob, tol, prob: erf(tol / (sigma * DEG * 1.414)), gx, gz, val: rules.balls[b].value });
    }
  }
  return out.sort((a, b) => b.prob - a.prob);
}

export function dumpRules(r: Rules): Record<string, unknown> {
  const o: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) if (k !== 'spec' && k !== 'balls') o[k] = v;
  return JSON.parse(JSON.stringify(o));
}
export function loadRules(mode: ModeId, opt: Options, d: Record<string, unknown>): Rules {
  return Object.assign(makeRules(mode, opt), JSON.parse(JSON.stringify(d)));
}

export function think(rules: Rules, st: BallState, level: number, seed: number): Decision {
  const lv = LEVELS[level], r = rng(seed), t0 = performance.now();
  const d = rules instanceof Carom ? caromThink(rules, st, lv, r, t0) : potThink(rules, st, lv, r, t0);
  // insan hatası
  const car = rules instanceof Carom ? rules : null;
  d.shot.phi += gauss(r) * (car ? lv.angC * (car.need === 0 ? 0.55 : 1) : lv.ang) * DEG;
  d.shot.speed = Math.min(rules.spec.phys.maxCue, Math.max(0.25, d.shot.speed * (1 + gauss(r) * (car ? lv.speedC : lv.speed))));
  d.shot.a = Math.max(-0.5, Math.min(0.5, d.shot.a + gauss(r) * lv.spin));
  d.shot.b = Math.max(-0.5, Math.min(0.5, d.shot.b + gauss(r) * lv.spin));
  d.shot.theta = Math.max(d.shot.theta, minElevation(rules.spec, st, d.shot.cue, d.shot.phi, d.shot.b));
  return d;
}

// ----------------------------------------------------------------- karambol
function caromThink(rules: Carom, st: BallState, lv: Level, r: Rng, t0: number): Decision {
  const sim = new Sim(rules.spec, rules.n), cue = rules.cueBall(), R = rules.spec.R;
  const cx = st.pos[cue * 3], cz = st.pos[cue * 3 + 2];
  const tg = rules.targets(), bad = rules.mode === 'dort-top' ? 1 - cue : -1;
  let tries = 0;
  const test = (s: Shot): number => {
    tries++;
    sim.load(st); sim.strike(s);
    let bands = 0, res = 0; const hit = new Set<number>();
    sim.run({ maxT: 14, stop: e => {
      if (e.type === 'off') { res = -1; return true; }
      if (e.type === 'cushion' && e.a === cue) bands++;
      if (e.type === 'ball' && (e.a === cue || e.b === cue)) {
        const o = e.a === cue ? e.b : e.a;
        if (o === bad) { res = -1; return true; }
        hit.add(o);
        if (hit.size === 2) { res = bands >= rules.need ? 1 : 0; return true; }
      }
      return false;
    } });
    return res;
  };
  const mk = (phi: number, a: number, b: number, speed: number): Shot =>
    ({ cue, phi: phi + squirt(a), theta: minElevation(rules.spec, st, cue, phi, b), a, b, speed });
  const good: Shot[] = [];
  const thick = [0, 0.18, -0.18, 0.35, -0.35, 0.5, -0.5, 0.63, -0.63, 0.75, -0.75, 0.85, -0.85, 0.93, -0.93];
  const speeds = rules.need === 3 ? [2.6, 3.4, 4.3, 2.0] : rules.need === 1 ? [1.7, 2.5, 3.4] : [0.9, 1.4, 2.1, 3];
  const spins: [number, number][] = [[0, 0.25], [0.35, 0.15], [-0.35, 0.15], [0.45, 0], [-0.45, 0], [0, -0.35], [0.2, 0.35], [-0.2, 0.35], [0, 0], [0.3, -0.3], [-0.3, -0.3]];
  const plan: Shot[] = [];
  for (const o of tg) {
    const dx = st.pos[o * 3] - cx, dz = st.pos[o * 3 + 2] - cz, d = Math.hypot(dx, dz), a0 = Math.atan2(dz, dx);
    for (const k of thick) for (const v of speeds) for (const [a, b] of spins)
      plan.push(mk(a0 + Math.asin(Math.min(0.999, (2 * R * k) / Math.max(2 * R, d))), a, b, v));
  }
  if (rules.need > 0) for (let k = 0; k < 360; k += 3) for (const a of [0.4, -0.4, 0]) for (const v of rules.need === 3 ? [2.6, 3.6] : [2]) plan.push(mk((k + r()) * DEG, a, 0.2, v));
  for (let i = plan.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [plan[i], plan[j]] = [plan[j], plan[i]]; }
  const tm = lv.budget * 0.6;
  for (const s of plan) {
    if (performance.now() - t0 > tm) break;
    if (test(s) === 1) good.push(s);
    if (good.length > 70 * lv.width) break;
  }
  if (!good.length) {
    const o = tg[Math.floor(r() * tg.length)];
    return { shot: mk(Math.atan2(st.pos[o * 3 + 2] - cz, st.pos[o * 3] - cx) + (r() - 0.5) * 0.05, 0, 0.2, rules.need ? 3 : 1.6), call: -1, nominate: -1, place: null, note: 'savunma', tries };
  }
  // dayanıklılık: küçük hatalarla tekrar dene
  let best = good[0], bs = -1;
  const e = Math.max(0.08, Math.min(0.35, lv.angC)) * DEG;
  for (const s of good) {
    if (performance.now() - t0 > lv.budget && bs >= 0) break;
    let k = 0;
    for (const [q, w] of [[e, 1], [-e, 1], [2 * e, 1.03], [-2 * e, 0.97], [0.5 * e, 0.95], [-0.5 * e, 1.05], [3 * e, 1], [-3 * e, 1]])
      if (test({ ...s, phi: s.phi + q, speed: s.speed * w }) === 1) k++;
    const sc = k - s.speed * 0.06;
    if (sc > bs) { bs = sc; best = s; }
  }
  return { shot: { ...best }, call: -1, nominate: -1, place: null, note: `${good.length} çözüm`, tries };
}

// ------------------------------------------------------------------- cepli
function potThink(rules: Rules, st0: BallState, lv: Level, r: Rng, t0: number): Decision {
  const sim = new Sim(rules.spec, rules.n), { R, L, W, phys } = rules.spec, me = rules.turn;
  const snk = rules instanceof Snooker;
  let tries = 0;
  const left = () => lv.budget - (performance.now() - t0);
  const run = (st: BallState, s: Shot) => { tries++; sim.load(st); sim.strike(s); return sim.run({ maxT: 16 }); };
  const mk = (st: BallState, phi: number, a: number, b: number, speed: number): Shot =>
    ({ cue: 0, phi: phi + squirt(a), theta: minElevation(rules.spec, st, 0, phi, b), a, b, speed: Math.min(phys.maxCue, speed) });

  // açılış
  if (rules.isBreak) {
    const st = cloneState(st0);
    let place: [number, number] | null = null, shot: Shot;
    if (snk) {
      place = [rules.spec.L * -0.5 + 0.737 - 0.02, 0.17];
      rules.put(st, 0, ...place);
      const rows = rules.opt.reds === 15 ? 5 : rules.opt.reds === 10 ? 4 : 3;
      const k = rows - 1, ex = L / 4 + 2 * R + 0.0015 + k * 2 * R * 0.866, ez = (k / 2) * 2 * R;
      let best = mk(st, Math.atan2(ez - place[1], ex - place[0]), 0.3, 0.1, 2.5), bs = -1e9;
      for (let i = 0; i < 40 && left() > 0; i++) {
        const thin = 0.45 + r() * 0.38, v = 1.9 + r() * 1.3;
        const s = mk(st, Math.atan2(ez + 2 * R * thin - place[1], ex - place[0]), 0.2 + r() * 0.25, 0.1, v);
        const tl = run(st, s), c = rules.clone(), o = c.apply(tl, st, -1);
        const sc = (o.foul ? -10 : 0) - (o.state.pos[0] + L / 2) - ease(c, o.state) * 1.5;
        if (sc > bs) { bs = sc; best = s; }
      }
      shot = best;
    } else {
      place = rules.mode === 'dokuz' ? [-L / 4 - 0.05, 0.42] : [-L / 4 - 0.05, 0.1 * (r() < 0.5 ? 1 : -1)];
      rules.put(st, 0, ...place);
      shot = mk(st, Math.atan2(-place[1], L / 4 - place[0]), 0, 0.05, phys.maxCue * (0.8 + 0.18 * lv.width));
    }
    return { shot, call: -1, nominate: -1, place, note: 'açılış', tries };
  }

  type Best = { u: number; shot: Shot; call: number; nominate: number; place: [number, number] | null; prob: number };
  let best: Best | null = null;
  const consider = (st: BallState, place: [number, number] | null, c: Cand) => {
    const need = Math.sqrt(0.9 * 0.9 + 2 * phys.muR * 9.81 * c.dob * 1.6) / Math.max(0.25, Math.cos(c.cut));
    const base = need * 1.05 + Math.sqrt(2 * phys.muR * 9.81 * c.dc);
    // hedef pencereyi benzetimle bul
    const offs = [0, 0.4, -0.4, 0.8, -0.8, 1.25, -1.25, 1.8, -1.8];
    const v0 = Math.max(0.7, base);
    let lo = 9, hi = -9, n = 0;
    for (const q of offs) {
      const tl = run(st, mk(st, c.phi + q * c.tol, 0, 0.12, v0));
      if (tl.events.some(e => e.type === 'pocket' && e.a === c.b && e.b === c.p)) { lo = Math.min(lo, q); hi = Math.max(hi, q); n++; }
    }
    if (!n) return;
    const mid = (lo + hi) / 2, half = Math.max(0.2, (hi - lo) / 2 + 0.2) * c.tol;
    const sig = Math.sqrt((lv.ang * DEG) ** 2 + (0.0006) ** 2);
    const prob = erf(half / (sig * 1.414));
    const opts: [number, number, number][] = [];
    for (const k of [1, 1.45, 2.1, 0.8]) for (const b of [0.1, -0.35, 0.38, -0.15]) opts.push([k, 0, b]);
    if (lv.width > 0.6) for (const k of [1.2, 1.8]) for (const a of [0.28, -0.28]) for (const b of [0.1, -0.25]) opts.push([k, a, b]);
    const lim = Math.ceil(opts.length * lv.width);
    for (let i = 0; i < lim; i++) {
      if (left() < 0 && best) return;
      const [k, a, b] = opts[i], s = mk(st, c.phi + mid * c.tol, a, b, Math.max(0.6, base * k));
      const tl = run(st, s);
      const cl = rules.clone();
      if (cl instanceof Snooker) cl.nominated = c.b;
      const o = cl.apply(tl, st, c.p);
      let u: number;
      if (o.foul) u = -0.6 - o.foulPoints * 0.1;
      else if (o.rackOver === me) u = 5 * prob;
      else if (o.rackOver !== null) u = -5;
      else if (o.keep) {
        const nx = ease(cl, o.state);
        u = prob * (1 + (snk ? o.points * 0.09 : 0) + nx * 0.9) - (1 - prob) * 0.35 - Math.max(0, s.speed - 3) * 0.02 - Math.abs(a) * 0.05;
      } else u = -0.3 - ease(cl, o.state) * 0.5;
      if (!best || u > best.u) best = { u, shot: s, call: c.p, nominate: c.b, place, prob };
    }
  };

  if (rules.hand) {
    const spots: { st: BallState; place: [number, number]; c: Cand }[] = [];
    const st = cloneState(st0); st.on[0] = 0;
    for (const b of rules.targets(st)) for (const P of rules.spec.pockets) {
      const bx = st.pos[b * 3], bz = st.pos[b * 3 + 2];
      const a = Math.atan2(P.z - P.oz * P.r * 0.55 - bz, P.x - P.ox * P.r * 0.55 - bx);
      for (const dist of rules.hand.zone === 'any' ? [0.25, 0.45, 0.7] : [0]) for (const q of rules.hand.zone === 'any' ? [0, 0.35, -0.35] : [0]) {
        let x: number, z: number;
        if (dist) { x = bx - Math.cos(a + q) * (dist + 2 * R); z = bz - Math.sin(a + q) * (dist + 2 * R); }
        else { x = 0; z = 0; }
        const tryAt = (x: number, z: number) => {
          if (!rules.zoneOk(x, z) || !rules.free(st, x, z, 0)) return;
          const s2 = cloneState(st); rules.put(s2, 0, x, z);
          const c = potCandidates(rules, s2, x, z, Math.max(0.15, lv.ang)).find(c => c.b === b && c.p === P.id);
          if (c) spots.push({ st: s2, place: [x, z], c });
        };
        if (dist) tryAt(x, z);
        else for (let i = 0; i < 14; i++) {
          if (rules.hand.zone === 'D') { const an = Math.PI / 2 + r() * Math.PI, q = 0.285 * Math.sqrt(r()); tryAt(-L / 2 + 0.737 + Math.cos(an) * q - 0.001, Math.sin(an) * q); }
          else tryAt(-L / 4 - r() * 0.5, (r() - 0.5) * (W - 4 * R));
        }
      }
    }
    spots.sort((a, b) => b.c.prob - a.c.prob);
    for (const s of spots.slice(0, Math.ceil(9 * lv.width))) { if (left() < 0 && best) break; consider(s.st, s.place, s.c); }
  } else {
    const cs = potCandidates(rules, st0, st0.pos[0], st0.pos[2], Math.max(0.15, lv.ang));
    const list = snk ? cs.map(c => ({ c, s: c.prob * (1 + c.val * 0.12) })).sort((a, b) => b.s - a.s).map(x => x.c) : cs;
    for (const c of list.slice(0, Math.ceil(8 * lv.width))) { if (left() < 0 && best) break; consider(st0, null, c); }
  }
  let B = best as Best | null;
  if (B && B.u > (snk ? 0.32 : 0.22)) return { shot: B.shot, call: B.call, nominate: B.nominate, place: B.place, note: `isabet %${Math.round(B.prob * 100)}`, tries };

  // güvenlik: yasal temas kur, rakibe zor bırak
  const st = cloneState(st0);
  let place: [number, number] | null = null;
  if (rules.hand) { place = rules.defaultCue(st); rules.put(st, 0, ...place); }
  const cx = st.pos[0], cz = st.pos[2], tg = rules.targets(st);
  const tEnd = performance.now() + lv.budget * 0.7;
  const evalS = (s: Shot, nom: number) => {
    const tl = run(st, s), cl = rules.clone();
    if (cl instanceof Snooker) cl.nominated = nom;
    const o = cl.apply(tl, st, -1);
    let u: number;
    if (o.rackOver !== null) u = o.rackOver === me ? 3 : -6;
    else if (o.foul) u = -2 - o.foulPoints * 0.15;
    else if (o.keep) u = 0.3 + ease(cl, o.state) * 0.4;
    else u = -ease(cl, o.state);
    if (!B || u > B.u) B = { u, shot: s, call: -1, nominate: nom, place, prob: 0 };
  };
  if (B && B.prob < 0.35) B = null;
  const direct = tg.filter(b => clearPath(rules, st, cx, cz, st.pos[b * 3], st.pos[b * 3 + 2], [b, 0], 1.2));
  const nTry = Math.ceil(130 * lv.width);
  for (let i = 0; i < nTry && (performance.now() < tEnd || !B); i++) {
    const useDirect = direct.length && r() < 0.75;
    let phi: number, nom = tg[Math.floor(r() * tg.length)];
    if (useDirect) {
      nom = direct[Math.floor(r() * direct.length)];
      const dx = st.pos[nom * 3] - cx, dz = st.pos[nom * 3 + 2] - cz, d = Math.hypot(dx, dz);
      phi = Math.atan2(dz, dx) + Math.asin(Math.min(0.98, (2 * R * (r() * 1.9 - 0.95)) / d));
    } else phi = r() * Math.PI * 2;
    evalS(mk(st, phi, (r() - 0.5) * 0.5, (r() - 0.5) * 0.6, 0.6 + r() * r() * 3.4), nom);
    if (i > nTry - 2 && B && B.u < -1.9 && performance.now() < tEnd) i -= 20;
  }
  const f: Best = B ?? { u: 0, shot: mk(st, r() * 6.28, 0, 0, 2), call: -1, nominate: tg[0] ?? -1, place, prob: 0 };
  return { shot: f.shot, call: f.call, nominate: f.nominate, place: f.place ?? place, note: 'savunma', tries };
}

/** Sıradaki oyuncu için pozisyonun kolaylığı, 0..1 */
export function ease(rules: Rules, st: BallState): number {
  if (rules.hand) return 0.95;
  const c = potCandidates(rules, st, st.pos[0], st.pos[2], 0.3);
  if (!c.length) return 0;
  return Math.min(1, c[0].prob * 0.8 + (c[1] ? c[1].prob * 0.2 : 0));
}
