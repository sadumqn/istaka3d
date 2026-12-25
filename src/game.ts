import * as THREE from 'three';
import { Gfx, type ClothName, type Quality } from './render/gfx';
import { Rig, type Orbit } from './camera';
import { Sound } from './audio';
import { Sim, cloneState, type BallState, type Shot, type Timeline } from './physics/sim';
import { minElevation } from './physics/cue';
import { compensate } from './physics/aim';
import { makeRules, rng, Carom, EightBall, NineBall, Snooker, type ModeId, type Rules, type Outcome } from './rules/rules';
import { dumpRules, loadRules, think, LEVELS, type Decision } from './ai/ai';
import type { Msg } from './net';
import AIWorker from './ai/worker?worker&inline';

export type Opp = 'ai' | 'human' | 'solo' | 'online';
/** guide ve real yalnız online maçta kullanılır: odayı kuran seçer, iki oyuncuda da aynı olur */
export interface Cfg { mode: ModeId; opp: Opp; level: number; target: number; reds: number; cloth: ClothName; guide?: Guide; real?: boolean }
export type Guide = 'kapali' | 'kisa' | 'uzun' | 'tam';
export interface Settings { quality: Quality; guide: Guide; trails: boolean; spots: boolean; volume: number; shotCam: 'genel' | 'takip' | 'sabit' | 'ust'; auto: boolean; sens: number; stroke: number; comp: boolean; picked?: boolean }
type Phase = 'menu' | 'aim' | 'think' | 'aiaim' | 'remote' | 'stroke' | 'run' | 'after' | 'over' | 'replay';

export interface Hooks {
  score(): void; toast(t: string, sub?: string, foul?: boolean, ms?: number): void; phase(): void; spin(): void; power(): void; elev(): void; near(): void; bands(n: number, ok: boolean): void; over(w: number): void; saved(): void;
}
const V3 = THREE.Vector3;
const TRAIL: Record<string, number[]> = {};
const store = { get<T>(k: string): T | null { try { const s = localStorage.getItem(k); return s ? JSON.parse(s) as T : null; } catch { return null; } }, set(k: string, v: unknown) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* depolama kapalı */ } } };
/** Oyuncunun maça girerken yazdığı ad */
const nick = (k = 'ist.nick') => String(store.get(k) ?? '').trim().slice(0, 16);
export { nick, store };

export class Game {
  gfx: Gfx; rig: Rig; snd = new Sound(); hooks!: Hooks;
  cfg: Cfg = { mode: 'uc-bant', opp: 'ai', level: 1, target: 15, reds: 15, cloth: 'mavi' };
  set: Settings = { quality: 'yuksek', guide: 'uzun', trails: true, spots: true, volume: 0.8, shotCam: 'genel', auto: true, sens: 1, stroke: 1, comp: true };
  rules!: Rules; st!: BallState; phase: Phase = 'menu'; names: [string, string] = ['Sen', 'Bilgisayar'];
  /** phi: nişan yönü. cor: falso sapmasını karşılamak için ıstakanın buna eklenen dönüşü */
  phi = 0; cor = 0; a = 0; b = 0.15; theta = 0; extra = 0; power = 0.45; charge = -1; call = -1; callLock = false; nomLock = false;
  tl: Timeline | null = null; private t = 0; private evI = 0; private frame!: Float32Array; private shot: Shot | null = null; private stroke = { t: 0, T: 0, D: 0, pre: 0 }; private outcome: Outcome | null = null; private afterT = 0;
  private worker: Worker | null = null; private reqId = 0; private ai: { from: number; to: number; t: number; d: Decision; pw: number } | null = null; private thinkT = 0;
  private dirty = true; private pv: { tl: Timeline; hit: number; hitT: number } | null = null; private rnd = rng((Date.now() & 0xfffffff) >>> 0);
  fast = false; private undo: { st: BallState; r: Record<string, unknown>; }[] = []; private last: { tl: Timeline; shot: Shot; st: BallState; aim: number } | null = null; private replayT = 0; private back: Phase = 'aim'; private bandN = 0; private bandHit = new Set<number>();
  placing = -1; badPlace = false; private camSaved: Rig['mode'] = 'istaka'; private followT = 0; private startP = new V3(); private menuA = 2.95; private ftAvg = 16; private ftN = 0; private charDir = 1;
  /** Elle vuruş (Ctrl + fare): gap ıstaka ucunun topa uzaklığı, show ekranda yumuşatılmış hali, v anlık ileri hız */
  man: { gap: number; show: number; hist: [number, number][]; v: number } | null = null; manual = 0; lastSpeed = 0;
  /** Elle bakış: sağ tuşla döndürülen kamera. Rakibin sırasında son bırakılan açı hatırlanır. */
  view: Orbit | null = null; private oppView: Orbit | null = null; looking = false; looked = 0;
  /** İlk değilecek top: s, topun merkezi bilye yolunun ne kadar sağında (-1..1, 1 = teğet); banks, oraya kadarki bant */
  near: { i: number; s: number; banks: number } | null = null;
  /** Online maç: me benim sıram (0 ya da 1), seq biten vuruş sayacı, inbox sırayla işlenen karşı taraf mesajları */
  me: 0 | 1 = 0; linkUp = true; private seq = 0; private inbox: Msg[] = []; private wire: ((m: Msg) => void) | null = null; private mine = true; private rAim: { phi: number; cor: number; a: number; b: number; th: number; gap: number; pw: number; pos: number[] | null; hide: boolean } | null = null; private rGap = 0.05; private gap = 0.014; private sentAt = 0; private sent = '';
  dragBall = -1; private lift = 0; private slow = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.set = { ...this.set, ...(store.get<Partial<Settings>>('ist.set') ?? {}) };
    if (!store.get('ist.set') && matchMedia('(pointer:coarse)').matches) this.set.quality = 'orta';
    this.cfg = { ...this.cfg, ...(store.get<Partial<Cfg>>('ist.cfg') ?? {}) };
    this.gfx = new Gfx(canvas, this.set.quality); this.rig = new Rig(this.gfx.cam); this.snd.volume = this.set.volume;
    try { this.worker = new AIWorker(); this.worker.onerror = () => { this.worker = null; if (this.phase === 'think') this.localThink(); }; this.worker.onmessage = e => { if (e.data.id !== this.reqId || this.phase !== 'think') return; if (e.data.d) this.aiReady(e.data.d); else this.localThink(); }; } catch { this.worker = null; }
  }

  // ----------------------------------------------------------------- maç
  /** Menüde seçilen türün masasını sahneye koyar */
  preview() {
    this.rules = makeRules(this.cfg.mode, { target: this.cfg.target, reds: this.cfg.reds });
    const st = this.rules.rack(rng(4)), R = this.rules;
    if (R instanceof Carom) { const p = R.mode === 'dort-top' ? [[-0.62, 0.22], [-0.30, -0.26], [0.10, 0.10], [0.45, -0.2]] : [[-0.62, 0.20], [-0.25, -0.24], [0.14, 0.12]]; p.forEach(([x, z], i) => R.put(st, i, x, z)); }
    this.st = st; this.mountTable();
    const r = rng(12); for (let i = 0; i < R.n; i++) { const q = new THREE.Quaternion(r() - .5, r() - .5, r() - .5, r() - .5).normalize(); st.q.set([q.x, q.y, q.z, q.w], i * 4); }
    this.pose(); this.gfx.poseCue(false); this.gfx.guides.clear(); this.gfx.guides.commit(); this.gfx.trails.clear(); this.gfx.trails.commit();
  }
  private mounted = '';
  private mountTable() {
    const k = this.rules.spec.kind + this.set.quality;
    if (this.mounted !== k) { this.gfx.setTable(this.rules.spec, this.cfg.cloth); this.mounted = k; this.cloth = this.cfg.cloth; }
    else if (this.cloth !== this.cfg.cloth) { this.gfx.setCloth(this.cfg.cloth); this.cloth = this.cfg.cloth; }
    this.snd.table(this.rules.spec.R, this.rules.spec.m, this.rules.spec.kind === 'snooker'); this.gfx.setBalls(this.rules.balls); this.gfx.spots = this.set.spots; this.frame = new Float32Array(this.rules.n * 7);
  }
  private cloth: ClothName = 'mavi';
  setCloth(c: ClothName) { this.cfg.cloth = c; if (this.mounted) { this.gfx.setCloth(c); this.cloth = c; } }

  start(c: Cfg) {
    this.cfg = { ...c }; store.set('ist.cfg', c);
    this.rules = makeRules(c.mode, { target: c.opp === 'solo' ? 1e6 : c.target, reds: c.reds });
    const me = nick(); this.names = c.opp === 'ai' ? [me || 'Sen', LEVELS[c.level].name] : c.opp === 'human' ? [me || '1. oyuncu', nick('ist.nick2') || '2. oyuncu'] : [me || 'Antrenman', ''];
    this.st = this.rules.rack(this.rnd); this.undo = []; this.last = null; this.mountTable(); this.enter();
  }
  resume(): boolean {
    const s = store.get<{ cfg: Cfg; r: Record<string, unknown>; pos: number[]; q: number[]; on: number[]; names: [string, string] }>('ist.match'); if (!s) return false;
    try {
      this.cfg = s.cfg; this.rules = loadRules(s.cfg.mode, { target: s.cfg.opp === 'solo' ? 1e6 : s.cfg.target, reds: s.cfg.reds }, s.r); this.names = s.names;
      this.st = { pos: Float64Array.from(s.pos), q: Float64Array.from(s.q), on: Uint8Array.from(s.on) }; this.undo = []; this.last = null; this.mountTable(); this.enter(); return true;
    } catch { store.set('ist.match', null); return false; }
  }
  private enter() { this.resetView(); this.rig.mode = 'istaka'; this.rig.yawOff = 0; this.outcome = null; this.gfx.post.dof = false; this.board(); this.hooks.score(); this.beginTurn(true); }
  save() { if (this.cfg.opp === 'online') return; if (this.rules.over !== null || this.phase === 'menu') { store.set('ist.match', null); return; } store.set('ist.match', { cfg: this.cfg, r: dumpRules(this.rules), pos: [...this.st.pos], q: [...this.st.q].map(v => +v.toFixed(5)), on: [...this.st.on], names: this.names }); }
  toMenu() { this.wire = null; this.inbox = []; this.reqId++; this.phase = 'menu'; this.snd.rolling(0); this.gfx.trails.clear(); this.gfx.trails.commit(); this.preview(); this.hooks.phase(); }
  isAI() { return this.cfg.opp === 'ai' && this.rules.turn === 1; }
  /** Geçerli çizgi boyu ve gerçekçi oyun (falso sapması düzeltilmez): online maçta oda ayarı, öbür türlerde oyuncunun kendi ayarı */
  get guide(): Guide { return this.cfg.opp === 'online' ? this.cfg.guide ?? 'kapali' : this.set.guide; }
  get real(): boolean { return this.cfg.opp === 'online' ? !!this.cfg.real : !this.set.comp; }
  isRemote() { return this.cfg.opp === 'online' && this.rules.turn !== this.me; }
  get canShoot() { return this.phase === 'aim' && (this.cfg.opp !== 'online' || this.linkUp) && this.placing < 0 && !this.badPlace; }

  private beginTurn(first = false) {
    this.man = null; this.cor = 0; this.a = 0; this.b = this.rules instanceof Carom ? 0.2 : 0.1; this.extra = 0; this.charge = -1; this.call = -1; this.callLock = false; this.nomLock = false; this.dirty = true; this.fast = false; this.placing = -1; this.badPlace = false;
    const c = this.rules.cueBall(), R = this.rules; this.pose(); this.gfx.poseCue(false);
    const was = this.wasRemote; this.wasRemote = this.isRemote();
    this.view = this.isAI() || this.isRemote() ? this.oppView : this.looking ? this.view : null;
    if (this.isAI()) {
      this.phase = 'think'; this.thinkT = 0; this.hooks.phase();
      const id = ++this.reqId, seed = Math.floor(this.rnd() * 1e9);
      if (this.worker) this.worker.postMessage({ id, mode: this.cfg.mode, opt: { target: this.cfg.target, reds: this.cfg.reds }, rules: dumpRules(R), st: this.st, level: this.cfg.level, seed }); else setTimeout(() => this.phase === 'think' && this.reqId === id && this.localThink(), 60);
      return;
    }
    if (this.isRemote()) { this.phase = 'remote'; this.rAim = null; this.rGap = 0.05; this.hooks.phase(); return; }
    // makul ilk nişan
    const tg = R.targets(this.st), cx = this.st.pos[c * 3], cz = this.st.pos[c * 3 + 2]; let best = 1e9;
    if (R.isBreak && !(R instanceof Carom)) this.phi = Math.atan2(-cz, this.rules.spec.L / 4 - cx);
    else for (const i of tg) { const dx = this.st.pos[i * 3] - cx, dz = this.st.pos[i * 3 + 2] - cz, d = Math.hypot(dx, dz) - (R instanceof Carom && i === R.n - 1 ? 9 : 0); if (d < best) { best = d; this.phi = Math.atan2(dz, dx); } }
    if (R.isBreak && this.rules.spec.kind === 'pool') this.power = 0.92; else if (first || this.power > 0.8) this.power = 0.45;
    if (this.tl && this.gfx.trails.mesh.visible) this.drawTrails(1e9, 0.4);
    this.phase = 'aim'; this.rig.yawOff = 0; this.hooks.phase(); this.hooks.spin(); this.hooks.power(); this.hooks.elev();
    if (R.hand) this.hooks.toast(R.isBreak ? 'Açılış' : 'Top elde', R.hand.text, false, 2300); else if (was) this.hooks.toast('', 'Sıra sende', false, 1500);
  }
  private wasRemote = false;
  private localThink() { this.aiReady(think(this.rules.clone(), this.st, this.cfg.level, Math.floor(this.rnd() * 1e9))); }
  private aiReady(d: Decision) {
    if (d.place) { this.st = cloneState(this.st); this.rules.put(this.st, 0, ...d.place); this.pose(); }
    if (this.rules instanceof Snooker && this.rules.phase === 'color') this.rules.nominated = d.nominate;
    this.call = d.call; let from = this.phi; while (from - d.shot.phi > Math.PI) from -= Math.PI * 2; while (from - d.shot.phi < -Math.PI) from += Math.PI * 2;
    this.phase = 'aiaim'; this.ai = { from, to: d.shot.phi, t: -Math.max(0, 0.7 - this.thinkT), d, pw: d.shot.speed / this.rules.spec.phys.maxCue }; this.a = 0; this.b = 0.1; this.hooks.phase(); this.hooks.score();
  }

  // ------------------------------------------------------------- online
  private post(m: Msg) { this.wire?.(m); }
  private pack() { const s = this.st; return { p: [...s.pos], q: [...s.q].map(v => +v.toFixed(6)), on: [...s.on] }; }
  private unpack(x: unknown): BallState | null {
    const o = x as { p: number[]; q: number[]; on: number[] } | null, n = this.rules.n, ok = (a: unknown, l: number, m: number) => Array.isArray(a) && a.length === l && a.every(v => typeof v === 'number' && Math.abs(v) <= m);
    return o && ok(o.p, n * 3, 20) && ok(o.q, n * 4, 1.01) && ok(o.on, n, 1) ? { pos: Float64Array.from(o.p), q: Float64Array.from(o.q), on: Uint8Array.from(o.on) } : null;
  }
  /** Karşıdan gelen kural durumundan yalnız bizde de olan, aynı türdeki alanları alır */
  private takeRules(x: unknown): Rules | null {
    if (!x || typeof x !== 'object') return null; const opt = { target: this.cfg.target, reds: this.cfg.reds }, base = dumpRules(makeRules(this.cfg.mode, opt)), d = x as Record<string, unknown>, o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(base)) if (k in d && k !== 'opt' && k !== 'mode' && (v === null || d[k] === null || typeof v === typeof d[k] && Array.isArray(v) === Array.isArray(d[k]))) o[k] = d[k];
    if (o.turn !== 0 && o.turn !== 1) return null; return loadRules(this.cfg.mode, opt, o);
  }
  private turnMsg(why = ''): Msg { return { t: 'turn', seq: this.seq, st: this.pack(), r: dumpRules(this.rules), why }; }
  private push(why = '') { this.seq++; this.post((this.lastTurn = this.turnMsg(why))); }
  private lastTurn: Msg | null = null;
  private adopt(m: Msg): boolean { if (!((m.seq as number) > this.seq)) return false; const st = this.unpack(m.st), r = this.takeRules(m.r); if (!st || !r) return false; this.st = st; this.rules = r; this.seq = m.seq as number; this.lastTurn = null; return true; }
  /** Yeni online maç. first verilirse masa ve kurallar odayı kurandan gelir, yoksa burada dizilir. Dönen mesaj karşıya gönderilir. */
  startOnline(c: Cfg, me: 0 | 1, names: [string, string], wire: (m: Msg) => void, first?: Msg): Msg | null {
    this.cfg = { ...c, opp: 'online' }; this.me = me; this.names = names; this.wire = wire; this.inbox = []; this.seq = 0; this.linkUp = true; this.wasRemote = false; this.outcome = null;
    this.rules = makeRules(c.mode, { target: c.target, reds: c.reds }); if (first) { this.seq = -1; if (!this.adopt(first)) return null; } else this.st = this.rules.rack(this.rnd);
    this.undo = []; this.last = null; this.gfx.trails.clear(); this.gfx.trails.commit(); this.mountTable(); this.enter(); return (this.lastTurn = this.turnMsg());
  }
  /** Bağlantı geri gelince elimizdeki son durum yeniden gönderilir, eski olan taraf onu alır */
  resync() { this.linkUp = true; this.sent = ''; if (this.lastTurn) this.post(this.lastTurn); }
  receive(m: Msg) { if (m.t === 'aim' && this.inbox.at(-1)?.t === 'aim') this.inbox.pop(); this.inbox.push(m); if (this.inbox.length > 300) this.inbox.shift(); }
  private pump() {
    while (this.inbox.length && (this.phase === 'remote' || this.phase === 'aim')) {
      const m = this.inbox.shift()!;
      if (m.t === 'turn') {
        if (!this.adopt(m)) continue; this.hooks.score(); this.board(); if (this.rules.over !== null) { this.pose(); this.phase = 'over'; this.hooks.phase(); this.hooks.over(this.rules.over); return; }
        this.gfx.trails.clear(); this.gfx.trails.commit(); this.beginTurn(); if (m.why) this.hooks.toast('', m.why === 'back' ? 'Rakip sana tekrar oynatıyor' : 'Rakip frame\'i bıraktı', false, 2200); continue;
      }
      if (this.phase !== 'remote' || m.seq !== this.seq) continue; const N = (v: unknown, a: number, b: number) => (typeof v === 'number' ? Math.max(a, Math.min(b, v)) : a <= 0 ? 0 : a);
      if (m.t === 'aim') { const p = m.pos as number[] | null; this.rAim = { phi: N(m.phi, -1e4, 1e4), cor: N(m.cor, -0.3, 0.3), a: N(m.a, -1, 1), b: N(m.b, -1, 1), th: N(m.th, 0, 1.5), gap: N(m.gap, 0, 0.4), pw: N(m.pw, 0, 1), pos: Array.isArray(p) && p.length === 2 ? [N(p[0], -3, 3), N(p[1], -3, 3)] : null, hide: !!m.hide }; }
      else if (m.t === 'shot') {
        const s = m.s as Record<string, unknown> | null, st = this.unpack(m.st), r = this.takeRules(m.r); if (!s || !st || !r || r.turn === this.me) continue; this.st = st; this.rules = r; this.call = N(m.call, -1, 9); this.phi = N(m.aim, -1e4, 1e4); this.pose();
        this.fire({ cue: r.cueBall(), phi: N(s.phi, -1e4, 1e4), theta: N(s.theta, 0, 1.5), a: N(s.a, -0.95, 0.95), b: N(s.b, -0.95, 0.95), speed: N(s.speed, 0.05, r.spec.phys.maxCue) }, N(m.p, 0, 1), !!m.direct, false); return;
      }
    }
  }
  /** Nişanımı karşıya saniyede en çok 14 kez, yalnız değişince yollar */
  private sendAim() {
    const n = performance.now(); if (n - this.sentAt < 70) return; const c = this.rules.cueBall() * 3, f = (v: number, k = 4) => +v.toFixed(k), m: Msg = { t: 'aim', seq: this.seq, phi: f(this.phi, 5), cor: f(this.cor, 5), a: f(this.a, 3), b: f(this.b, 3), th: f(this.theta, 3), gap: f(this.gap, 3), pw: f(this.power, 2), pos: this.rules.hand ? [f(this.st.pos[c]), f(this.st.pos[c + 2])] : null, hide: this.badPlace || this.dragBall >= 0 }, k = JSON.stringify(m);
    if (k === this.sent) return; this.sent = k; this.sentAt = n; this.post(m);
  }
  /** Rakibin ıstakası: gelen nişana yumuşakça yaklaşır */
  private remotePose(dt: number) {
    const A = this.rAim; if (!A) { this.gfx.poseCue(false); return; } const k = 1 - Math.exp(-dt * 13), c = this.rules.cueBall() * 3; let d = (A.phi - this.phi) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
    this.phi += d * k; this.cor += (A.cor - this.cor) * k; this.theta += (A.th - this.theta) * k; this.rGap += (A.gap - this.rGap) * (1 - Math.exp(-dt * 24)); if (Math.abs(A.a - this.a) + Math.abs(A.b - this.b) > 0.002) { this.a += (A.a - this.a) * k; this.b += (A.b - this.b) * k; this.hooks.spin(); }
    if (A.pos) { this.st.pos[c] += (A.pos[0] - this.st.pos[c]) * k; this.st.pos[c + 2] += (A.pos[1] - this.st.pos[c + 2]) * k; this.st.on[c / 3] = 1; this.pose(); }
    if (A.hide) this.gfx.poseCue(false); else this.cuePose(Math.max(0.003, this.rGap));
  }

  // ------------------------------------------------------------- vuruş
  speedOf(p: number) { return 0.12 + Math.pow(Math.max(0, p), 1.45) * (this.rules.spec.phys.maxCue - 0.12); }
  private minTheta() { return minElevation(this.rules.spec, this.st, this.rules.cueBall(), this.phi, this.b); }
  shoot(p = this.power) {
    if (!this.canShoot) return;
    if (this.rules.needCall(this.st) && this.call < 0) { this.hooks.toast('Cep seç', 'Siyahın gideceği cebe dokun', false, 1500); return; }
    this.fire(this.aimed(this.speedOf(p)), p);
  }
  /** Nişana göre vuruş. Falso düzeltmesi açıksa ıstaka, bilye nişan alınan yere değecek kadar döner. */
  private aimed(speed: number): Shot { const s: Shot = { cue: this.rules.cueBall(), phi: this.phi, theta: this.theta, a: this.a, b: this.b, speed }; this.cor = this.real ? 0 : compensate(this.rules.spec, this.st, s); s.phi += this.cor; return s; }
  /** Fare hızını (piksel/sn) ıstaka hızına çevirir. Yavaşta hassas, sertte açılış gücüne yeter. */
  strokeSpeed(u: number) { return Math.max(0.12, Math.min(this.rules.spec.phys.maxCue, 2 * Math.pow(Math.max(0, u * this.set.stroke) / 1500, 1.12))); }
  powerOf(v: number) { return Math.pow(Math.max(0, v - 0.12) / (this.rules.spec.phys.maxCue - 0.12), 1 / 1.45); }
  manBegin() { if (!this.canShoot || this.man) return; this.snd.unlock(); this.charge = -1; this.man = { gap: 0.03, show: 0.014, hist: [], v: 0 }; this.hooks.power(); this.hooks.score(); }
  manEnd() { if (!this.man) return; this.man = null; this.hooks.power(); if (this.phase === 'aim') this.hooks.score(); }
  /** dy: farenin dikey hareketi (geri +, ileri -) piksel, t: olay zamanı ms. Uç topa değdiği anda vurur. */
  manMove(dy: number, t: number) {
    const M = this.man; if (!M || !this.canShoot) return; M.hist.push([t, dy]); if (M.hist.length > 60) M.hist.shift();
    // son 35 ms içindeki kesintisiz ileri hareketin ortalama hızı
    let d = 0, i = M.hist.length - 1, t0 = t; for (; i > 0 && M.hist[i][1] <= 0 && t - M.hist[i - 1][0] <= 36; i--) { d -= M.hist[i][1]; t0 = M.hist[i - 1][0]; }
    if (t0 === t && i > 0 && M.hist[i][1] < 0) { d = -M.hist[i][1]; t0 = Math.max(M.hist[i - 1][0], t - 60); }
    M.v = d > 0 ? d / Math.max(4, t - t0) * 1000 : 0; M.gap = Math.min(0.32, M.gap + dy * 0.0009);
    if (M.gap > 0) { this.hooks.power(); return; }
    if (M.v < 60) { M.gap = 0.002; return; }
    if (this.rules.needCall(this.st) && this.call < 0) { this.manEnd(); this.hooks.toast('Cep seç', 'Siyahın gideceği cebe dokun', false, 1500); return; }
    if (this.dirty) this.refreshGuide();
    const v = this.strokeSpeed(M.v); this.power = this.powerOf(v); this.man = null; this.manual++; this.fire(this.aimed(v), this.power, true);
  }
  private fire(s: Shot, p: number, direct = false, mine = true) {
    this.mine = mine; if (mine && this.cfg.opp === 'online') this.post({ t: 'shot', seq: this.seq, s, p, direct, aim: this.phi, call: this.call, st: this.pack(), r: dumpRules(this.rules) });
    this.lastSpeed = s.speed; this.snd.unlock(); this.shot = s; this.charge = -1; if (this.cfg.opp === 'solo') { this.undo.push({ st: cloneState(this.st), r: dumpRules(this.rules) }); if (this.undo.length > 40) this.undo.shift(); }
    const sim = new Sim(this.rules.spec, this.rules.n); sim.load(this.st); sim.strike(s);
    this.tl = sim.run({ record: true }); this.last = { tl: this.tl, shot: s, st: cloneState(this.st), aim: this.phi };
    const D = 0.05 + 0.24 * p; this.stroke = direct ? { t: 0, T: 0.001, D: 0.004, pre: 0 } : { t: 0, T: Math.max(0.07, Math.min(0.3, (2 * D) / Math.max(0.6, s.speed))), D, pre: 0.10 };
    this.phase = 'stroke'; this.gfx.guides.clear(); this.gfx.guides.commit(); const c = s.cue; this.startP.set(this.st.pos[c * 3], 0, this.st.pos[c * 3 + 2]);
    this.hooks.phase();
  }
  private startRun() { if (this.set.shotCam === 'ust' && !this.looking) this.view = null; this.t = 0; this.evI = 0; this.bandN = 0; this.bandHit.clear(); this.followT = 0; this.phase = 'run'; this.camSaved = this.rig.mode; this.gfx.trails.clear(); this.hooks.phase(); }

  private finish() {
    const o = this.rules.apply(this.tl!, this.st, this.call); this.st = o.state; this.outcome = o; this.snd.rolling(0);
    if (this.cfg.opp === 'solo') { this.rules.turn = 0; this.rules.over = null; if (this.rules.hand?.zone !== 'any' && this.rules.hand) this.rules.hand = { zone: 'any', text: 'Topları sürükleyerek yerleştir' }; if (o.rackOver !== null) o.gameOver = null; }
    const big = o.foul ? 'Faul' : o.gameOver !== null ? 'Maç bitti' : o.rackOver !== null ? (this.rules instanceof Snooker ? 'Frame bitti' : 'Raund bitti') : o.points && this.rules instanceof Snooker ? `+${o.points}` : o.points ? 'Sayı!' : o.keep ? 'Güzel' : '';
    if (o.points || (o.keep && !o.foul)) this.snd.play('good', 0.35);
    const sub = o.rackOver !== null && o.gameOver === null ? `${this.names[o.rackOver] || 'Antrenman'} kazandı. ${o.note}` : o.note;
    if (big) this.hooks.toast(big, sub, !!o.foul, o.foul || o.rackOver !== null ? 2400 : 1300); else this.hooks.toast('', sub, false, 1300);
    this.phase = 'after'; this.afterT = o.rackOver !== null ? 2.2 : o.foul ? 1.1 : 0.55; this.pose(); this.hooks.score(); this.board(); this.hooks.phase();
  }
  private next() {
    const o = this.outcome!, net = this.cfg.opp === 'online'; if (net && !this.mine) { const m = this.inbox[0]; if (!m) return; this.inbox.shift(); if (m.t !== 'turn' || !this.adopt(m)) return; }
    this.save();
    if (net && this.mine && o.gameOver === null && o.rackOver !== null) this.st = this.rules.rack(this.rnd); if (net && this.mine) this.push();
    if (net ? this.rules.over !== null : o.gameOver !== null) { const w = net ? this.rules.over! : o.gameOver!; this.phase = 'over'; if (!net) store.set('ist.match', null); this.hooks.score(); this.hooks.phase(); this.hooks.over(w); return; }
    if (o.rackOver !== null) { if (!net) this.st = this.rules.rack(this.rnd); this.gfx.trails.clear(); this.gfx.trails.commit(); }
    this.hooks.score(); this.board(); this.save(); this.hooks.saved(); this.beginTurn();
  }
  undoShot() { if (this.cfg.opp !== 'solo' || !this.undo.length || !['aim', 'after'].includes(this.phase)) return; const u = this.undo.pop()!; this.rules = loadRules(this.cfg.mode, { target: 1e6, reds: this.cfg.reds }, u.r); this.st = u.st; this.gfx.trails.clear(); this.gfx.trails.commit(); const p = this.phi, pw = this.power, a = this.a, b = this.b; this.beginTurn(); this.phi = this.last?.aim ?? p; this.a = this.last?.shot.a ?? a; this.b = this.last?.shot.b ?? b; this.power = pw; this.hooks.score(); this.hooks.spin(); this.hooks.power(); }
  putBack() { if (!(this.rules instanceof Snooker) || !this.rules.canPutBack || this.phase !== 'aim') return; this.rules.putBack(); if (this.cfg.opp === 'online') this.push('back'); this.hooks.score(); this.beginTurn(); }
  concede() { const net = this.cfg.opp === 'online'; if (net && this.phase !== 'aim') return; if (this.rules instanceof Snooker && this.cfg.opp !== 'solo') { const w = this.rules.concede(this.isAI() ? 1 - this.rules.turn : this.rules.turn); if (w !== null) { if (net) this.push('con'); this.phase = 'over'; if (!net) store.set('ist.match', null); this.hooks.phase(); this.hooks.over(w); } else { this.st = this.rules.rack(this.rnd); if (net) this.push('con'); this.gfx.trails.clear(); this.gfx.trails.commit(); this.reqId++; this.hooks.score(); this.beginTurn(); } } }
  rackAgain() { if (this.cfg.opp !== 'solo') return; this.rules = makeRules(this.cfg.mode, { target: 1e6, reds: this.cfg.reds }); this.st = this.rules.rack(this.rnd); this.gfx.trails.clear(); this.gfx.trails.commit(); this.hooks.score(); this.beginTurn(); }
  replay() { if (!this.last || !['aim', 'after', 'over'].includes(this.phase)) return; this.view = null; this.back = this.phase; this.phase = 'replay'; this.replayT = -0.4; this.evI = 0; this.t = 0; this.gfx.guides.clear(); this.gfx.guides.commit(); this.gfx.poseCue(false); this.hooks.phase(); }
  endReplay() { if (this.phase !== 'replay') return; this.phase = this.back; this.view = null; this.snd.rolling(0); this.pose(); this.gfx.post.dof = false; this.dirty = true; this.hooks.phase(); if (this.phase === 'over') this.hooks.over(this.rules.over ?? 0); }

  // ------------------------------------------------------------- elle bakış
  /** Kamerayı masanın etrafında döndürür (piksel). Kendi nişanın dışındaki her anda çalışır. */
  look(dx: number, dy: number) { const v = (this.view ??= this.rig.grab()); v.yaw += dx * 0.005; v.pitch = Math.max(0.11, Math.min(1.45, v.pitch + dy * 0.004)); this.keepView(v); }
  lookZoom(k: number) { const v = (this.view ??= this.rig.grab()); v.dist = Math.max(0.7, Math.min(5, v.dist * k)); this.keepView(v); }
  lookEnd() { if (this.looking) this.looked++; this.looking = false; if (this.phase === 'aim') this.view = null; }
  /** Vurduktan sonra tepeden kamera: açar, kapatınca önceki seçime döner */
  toggleTop(): boolean { const on = this.set.shotCam !== 'ust'; if (on) { this.prevCam = this.set.shotCam; if (['stroke', 'run', 'after'].includes(this.phase)) this.view = null; } this.set.shotCam = on ? 'ust' : this.prevCam; this.applySettings(); return on; }
  private prevCam: Settings['shotCam'] = 'genel';
  private keepView(v: Orbit) { if (!['replay', 'aim'].includes(this.phase) && !(this.set.shotCam === 'ust' && ['run', 'after'].includes(this.phase))) this.oppView = v; }
  resetView() { this.view = this.oppView = null; this.looking = false; }
  /** Vuruş noktası ayarlanırken biriken fare hızı vuruşa karışmasın */
  manRest() { if (this.man) { this.man.hist = []; this.man.v = 0; } }

  // ------------------------------------------------------------- nişan
  aim(d: number) { if (this.phase !== 'aim') return; this.phi += d; this.dirty = true; }
  aimAt(x: number, z: number) { const c = this.rules.cueBall(), dx = x - this.st.pos[c * 3], dz = z - this.st.pos[c * 3 + 2]; if (Math.hypot(dx, dz) > this.rules.spec.R * 1.5) { this.phi = Math.atan2(dz, dx); this.dirty = true; } }
  setSpin(a: number, b: number) { const l = Math.hypot(a, b), m = 0.6; if (l > m) { a *= m / l; b *= m / l; } this.a = Math.abs(a) < 0.012 ? 0 : a; this.b = Math.abs(b) < 0.012 ? 0 : b; this.dirty = true; this.hooks.spin(); }
  setPower(p: number) { this.power = Math.max(0.02, Math.min(1, p)); this.dirty = true; this.hooks.power(); }
  setElev(t: number) { this.extra = Math.max(0, Math.min(1.4, t)); this.dirty = true; this.hooks.elev(); }
  nominate(i: number) { if (this.rules instanceof Snooker && this.rules.phase === 'color' && this.phase === 'aim') { this.rules.nominated = i; this.nomLock = true; this.hooks.score(); } }
  setCall(p: number) { this.call = p; this.callLock = true; this.dirty = true; }
  tryPlace(i: number, x: number, z: number) {
    const R = this.rules, { L, W } = R.spec, r = R.spec.R; x = Math.max(-L / 2 + r + 0.002, Math.min(L / 2 - r - 0.002, x)); z = Math.max(-W / 2 + r + 0.002, Math.min(W / 2 - r - 0.002, z));
    if (this.cfg.opp !== 'solo' && R.hand) {
      if (R.hand.zone === 'kitchen') x = Math.min(x, -L / 4);
      if (R.hand.zone === 'D') { const bx = -L / 2 + 0.737; x = Math.min(x, bx); const d = Math.hypot(x - bx, z); if (d > 0.2915) { x = bx + ((x - bx) * 0.2915) / d; z = (z * 0.2915) / d; } }
    }
    R.put(this.st, i, x, z); this.badPlace = !R.free(this.st, x, z, i, 0.0004); this.dirty = true; this.pose();
  }
  movable(i: number) { return this.phase === 'aim' && (this.cfg.opp === 'solo' ? this.st.on[i] === 1 : i === this.rules.cueBall() && !!this.rules.hand); }

  private pose() { const s = this.st; for (let i = 0; i < this.rules.n; i++) { const o = i * 7; this.frame[o] = s.pos[i * 3]; this.frame[o + 1] = s.on[i] ? this.rules.spec.R : -1; this.frame[o + 2] = s.pos[i * 3 + 2]; for (let k = 0; k < 4; k++) this.frame[o + 3 + k] = s.q[i * 4 + k]; } this.gfx.poseBalls(this.frame, this.rules.n); }

  private cuePose(gap: number, s?: Shot, lift = 0) {
    this.gap = gap;
    const c = s?.cue ?? this.rules.cueBall(), R = this.rules.spec.R, phi = s?.phi ?? this.phi + this.cor, th = (s?.theta ?? this.theta) + lift, a = s?.a ?? this.a, b = s?.b ?? this.b;
    const src = s ? this.last!.st : this.st, ct = Math.cos(th), sn = Math.sin(th), cp = Math.cos(phi), sp = Math.sin(phi), k = Math.sqrt(Math.max(0, 1 - a * a - b * b));
    const d = new V3(ct * cp, -sn, ct * sp), r = new V3(-sp, 0, cp), u = new V3(sn * cp, ct, sn * sp);
    const p = new V3(src.pos[c * 3], R, src.pos[c * 3 + 2]).addScaledVector(r, a * R).addScaledVector(u, b * R).addScaledVector(d, -k * R - gap);
    this.gfx.poseCue(true, p, d.negate());
  }

  // -------------------------------------------------------- nişan yardımı
  private pathOf(tl: Timeline, i: number, t0: number, t1: number, maxLen = 1e9): number[][] {
    const out: number[][] = []; let len = 0, lx = 0, lz = 0; const o = i * 7;
    for (let k = 0; k < tl.times.length && tl.times[k] <= t1 + 1e-6; k++) {
      if (tl.times[k] < t0 - 1e-6) continue; const f = tl.frames[k]; if (f[o + 1] < -0.03) break;
      const x = f[o], z = f[o + 2]; if (!out.length) { out.push([x, z]); lx = x; lz = z; continue; }
      const d = Math.hypot(x - lx, z - lz), n = tl.frames[k + 1]; let turn = false;
      if (n && d > 0.0015) { const ax = x - lx, az = z - lz, bx = n[o] - x, bz = n[o + 2] - z, m = Math.hypot(bx, bz); turn = m > 1e-5 && (ax * bx + az * bz) / (d * m) < 0.995; }
      if (d > 0.025 || turn) { len += d; out.push([x, z]); lx = x; lz = z; if (len > maxLen) break; }
      else if (k === tl.times.length - 1 || tl.times[k + 1] > t1) out.push([x, z]);
    }
    return out;
  }
  private refreshGuide() {
    this.dirty = false; const G = this.gfx.guides, R = this.rules, S = R.spec, c = R.cueBall(); G.clear();
    this.theta = Math.max(this.minTheta(), this.extra); this.hooks.elev();
    const full = this.guide === 'tam', sim = new Sim(S, R.n); sim.load(this.st); sim.strike(this.aimed(this.speedOf(this.power)));
    let hit = -1, hitT = -1; sim.run; const tl = sim.run({ record: true, maxT: full ? 14 : 6, stop: e => { if (e.type === 'ball' && hit < 0 && (e.a === c || e.b === c)) { hit = e.a === c ? e.b : e.a; hitT = e.t; return !full; } return false; } });
    let t2: Timeline = tl; if (!full && hit >= 0) { t2 = sim.run({ record: true, maxT: hitT + (this.guide === 'uzun' ? 0.9 : 0.35) }); }
    this.pv = { tl, hit, hitT };
    if (R instanceof Snooker && R.phase === 'color' && !this.nomLock && hit > 0 && R.targets(this.st).includes(hit) && R.nominated !== hit) { R.nominated = hit; this.hooks.score(); }
    let obDir: number[] | null = null; this.near = null;
    if (hit >= 0) { const f = tl.frames, k = tl.times.findIndex(t => t >= hitT - 1e-7), F = f[k < 0 ? f.length - 1 : k]; obDir = [F[hit * 7] - F[c * 7], F[hit * 7 + 2] - F[c * 7 + 2]]; const l = Math.hypot(obDir[0], obDir[1]); obDir[0] /= l; obDir[1] /= l;
      // değme anındaki geliş yönü: kalınlık buna göre ölçülür
      let ux = Math.cos(this.phi), uz = Math.sin(this.phi); for (let j = (k < 0 ? f.length : k) - 1; j >= 0; j--) { const x = F[c * 7] - f[j][c * 7], z = F[c * 7 + 2] - f[j][c * 7 + 2], m = Math.hypot(x, z); if (m > 1e-4) { ux = x / m; uz = z / m; break; } }
      this.near = { i: hit, s: Math.max(-1, Math.min(1, ux * obDir[1] - uz * obDir[0])), banks: tl.events.filter(e => e.type === 'cushion' && e.a === c && e.t < hitT).length };
    }
    if (R.needCall(this.st)) {
      if (!this.callLock && hit === 8 && obDir) { let bd = -2; const bx = this.st.pos[24], bz = this.st.pos[26]; for (const p of S.pockets) { const dx = p.x - bx, dz = p.z - bz, l = Math.hypot(dx, dz), q = (dx * obDir[0] + dz * obDir[1]) / l; if (q > bd) { bd = q; this.call = p.id; } } }
      for (const p of S.pockets) G.ring(p.x, p.z, p.r + 0.028, 0.003, p.id === this.call ? [2.2, 0.35, 0.3] : [0.9, 0.86, 0.7], p.id === this.call ? 1 : 0.35, S.railTop + 0.006);
    }
    if (R.hand && this.cfg.opp !== 'solo') { const x = this.st.pos[c * 3], z = this.st.pos[c * 3 + 2]; G.ring(x, z, S.R * 1.9, 0.0022, this.badPlace ? [2.4, 0.2, 0.15] : [1.6, 1.5, 1.2], 0.9, 0.0016, 0.045); }
    if (this.badPlace) { this.near = null; this.hooks.near(); G.commit(); return; }
    this.hooks.near();
    if (this.guide !== 'kapali') {
      const W: number[] = [1.5, 1.45, 1.25], w = 0.0016, p = this.pathOf(tl, c, 0, hit >= 0 ? hitT : 99, full ? 1e9 : 4.2);
      if (full) {
        for (let i = 0; i < R.n; i++) { const q = this.pathOf(tl, i, 0, 99); if (q.length > 1) G.line(q, w, i === c ? W : this.tcol(i), i === c ? 0.85 : 0.6, i === c ? 0.5 : 0.25); }
      } else { G.line(p, w, W, 0.85, 0.85); }
      if (hit >= 0 && obDir) {
        const k = tl.times.findIndex(t => t >= hitT - 1e-7), F = tl.frames[k < 0 ? tl.frames.length - 1 : k]; G.ring(F[c * 7], F[c * 7 + 2], S.R, 0.0013, W, 0.95);
        if (!full) {
          const L = this.guide === 'uzun' ? 0.95 : 0.2, bx = this.st.pos[hit * 3], bz = this.st.pos[hit * 3 + 2], q = this.pathOf(t2, hit, hitT, 99, L);
          if (q.length > 1) G.line(q, w, this.tcol(hit), 0.9, 0.15); else G.line([[bx, bz], [bx + obDir[0] * L, bz + obDir[1] * L]], w, this.tcol(hit), 0.8, 0.1);
          if (this.guide === 'uzun') { const s = this.pathOf(t2, c, hitT, 99, 0.6); if (s.length > 1) G.line(s, w, W, 0.55, 0.05); }
        }
      }
    }
    G.commit();
  }
  private tcol(i: number): number[] { const d = this.rules.balls[i], k = d.color + (d.num || ''); return TRAIL[k] ??= (() => { const c = new THREE.Color(d.color), m = Math.max(c.r, c.g, c.b, 0.05); const g = 1.5 / m; return [Math.min(1.7, c.r * g + 0.14), Math.min(1.7, c.g * g + 0.14), Math.min(1.7, c.b * g + 0.14)]; })(); }
  private drawTrails(t: number, dim = 1) {
    const T = this.gfx.trails; T.clear(); if (this.set.trails && this.tl) { const c = this.shot!.cue, ids = new Set<number>([c]); if (this.rules instanceof Carom) for (let i = 0; i < this.rules.n; i++) ids.add(i); else { const f = this.tl.events.find(e => e.type === 'ball'); if (f) { ids.add(f.a); ids.add(f.b); } }
      for (const i of ids) { const p = this.pathOf(this.tl, i, 0, t); if (p.length > 1) T.line(p, 0.0013, this.tcol(i), 0.42 * dim, 0.62 * dim); } }
    T.commit();
  }

  /** Duvardaki skor ekranı */
  board() {
    const c = this.gfx.board, g = c.getContext('2d')!, W = c.width, H = c.height, R = this.rules; g.fillStyle = '#0c1118'; g.fillRect(0, 0, W, H);
    const D = '"Sofia Sans Extra Condensed", sans-serif', s = this.scores(); g.textBaseline = 'alphabetic';
    for (let i = 0; i < 2; i++) { if (i && this.cfg.opp === 'solo') break; const x = i ? W / 2 : 0, on = R.turn === i; g.fillStyle = on ? '#a81217' : '#1a222d'; g.fillRect(x + 10, 10, W / 2 - 20, H - 130); g.fillStyle = '#f3ecd9'; g.textAlign = 'center'; g.font = `800 74px ${D}`; g.fillText(this.names[i], x + W / 4, 96, W / 2 - 60); g.font = `800 330px ${D}`; g.fillText(String(s[i]), x + W / 4, 400, W / 2 - 60); }
    g.fillStyle = '#f3ecd9'; g.textAlign = 'center'; g.font = `800 66px ${D}`; g.fillText(({ 'uc-bant': 'Üç bant', 'tek-bant': 'Tek bant', serbest: 'Serbest', 'dort-top': 'Dört top', sekiz: '8 top', dokuz: '9 top', snooker: 'Snooker' } as Record<ModeId, string>)[this.cfg.mode], W / 2, H - 40); this.gfx.updateBoard();
  }
  scores(): [number, number] { const R = this.rules; return R instanceof Snooker ? [...R.frame] : R instanceof EightBall || R instanceof NineBall ? [R.stats[0].racks, R.stats[1].racks] : [R.stats[0].points, R.stats[1].points]; }

  // ------------------------------------------------------------- kare döngüsü
  private playEvents(t: number, sp = 1) {
    const ev = this.tl!.events, right = new V3().setFromMatrixColumn(this.gfx.cam.matrixWorld, 0), cp = this.gfx.cam.position;
    while (this.evI < ev.length && ev[this.evI].t <= t + 0.02 * sp) {
      const e = ev[this.evI++], pan = ((e.x - cp.x) * right.x + (e.z - cp.z) * right.z) * 0.4, dst = Math.hypot(e.x - cp.x, e.z - cp.z);
      this.snd.hit(e.type, e.speed, pan, Math.hypot(dst, cp.y), Math.max(0, (e.t - t) / sp));
      if (this.rules instanceof Carom && this.phase === 'run') {
        const c = this.shot!.cue; if (e.type === 'cushion' && e.a === c && this.bandHit.size < 2) { this.bandN++; this.hooks.bands(this.bandN, false); }
        if (e.type === 'ball' && (e.a === c || e.b === c)) { this.bandHit.add(e.a === c ? e.b : e.a); if (this.bandHit.size === 2 && this.bandN >= this.rules.need) this.hooks.bands(this.bandN, true); }
      }
      if (e.type === 'miscue' && this.phase === 'run') this.hooks.toast('Iska', 'Istaka toptan kaydı', true, 1200);
    }
  }
  private moving = { x: 0, z: 0, w: 0 };
  private rollSound(prev: Float32Array, dt: number) { let s = 0, mx = 0, mz = 0, w = 0; for (let i = 0; i < this.rules.n; i++) { const o = i * 7; if (this.frame[o + 1] < 0) continue; const v = Math.hypot(this.frame[o] - prev[o], this.frame[o + 2] - prev[o + 2]) / Math.max(1e-3, dt); if (v < 30) s += v; mx += this.frame[o] * v; mz += this.frame[o + 2] * v; w += v; } this.snd.rolling(s); this.moving = { x: w > 0.05 ? mx / w : 0, z: w > 0.05 ? mz / w : 0, w }; }

  tick(dt: number, now: number) {
    dt = Math.min(dt, 0.05); if (this.cfg.opp === 'online' && this.wire) { this.pump(); if (this.phase === 'aim' && this.linkUp) this.sendAim(); }
    const S = this.rules.spec, rig = this.rig, c = this.rules.cueBall(); rig.stiff = 7;
    const bx = this.st.pos[c * 3], bz = this.st.pos[c * 3 + 2];
    switch (this.phase) {
      case 'menu': {
        this.menuA += dt * 0.045; const wide = innerWidth > 760, k = S.L / 2.7, r = (wide ? 2.5 : 3.0) * k, a = this.menuA; rig.stiff = 2.5;
        rig.look(Math.cos(a) * r, 1.02 + 0.07 * Math.sin(a * 0.7), Math.sin(a) * r * 0.88, 0, 0.35, 0, 40); this.gfx.shift(wide ? -Math.min(470, innerWidth) / 2 : 0, wide ? 0 : innerHeight * 0.33); break;
      }
      case 'think': case 'aim': case 'aiaim': case 'remote': {
        this.thinkT += dt; if (this.phase === 'remote') this.remotePose(dt); if (this.phase === 'aiaim') { const A = this.ai!; A.t += dt; const T = 1.15, u = Math.max(0, Math.min(1, A.t / T)), e = u * u * (3 - 2 * u); this.phi = A.from + (A.to - A.from) * e; this.a = A.d.shot.a * e; this.b = 0.1 + (A.d.shot.b - 0.1) * e; this.theta = 0.03 + (A.d.shot.theta - 0.03) * e; const q = Math.max(0, A.t - T); const D = 0.05 + 0.24 * A.pw; this.cuePose(0.014 + (q > 0 ? D * 0.55 * (0.5 - 0.5 * Math.cos(Math.min(q, 1.1) / 1.1 * Math.PI * 4)) * (q < 1.1 ? 1 : 0) + (q >= 1.1 ? D * Math.min(1, (q - 1.1) / 0.35) : 0) : 0)); if (q > 1.5) this.fire({ ...A.d.shot }, A.pw); }
        else if (this.phase === 'aim') {
          if (this.charge >= 0) { this.charge += dt * this.charDir * 0.62; if (this.charge >= 1) { this.charge = 1; this.charDir = -1; } if (this.charge <= 0 && this.charDir < 0) { this.charge = 0; this.charDir = 1; } this.hooks.power(); }
          if (this.dirty) this.refreshGuide();
          if (this.badPlace || this.dragBall >= 0) this.gfx.poseCue(false); else if (this.man) { const M = this.man; M.show += (M.gap - M.show) * (1 - Math.exp(-dt * 45)); if (M.hist.length && performance.now() - M.hist[M.hist.length - 1][0] > 90 && M.v) { M.v = 0; this.hooks.power(); } this.cuePose(Math.max(0.003, M.show)); }
          else this.cuePose(0.014 + 0.003 * Math.sin(now * 1.6) + (this.charge >= 0 ? 0.05 + 0.24 * this.charge : 0));
        }
        if (this.view) this.free(); else if (rig.mode === 'ust') rig.top(S); else if (rig.mode === 'serbest') rig.orbit(); else if (this.phase === 'remote') { rig.stiff = 1.5; this.overview(0.35); } else if (this.phase === 'think' && this.cfg.opp === 'ai') { rig.stiff = 2.5; this.overview(0.35); } else { if (this.phase === 'aiaim') { rig.stiff = 2.5; } if (this.phase === 'aiaim') this.overview(0.5); else rig.behind(bx, bz, this.phi, S.R, S.railTop); }
        break;
      }
      case 'stroke': {
        const s = this.stroke; s.t += dt; if (s.t < s.pre) { this.cuePose(0.014 + (s.D - 0.014) * (0.6 + 0.4 * (s.t / s.pre)), this.shot!); } else { const u = Math.min(1, (s.t - s.pre) / s.T); this.cuePose(s.D * (1 - u * u), this.shot!); if (u >= 1) { this.startRun(); this.playEvents(0); } }
        if (this.view) this.free(); else if (rig.mode === 'ust') rig.top(S); break;
      }
      case 'run': {
        const sp = this.fast ? 3.2 : 1; this.t += dt * sp; this.followT += dt; const prev = this.frame.slice(); this.tl!.sample(this.t, this.frame); this.gfx.poseBalls(this.frame, this.rules.n); this.rollSound(prev, dt * sp); this.playEvents(this.t, sp); this.drawTrails(this.t);
        const f = this.followT; if (f < 0.75) { const D = 0.09 * Math.min(1, this.shot!.speed / 3), u = f < 0.12 ? -D * Math.sin((f / 0.12) * Math.PI / 2) : -D + (f - 0.12) * 1.3; this.cuePose(Math.max(-D, u), this.shot!, Math.max(0, f - 0.2) * 0.5); } else this.gfx.poseCue(false);
        const m = this.set.shotCam; if (this.view) this.free(); else if (rig.mode === 'ust' || m === 'ust') rig.top(S); else if (rig.mode === 'serbest') rig.orbit(); else if (m === 'genel') { rig.stiff = 2.2; if (f > 0.25) this.overview(0.4); } else if (m === 'takip') { rig.stiff = 3; const o = this.shot!.cue * 7, a = this.shot!.phi; if (this.frame[o + 1] > -0.1) rig.look(this.frame[o] - Math.cos(a) * 1.15, 0.52, this.frame[o + 2] - Math.sin(a) * 1.15, this.frame[o], 0, this.frame[o + 2], 40); }
        if (this.t >= this.tl!.duration) this.finish(); break;
      }
      case 'after': { this.afterT -= dt; if (this.view) this.free(); else if (rig.mode === 'ust' || this.set.shotCam === 'ust') rig.top(S); else if (rig.mode === 'serbest') rig.orbit(); if (this.afterT <= 0) this.next(); break; }
      case 'over': { this.menuA += dt * 0.06; rig.stiff = 1.6; rig.look(Math.cos(this.menuA) * S.L * 0.75, 0.75, Math.sin(this.menuA) * S.L * 0.62, 0, -0.1, 0, 40); break; }
      case 'replay': {
        const L = this.last!; this.replayT += dt * (this.fast ? 1.6 : 0.62); const t = this.replayT, prev = this.frame.slice(); L.tl.sample(Math.max(0, t), this.frame); this.gfx.poseBalls(this.frame, this.rules.n); const keep = this.tl; this.tl = L.tl; if (t >= -0.02) this.playEvents(t, this.fast ? 1.6 : 0.62); this.tl = keep; this.rollSound(prev, dt * 0.62);
        if (t < 0) this.cuePose(0.2 * (t / -0.4) ** 0.5, L.shot); else this.gfx.poseCue(false);
        // sinematik kamera: alçaktan, topu izler
        const o = L.shot.cue * 7, a = L.shot.phi, cx = this.frame[o + 1] > -0.1 ? this.frame[o] : 0, cz = this.frame[o + 1] > -0.1 ? this.frame[o + 2] : 0, sd = Math.sin(a) > 0 ? -1 : 1, px = this.startP.x * 0.3 + cx * 0.35 + Math.cos(a + sd * 1.9) * 0.95, pz = cz * 0.4 + Math.sin(a + sd * 1.9) * 0.95;
        rig.stiff = 2.4; rig.look(px, 0.30, pz, cx * 0.8 + this.moving.x * 0.2, 0.0, cz * 0.8 + this.moving.z * 0.2, 36); this.gfx.post.dof = !this.view; this.gfx.post.focus = Math.hypot(rig.pos.x - cx, rig.pos.y, rig.pos.z - cz); this.gfx.post.aperture = 0.013; if (this.view) this.free();
        if (t > Math.min(L.tl.duration, 14) + 0.3) this.endReplay(); break;
      }
    }
    if (this.phase === 'menu') { this.gfx.post.dof = true; this.gfx.post.focus = rig.pos.length() * 1.15; this.gfx.post.aperture = 0.0035; } else { const up = rig.pos.y > 2 && rig.fov === 30 && innerWidth > innerHeight; this.lift += ((up ? -38 : 0) - this.lift) * (1 - Math.exp(-dt * 7)); if (Math.abs(this.lift) < 0.3) this.lift = 0; this.gfx.shift(0, this.lift); if (this.phase !== 'replay') this.gfx.post.dof = false; }
    rig.update(dt); this.gfx.render(now);
    // akıcılık için çözünürlük ayarı
    if (this.set.auto) { this.ftAvg += (dt * 1000 - this.ftAvg) * 0.06; if (++this.ftN > 75) { this.ftN = 0; const g = this.gfx; if (this.ftAvg > 23 && g.scale > 0.5) { g.setScale(Math.max(0.5, g.scale * 0.87)); this.slow = 0; }
        else if (this.ftAvg > 27 && !this.set.picked && this.set.quality !== 'dusuk' && ++this.slow > 1 && this.phase !== 'run' && this.phase !== 'stroke') { this.slow = 0; const o: Quality[] = ['dusuk', 'orta', 'yuksek', 'ultra'], q = o[o.indexOf(this.set.quality) - 1]; this.set.quality = q; g.scale = 0.75; this.applySettings(); this.ftAvg = 16; if (this.phase !== 'menu') this.hooks.toast('', `Akıcılık için grafik "${q === 'orta' ? 'Orta' : q === 'dusuk' ? 'Düşük' : 'Yüksek'}" yapıldı. Ayarlardan değiştirebilirsin.`, false, 3000); }
         else if (this.ftAvg < 13.5 && g.scale < 1) g.setScale(Math.min(1, g.scale * 1.08)); } }
  }
  private free() { this.rig.stiff = 16; this.rig.orbit(this.view!); }
  /** Masanın tamamını gösteren yayın açısı */
  private overview(mix: number) {
    const S = this.rules.spec, a = this.shot && !['think', 'aiaim', 'remote'].includes(this.phase) ? this.shot.phi : this.phi, c = -Math.cos(a), s = -Math.sin(a), rx = S.L / 2 + 0.75, rz = S.W / 2 + 1.05, k = 1 / Math.sqrt((c / rx) ** 2 + (s / rz) ** 2);
    this.rig.look(c * k, 0.86, s * k, this.moving.x * mix * 0.4, -0.12, this.moving.z * mix * 0.4, 42);
  }
  applySettings() { store.set('ist.set', this.set); this.snd.setVolume(this.set.volume); this.gfx.spots = this.set.spots; this.dirty = true; if (!this.set.trails) { this.gfx.trails.clear(); this.gfx.trails.commit(); } if (!this.set.auto) this.gfx.setScale(1); if (this.gfx.quality !== this.set.quality) { this.gfx.quality = this.set.quality; this.mounted = ''; this.mountTable(); this.pose(); this.gfx.resize(innerWidth, innerHeight); } }
  markDirty() { this.dirty = true; }
}
