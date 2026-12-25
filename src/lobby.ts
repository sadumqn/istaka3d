import { Net, cleanCode, CODE_LEN, type Msg } from './net';
import { nick, store, type Cfg, type Game, type Guide } from './game';
import { CLOTHS, type ClothName } from './render/gfx';
import type { ModeId } from './rules/rules';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const LINES: Record<Guide, [string, string]> = {
  kisa: ['yardımlı, kısa çizgi', 'Topunun nereye değeceği ve vurduğun topun ilk yönü görünür.'],
  uzun: ['yardımlı, uzun çizgi', 'Vurduğun topun daha uzun yolu ve kendi topunun çarptıktan sonraki yönü görünür.'],
  tam: ['yardımlı, tüm yol', 'Bütün topların durana kadar gideceği yol görünür, oyun çok kolaylaşır.'],
  kapali: ['yardımsız', 'Çizgi ve kalınlık göstergesi yok, göz kararı oynanır.'],
};
const isGuide = (x: unknown): x is Guide => typeof x === 'string' && Object.hasOwn(LINES, x);
export const styleName = (k: Guide, real: boolean) => `${real ? 'Gerçekçi' : 'Normal'}, ${LINES[k][0]}`;
const about = (k: Guide, real: boolean) => `${LINES[k][1]} ${!real ? 'Yan falso nişanını bozmaz.' : k === 'kapali' ? 'Yan falso topu ıstakanın baktığı yönden saptırır, payını sen verirsin.' : 'Yan falso topu ıstakanın baktığı yönden saptırır, çizgi sapan yolu gösterir.'}`;
/** Seçilen oyunun masada nasıl görüneceğini anlatan küçük çizim. Gerçekçi'de ıstaka topun gideceği yerden başka yöne bakar. */
function sketch(k: Guide, real: boolean) {
  const L = (d: string, c: string, o = 1, x = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" opacity="${o}" ${x}/>`, w = '#fffaeb', r = '#ff8d84';
  const cue = k === 'tam' ? 'M234.7 57.5 259 99l19-31' : k === 'uzun' ? 'M234.7 57.5l21 34' : '', ob = k === 'tam' ? 'M250 48l46-29 126 79' : k === 'uzun' ? 'M250 48l46-29 72 45' : k === 'kisa' ? 'M250 48l36-22.6' : '';
  const line = (real ? L('M60 88 224 32', w, 0.45, 'stroke-dasharray="1 7"') : '') + (k !== 'kapali' ? L('M60 88 234.7 57.5', w) + '<circle cx="234.7" cy="57.5" r="9" fill="none" stroke="#fffaeb" stroke-width="2"/>' : '');
  return `<svg viewBox="0 0 440 116" preserveAspectRatio="xMinYMid" role="img" aria-label="${styleName(k, real)}"><rect width="440" height="116" rx="4" fill="#4a2413"/><rect x="9" y="9" width="422" height="98" rx="2" fill="#1c5fa3"/>${ob ? L(ob, r) : ''}${cue ? L(cue, w, 0.6) : ''}${line}<circle cx="250" cy="48" r="9" fill="#c4161c"/><circle cx="60" cy="88" r="9" fill="#f3ecd9"/>${real ? '<circle cx="58.500" cy="83" r="2.600" fill="#1d6fb5"/>' : ''}<path d="${real ? 'M48.600 91.900 15 103.300' : 'M48 90.1 14 96'}" stroke="#d9a860" stroke-width="5" stroke-linecap="round"/></svg>`;
}
interface Ui { seg<T>(el: HTMLElement, items: [T, string, string?][], get: () => T, set: (v: T) => void): void; dlg: HTMLDialogElement; open(html: string): void; btn(id: string, f: () => void): void; modes: { id: ModeId; name: string; targets: number[]; unit: string }[] }

/** Oda kurma, odaya katılma, rövanş ve sohbet */
export function lobby(g: Game, ui: Ui) {
  const { dlg, open, btn, seg } = ui; let wait = false, cfg: Cfg | null = null, start: Msg | null = null, id = 0, meAgain = false, peAgain = false;
  const other = () => net.peerName.trim() || 'Arkadaşın', names = (me: number): [string, string] => { const m = nick() || 'Sen'; return me ? [other(), m] : [m, other()]; };
  const wire = (m: Msg) => void net.send(m), bar = $('netbar'), info = (t: string) => { const e = document.getElementById('nst'); if (e) e.textContent = t; };
  let framed = false; try { framed = window.top !== window; } catch { framed = true; }
  const hint = framed ? '<p>Bu sayfa dış bağlantıya izin vermeyebilir. Bağlanamazsan .exe\'yi ya da indirilen tarayıcı sürümünü kullan.</p>' : '';

  const net = new Net({
    state(s) {
      const play = g.cfg.opp === 'online' && g.phase !== 'menu'; g.linkUp = s === 'up'; bar.hidden = !(play && s === 'lost'); if (s === 'lost') { bar.textContent = 'Bağlantı koptu, yeniden bağlanılıyor'; g.manEnd(); }
      if (s === 'waiting') room(); if (s === 'lost' && !play) fail('Bağlantı koptu. Yeniden deneyin.');
    },
    up(first) {
      if (net.host) { if (first) begin(0); else { if (start) net.send(start); g.resync(); } } else if (!first) g.resync();
      if (!first && meAgain) net.send({ t: 'again', id }); if (!first) note('', 'Bağlantı geri geldi');
    },
    msg(m) {
      if (m.t === 'start' && !net.host) return follow(m); if (m.t === 'chat') return said(String(m.x ?? ''));
      if (m.t === 'again') { if (m.id !== id) return; peAgain = true; if (!meAgain) { const b = document.getElementById('d-ag'); if (b) b.textContent = `${other()} rövanş istiyor`; } else if (net.host) begin(g.me ? 0 : 1); return; }
      if (m.t === 'bye') { const n = other(); net.close(false); bar.hidden = true; if (g.phase !== 'menu') { open('<h2></h2><p>Maç burada bitti. Yeni maç için bir oda daha kurabilirsiniz.</p><div class="btns"><button class="pri" id="d-menu">Ana menü</button></div>'); dlg.querySelector('h2')!.textContent = `${n} ayrıldı`; btn('d-menu', () => { dlg.close(); g.toMenu(); }); } return; }
      g.receive(m);
    },
    fail,
  });
  function fail(text: string) { wait = false; net.close(false); open(`<h2>Bağlanamadı</h2><p id="nst"></p>${hint}<div class="btns"><button class="pri" id="d-ok">Tamam</button></div>`); info(text); btn('d-ok', () => dlg.close()); }

  // ---- maç
  const fresh = () => { wait = false; meAgain = peAgain = false; if (dlg.open) dlg.close(); };
  function begin(me: 0 | 1) {
    const c = cfg ?? g.cfg; fresh(); id++; const turn = g.startOnline(c, me, names(me), wire); start = { t: 'start', id, me: 1 - me, mode: c.mode, target: c.target, reds: c.reds, cloth: c.cloth, guide: c.guide, real: !!c.real, turn }; net.send(start); hello();
  }
  function follow(m: Msg) {
    if (m.id === id && g.phase !== 'menu') return; const k = ui.modes.find(k => k.id === m.mode); if (!k || !k.targets.includes(m.target as number) || ![6, 10, 15].includes(m.reds as number) || !isGuide(m.guide)) return;
    const me = m.me === 0 ? 0 : 1, c: Cfg = { mode: k.id, opp: 'online', level: 1, target: m.target as number, reds: m.reds as number, cloth: (String(m.cloth) in CLOTHS ? m.cloth : 'mavi') as ClothName, guide: m.guide, real: m.real === true }; fresh(); id = m.id as number;
    if (!g.startOnline(c, me, names(me), wire, m.turn as Msg)) return fail('Masa bilgisi okunamadı. İkiniz de en son sürümü kullanın.'); hello();
  }
  let greeted = false; const hello = () => { if (greeted) return; greeted = true; log.replaceChildren(); unread = 0; badge(); note('', `${other()} ile bağlandın. Sohbet için Enter`); note('', `Oda ayarı: ${styleName(g.guide, g.real)}`); };

  // ---- pencereler
  dlg.addEventListener('close', () => { if (wait) { wait = false; net.close(false); } });
  /** Ad kutusu: yazılan ad saklanır, bir dahaki maçta hazır gelir */
  const field = (id: string, ph: string, label: string) => `<input class="inp" id="${id}" maxlength="16" autocomplete="off" spellcheck="false" aria-label="${label}" placeholder="${ph}">`;
  const bind = (id: string, key: string) => { const e = document.getElementById(id) as HTMLInputElement | null; if (e) { e.value = nick(key); e.oninput = () => store.set(key, e.value.trim() || null); } };
  /** Maça girmeden önce: adlar, normal ya da gerçekçi oyun, nişan yardımı. Online'da oda ayarıdır ve iki oyuncuya da uygulanır. */
  function setup(c: Cfg) {
    const net = c.opp === 'online', two = c.opp === 'human', k = ui.modes.find(k => k.id === c.mode)!, old = net ? store.get<{ guide: Guide; real: boolean }>('ist.oda') : null, was = old && isGuide(old.guide) ? old : { guide: g.set.guide, real: !g.set.comp }, l0 = store.get('ist.boy');
    let real = !!was.real, on = was.guide !== 'kapali', len: Guide = on ? was.guide : isGuide(l0) && l0 !== 'kapali' ? l0 : 'kisa'; const now = (): Guide => (on ? len : 'kapali');
    open(`<h2>${net ? 'Oda ayarları' : 'Maç ayarları'}</h2><p>${c.opp === 'solo' ? `${k.name}, antrenman.` : `${k.name}, ${c.target} ${k.unit}.`}${net ? ' Seçimin ikiniz için de geçerli olur.' : ''}</p><form id="sf"><div class="row"><span>${two ? 'Oyuncular' : 'Adın'}</span><div class="nm">${field('n1', net ? 'Arkadaşının göreceği ad' : two ? '1. oyuncu' : 'Adını yaz', two ? '1. oyuncunun adı' : 'Adın')}${two ? field('n2', '2. oyuncu', '2. oyuncunun adı') : ''}</div></div><div class="row"><span>Oyun şekli</span><div class="seg" id="o0"></div></div><div class="row"><span>Nişan yardımı</span><div class="seg" id="o1"></div></div><div class="row" id="o2r"><span>Çizgi boyu</span><div class="seg" id="o2"></div></div><div id="osk"></div><p id="ot"></p><div class="btns"><button class="pri" id="d-open" autofocus>${net ? 'Odayı aç' : 'Başla'}</button><button type="button" id="d-x">Vazgeç</button></div></form>`);
    const show = () => { $('o2r').style.visibility = on ? '' : 'hidden'; $('osk').innerHTML = sketch(now(), real); $('ot').textContent = about(now(), real); };
    seg($('o0'), [[false, 'Normal'], [true, 'Gerçekçi']], () => real, v => { real = v; show(); }); seg($('o1'), [[true, 'Yardımlı'], [false, 'Yardımsız']], () => on, v => { on = v; show(); }); seg<Guide>($('o2'), [['kisa', 'Kısa'], ['uzun', 'Uzun'], ['tam', 'Tüm yol']], () => len, v => { len = v; show(); }); show();
    dlg.querySelectorAll<HTMLButtonElement>('.seg button').forEach(b => (b.type = 'button')); bind('n1', 'ist.nick'); bind('n2', 'ist.nick2'); btn('d-x', () => dlg.close());
    $<HTMLFormElement>('sf').onsubmit = e => {
      e.preventDefault(); g.snd.unlock(); const guide = now(); store.set('ist.boy', len); if (net) { store.set('ist.oda', { guide, real }); return launch({ ...c, guide, real }); }
      g.set.guide = guide; g.set.comp = !real; g.applySettings(); dlg.close(); g.start(c);
    };
  }
  function launch(c: Cfg) { cfg = c; greeted = false; open('<h2>Oda kuruluyor</h2><p id="nst">Kod hazırlanıyor</p><div class="btns"><button id="d-x">Vazgeç</button></div>'); btn('d-x', () => dlg.close()); wait = true; net.create(nick()); }
  function room() {
    if (!wait) return; const link = !framed && location.protocol === 'https:' ? `${location.origin}${location.pathname}#oda=${net.code}` : '', k = ui.modes.find(k => k.id === cfg!.mode)!;
    open(`<h2>Arkadaşını çağır</h2><p>Bu kodu arkadaşına gönder. O da menüde Online'ı seçip "Odaya katıl"a bassın.</p><output class="code">${net.code}</output><div class="btns"><button class="pri" id="d-cp">Kodu kopyala</button>${link ? '<button id="d-ln">Davet bağlantısını kopyala</button>' : ''}<button id="d-x">Vazgeç</button></div><p id="nst">Arkadaşın bekleniyor. ${k.name}, ${cfg!.target} ${k.unit}. ${styleName(cfg!.guide!, !!cfg!.real)}. İlk vuruş sende.</p>${hint}`);
    btn('d-cp', () => copy(net.code, 'd-cp')); btn('d-ln', () => copy(link, 'd-ln')); btn('d-x', () => dlg.close());
  }
  const copy = async (t: string, b: string) => { let ok = true; try { await navigator.clipboard.writeText(t); } catch { const a = document.createElement('textarea'); a.value = t; dlg.append(a); a.select(); ok = document.execCommand('copy'); a.remove(); } const e = document.getElementById(b); if (e) e.textContent = ok ? 'Kopyalandı' : 'Kopyalanamadı, elle yaz'; };
  function join(code = '') {
    greeted = false; open(`<h2>Odaya katıl</h2><form id="jf"><div class="row"><span>Adın</span><div class="nm">${field('n1', 'Arkadaşının göreceği ad', 'Adın')}</div></div><input id="jc" class="code" maxlength="${CODE_LEN + 2}" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Oda kodu" placeholder="KOD"><div class="btns"><button class="pri">Bağlan</button><button type="button" id="d-x">Vazgeç</button></div></form><p id="nst">Arkadaşının gönderdiği 6 harfli kodu yaz.</p>${hint}`);
    const i = $<HTMLInputElement>('jc'); i.value = cleanCode(code); i.oninput = () => { i.value = cleanCode(i.value); }; bind('n1', 'ist.nick'); i.focus(); btn('d-x', () => dlg.close());
    $<HTMLFormElement>('jf').onsubmit = e => { e.preventDefault(); g.snd.unlock(); if (net.state === 'joining') return; if (i.value.length !== CODE_LEN) { info('Kod 6 karakter olmalı.'); return; } wait = true; info('Bağlanılıyor'); net.join(i.value, nick()); };
  }
  const tag = new URLSearchParams(location.hash.slice(1)).get('oda');

  // ---- sohbet: kapalıyken gelen mesaj küçük bir bildirimdir
  const panel = $('chat'), log = $('clog'), inp = $<HTMLInputElement>('cin'), pops = $('chatn'), count = $('unread'); let unread = 0;
  const badge = () => { count.hidden = !unread; count.textContent = unread > 9 ? '9+' : String(unread); };
  const line = (who: string, x: string) => { const p = document.createElement('p'); if (who) { const b = document.createElement('b'); b.textContent = who; p.append(b, ' '); } p.append(x); return p; };
  function note(who: string, x: string) { const p = line(who, x); p.onclick = () => chat(true); pops.append(p); while (pops.children.length > 3) pops.firstElementChild!.remove(); setTimeout(() => p.classList.add('out'), 5200); setTimeout(() => p.remove(), 5600); }
  const add = (who: string, x: string, mine: boolean) => { const p = line(who, x); p.className = mine ? 'me' : ''; log.append(p); while (log.children.length > 200) log.firstElementChild!.remove(); log.scrollTop = log.scrollHeight; };
  function said(x: string) { x = x.trim(); if (!x) return; add(other(), x, false); g.snd.play('ui', 0.35); if (panel.hidden) { unread++; badge(); note(other(), x); } }
  function chat(on: boolean) { panel.hidden = !on; if (on) { unread = 0; badge(); pops.replaceChildren(); log.scrollTop = log.scrollHeight; inp.focus(); } else inp.blur(); }
  $<HTMLFormElement>('cform').onsubmit = e => { e.preventDefault(); const x = inp.value.trim().slice(0, 160); if (!x) return chat(false); if (!net.send({ t: 'chat', x })) { add('', 'Gönderilemedi, bağlantı yok', false); return; } add(nick() || 'Sen', x, true); inp.value = ''; };
  inp.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); chat(false); } });
  btn('b-chat', () => chat(!!panel.hidden)); btn('c-x', () => chat(false));
  addEventListener('pagehide', () => { if (net.state === 'up') net.close(); });

  return {
    setup, join, chat, invited: cleanCode(tag ?? '').length === CODE_LEN ? cleanCode(tag ?? '') : '',
    /** Maç bitti penceresindeki rövanş düğmesi: iki taraf da basınca başlar */
    again() { if (meAgain) return; meAgain = true; net.send({ t: 'again', id }); if (peAgain && net.host) return begin(g.me ? 0 : 1); const b = document.getElementById('d-re') as HTMLButtonElement | null; if (b) { b.textContent = `${other()} bekleniyor`; b.disabled = true; } },
    wants: () => (peAgain ? `${other()} rövanş istiyor` : ''),
    phase() { const on = g.cfg.opp === 'online' && g.phase !== 'menu'; $('b-chat').hidden = !on; if (!on) { chat(false); pops.replaceChildren(); bar.hidden = true; if (net.state !== 'idle' && !wait) net.close(); } document.title = on && g.phase === 'aim' && document.hidden ? 'Sıra sende, Istaka 3D' : 'Istaka 3D'; },
  };
}
