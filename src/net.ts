import { Peer, util, type DataConnection, type PeerOptions } from 'peerjs';

/** Mesaj biçimi değişince artırılır, farklı sürümler birbirine bağlanmaz */
export const NET_V = 3;
const PRE = 'istaka3d-oda-', ABC = 'ABCDEFHJKLMNPRTUVYZ2345679';
export const CODE_LEN = 6;
export const cleanCode = (s: string) => s.toLocaleUpperCase('en').replace(/[^A-Z0-9]/g, '').slice(0, CODE_LEN);
const rnd = (n: number) => [...crypto.getRandomValues(new Uint32Array(n))].map(v => ABC[v % ABC.length]).join('');

export type Msg = { t: string; [k: string]: unknown };
export type NetState = 'idle' | 'opening' | 'waiting' | 'joining' | 'up' | 'lost';

/** Karşıdan gelen veri: yalnız düz sayı, yazı, dizi ve nesne kalır, işaretleme karakterleri atılır */
export function clean(x: unknown, d = 0): unknown {
  if (x === null || typeof x === 'boolean') return x;
  if (typeof x === 'number') return Number.isFinite(x) ? x : 0;
  if (typeof x === 'string') return x.replace(/[<>&"`\u0000-\u001f]/g, ' ').slice(0, 160);
  if (d > 6) return null;
  if (Array.isArray(x)) return x.slice(0, 200).map(v => clean(v, d + 1));
  if (typeof x === 'object') { const o: Record<string, unknown> = Object.create(null); for (const [k, v] of Object.entries(x as object).slice(0, 60)) if (/^[a-zA-Z][a-zA-Z0-9]*$/.test(k) && k !== 'constructor' && k !== 'prototype') o[k] = clean(v, d + 1); return { ...o }; }
  return null;
}

/** Gelen ham veriyi mesaja çevirir. Sohbet yazısı ekrana düz metin olarak basıldığı için < > gibi karakterler onda kalır. */
function read(raw: unknown): Msg | null {
  const m = clean(raw) as Msg | null; if (!m || typeof m !== 'object' || typeof m.t !== 'string') return null; const x = (raw as Msg).x;
  if (m.t === 'chat') m.x = typeof x === 'string' ? x.replace(/[\u0000-\u001f]/g, ' ').slice(0, 160) : ''; return m;
}

/**
 * İki oyuncu arasında doğrudan bağlantı (WebRTC). Oda kodu yalnız ilk buluşma için PeerJS'nin
 * ücretsiz eşleştirme sunucusunda kullanılır, oyun verisi iki bilgisayar arasında gider.
 */
export class Net {
  state: NetState = 'idle'; host = false; code = ''; peerName = '';
  private peer: Peer | null = null; private conn: DataConnection | null = null; private key = ''; private rx = 0; private beat = 0; private again = 0; private tmo = 0; private name = ''; private met = false; private tries = 0;
  constructor(private on: { state(s: NetState): void; up(first: boolean): void; msg(m: Msg): void; fail(text: string): void }) {}

  private opts(): PeerOptions {
    let o: PeerOptions = {}; try { o = JSON.parse(localStorage.getItem('ist.peer') ?? '{}') as PeerOptions; } catch { /* özel sunucu yok */ }
    return { debug: 0, config: { ...util.defaultConfig, iceServers: [...util.defaultConfig.iceServers, { urls: 'stun:stun.cloudflare.com:3478' }] }, ...o };
  }
  private set(s: NetState) { if (this.state !== s) { this.state = s; this.on.state(s); } }
  private die(text: string) { this.close(false); this.on.fail(text); }

  create(name: string) { this.close(false); this.host = true; this.name = name; this.code = rnd(CODE_LEN); this.set('opening'); this.listen(); this.arm(15000, 'Eşleştirme sunucusuna ulaşılamadı. İnternetini kontrol edip yeniden dene.'); }
  join(code: string, name: string) { this.close(false); this.host = false; this.name = name; this.code = cleanCode(code); this.key = rnd(16); this.set('joining'); this.dial(); this.arm(25000, 'Bağlantı kurulamadı. Biriniz mobil internet ya da başka bir ağ deneyin.'); }
  private arm(ms: number, text: string) { clearTimeout(this.tmo); this.tmo = window.setTimeout(() => { if (this.state === 'opening' || this.state === 'joining') this.die(text); }, ms); }

  /** Odayı kuran taraf: kodla bekler */
  private listen() {
    const p = (this.peer = new Peer(PRE + this.code, this.opts()));
    p.on('open', () => { if (p !== this.peer) return; clearTimeout(this.tmo); if (this.state === 'opening') this.set('waiting'); });
    p.on('connection', c => { if (p === this.peer) this.greet(c); });
    p.on('disconnected', () => this.later(() => { if (p === this.peer && !p.destroyed && p.disconnected) p.reconnect(); }));
    p.on('error', e => {
      if (p !== this.peer) return; const k = String(e.type);
      if (k === 'unavailable-id' && this.state === 'opening') { p.destroy(); this.code = rnd(CODE_LEN); this.listen(); return; }
      if (k === 'browser-incompatible') return this.die('Bu tarayıcı doğrudan bağlantıyı desteklemiyor.');
      if (this.state === 'opening') return this.die('Eşleştirme sunucusuna ulaşılamadı. İnternetini kontrol edip yeniden dene.');
      if (p.destroyed && this.state !== 'idle') this.later(() => { if (p === this.peer) this.listen(); });
    });
  }
  private greet(c: DataConnection) {
    c.on('data', raw => {
      const m = read(raw); if (!m) return; if (c === this.conn) return this.take(m); if (m.t !== 'hello') return;
      const no = (why: string) => { void c.send({ t: 'no', why }); setTimeout(() => c.close(), 600); };
      if (m.v !== NET_V) return no('surum'); if (this.met && m.key !== this.key) return no('dolu');
      const first = !this.met; this.met = true; this.key = String(m.key); this.peerName = String(m.name ?? '').slice(0, 16); const old = this.conn; this.conn = null; old?.close(); this.use(c); void c.send({ t: 'hi', v: NET_V, name: this.name }); this.ready(first);
    });
  }

  /** Katılan taraf: odayı arar, koparsa yeniden dener */
  private dial() {
    this.peer?.destroy(); const p = (this.peer = new Peer('istaka3d-k-' + rnd(16), this.opts()));
    const retry = () => { if (p === this.peer && this.state === 'lost') this.later(() => { if (p === this.peer && this.state === 'lost') this.dial(); }); };
    p.on('open', () => {
      if (p !== this.peer) return; const c = p.connect(PRE + this.code, { reliable: true, serialization: 'json' }); if (!c) return retry();
      const t = window.setTimeout(() => { if (this.conn !== c) { c.close(); retry(); } }, 12000);
      c.on('open', () => void c.send({ t: 'hello', v: NET_V, name: this.name, key: this.key })); c.on('close', () => { if (this.conn !== c) { clearTimeout(t); retry(); } });
      c.on('data', raw => {
        const m = read(raw); if (!m) return; if (c === this.conn) return this.take(m);
        if (m.t === 'no') { clearTimeout(t); return this.die(m.why === 'surum' ? 'Oyun sürümleriniz farklı. İkiniz de en yenisini indirin.' : 'Bu odada zaten iki kişi var.'); }
        if (m.t === 'hi') { clearTimeout(t); const first = !this.met; this.met = true; this.peerName = String(m.name ?? '').slice(0, 16); this.use(c); this.ready(first); }
      });
    });
    p.on('error', e => {
      if (p !== this.peer) return; const k = String(e.type); if (this.state === 'lost') return retry(); if (this.state !== 'joining') return;
      if (k === 'peer-unavailable') { if (++this.tries < 3) { this.later(() => { if (p === this.peer && this.state === 'joining') this.dial(); }, 1500); return; } return this.die('Bu kodla açık bir oda yok. Kodu ve odanın açık olduğunu kontrol edin.'); }
      this.die(k === 'browser-incompatible' ? 'Bu tarayıcı doğrudan bağlantıyı desteklemiyor.' : 'Eşleştirme sunucusuna ulaşılamadı. İnternetini kontrol edip yeniden dene.');
    });
  }

  private later(f: () => void, ms = 2500) { clearTimeout(this.again); this.again = window.setTimeout(f, ms); }
  private use(c: DataConnection) { this.conn = c; this.rx = performance.now(); c.on('close', () => this.drop(c)); c.on('error', () => this.drop(c)); clearInterval(this.beat); this.beat = window.setInterval(() => { if (this.conn !== c) return; if (performance.now() - this.rx > 12000) this.drop(c); else this.send({ t: 'p' }); }, 2000); }
  private ready(first: boolean) { clearTimeout(this.tmo); clearTimeout(this.again); this.tries = 0; this.set('up'); this.on.up(first); }
  private take(m: Msg) { this.rx = performance.now(); if (m.t === 'p') return; this.on.msg(m); }
  private drop(c: DataConnection) { if (c !== this.conn) return; this.conn = null; clearInterval(this.beat); try { c.close(); } catch { /* zaten kapalı */ } this.set('lost'); if (!this.host) this.later(() => { if (this.state === 'lost') this.dial(); }, 800); }

  send(m: Msg): boolean { const c = this.conn; if (!c || !c.open) return false; try { void c.send(m); return true; } catch { return false; } }
  close(bye = true) {
    if (bye) this.send({ t: 'bye' }); const p = this.peer; this.peer = null; this.conn = null; clearInterval(this.beat); clearTimeout(this.again); clearTimeout(this.tmo); this.met = false; this.key = ''; this.tries = 0; this.peerName = ''; this.set('idle');
    if (p) setTimeout(() => p.destroy(), bye ? 400 : 0);
  }
}
