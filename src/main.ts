import { lobby, styleName } from './lobby';
import * as THREE from 'three';
import { Game, store, type Cfg, type Guide, type Settings } from './game';
import { CLOTHS, type ClothName, type Quality } from './render/gfx';
import { LEVELS } from './ai/ai';
import { Carom, EightBall, NineBall, Snooker, type ModeId } from './rules/rules';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const MODES: { id: ModeId; name: string; table: string; desc: string; targets: number[]; def: number; unit: string }[] = [
  { id: 'uc-bant', name: 'Üç bant', table: '2,84 m karambol', desc: 'İki topa da değ, ama ikincisine varmadan en az üç bant yap. Karambolün en zoru.', targets: [10, 15, 25, 40], def: 15, unit: 'sayı' },
  { id: 'tek-bant', name: 'Tek bant', table: '2,84 m karambol', desc: 'İkinci topa değmeden önce en az bir bant gerekir. Üç banda geçiş için ideal.', targets: [15, 25, 50], def: 15, unit: 'sayı' },
  { id: 'serbest', name: 'Serbest', table: '2,84 m karambol', desc: 'Bant şartı yok. İki topa da değen her vuruş bir sayı, topları bir arada tutmaya çalış.', targets: [25, 50, 100], def: 25, unit: 'sayı' },
  { id: 'dort-top', name: 'Dört top', table: '2,54 m karambol', desc: 'İki kırmızıya da değ, rakibin topuna dokunma. Dokunursan bir sayı kaybedersin.', targets: [10, 20, 40], def: 10, unit: 'sayı' },
  { id: 'sekiz', name: '8 top', table: '9 ft havuz', desc: 'Düzler ya da çizgililer senin grubun. Hepsini düşür, sonra siyahı seçtiğin cebe gönder.', targets: [1, 3, 5, 7], def: 3, unit: 'raund' },
  { id: 'dokuz', name: '9 top', table: '9 ft havuz', desc: 'Her vuruşta masadaki en küçük numaraya önce değ. 9 numarayı kuralına uygun düşüren raundu alır.', targets: [1, 3, 5, 7], def: 3, unit: 'raund' },
  { id: 'snooker', name: 'Snooker', table: '12 ft snooker', desc: 'Bir kırmızı, bir renk. Kırmızılar bitince renkler sırayla. Serbest top ve tekrar oynatma kuralları dahil.', targets: [1, 2, 3, 5], def: 1, unit: 'frame' },
];
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const wait = (ms = 0) => new Promise(r => setTimeout(r, ms));
const frameP = () => new Promise(r => requestAnimationFrame(() => r(0)));

async function boot() {
  const bar = $('loadbar'), msg = $('loadmsg');
  const step = async (p: number, t: string) => { bar.style.width = p + '%'; msg.textContent = t; await frameP(); await wait(10); };
  await step(8, 'Yazı tipleri yükleniyor');
  try { await Promise.race([Promise.all(['800 40px "Sofia Sans Extra Condensed"', '700 40px "Sofia Sans Variable"'].map(f => document.fonts.load(f, 'AğİşÇ8'))), wait(2500)]); } catch { /* yedek yazı tipi */ }
  await step(22, 'Dokular örülüyor');
  let g: Game;
  try { g = new Game($<HTMLCanvasElement>('gl')); } catch (e) { msg.textContent = 'Bu cihazda WebGL 2 açılamadı. Tarayıcında donanım hızlandırmayı açıp yeniden dene.'; console.error(e); return; }
  g.hooks = ui(g);
  await step(48, 'Masa kuruluyor'); g.preview();
  await step(66, 'Işık ve gölgeler derleniyor');
  try { await g.gfx.r.compileAsync(g.gfx.scene, g.gfx.cam); } catch { /* ilk karede derlenir */ }
  await step(92, 'Son dokunuşlar'); g.gfx.resize(innerWidth, innerHeight); g.gfx.render(0);
  $('load').style.opacity = '0'; setTimeout(() => $('load').remove(), 520); $('menu').hidden = false;
  let last = performance.now(); const loop = (t: number) => { const dt = (t - last) / 1000; last = t; try { g.tick(Math.max(0.001, dt), t / 1000); } catch (e) { console.error(e); } requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  (window as unknown as { game: Game }).game = g;
}

function ui(g: Game) {
  const canvas = $<HTMLCanvasElement>('gl'), dlg = $<HTMLDialogElement>('dlg'), dc = $('dlgc');
  const cfg: Cfg = { ...g.cfg }; let toastT = 0; const desk = new URLSearchParams(location.search).has('masaustu');
  if (desk) { const q = document.createElement('button'); q.textContent = 'Çık'; q.onclick = () => window.close(); document.querySelector('.lnk')!.append(q); }
  const seg = <T,>(el: HTMLElement, items: [T, string, string?][], get: () => T, set: (v: T) => void) => {
    el.innerHTML = ''; for (const [v, t, c] of items) { const b = document.createElement('button'); b.textContent = t; if (c) { b.style.setProperty('--c', c); b.title = t; } b.setAttribute('aria-pressed', String(get() === v)); b.onclick = () => { g.snd.unlock(); g.snd.play('ui', 0.3); set(v); el.querySelectorAll('button').forEach((q, i) => q.setAttribute('aria-pressed', String(items[i][0] === get()))); }; el.append(b); }
  };
  // ---- menü
  const mode = () => MODES.find(m => m.id === cfg.mode)!;
  const drawMenu = () => {
    const m = mode(); $('modes').innerHTML = '';
    for (const k of MODES) { const b = document.createElement('button'); b.innerHTML = `<b>${k.name}</b><small>${k.table}</small>`; b.setAttribute('aria-pressed', String(k.id === cfg.mode)); b.onclick = () => { if (cfg.mode === k.id) return; g.snd.unlock(); g.snd.play('ui', 0.3); cfg.mode = k.id; cfg.target = k.def; if (k.id === 'snooker' && cfg.cloth === 'mavi') cfg.cloth = 'yesil'; else if (k.id !== 'snooker' && cfg.cloth === 'yesil') cfg.cloth = 'mavi'; g.cfg = { ...cfg }; drawMenu(); requestAnimationFrame(() => g.preview()); }; $('modes').append(b); }
    if (!m.targets.includes(cfg.target)) cfg.target = m.def;
    $('mdesc').textContent = m.desc;
    seg<Cfg['opp']>($('s-opp'), [['ai', 'Bilgisayar'], ['online', 'Online'], ['human', 'Aynı ekran'], ['solo', 'Antrenman']], () => cfg.opp, v => { cfg.opp = v; vis(); });
    seg($('s-lv'), LEVELS.map((l, i) => [i, l.name] as [number, string]), () => cfg.level, v => (cfg.level = v));
    seg($('s-tg'), m.targets.map(t => [t, `${t} ${m.unit}`] as [number, string]), () => cfg.target, v => (cfg.target = v));
    seg($('s-rd'), [[15, '15'], [10, '10'], [6, '6']], () => cfg.reds, v => { cfg.reds = v; g.cfg = { ...cfg }; g.preview(); });
    seg($('s-cl'), (Object.keys(CLOTHS) as ClothName[]).map(k => [k, CLOTHS[k].name, CLOTHS[k].hex] as [ClothName, string, string]), () => cfg.cloth, v => { cfg.cloth = v; g.setCloth(v); });
    vis();
  };
  const vis = () => { $('r-lv').hidden = cfg.opp !== 'ai'; $('r-tg').hidden = cfg.opp === 'solo'; $('r-rd').hidden = cfg.mode !== 'snooker'; const on = cfg.opp === 'online'; $('join').hidden = !on; $('start').textContent = on ? 'Oda kur' : 'Oyuna başla'; $('resume').hidden = on || !store.get('ist.match'); };
  drawMenu();
  $('start').onclick = () => { g.snd.unlock(); lb.setup({ ...cfg }); };
  $('join').onclick = () => { g.snd.unlock(); lb.join(); };
  $('resume').onclick = () => { g.snd.unlock(); if (!g.resume()) vis(); };
  $('m-help').onclick = () => help(); $('m-set').onclick = () => settings();

  // ---- pencereler
  const open = (html: string) => { dc.innerHTML = html; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; };
  const btn = (id: string, f: () => void) => { const b = document.getElementById(id); if (b) b.onclick = f; };
  const lb = lobby(g, { dlg, open, btn, seg, modes: MODES }), online = () => g.cfg.opp === 'online' && g.phase !== 'menu';
  if (lb.invited) { cfg.opp = 'online'; drawMenu(); setTimeout(() => lb.join(lb.invited), 700); }
  const help = () => {
    open(`<h2>Nasıl oynanır</h2><table>
    <tr><th>Nişan</th><td>Fareyi basılı tutup sürükle ya da hedefe tıkla. <kbd>Shift</kbd> basılıyken fareyi oynatmak ince ayar yapar, sağda topun neresine değeceğin görünür. <kbd>←</kbd> <kbd>→</kbd> da olur.</td></tr>
    <tr><th>Vuruş</th><td><kbd>Ctrl</kbd> basılı tut, fareyi geri çekip ileri it. Istaka topa değince vurur, sertliği farenin hızı belirler. <kbd>Ctrl</kbd> bırakılırsa vuruş iptal olur.</td></tr>
    <tr><th>Faresiz vuruş</th><td><kbd>Boşluk</kbd> basılı tut, güç dolsun, bırakınca vurur. Ya da gücü çubuktan ayarlayıp <kbd>Enter</kbd> veya Vur. Online maçta Enter sohbeti açar, vuruş için Vur ya da Boşluk.</td></tr>
    <tr><th>Falso</th><td><kbd>Ctrl</kbd> basılıyken sol tuşu da basılı tut ve fareyi oynat, vuruş noktası bilyenin yanında büyür. <kbd>V</kbd> + fare, sağ alttaki top ve <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> da olur. Üst: takip, alt: çekme, yan: bantta açı değişir. Kırmızı halkanın dışı ıska riski.</td></tr>
    <tr><th>Istaka eğimi</th><td><kbd>Q</kbd> <kbd>E</kbd> ya da mavi çubuk. Dik ıstaka ve yan falso masse yapar, dik ve sert vuruş topu zıplatır.</td></tr>
    <tr><th>Kamera</th><td><kbd>C</kbd> değiştir, <kbd>T</kbd> tepeden, <kbd>Y</kbd> vurduktan sonra tepeden (aç, kapat), tekerlek yakınlaştır, sağ tuşla etrafına bak. Rakip oynarken de çalışır, seçtiğin açı sonraki sıralarında hatırlanır.</td></tr>
    <tr><th>Oyun şekli</th><td>Maça girerken seçilir. Yardımlı oyunda çizgiler görünür. Gerçekçi oyunda yan falso topu gerçekteki gibi saptırır, istersen yine yardımlı oynarsın.</td></tr>
    <tr><th>Online</th><td>Biriniz menüde Online'ı seçip Oda kur'a basar, oyun şeklini seçer. Çıkan kodu diğeri Odaya katıl'a yazar. Maçta <kbd>Enter</kbd> sohbeti açar.</td></tr>
    <tr><th>Diğer</th><td><kbd>R</kbd> tekrar izle, <kbd>F</kbd> hızlandır, <kbd>Z</kbd> antrenmanda geri al, <kbd>Esc</kbd> menü${desk ? ', <kbd>F11</kbd> tam ekranı açar ve kapatır' : ''}.</td></tr></table>
    <p>Yan falso, topu ıstakanın baktığı yönden biraz saptırır. Oyun ıstakayı kendiliğinden azıcık çevirir, top yine nişan aldığın yere gider. Bunu kendin yapmak istersen maça girerken Gerçekçi'yi ya da Ayarlar'da Falso sapması: Gerçekçi'yi seç.</p><div class="btns"><button class="pri" id="d-ok">Tamam</button></div>`);
    btn('d-ok', () => dlg.close());
  };
  const settings = () => {
    open(`<h2>Ayarlar</h2><div class="row"><span>Grafik</span><div class="seg" id="q1"></div></div>${online() ? `<div class="row"><span>Oyun şekli</span><span>${styleName(g.guide, g.real)}. Odayı kuran seçti.</span></div>` : '<div class="row"><span>Nişan yardımı</span><div class="seg" id="q2"></div></div>'}<div class="row"><span>Vurduktan sonra</span><div class="seg" id="q3"></div></div><div class="row"><span>Top yolları</span><div class="seg" id="q4"></div></div>${online() ? '' : '<div class="row"><span>Falso sapması</span><div class="seg" id="q11"></div></div>'}<div class="row"><span>Falso noktaları</span><div class="seg" id="q5"></div></div><div class="row"><span>Akıcılık önceliği</span><div class="seg" id="q6"></div></div>${!desk && document.fullscreenEnabled ? '<div class="row"><span>Tam ekran</span><div class="seg" id="q9"></div></div>' : ''}<div class="row"><label for="q7">Ses</label><input type="range" id="q7" min="0" max="1" step="0.05" value="${g.set.volume}"></div><div class="row"><label for="q10">Ctrl vuruş sertliği</label><input type="range" id="q10" min="0.4" max="2.4" step="0.1" value="${g.set.stroke}"></div><div class="row"><label for="q8">Nişan hızı</label><input type="range" id="q8" min="0.3" max="2" step="0.1" value="${g.set.sens}"></div>
    <p>Akıcılık önceliği açıkken kare hızı düşerse çözünürlük kendiliğinden azalır. Güçlü ekran kartında Ultra seçip kapatabilirsin.</p><div class="btns"><button class="pri" id="d-ok">Tamam</button></div>`);
    const s = <K extends keyof Settings>(id: string, k: K, it: [Settings[K], string][]) => seg($(id), it, () => g.set[k], v => { g.set[k] = v; g.applySettings(); });
    seg<Quality>($('q1'), [['dusuk', 'Düşük'], ['orta', 'Orta'], ['yuksek', 'Yüksek'], ['ultra', 'Ultra']], () => g.set.quality, v => { g.set.quality = v; g.set.picked = true; g.applySettings(); }); if ($('q2')) s('q2', 'guide', [['kapali', 'Kapalı'], ['kisa', 'Kısa'], ['uzun', 'Uzun'], ['tam', 'Tüm yol']] as [Guide, string][]);
    s('q3', 'shotCam', [['genel', 'Genel'], ['takip', 'Topu izle'], ['sabit', 'Sabit'], ['ust', 'Tepeden']]); s('q4', 'trails', [[true, 'Göster'], [false, 'Gizle']]); if ($('q11')) s('q11', 'comp', [[true, 'Nişanı koru'], [false, 'Gerçekçi']]); s('q5', 'spots', [[true, 'Var'], [false, 'Yok']]); s('q6', 'auto', [[true, 'Açık'], [false, 'Kapalı']]);
    $<HTMLInputElement>('q7').oninput = e => { g.set.volume = +(e.target as HTMLInputElement).value; g.applySettings(); }; $<HTMLInputElement>('q10').oninput = e => { g.set.stroke = +(e.target as HTMLInputElement).value; g.applySettings(); }; $<HTMLInputElement>('q8').oninput = e => { g.set.sens = +(e.target as HTMLInputElement).value; g.applySettings(); };
    if ($('q9')) seg($('q9'), [[true, 'Açık'], [false, 'Kapalı']], () => !!document.fullscreenElement, v => { if (v) void document.documentElement.requestFullscreen().catch(() => {}); else void document.exitFullscreen().catch(() => {}); });
    btn('d-ok', () => dlg.close());
  };
  const statTable = () => {
    const R = g.rules, [a, b] = R.stats, solo = g.cfg.opp === 'solo', row = (t: string, x: string | number, y: string | number) => `<tr><td>${t}</td><td class="n">${x}</td>${solo ? '' : `<td class="n">${y}</td>`}</tr>`, avg = (s: typeof a) => (s.points / Math.max(1, s.innings)).toFixed(3).replace('.', ','), pct = (s: typeof a) => s.shots ? '%' + Math.round((100 * Math.min(s.pots, s.shots)) / s.shots) : '-';
    let h = `<table><tr><th></th><th class="n">${esc(g.names[0])}</th>${solo ? '' : `<th class="n">${esc(g.names[1])}</th>`}</tr>`;
    if (R instanceof Carom) h += row('Sayı', a.points, b.points) + row('Istaka', a.innings, b.innings) + row('Ortalama', avg(a), avg(b)) + row('En iyi seri', a.best, b.best);
    else { h += row(R instanceof Snooker ? 'Frame' : 'Raund', a.racks, b.racks); if (R instanceof Snooker) h += row('En yüksek seri', a.best, b.best); h += row('Vuruş', a.shots, b.shots) + row('İsabet', pct(a), pct(b)); }
    return h + row('Faul', a.fouls, b.fouls) + '</table>';
  };
  const pause = () => {
    const snk = g.rules instanceof Snooker && g.cfg.opp !== 'solo' && (!online() || g.phase === 'aim');
    open(`<h2>${mode2().name}</h2>${statTable()}<div class="btns"><button class="pri" id="d-go">Devam et</button><button id="d-set">Ayarlar</button>${g.cfg.opp === 'solo' ? '<button id="d-rack">Yeniden diz</button>' : ''}${snk ? '<button id="d-con">Frame\'i bırak</button>' : ''}<button id="d-menu">${online() ? 'Maçtan ayrıl' : 'Ana menü'}</button>${desk ? '<button id="d-quit">Oyundan çık</button>' : ''}</div>`);
    btn('d-quit', () => { g.save(); window.close(); }); btn('d-go', () => dlg.close()); btn('d-set', settings); btn('d-rack', () => { dlg.close(); g.rackAgain(); }); btn('d-con', () => { dlg.close(); g.concede(); }); btn('d-menu', () => { dlg.close(); g.save(); g.toMenu(); });
  };
  const mode2 = () => MODES.find(m => m.id === g.cfg.mode)!;
  btn('b-menu', pause); btn('b-help', help); btn('b-rep', () => (g.phase === 'replay' ? g.endReplay() : g.replay())); btn('b-undo', () => g.undoShot());
  const cam = (m: 'istaka' | 'ust' | 'serbest') => { g.resetView(); g.rig.mode = m; g.rig.yawOff = 0; $('b-top').setAttribute('aria-pressed', String(m === 'ust')); };
  const cycle = () => cam(g.rig.mode === 'istaka' ? 'serbest' : g.rig.mode === 'serbest' ? 'ust' : 'istaka');
  btn('b-cam', cycle); btn('b-top', () => cam(g.rig.mode === 'ust' ? 'istaka' : 'ust')); btn('fire', () => g.shoot()); btn('fast', () => { g.fast = !g.fast; $('fast').textContent = g.fast ? 'Normal hız' : 'Hızlandır'; });

  // ---- vuruş denetimleri
  const near = $('near'), tipz = $('tipz'), nx = near.querySelector('canvas')!.getContext('2d')!;
  const face = (x: CanvasRenderingContext2D) => {
    const W = 240, c = 120, r = 112; x.setTransform(x.canvas.width / W, 0, 0, x.canvas.width / W, 0, 0); x.clearRect(0, 0, W, W); const gr = x.createRadialGradient(c - 38, c - 46, 10, c, c, r); gr.addColorStop(0, '#fffdf4'); gr.addColorStop(0.55, '#efe6cf'); gr.addColorStop(1, '#a89c7e'); x.fillStyle = gr; x.beginPath(); x.arc(c, c, r, 0, 7); x.fill();
    x.lineWidth = 1.5; x.strokeStyle = '#14171c55'; x.beginPath(); x.moveTo(c - r, c); x.lineTo(c + r, c); x.moveTo(c, c - r); x.lineTo(c, c + r); x.stroke(); for (const k of [0.2, 0.4]) { x.beginPath(); x.arc(c, c, r * k, 0, 7); x.stroke(); }
    x.lineWidth = 3; x.strokeStyle = '#c4161c'; x.beginPath(); x.arc(c, c, r * 0.56, 0, 7); x.stroke();
    const px = c + g.a * r, py = c - g.b * r; x.fillStyle = '#1d6fb5'; x.beginPath(); x.arc(px, py, r * 0.19, 0, 7); x.fill(); x.lineWidth = 4; x.strokeStyle = '#fff'; x.stroke();
  };
  const faces = [$<HTMLCanvasElement>('spinc'), tipz.querySelector('canvas')!].map(c => c.getContext('2d')!);
  const drawSpin = () => {
    faces.forEach(face);
    const q = (v: number, p: string, n: string) => Math.abs(v) < 0.03 ? '' : `${v > 0 ? p : n} ${Math.round(Math.abs(v) * 100)}`; tipz.querySelector('b')!.textContent = $('spinl').textContent = [q(g.b, 'Üst', 'Alt'), q(g.a, 'Sağ', 'Sol')].filter(Boolean).join(', ') || 'Merkez';
  };
  /** Shift göstergesi: hedef top bilyenin geldiği yönden, üstünde bilyenin değeceği yer */
  const drawNear = () => {
    if (!near.classList.contains('on')) return; const n = g.near, r = 100, cx = 280, cy = 140, x = nx, T = near.querySelector('b')!, U = near.querySelector('small')!; x.clearRect(0, 0, 560, 280);
    if (!n) { T.textContent = 'Önünde top yok'; U.textContent = 'Bilye hiçbir topa değmiyor'; return; }
    const d = g.rules.balls[n.i], disc = (px: number, k = r) => { x.beginPath(); x.arc(px, cy, k, 0, 7); };
    x.save(); disc(cx); x.clip(); x.fillStyle = d.stripe ? '#efe6cf' : d.color; x.fillRect(cx - r, cy - r, 2 * r, 2 * r); if (d.stripe) { x.fillStyle = d.color; x.fillRect(cx - r, cy - r * 0.55, 2 * r, r * 1.1); }
    if (d.num) { x.fillStyle = '#f5efdf'; disc(cx, r * 0.36); x.fill(); x.fillStyle = '#14171c'; x.font = '700 44px "Sofia Sans Variable", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(d.num), cx, cy + 3); }
    const s = x.createRadialGradient(cx - 34, cy - 44, 6, cx, cy, r); s.addColorStop(0, '#fff9'); s.addColorStop(0.3, '#fff1'); s.addColorStop(0.7, '#0001'); s.addColorStop(1, '#000a'); x.fillStyle = s; x.fillRect(cx - r, cy - r, 2 * r, 2 * r); x.restore();
    const gx = cx - n.s * 2 * r; disc(gx); x.fillStyle = '#fffaeb4d'; x.fill(); x.lineWidth = 4; x.strokeStyle = '#fffaeb'; x.stroke(); x.lineWidth = 2; x.setLineDash([8, 7]); x.beginPath(); x.moveTo(gx, 14); x.lineTo(gx, 266); x.stroke(); x.setLineDash([]);
    disc(cx - n.s * r, 11); x.fillStyle = '#1d6fb5'; x.fill(); x.lineWidth = 4; x.strokeStyle = '#fff'; x.stroke();
    const k = 1 - Math.abs(n.s), nm = k > 0.96 ? 'Tam top' : Math.abs(k - 0.75) < 0.035 ? 'Üç çeyrek' : Math.abs(k - 0.5) < 0.035 ? 'Yarım top' : Math.abs(k - 0.25) < 0.035 ? 'Çeyrek top' : k < 0.1 ? 'Çok ince' : '';
    T.textContent = `%${Math.round(k * 100)} kalınlık`; U.textContent = [nm, k > 0.96 ? '' : n.s > 0 ? 'solundan' : 'sağından', n.banks ? `${n.banks} bant sonra` : ''].filter(Boolean).join(', ') || 'Ortadan';
  };
  const cueAt = new THREE.Vector3(); let zoomed = '';
  /** Ctrl ve V ile vuruş noktası bilyenin yanında, Shift ile kalınlık sağda açılır */
  const zooms = () => {
    const ok = g.phase === 'aim' && !dlg.open && !g.badPlace, tz = ok && (!!g.man || held.has('KeyV')), nr = ok && !tz && g.guide !== 'kapali' && (held.has('ShiftLeft') || held.has('ShiftRight') || held.has('ArrowLeft') || held.has('ArrowRight')), k = `${tz}${nr}${!!g.man}`;
    if (k !== zoomed) { zoomed = k; tipz.classList.toggle('on', tz); near.classList.toggle('on', nr); document.body.classList.toggle('ctrl', !!g.man); tipz.querySelector('small')!.hidden = !g.man; if (nr) drawNear(); }
    if (!tz) return; const c = g.rules.cueBall() * 3, R = g.rules.spec.R, w = tipz.offsetWidth, h = tipz.offsetHeight; cueAt.set(g.st.pos[c], R, g.st.pos[c + 2]); const D = cueAt.distanceTo(g.gfx.cam.position), br = R / D / Math.tan(g.gfx.cam.fov * Math.PI / 360) * innerHeight / 2; cueAt.project(g.gfx.cam);
    const bx = (cueAt.x + 1) / 2 * innerWidth, by = (1 - cueAt.y) / 2 * innerHeight; let l = bx + br + 26; if (l + w > innerWidth - 250) l = bx - br - 26 - w;
    tipz.style.transform = `translate(${Math.round(Math.max(64, Math.min(innerWidth - w - 8, l)))}px,${Math.round(Math.max(110, Math.min(innerHeight - h - 8, by - w / 2)))}px)`;
  };
  const dragOn = (el: HTMLElement, f: (e: PointerEvent, r: DOMRect) => void) => { el.addEventListener('pointerdown', e => { if (g.phase !== 'aim') return; e.preventDefault(); g.snd.unlock(); el.setPointerCapture(e.pointerId); f(e, el.getBoundingClientRect()); }); el.addEventListener('pointermove', e => { if (el.hasPointerCapture(e.pointerId)) f(e, el.getBoundingClientRect()); }); };
  dragOn($('spin'), (e, r) => g.setSpin(((e.clientX - r.left) / r.width - 0.5) * 2 * (120 / 112), -((e.clientY - r.top) / r.height - 0.5) * 2 * (120 / 112)));
  $('spin').addEventListener('dblclick', () => g.setSpin(0, 0));
  dragOn($('power'), (e, r) => g.setPower(1 - (e.clientY - r.top) / r.height)); dragOn($('elev'), (e, r) => g.setElev((1 - (e.clientY - r.top) / r.height) * 1.4));
  const drawPower = () => { const p = g.man ? (g.man.v > 0 ? g.powerOf(g.strokeSpeed(g.man.v)) : 0) : g.charge >= 0 ? g.charge : g.power, el = $('power'); (el.children[0] as HTMLElement).style.height = p * 100 + '%'; (el.children[1] as HTMLElement).textContent = '%' + Math.round(p * 100); el.setAttribute('aria-valuenow', String(Math.round(p * 100))); };
  const drawElev = () => { const d = (g.theta * 180) / Math.PI, el = $('elev'); (el.children[0] as HTMLElement).style.height = (g.theta / 1.4) * 100 + '%'; (el.children[1] as HTMLElement).innerHTML = `Eğim<br>${Math.round(d)}°`; el.setAttribute('aria-valuenow', String(Math.round(d))); };

  // ---- masa üzerinde fare / dokunma
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
  const setRay = (e: PointerEvent) => { ndc.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); ray.setFromCamera(ndc, g.gfx.cam); };
  const onTable = (e: PointerEvent, y = 0) => { setRay(e); pl.constant = -y; return ray.ray.intersectPlane(pl, hit); };
  const pick = (e: PointerEvent, k = 1.5) => { setRay(e); let b = -1, bd = 1e9; const R = g.rules.spec.R, o = ray.ray.origin, d = ray.ray.direction; for (let i = 0; i < g.rules.n; i++) { if (!g.st.on[i]) continue; const px = g.st.pos[i * 3] - o.x, py = R - o.y, pz = g.st.pos[i * 3 + 2] - o.z, t = px * d.x + py * d.y + pz * d.z, q = Math.sqrt(Math.max(0, px * px + py * py + pz * pz - t * t)); if (q < R * k + t * 0.004 && t < bd) { bd = t; b = i; } } return b; };
  const ptr = new Map<number, { x: number; y: number }>(); let moved = 0, btnN = 0, pinch = 0;
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    g.snd.unlock(); (document.activeElement as HTMLElement | null)?.blur?.(); canvas.setPointerCapture(e.pointerId); ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0; btnN = e.ctrlKey && e.button === 0 ? -1 : e.button; if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
    if (g.man) g.manRest(); if (g.phase !== 'aim' || btnN < 0) return;
    if (ptr.size === 1 && e.button === 0) { const i = pick(e); if (i >= 0 && g.movable(i)) { g.dragBall = i; } } else if (ptr.size === 2) g.dragBall = -1;
  });
  canvas.addEventListener('pointermove', e => {
    const p = ptr.get(e.pointerId); if (!p) { if (g.phase === 'aim' && e.pointerType === 'mouse') { const i = pick(e, 1.1); canvas.style.cursor = i >= 0 && g.movable(i) ? 'grab' : 'default'; } return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; moved += Math.abs(dx) + Math.abs(dy); if (g.phase === 'menu' || g.phase === 'over') return;
    if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) zoom(pinch / d); pinch = d; return; }
    if (g.dragBall >= 0) { if (moved > 4 && onTable(e, g.rules.spec.R)) { g.tryPlace(g.dragBall, hit.x, hit.z); } return; }
    const rig = g.rig; if (g.view || g.phase === 'replay' || g.phase !== 'aim' && rig.mode !== 'serbest') { if (moved > 3) { g.looking = true; canvas.style.cursor = 'grabbing'; g.look(dx, dy); } return; }
    if (btnN < 0) return; if (rig.mode === 'serbest' && btnN !== 0 || rig.mode === 'serbest' && g.phase !== 'aim') { rig.free.yaw += dx * 0.005; rig.free.pitch = Math.max(0.05, Math.min(1.45, rig.free.pitch + dy * 0.004)); return; }
    if (btnN === 2 || btnN === 1) { rig.yawOff += dx * 0.005; rig.pitch = Math.max(0.09, Math.min(1.35, rig.pitch + dy * 0.004)); return; }
    if (g.phase !== 'aim' || moved < 4) return;
    if (rig.mode === 'ust') { if (onTable(e)) g.aimAt(hit.x, hit.z); return; }
    const f = (e.shiftKey ? 0.12 : 1) * g.set.sens; g.aim(dx * 0.0021 * f * Math.min(1.2, 0.45 + rig.dist * 0.5)); if (rig.mode === 'istaka') rig.pitch = Math.max(0.09, Math.min(1.35, rig.pitch + dy * 0.0026)); else { rig.free.pitch = Math.max(0.05, Math.min(1.45, rig.free.pitch + dy * 0.003)); }
  });
  const up = (e: PointerEvent) => {
    if (!ptr.delete(e.pointerId)) return; const was = g.dragBall; g.dragBall = -1; if (was >= 0) g.markDirty(); if (g.looking && !ptr.size) { g.lookEnd(); canvas.style.cursor = 'default'; score(); return; } if (g.phase === 'replay') { g.endReplay(); return; } if (g.phase !== 'aim' || e.ctrlKey || moved > 6 || btnN !== 0 || e.type === 'pointercancel') return;
    if (g.rules.needCall(g.st) && onTable(e, g.rules.spec.railTop)) { const p = g.rules.spec.pockets.find(p => Math.hypot(p.x - hit.x, p.z - hit.z) < 0.12); if (p) { g.setCall(p.id); return; } }
    const i = pick(e); if (i >= 0 && i !== g.rules.cueBall()) { g.aimAt(g.st.pos[i * 3], g.st.pos[i * 3 + 2]); g.nominate(i); } else if (i < 0 && onTable(e)) { const S = g.rules.spec; if (Math.abs(hit.x) < S.L / 2 + 0.2 && Math.abs(hit.z) < S.W / 2 + 0.2) g.aimAt(hit.x, hit.z); }
  };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  const zoom = (k: number) => { const r = g.rig; if (g.view || g.phase === 'replay' || !['aim', 'menu', 'over'].includes(g.phase) && r.mode === 'istaka') g.lookZoom(k); else if (r.mode === 'serbest') r.free.dist = Math.max(0.7, Math.min(5, r.free.dist * k)); else r.dist = Math.max(0.32, Math.min(2.8, r.dist * k)); };
  canvas.addEventListener('wheel', e => { e.preventDefault(); if (e.shiftKey && g.phase === 'aim') g.setPower(g.power - Math.sign(e.deltaY || e.deltaX) * 0.02); else zoom(Math.exp(Math.sign(e.deltaY) * 0.09)); }, { passive: false });

  // ---- Carom3D usulü fare: Ctrl vuruş, Ctrl + sol tuş vuruş noktası, Shift ince nişan, V falso. Düğmeye basmak gerekmez.
  let px = NaN, py = NaN, spent = false, tipDrag = false; const fine = matchMedia('(pointer:fine)').matches; const cur = (n: string) => { document.body.style.cursor = n; canvas.style.cursor = n || 'default'; };
  const lose = () => { px = py = NaN; };
  addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return; if (!e.ctrlKey) { spent = false; if (g.man) g.manEnd(); }
    if (g.phase !== 'aim' || dlg.open) { px = e.clientX; py = e.clientY; return; }
    if (e.ctrlKey && !g.man && !spent && g.canShoot && !(document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'text')) { g.manBegin(); if (g.man) cur('none'); }
    if (g.man && e.buttons & 6) { px = e.clientX; py = e.clientY; g.manRest(); return; } // sağ tuş: bakış
    if (g.man && e.buttons & 1) { if (!Number.isNaN(px)) g.setSpin(g.a + (e.clientX - px) * 0.006, g.b - (e.clientY - py) * 0.006); px = e.clientX; py = e.clientY; tipDrag = true; e.stopImmediatePropagation(); return; }
    if (g.man) {
      if (tipDrag) { tipDrag = false; g.manRest(); }
      const L = e.getCoalescedEvents?.() ?? []; for (const q of L.length ? L : [e]) { if (!Number.isNaN(py)) g.manMove(q.clientY - py, q.timeStamp); px = q.clientX; py = q.clientY; if (!g.man) { spent = true; cur(''); break; } }
      px = e.clientX; py = e.clientY; e.stopImmediatePropagation(); return;
    }
    const dx = e.clientX - px, dy = e.clientY - py; px = e.clientX; py = e.clientY; if (Number.isNaN(dx) || e.buttons) return;
    if (held.has('KeyV')) { g.setSpin(g.a + dx * 0.0032, g.b - dy * 0.0032); cur('none'); } else if (e.shiftKey) { g.aim(dx * 0.00026 * g.set.sens); cur('none'); } else if (document.body.style.cursor === 'none') cur('');
  }, true);
  document.addEventListener('pointerleave', lose);

  // ---- klavye
  const held = new Set<string>();
  addEventListener('keydown', e => {
    if (dlg.open || g.phase === 'menu' || e.target instanceof HTMLInputElement) return; const k = e.code; if (e.key === 'Control') { if (!e.repeat && fine && g.phase === 'aim' && !spent) { g.manBegin(); if (g.man) cur('none'); } return; } if (e.ctrlKey || e.metaKey) return; if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter'].includes(k)) e.preventDefault(); if (e.repeat) return; held.add(k);
    if (k === 'Space') { if (g.canShoot && g.charge < 0) g.charge = 0; } else if (k === 'Enter' && online()) lb.chat(true); else if (k === 'Enter') { if (document.activeElement === document.body || document.activeElement?.id === 'power') g.shoot(); else (document.activeElement as HTMLElement).click(); }
    else if (k === 'Escape') { if (g.charge >= 0) { g.charge = -1; held.delete('Space'); drawPower(); } else if (g.phase === 'replay') g.endReplay(); else { e.preventDefault(); pause(); } }
    else if (k === 'KeyC') cycle(); else if (k === 'KeyT') cam(g.rig.mode === 'ust' ? 'istaka' : 'ust'); else if (k === 'KeyR') { if (g.phase === 'replay') g.endReplay(); else g.replay(); } else if (k === 'KeyF') g.fast = true; else if (k === 'KeyY') { const on = g.toggleTop(); if (g.phase !== 'replay') g.hooks.toast('', on ? 'Vurduktan sonra kamera tepeden bakacak' : 'Vurduktan sonra kamera normal', false, 1600); } else if (k === 'KeyH') help(); else if (k === 'KeyZ') g.undoShot(); else if (k === 'KeyX') g.setSpin(0, 0);
    else if (/^Digit[2-7]$/.test(k) && g.rules instanceof Snooker) g.nominate(g.rules.reds + +k.slice(5) - 1);
  });
  addEventListener('keyup', e => { held.delete(e.code); if (e.key === 'Control') { spent = false; g.manEnd(); } if (['Control', 'Shift', 'v', 'V'].includes(e.key)) cur(''); if (e.code === 'Space' && g.charge >= 0) { const p = Math.max(0.02, g.charge); g.charge = -1; g.shoot(p); drawPower(); } if (e.code === 'KeyF') g.fast = false; });
  addEventListener('blur', () => { held.clear(); g.charge = -1; g.manEnd(); spent = false; cur(''); });
  let lt = performance.now(); const keys = () => { const n = performance.now(), dt = Math.min(0.05, (n - lt) / 1000); lt = n; if (g.phase === 'aim' && !dlg.open && held.size) { const f = held.has('ShiftLeft') || held.has('ShiftRight') ? 0.2 : 1, H = (c: string) => (held.has(c) ? 1 : 0); const q = H('ArrowRight') - H('ArrowLeft'); if (q) g.aim(q * dt * 0.16 * f); const w = H('ArrowUp') - H('ArrowDown'); if (w) g.setPower(g.power + w * dt * 0.35 * f); const sx = H('KeyD') - H('KeyA'), sy = H('KeyW') - H('KeyS'); if (sx || sy) g.setSpin(g.a + sx * dt * 0.55 * f, g.b + sy * dt * 0.55 * f); const el = H('KeyE') - H('KeyQ'); if (el) g.setElev(Math.max(g.extra, el > 0 ? g.theta : 0) + el * dt * 0.7 * f); } zooms(); requestAnimationFrame(keys); }; requestAnimationFrame(keys);
  document.addEventListener('fullscreenchange', () => document.querySelectorAll('#q9 button').forEach((b, i) => b.setAttribute('aria-pressed', String((i === 0) === !!document.fullscreenElement))));
  addEventListener('resize', () => g.gfx.resize(innerWidth, innerHeight)); document.addEventListener('visibilitychange', () => { if (document.hidden) g.snd.rolling(0); });

  // ---- skor çubuğu
  const dot = (c: string) => `<i style="background:${c}"></i>`;
  const score = () => {
    const R = g.rules, s = g.scores(), solo = g.cfg.opp === 'solo';
    for (const i of [0, 1] as const) {
      const el = $('p' + i), st = R.stats[i], on = R.turn === i && g.phase !== 'over'; el.classList.toggle('on', on && !solo); el.hidden = solo && i === 1; $('score').classList.toggle('solo', solo);
      let n = esc(g.names[i]); if (R instanceof Carom) n = i ? n + dot(R.balls[1].color) : dot(R.balls[0].color) + n;
      el.querySelector('b')!.innerHTML = n; el.querySelector('strong')!.textContent = String(s[i]);
      const small = el.querySelector('small')!; if (R instanceof Carom) small.textContent = st.innings ? `Ort. ${(st.points / st.innings).toFixed(2).replace('.', ',')}, seri ${on ? st.run : st.best}` : `Seri ${st.run}`; else if (R instanceof Snooker) small.textContent = on && st.run ? `Seri ${st.run}` : `En iyi ${st.best}`; else if (R instanceof EightBall) small.textContent = R.group[i] === 0 ? 'Masa açık' : R.group[i] === 1 ? 'Düz toplar' : 'Çizgili toplar'; else small.textContent = R instanceof NineBall && R.streak[i] ? `${R.streak[i]} faul üst üste` : `${st.pots} top`;
    }
    const m = $('mid'); if (solo) m.innerHTML = `<b>Serbest</b>çalışma`; else if (R instanceof Snooker) m.innerHTML = `<b>${R.stats[0].racks} : ${R.stats[1].racks}</b>masada ${R.remaining(g.st)}`; else m.innerHTML = `<b>${g.cfg.target}</b>${mode2().unit}`;
    // kalan toplar veya renk seçimi
    const c = $('chips'); let h = '';
    if (R instanceof EightBall) { const p = (a: number, b: number) => { let o = ''; for (let i = a; i <= b; i++) o += `<u class="${i > 8 ? 's' : ''} ${g.st.on[i] ? '' : 'off'}" style="--c:${R.balls[i].color}"></u>`; return o; }; const l = R.group[0] === 2; h = (l ? p(9, 15) : p(1, 7)) + '<u class="sep"></u>' + p(8, 8) + '<u class="sep"></u>' + (l ? p(1, 7) : p(9, 15)); }
    else if (R instanceof NineBall) for (let i = 1; i <= 9; i++) h += `<u class="${i > 8 ? 's' : ''} ${g.st.on[i] ? '' : 'off'}" style="--c:${R.balls[i].color}"></u>`;
    else if (R instanceof Snooker && R.phase === 'color' && !g.isAI() && !g.isRemote()) for (let k = 1; k <= 6; k++) { const i = R.reds + k; h += `<button data-i="${i}" title="${R.balls[i].label} (${k + 1})" aria-label="${R.balls[i].label}" aria-pressed="${R.nominated === i}" style="--c:${R.balls[i].color}"></button>`; }
    c.innerHTML = h; c.querySelectorAll('button').forEach(b => (b.onclick = () => { const i = +b.dataset.i!; g.nominate(i); g.aimAt(g.st.pos[i * 3], g.st.pos[i * 3 + 2]); }));
    $('hint').textContent = g.phase === 'remote' ? `${g.names[1 - g.me]} nişan alıyor` : g.phase === 'think' ? 'Rakip düşünüyor' : g.phase === 'replay' ? 'Tekrar gösterimi, çıkmak için dokun' : g.phase === 'run' ? `${g.lastSpeed.toFixed(1).replace('.', ',')} m/s` : g.man ? 'Fareyi geri çek, sonra ileri it' : R.status(g.st); const tip = $('tip'), ot = ['think', 'aiaim', 'remote'].includes(g.phase); tip.hidden = !fine || !(g.phase === 'aim' && !g.man && g.manual < 3 || ot && g.looked < 2); tip.innerHTML = ot ? '<kbd>Sağ tuş</kbd> bakış açısı <kbd>Tekerlek</kbd> yakınlaştır' : '<kbd>Ctrl</kbd> + fare: vuruş <kbd>Ctrl</kbd> + sol tuş: vuruş noktası <kbd>Shift</kbd> + fare: ince nişan'; $('bands').hidden = !(R instanceof Carom && R.need > 0);
    if (R instanceof Carom) $('bands').querySelectorAll('i').forEach((q, i) => ((q as HTMLElement).hidden = i >= R.need));
    const ask = $('ask'); if (R instanceof Snooker && R.canPutBack && g.phase === 'aim' && g.cfg.opp !== 'solo') { ask.hidden = false; ask.innerHTML = '<span>Rakip faul yaptı</span><button id="a-back">Ona tekrar oynat</button>'; btn('a-back', () => g.putBack()); } else ask.hidden = true;
  };
  const phase = () => {
    lb.phase(); const p = g.phase, menu = p === 'menu'; $('menu').hidden = !menu; $('hud').hidden = menu; if (menu) { Object.assign(cfg, g.cfg); drawMenu(); return; }
    const aim = p === 'aim'; $('shot').classList.toggle('off', !aim); $('shot').style.visibility = aim || p === 'aiaim' || p === 'think' || p === 'remote' ? '' : 'hidden'; $('fast').hidden = p !== 'run'; if (p !== 'run') $('fast').textContent = 'Hızlandır'; $('b-undo').hidden = g.cfg.opp !== 'solo';
    if (p === 'run' || aim || p === 'think' || p === 'remote') { const b = $('bands'); b.classList.remove('ok'); b.querySelectorAll('i').forEach(i => i.classList.remove('on')); } score();
  };
  return {
    score, phase, spin: drawSpin, power: drawPower, elev: drawElev, near: drawNear, saved: () => {},
    toast(t: string, sub = '', foul = false, ms = 1400) { const el = $('toast'); el.textContent = t; if (sub) { const s = document.createElement('small'); s.textContent = sub; el.append(s); } el.className = 'show' + (foul ? ' foul' : ''); clearTimeout(toastT); toastT = window.setTimeout(() => (el.className = foul ? 'foul' : ''), ms); },
    bands(n: number, ok: boolean) { const b = $('bands'); b.querySelectorAll('i').forEach((q, i) => q.classList.toggle('on', i < n)); b.classList.toggle('ok', ok); },
    over(w: number) { setTimeout(() => { if (g.phase !== 'over') return; open(`<h2>${g.cfg.opp === 'ai' || online() ? (w === (online() ? g.me : 0) ? 'Kazandın' : 'Kaybettin') : esc(g.names[w]) + ' kazandı'}</h2>${statTable()}<div class="btns"><button class="pri" id="d-re">Rövanş</button><button id="d-rp">Son vuruşu izle</button><button id="d-menu">Ana menü</button></div>${online() ? `<p id="d-ag">${esc(lb.wants())}</p>` : ''}`); btn('d-re', () => { if (online()) return lb.again(); dlg.close(); g.start({ ...g.cfg }); }); btn('d-rp', () => { dlg.close(); g.replay(); }); btn('d-menu', () => { dlg.close(); g.toMenu(); }); }, 1200); },
  };
}
void boot();
