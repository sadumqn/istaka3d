// Oyun kuralları. Her kural seti yalnızca olay listesine bakar, fizikten habersizdir.
import { makeTable, type TableKind, type TableSpec } from '../physics/table';
import { cloneState, newState, type BallState, type SimEvent, type Timeline } from '../physics/sim';

export type ModeId = 'uc-bant' | 'tek-bant' | 'serbest' | 'dort-top' | 'sekiz' | 'dokuz' | 'snooker';

export interface BallDef { id: number; label: string; color: string; num: number; stripe: boolean; value: number; style: 'carom' | 'pool' | 'snooker' | 'cue' }
export interface Hand { zone: 'any' | 'kitchen' | 'D'; text: string }
export interface Outcome {
  state: BallState;
  points: number;           // vuruşu yapana
  foulPoints: number;       // rakibe
  foul: string | null;
  note: string;
  keep: boolean;            // sıra aynı oyuncuda mı
  rackOver: number | null;  // raundu kazanan
  gameOver: number | null;
  potted: number[];
  reracked: boolean;
}
export interface PlayerStat { points: number; innings: number; best: number; run: number; shots: number; pots: number; racks: number; fouls: number }

export interface Options { target: number; reds: number }

export const POOL_COLORS = ['#f4efe2', '#f2b705', '#1746a2', '#c8201e', '#4b2476', '#e8641b', '#0f6b3c', '#7c1a22', '#141414'];
const SNOOKER = [
  ['Sarı', '#f0c514', 2], ['Yeşil', '#0b7a43', 3], ['Kahverengi', '#6d3a1a', 4],
  ['Mavi', '#1450b4', 5], ['Pembe', '#ee7f9d', 6], ['Siyah', '#121212', 7],
] as const;

export type Rng = () => number;
export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const newStat = (): PlayerStat => ({ points: 0, innings: 0, best: 0, run: 0, shots: 0, pots: 0, racks: 0, fouls: 0 });

export abstract class Rules {
  spec: TableSpec;
  turn = 0;
  starter = 0;
  hand: Hand | null = null;
  isBreak = true;
  stats: [PlayerStat, PlayerStat] = [newStat(), newStat()];
  over: number | null = null;
  constructor(public mode: ModeId, table: TableKind, public balls: BallDef[], public opt: Options) {
    this.spec = makeTable(table);
  }
  get n() { return this.balls.length; }
  abstract rack(r: Rng): BallState;
  cueBall(): number { return 0; }
  abstract targets(st: BallState): number[];
  abstract apply(tl: Timeline, st: BallState, call: number): Outcome;
  abstract status(st: BallState): string;
  /** 8 topta son top için cep seçimi gerekli mi */
  needCall(_st: BallState): boolean { return false; }
  abstract clone(): Rules;

  protected copyTo<T extends Rules>(r: T): T {
    r.spec = this.spec; r.balls = this.balls; r.turn = this.turn; r.starter = this.starter;
    r.hand = this.hand; r.isBreak = this.isBreak; r.over = this.over;
    r.stats = [{ ...this.stats[0] }, { ...this.stats[1] }];
    return r;
  }

  zoneOk(x: number, z: number): boolean {
    const { L, W, R } = this.spec;
    if (Math.abs(x) > L / 2 - R - 0.001 || Math.abs(z) > W / 2 - R - 0.001) return false;
    if (!this.hand) return true;
    if (this.hand.zone === 'kitchen') return x <= -L / 4;
    if (this.hand.zone === 'D') { const bx = -L / 2 + 0.737; return x <= bx + 1e-9 && Math.hypot(x - bx, z) <= 0.292 + 1e-9; }
    return true;
  }
  free(st: BallState, x: number, z: number, skip = -1, pad = 0.0005): boolean {
    const D = 2 * this.spec.R + pad;
    for (let i = 0; i < this.n; i++) {
      if (i === skip || !st.on[i]) continue;
      if (Math.hypot(st.pos[i * 3] - x, st.pos[i * 3 + 2] - z) < D) return false;
    }
    return true;
  }
  put(st: BallState, i: number, x: number, z: number) {
    st.pos[i * 3] = x; st.pos[i * 3 + 1] = this.spec.R; st.pos[i * 3 + 2] = z; st.on[i] = 1;
  }
  /** Noktaya, doluysa uzun eksen boyunca en yakın boş yere koyar */
  spot(st: BallState, i: number, x: number, z: number, dir = 1) {
    st.on[i] = 0;
    const { L, R } = this.spec;
    for (const d of [dir, -dir]) for (let k = 0; k < 1600; k++) {
      const q = x + d * k * 0.002;
      if (Math.abs(q) > L / 2 - R - 0.001) break;
      if (this.free(st, q, z, i, 0.0002)) { this.put(st, i, q, z); return; }
    }
    this.put(st, i, x, z);
  }
  /** Elde top için varsayılan yer */
  defaultCue(st: BallState): [number, number] {
    const { L } = this.spec;
    const bx = this.hand?.zone === 'D' ? -L / 2 + 0.737 : -L / 4;
    const x0 = this.hand?.zone === 'D' ? bx - 0.02 : bx - 0.04;
    const c = this.cueBall();
    for (let k = 0; k < 800; k++) {
      const a = k * 2.4, r = 0.012 * Math.sqrt(k);
      const x = x0 + Math.cos(a) * r, z = (this.hand?.zone === 'D' ? 0.12 : 0) + Math.sin(a) * r;
      if (this.zoneOk(x, z) && this.free(st, x, z, c)) return [x, z];
    }
    return [x0, 0];
  }

  protected credit(p: number, pts: number) {
    const s = this.stats[p];
    s.points += pts; s.run += pts; s.best = Math.max(s.best, s.run);
  }
  protected endTurn() { this.stats[this.turn].innings++; this.stats[this.turn].run = 0; this.turn = 1 - this.turn; }
}

function firstHit(ev: SimEvent[], cue: number): number {
  for (const e of ev) if (e.type === 'ball' && (e.a === cue || e.b === cue)) return e.a === cue ? e.b : e.a;
  return -1;
}
const outs = (ev: SimEvent[]) => ev.filter(e => e.type === 'off').map(e => e.a);
const pots = (ev: SimEvent[]) => ev.filter(e => e.type === 'pocket');

// ===================================================================== KAROM
export class Carom extends Rules {
  need: number;
  constructor(mode: ModeId, opt: Options) {
    const four = mode === 'dort-top';
    const b: BallDef[] = [
      { id: 0, label: 'Beyaz', color: '#f3ecd9', num: 0, stripe: false, value: 0, style: 'carom' },
      { id: 1, label: 'Sarı', color: '#f1b40a', num: 0, stripe: false, value: 0, style: 'carom' },
      { id: 2, label: 'Kırmızı', color: '#c4161c', num: 0, stripe: false, value: 1, style: 'carom' },
    ];
    if (four) b.push({ id: 3, label: 'Kırmızı', color: '#c4161c', num: 0, stripe: false, value: 1, style: 'carom' });
    super(mode, four ? 'carom4' : 'carom', b, opt);
    this.need = mode === 'uc-bant' ? 3 : mode === 'tek-bant' ? 1 : 0;
  }
  clone() { return this.copyTo(new Carom(this.mode, this.opt)); }
  cueBall() { return this.turn; }
  rack(): BallState {
    const st = newState(this.n), q = this.spec.L / 4;
    const c = this.turn, o = 1 - c;
    if (this.mode === 'dort-top') {
      this.put(st, 2, q, 0); this.put(st, 3, -q, 0);
      this.put(st, c, -q, 0.1825); this.put(st, o, q, -0.1825);
    } else {
      this.put(st, c, -q, 0.1825); this.put(st, o, -q, 0); this.put(st, 2, q, 0);
    }
    this.hand = null; this.isBreak = true;
    return st;
  }
  targets(): number[] {
    if (this.mode === 'dort-top') return [2, 3];
    return [1 - this.turn, 2];
  }
  apply(tl: Timeline, st0: BallState, _call = -1): Outcome {
    const st = cloneState(tl.final), c = this.turn, me = this.turn, ev = tl.events;
    const hit = new Set<number>();
    let bands = 0, ok = false, wrong = false, at = 0;
    for (const e of ev) {
      if (e.type === 'cushion' && e.a === c) bands++;
      if (e.type === 'ball' && (e.a === c || e.b === c)) {
        const o = e.a === c ? e.b : e.a;
        if (this.mode === 'dort-top' && o === 1 - c) { wrong = true; continue; }
        if (!hit.has(o)) {
          hit.add(o);
          if (hit.size === 2) { ok = bands >= this.need; at = bands; }
        }
      }
    }
    const off = outs(ev);
    let foul: string | null = null, points = 0, note = '';
    this.stats[me].shots++;
    if (off.length) foul = 'Top masadan çıktı';
    else if (this.mode === 'dort-top' && wrong) foul = 'Rakip topa değdi';
    else if (this.mode === 'dort-top' && hit.size === 0) foul = 'Hiçbir topa değmedi';
    else if (ok) { points = 1; note = this.need ? `${at} bant, sayı` : 'Sayı'; }
    else note = hit.size === 2 ? `Yalnız ${at} bant` : hit.size === 1 ? 'Tek top' : 'Boş';
    const q = this.spec.L / 4;
    for (const i of off) {
      if (i === 2) this.spot(st, i, q, 0); else if (i === 3) this.spot(st, i, -q, 0);
      else if (i === c) this.spot(st, i, -q, 0, -1); else this.spot(st, i, 0, 0);
    }
    void st0;
    this.isBreak = false;
    let gameOver: number | null = null;
    if (points) this.credit(me, points);
    if (foul) { this.stats[me].fouls++; if (this.mode === 'dort-top') this.stats[me].points = Math.max(0, this.stats[me].points - 1); }
    if (this.stats[me].points >= this.opt.target) { gameOver = me; this.stats[me].innings++; }
    else if (!points) this.endTurn();
    this.over = gameOver;
    return { state: st, points, foulPoints: 0, foul, note: foul ?? note, keep: !!points, rackOver: null, gameOver, potted: [], reracked: false };
  }
  status(): string {
    if (this.mode === 'uc-bant') return 'Sayı için ikinci topa değmeden önce en az 3 bant';
    if (this.mode === 'tek-bant') return 'Sayı için ikinci topa değmeden önce en az 1 bant';
    if (this.mode === 'dort-top') return 'İki kırmızıya da değ, rakip topa dokunma';
    return 'İki topa da değ';
  }
}

// ====================================================================== HAVUZ
abstract class Pool extends Rules {
  protected gap(r: Rng) { return r() * 0.00012; }
  protected kitchen(): Hand { return { zone: 'kitchen', text: 'Beyazı başlangıç çizgisinin gerisine yerleştir' }; }
  protected any(): Hand { return { zone: 'any', text: 'Beyazı masada istediğin yere yerleştir' }; }
  /** Dizilim: satır satır, x artarak */
  protected layout(st: BallState, rows: number[][], r: Rng) {
    const { L, R } = this.spec, d = 2 * R + 0.00008;
    rows.forEach((row, k) => row.forEach((id, j) => {
      this.put(st, id, L / 4 + k * d * Math.cos(Math.PI / 6) + this.gap(r), (j - (row.length - 1) / 2) * d + (r() - 0.5) * 0.00008);
    }));
  }
  /** Temastan sonra bant veya cep şartı */
  protected railAfter(ev: SimEvent[], cue: number): boolean {
    let hit = false;
    for (const e of ev) {
      if (e.type === 'ball' && (e.a === cue || e.b === cue)) hit = true;
      else if (hit && (e.type === 'cushion' || e.type === 'rattle' || e.type === 'pocket')) return true;
    }
    return false;
  }
  protected breakRails(ev: SimEvent[]): number {
    const s = new Set<number>();
    for (const e of ev) if ((e.type === 'cushion' || e.type === 'rattle') && e.a !== 0) s.add(e.a);
    return s.size;
  }
}

function poolBalls(n: number): BallDef[] {
  const out: BallDef[] = [{ id: 0, label: 'Beyaz', color: POOL_COLORS[0], num: 0, stripe: false, value: 0, style: 'cue' }];
  for (let i = 1; i <= n; i++) out.push({ id: i, label: String(i), color: POOL_COLORS[i > 8 ? i - 8 : i], num: i, stripe: i > 8, value: 1, style: 'pool' });
  return out;
}

export class EightBall extends Pool {
  group: [0 | 1 | 2, 0 | 1 | 2] = [0, 0];   // 1 düz, 2 çizgili
  constructor(opt: Options) { super('sekiz', 'pool', poolBalls(15), opt); }
  clone() { const r = this.copyTo(new EightBall(this.opt)); r.group = [...this.group]; return r; }
  rack(r: Rng): BallState {
    const st = newState(16);
    const sol = [1, 2, 3, 4, 5, 6, 7], str = [9, 10, 11, 12, 13, 14, 15];
    const sh = (a: number[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    sh(sol); sh(str);
    const c1 = sol.pop()!, c2 = str.pop()!;
    const rest = sh([...sol, ...str]);
    const f = r() < 0.5;
    const rows = [[rest[0]], [rest[1], rest[2]], [rest[3], 8, rest[4]], [rest[5], rest[6], rest[7], rest[8]], [f ? c1 : c2, rest[9], rest[10], rest[11], f ? c2 : c1]];
    this.layout(st, rows, r);
    this.group = [0, 0]; this.isBreak = true; this.hand = this.kitchen();
    this.put(st, 0, ...this.defaultCue(st));
    return st;
  }
  private mine(st: BallState, p: number): number[] {
    const g = this.group[p], out: number[] = [];
    for (let i = 1; i <= 15; i++) if (i !== 8 && st.on[i] && (g === 0 || (g === 1) === i < 8)) out.push(i);
    return out;
  }
  targets(st: BallState): number[] {
    const m = this.mine(st, this.turn);
    return m.length ? m : st.on[8] ? [8] : [];
  }
  needCall(st: BallState) { const t = this.targets(st); return t.length === 1 && t[0] === 8; }
  apply(tl: Timeline, st0: BallState, call: number): Outcome {
    const st = cloneState(tl.final), ev = tl.events, me = this.turn, op = 1 - me;
    const pk = pots(ev), ids = pk.map(e => e.a), off = outs(ev);
    const legal = this.targets(st0), fh = firstHit(ev, 0), brk = this.isBreak;
    this.stats[me].shots++;
    let foul: string | null = null;
    if (ids.includes(0)) foul = 'Beyaz cebe girdi';
    else if (off.length) foul = 'Top masadan çıktı';
    else if (fh < 0) foul = 'Hiçbir topa değmedi';
    else if (!brk && !legal.includes(fh)) foul = fh === 8 ? 'Önce siyaha vuruldu' : 'Önce yanlış gruba vuruldu';
    else if (brk && !ids.length && this.breakRails(ev) < 4) foul = 'Açılış yetersiz, en az 4 top banda değmeli';
    else if (!brk && !this.railAfter(ev, 0)) foul = 'Temastan sonra banda değen top yok';
    const col = ids.filter(i => i > 0 && i !== 8);
    let rackOver: number | null = null, note = '', keep = false;
    const eight = ids.includes(8) || off.includes(8);
    if (eight) {
      if (brk) { this.spot(st, 8, this.spec.L / 4, 0); note = 'Siyah yerine kondu'; keep = !foul; }
      else {
        const on8 = legal.length === 1 && legal[0] === 8;
        const pocket = pk.find(e => e.a === 8)?.b ?? -1;
        if (on8 && !foul && (call < 0 || call === pocket)) { rackOver = me; note = 'Siyah cepte, raund bitti'; }
        else { rackOver = op; note = on8 && !foul ? 'Siyah yanlış cebe girdi' : 'Siyah erken düştü'; }
      }
    }
    if (rackOver === null) {
      if (!foul && !brk && this.group[me] === 0 && col.length) {
        const g = col[0] < 8 ? 1 : 2;
        this.group[me] = g as 1 | 2; this.group[op] = (3 - g) as 1 | 2;
        note = g === 1 ? 'Düz toplar senin' : 'Çizgili toplar senin';
        note = g === 1 ? 'Grup: düz toplar' : 'Grup: çizgili toplar';
      }
      const g = this.group[me];
      const own = col.filter(i => g === 0 || (g === 1) === i < 8);
      if (!foul && own.length) keep = true;
      this.stats[me].pots += foul ? 0 : own.length;
      if (!note) note = keep ? (own.length > 1 ? `${own.length} top birden` : 'Top cepte') : col.length ? 'Rakip topu düştü' : 'Kaçtı';
    }
    this.isBreak = false; this.hand = null;
    if (foul && rackOver === null) {
      this.stats[me].fouls++;
      this.hand = brk ? this.kitchen() : this.any();
      if (!st.on[0]) this.put(st, 0, ...this.handSpot(st, op));
    }
    return this.finish(st, me, keep && !foul, foul, note, rackOver, ids);
  }
  private handSpot(st: BallState, p: number): [number, number] { const t = this.turn; this.turn = p; const r = this.defaultCue(st); this.turn = t; return r; }
  protected finish(st: BallState, me: number, keep: boolean, foul: string | null, note: string, rackOver: number | null, potted: number[]): Outcome {
    let gameOver: number | null = null;
    if (rackOver !== null) {
      const s = this.stats[rackOver]; s.racks++; s.points = s.racks;
      if (s.racks >= this.opt.target) gameOver = rackOver;
      this.starter = 1 - this.starter; this.turn = this.starter;
    } else {
      if (keep) this.credit(me, 0); else this.endTurn();
    }
    this.over = gameOver;
    return { state: st, points: 0, foulPoints: 0, foul, note: foul ?? note, keep, rackOver, gameOver, potted, reracked: false };
  }
  status(st: BallState): string {
    if (this.isBreak) return 'Açılış vuruşu';
    const g = this.group[this.turn];
    if (this.needCall(st)) return 'Siyah topu seçtiğin cebe gönder';
    return g === 0 ? 'Masa açık, siyah hariç her top serbest' : g === 1 ? 'Hedef: düz toplar' : 'Hedef: çizgili toplar';
  }
}

export class NineBall extends Pool {
  streak: [number, number] = [0, 0];
  constructor(opt: Options) { super('dokuz', 'pool', poolBalls(9), opt); }
  clone() { const r = this.copyTo(new NineBall(this.opt)); r.streak = [...this.streak]; return r; }
  rack(r: Rng): BallState {
    const st = newState(10), a = [2, 3, 4, 5, 6, 7, 8];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    this.layout(st, [[1], [a[0], a[1]], [a[2], 9, a[3]], [a[4], a[5]], [a[6]]], r);
    this.isBreak = true; this.hand = this.kitchen(); this.streak = [0, 0];
    this.put(st, 0, ...this.defaultCue(st));
    return st;
  }
  targets(st: BallState): number[] { for (let i = 1; i <= 9; i++) if (st.on[i]) return [i]; return []; }
  apply(tl: Timeline, st0: BallState, _call = -1): Outcome {
    const st = cloneState(tl.final), ev = tl.events, me = this.turn, op = 1 - me, brk = this.isBreak;
    const ids = pots(ev).map(e => e.a), off = outs(ev), fh = firstHit(ev, 0), low = this.targets(st0)[0];
    this.stats[me].shots++;
    let foul: string | null = null;
    if (ids.includes(0)) foul = 'Beyaz cebe girdi';
    else if (off.length) foul = 'Top masadan çıktı';
    else if (fh < 0) foul = 'Hiçbir topa değmedi';
    else if (fh !== low) foul = `Önce ${low} numaraya vurulmalıydı`;
    else if (brk && !ids.length && this.breakRails(ev) < 4) foul = 'Açılış yetersiz, en az 4 top banda değmeli';
    else if (!brk && !this.railAfter(ev, 0)) foul = 'Temastan sonra banda değen top yok';
    let rackOver: number | null = null, keep = false, note = '';
    const nine = ids.includes(9);
    if (nine && !foul) { rackOver = me; note = brk ? 'Açılışta 9, raund bitti' : '9 cepte, raund bitti'; }
    else if (nine || off.includes(9)) this.spot(st, 9, this.spec.L / 4, 0);
    const good = ids.filter(i => i > 0);
    if (rackOver === null) { keep = !foul && good.length > 0; note = keep ? 'Top cepte' : 'Kaçtı'; }
    if (!foul) this.stats[me].pots += good.length;
    this.isBreak = false; this.hand = null;
    if (foul) {
      this.stats[me].fouls++; this.streak[me]++;
      if (this.streak[me] >= 3) { rackOver = op; note = foul = 'Üst üste üç faul, raund rakibin'; }
      else { this.hand = this.any(); if (!st.on[0]) this.put(st, 0, ...this.defaultCue(st)); }
    } else this.streak[me] = 0;
    let gameOver: number | null = null;
    if (rackOver !== null) {
      const s = this.stats[rackOver]; s.racks++; s.points = s.racks;
      if (s.racks >= this.opt.target) gameOver = rackOver;
      this.starter = 1 - this.starter; this.turn = this.starter;
    } else if (keep) this.credit(me, 0); else this.endTurn();
    this.over = gameOver;
    return { state: st, points: 0, foulPoints: 0, foul, note: foul ?? note, keep, rackOver, gameOver, potted: ids, reracked: false };
  }
  status(st: BallState): string { return this.isBreak ? 'Açılış vuruşu, önce 1 numara' : `Hedef: ${this.targets(st)[0]} numara`; }
}

// ==================================================================== SNOOKER
export class Snooker extends Rules {
  phase: 'red' | 'color' | 'final' = 'red';
  nominated = -1;           // renk sırasında seçilen top
  freeBall = false;
  frame: [number, number] = [0, 0];
  canPutBack = false;       // faulden sonra "tekrar oynat" hakkı
  blackOnly = false;
  reds: number;
  constructor(opt: Options) {
    const b: BallDef[] = [{ id: 0, label: 'Beyaz', color: '#f4eedd', num: 0, stripe: false, value: 0, style: 'cue' }];
    for (let i = 1; i <= opt.reds; i++) b.push({ id: i, label: 'Kırmızı', color: '#b5121b', num: 0, stripe: false, value: 1, style: 'snooker' });
    SNOOKER.forEach(([l, c, v], k) => b.push({ id: opt.reds + 1 + k, label: l, color: c, num: 0, stripe: false, value: v, style: 'snooker' }));
    super('snooker', 'snooker', b, opt);
    this.reds = opt.reds;
  }
  clone() {
    const r = this.copyTo(new Snooker(this.opt));
    r.phase = this.phase; r.nominated = this.nominated; r.freeBall = this.freeBall; r.frame = [...this.frame];
    r.canPutBack = this.canPutBack; r.blackOnly = this.blackOnly;
    return r;
  }
  get baulk() { return -this.spec.L / 2 + 0.737; }
  spotOf(id: number): [number, number] {
    const L = this.spec.L, k = id - this.reds;
    switch (k) {
      case 1: return [this.baulk, 0.292];
      case 2: return [this.baulk, -0.292];
      case 3: return [this.baulk, 0];
      case 4: return [0, 0];
      case 5: return [L / 4, 0];
      default: return [L / 2 - 0.324, 0];
    }
  }
  isRed(i: number) { return i >= 1 && i <= this.reds; }
  rack(r: Rng): BallState {
    const st = newState(this.n), { L, R } = this.spec, d = 2 * R + 0.00006;
    for (let k = 1; k <= 6; k++) this.put(st, this.reds + k, ...this.spotOf(this.reds + k));
    let id = 1;
    for (let row = 0; id <= this.reds; row++) for (let j = 0; j <= row && id <= this.reds; j++, id++) {
      this.put(st, id, L / 4 + 2 * R + 0.0015 + row * d * Math.cos(Math.PI / 6) + r() * 0.0001, (j - row / 2) * d + (r() - 0.5) * 0.00006);
    }
    this.phase = 'red'; this.nominated = -1; this.freeBall = false; this.canPutBack = false; this.blackOnly = false;
    this.isBreak = true; this.hand = this.inD(); this.frame = [0, 0];
    this.put(st, 0, this.baulk - 0.01, 0.16);
    return st;
  }
  private inD(): Hand { return { zone: 'D', text: 'Beyazı D bölgesine yerleştir' }; }
  private lowest(st: BallState): number { for (let k = 1; k <= 6; k++) if (st.on[this.reds + k]) return this.reds + k; return -1; }
  /** Kural gereği sıradaki top(lar), serbest top hesaba katılmadan */
  baseOn(st: BallState): number[] {
    if (this.phase === 'red') { const o: number[] = []; for (let i = 1; i <= this.reds; i++) if (st.on[i]) o.push(i); return o; }
    if (this.phase === 'color') { const o: number[] = []; for (let k = 1; k <= 6; k++) if (st.on[this.reds + k]) o.push(this.reds + k); return o; }
    const l = this.lowest(st); return l < 0 ? [] : [l];
  }
  targets(st: BallState): number[] {
    if (this.freeBall) { const o: number[] = []; for (let i = 1; i < this.n; i++) if (st.on[i]) o.push(i); return o; }
    return this.baseOn(st);
  }
  remaining(st: BallState): number {
    let r = 0; for (let i = 1; i <= this.reds; i++) if (st.on[i]) r++;
    let s = 0; for (let k = 1; k <= 6; k++) if (st.on[this.reds + k]) s += k + 1;
    return s + r * 8 + (this.phase === 'color' ? 7 : 0);
  }
  /** Beyazdan b topunun iki kenarı da görülüyor mu */
  private sees(st: BallState, b: number, on: number[]): boolean {
    const R = this.spec.R, cx = st.pos[0], cz = st.pos[2];
    const dx = st.pos[b * 3] - cx, dz = st.pos[b * 3 + 2] - cz, d = Math.hypot(dx, dz);
    const ang = Math.atan2(dz, dx), off = Math.asin(Math.min(1, (2 * R * 0.995) / d)), len = Math.sqrt(Math.max(0, d * d - 4 * R * R));
    for (const s of [1, -1]) {
      const ux = Math.cos(ang + s * off), uz = Math.sin(ang + s * off);
      for (let i = 1; i < this.n; i++) {
        if (!st.on[i] || i === b || on.includes(i)) continue;
        const px = st.pos[i * 3] - cx, pz = st.pos[i * 3 + 2] - cz;
        const t = Math.max(0, Math.min(len, px * ux + pz * uz));
        if (Math.hypot(px - t * ux, pz - t * uz) < 2 * R - 1e-4) return false;
      }
    }
    return true;
  }
  snookered(st: BallState): boolean {
    const on = this.baseOn(st);
    return on.length > 0 && !on.some(b => this.sees(st, b, on));
  }
  apply(tl: Timeline, st0: BallState, _call = -1): Outcome {
    const st = cloneState(tl.final), ev = tl.events, me = this.turn, op = 1 - me;
    const ids = pots(ev).map(e => e.a), off = outs(ev), fh = firstHit(ev, 0);
    const val = (i: number) => this.balls[i].value;
    const base = this.baseOn(st0), free = this.freeBall;
    this.stats[me].shots++;
    // sıradaki topun değeri
    let nom = this.nominated;
    if (this.phase === 'color' && !base.includes(nom)) nom = fh > 0 && base.includes(fh) ? fh : this.reds + 6;
    const onIds = this.phase === 'color' ? [nom] : base;
    const onVal = this.phase === 'red' ? 1 : this.phase === 'color' ? val(nom) : val(base[0]);
    const fbId = free && fh > 0 && !base.includes(fh) ? fh : -1;
    let foul: string | null = null, fv = Math.max(4, onVal);
    const bad = (t: string, v = 0) => { foul ??= t; fv = Math.max(fv, v); };
    if (fh < 0) bad('Hiçbir topa değmedi');
    else if (!onIds.includes(fh) && fh !== fbId) bad(`Önce ${this.balls[fh].label.toLocaleLowerCase('tr')} topa vuruldu`, val(fh));
    if (ids.includes(0)) bad('Beyaz cebe girdi');
    for (const i of off) bad('Top masadan çıktı', val(i));
    for (const i of ids) if (i > 0 && !onIds.includes(i) && i !== fbId) bad(`${this.balls[i].label} top cebe girdi`, val(i));
    let points = 0, note = '', keep = false;
    const potOn = ids.filter(i => i > 0 && (onIds.includes(i) || i === fbId));
    if (!foul && potOn.length) {
      points = this.phase === 'red' ? potOn.length : onVal;
      keep = true;
      note = this.phase === 'red' ? (points > 1 ? `${points} kırmızı` : 'Kırmızı cepte') : `${this.balls[potOn[0]].label} cepte, ${points} puan`;
    } else if (!foul) note = 'Kaçtı';

    // evre ve yerine koyma
    const prev = this.phase;
    const reds = () => { let k = 0; for (let i = 1; i <= this.reds; i++) if (st.on[i]) k++; return k; };
    const back: number[] = [];
    for (const i of [...ids, ...off]) if (i > this.reds) {
      const finalPot = !foul && prev === 'final' && i === base[0] && i !== fbId;
      if (!finalPot) back.push(i);
    }
    back.sort((a, b) => b - a);
    for (const i of back) st.on[i] = 0;
    for (const i of back) this.respot(st, i);
    if (keep) {
      if (prev === 'red') this.phase = 'color';
      else if (prev === 'color') this.phase = reds() ? 'red' : 'final';
    } else this.phase = reds() ? 'red' : 'final';
    this.nominated = -1; this.freeBall = false; this.canPutBack = false; this.isBreak = false; this.hand = null;

    let rackOver: number | null = null;
    if (points) { this.frame[me] += points; this.credit(me, points); this.stats[me].pots += potOn.length; }
    if (foul) { this.frame[op] += fv; this.stats[me].fouls++; }
    const blackId = this.reds + 6;
    const onlyBlack0 = prev === 'final' && base[0] === blackId;
    if (onlyBlack0 && (foul || potOn.length)) {
      if (this.frame[0] !== this.frame[1]) rackOver = this.frame[0] > this.frame[1] ? 0 : 1;
      else { this.respotBlack(st, blackId); note = 'Beraberlik, siyah yeniden'; keep = false; }
    } else if (this.lowest(st) < 0) {
      rackOver = this.frame[0] >= this.frame[1] ? 0 : 1;
    }
    let gameOver: number | null = null;
    if (rackOver !== null) {
      const s = this.stats[rackOver]; s.racks++;
      note = 'Frame bitti';
      if (s.racks >= this.opt.target) gameOver = rackOver;
      this.stats[0].run = this.stats[1].run = 0;
      this.starter = 1 - this.starter; this.turn = this.starter;
    } else if (!keep) {
      this.endTurn();
      if (!st.on[0]) { this.hand = this.inD(); this.put(st, 0, ...this.defaultCue(st)); }
      if (foul) {
        this.canPutBack = true;
        if (!this.hand && this.snookered(st)) { this.freeBall = true; note = 'Serbest top'; }
      }
    }
    this.over = gameOver;
    const f = foul as string | null;
    return { state: st, points, foulPoints: f ? fv : 0, foul: f, note: f ? `${f}, rakibe ${fv} puan${this.freeBall ? ' ve serbest top' : ''}` : note, keep, rackOver, gameOver, potted: ids, reracked: false };
  }
  private respotBlack(st: BallState, id: number) {
    this.respot(st, id); this.hand = this.inD(); this.phase = 'final';
    st.on[0] = 0; this.put(st, 0, ...this.defaultCue(st));
  }
  private respot(st: BallState, i: number) {
    const [x, z] = this.spotOf(i);
    if (this.free(st, x, z, i, 0.0001)) { this.put(st, i, x, z); return; }
    for (let k = 6; k >= 1; k--) {
      const [a, b] = this.spotOf(this.reds + k);
      if (this.free(st, a, b, i, 0.0001)) { this.put(st, i, a, b); return; }
    }
    this.spot(st, i, x, z, 1);
  }
  /** Rakibe aynı pozisyondan tekrar oynat */
  putBack() { this.turn = 1 - this.turn; this.canPutBack = false; this.freeBall = false; }
  concede(p: number): number | null {
    const w = 1 - p, s = this.stats[w]; s.racks++;
    this.starter = 1 - this.starter; this.turn = this.starter;
    if (s.racks >= this.opt.target) this.over = w;
    return this.over;
  }
  status(st: BallState): string {
    if (this.freeBall) return 'Serbest top: istediğin topu seçip vurabilirsin';
    if (this.phase === 'red') return 'Hedef: kırmızı';
    if (this.phase === 'color') return this.nominated > 0 ? `Hedef: ${this.balls[this.nominated].label.toLocaleLowerCase('tr')}` : 'Hedef: bir renk seç';
    const l = this.lowest(st);
    return l > 0 ? `Hedef: ${this.balls[l].label.toLocaleLowerCase('tr')}` : '';
  }
}

export function makeRules(mode: ModeId, opt: Options): Rules {
  switch (mode) {
    case 'sekiz': return new EightBall(opt);
    case 'dokuz': return new NineBall(opt);
    case 'snooker': return new Snooker(opt);
    default: return new Carom(mode, opt);
  }
}
