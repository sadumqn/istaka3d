// Arayüz denemeleri. node tests/ui.cjs telefon|havuz|tekrar out-prefix
const { chromium } = require('playwright');
const [, , sc, out] = process.argv; const phone = sc === 'telefon';
const idle = p => p.waitForTimeout(900);
const ff = (p, until) => p.evaluate(async u => { const g = window.game, r = g.gfx.render; g.gfx.render = () => {}; let n = 0; while (!u.includes(g.phase) && n++ < 6000) { g.tick(0.05, n * 0.05); if (g.phase === 'think') await new Promise(q => setTimeout(q, 10)); } g.gfx.render = r; return g.phase; }, until);
const S = {
  async telefon(p) {
    await p.screenshot({ path: out + '1.png' }); await p.tap('#modes button:nth-child(5)'); await p.tap('#start'); await p.tap('#d-open'); await p.waitForTimeout(3200); await p.screenshot({ path: out + '2.png' });
    const pb = await p.locator('#power').boundingBox(); await p.touchscreen.tap(pb.x + pb.width / 2, pb.y + pb.height * 0.1); console.log('güç', await p.evaluate(() => window.game.power.toFixed(2)));
    const f0 = await p.evaluate(() => window.game.phi); await p.touchscreen.tap(195, 330); await idle(p); console.log('nişan değişti', f0 !== await p.evaluate(() => window.game.phi)); await p.evaluate(() => { const g = window.game; g.aimAt(g.rules.spec.L / 4, 0); });
    await p.tap('#fire'); await p.waitForTimeout(3500); await p.screenshot({ path: out + '3.png' }); console.log(await ff(p, ['aim', 'over'])); await idle(p); await p.screenshot({ path: out + '4.png' });
    console.log('yatay taşma', await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)); await p.tap('#b-menu'); await idle(p); await p.screenshot({ path: out + '5.png' });
  },
  async havuz(p) {
    await p.click('#modes button:nth-child(6)'); await p.click('text=Antrenman'); await p.click('#start'); await p.click('#d-open'); await p.waitForTimeout(2000); await p.screenshot({ path: out + '1.png' });
    await p.keyboard.press('Enter'); await p.waitForTimeout(2500); await p.screenshot({ path: out + '2.png' }); console.log(await ff(p, ['aim'])); await p.keyboard.press('t'); await p.waitForTimeout(1500); await p.screenshot({ path: out + '3.png' });
    // kuş bakışı topu sürükle
    const q = await p.evaluate(() => { const g = window.game, V = g.gfx.cam.position.constructor, v = new V(g.st.pos[0], g.rules.spec.R, g.st.pos[2]).project(g.gfx.cam); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight, g.st.on[0], g.st.pos[0], g.st.pos[2]]; }); console.log('top', q.map(v => +v.toFixed(2)));
    if (q[2]) { await p.mouse.move(q[0], q[1]); await p.mouse.down(); await p.mouse.move(q[0] + 30, q[1] + 25, { steps: 4 }); await p.mouse.up(); await idle(p); console.log('sürüklendi', await p.evaluate(() => [window.game.st.pos[0], window.game.st.pos[2]].map(v => +v.toFixed(3)))); }
    await p.keyboard.press('z'); await idle(p); console.log('geri alındı', await p.evaluate(() => window.game.rules.isBreak));
    await p.keyboard.press('Escape'); await idle(p); await p.click('#d-set'); await idle(p); await p.screenshot({ path: out + '4.png' }); await p.click('#q1 button:nth-child(2)'); await p.waitForTimeout(1500); await p.click('#d-ok'); await idle(p); await p.keyboard.press('t'); await p.waitForTimeout(2500); await p.screenshot({ path: out + '5.png' });
  },
  async tekrar(p) {
    await p.click('#modes button:nth-child(7)'); await p.click('text=Aynı ekran'); await p.click('#start'); await p.click('#d-open'); await p.waitForTimeout(600);
    await p.evaluate(async () => { const { think } = await import('/src/ai/ai.ts'); const g = window.game, r = g.gfx.render; g.gfx.render = () => {}; let n = 0, sd = 3; while (n++ < 20000 && !(g.phase === 'aim' && g.rules.phase === 'color')) { if (g.phase === 'aim') { const d = think(g.rules.clone(), g.st, 2, sd++); if (d.place) g.tryPlace(g.rules.cueBall(), ...d.place); g.phi = d.shot.phi; g.setSpin(d.shot.a, d.shot.b); g.setPower(((d.shot.speed - .12) / (g.rules.spec.phys.maxCue - .12)) ** (1 / 1.45)); g.tick(.016, 0); g.shoot(); } g.tick(.05, n * .05); } g.gfx.render = r; });
    await p.waitForTimeout(2500); await p.screenshot({ path: out + '1.png' }); await p.click('#chips button:nth-child(6)'); await p.waitForTimeout(1800); await p.screenshot({ path: out + '2.png' }); console.log('hedef', await p.evaluate(() => window.game.rules.nominated));
    await p.keyboard.press('r'); await p.waitForTimeout(3500); await p.screenshot({ path: out + '3.png' }); await p.keyboard.press('Escape'); await idle(p);
    const before = await p.evaluate(() => { window.game.save(); return JSON.stringify([window.game.scores(), window.game.rules.turn, window.game.rules.phase, [...window.game.st.pos].slice(0, 6)]); }); await p.reload(); await p.waitForFunction(() => window.game); await p.waitForTimeout(1200); console.log('devam görünür', await p.isVisible('#resume')); await p.click('#resume'); await idle(p); const after = await p.evaluate(() => JSON.stringify([window.game.scores(), window.game.rules.turn, window.game.rules.phase, [...window.game.st.pos].slice(0, 6)])); console.log('kayıt aynı', before === after, after.slice(0, 80));
  },
};
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const c = await b.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 } : { viewport: { width: 760, height: 480 } }); const p = await c.newPage();
  p.on('console', m => { if (m.type() === 'error') console.log('LOG', m.text().slice(0, 400)); }); p.on('pageerror', e => console.log('ERR', e.message));
  await p.addInitScript(() => { if (!localStorage.getItem('ist.set')) localStorage.setItem('ist.set', JSON.stringify({ quality: 'dusuk', auto: false })); });
  await p.goto(process.env.URL || 'http://localhost:5199/'); await p.waitForFunction(() => window.game, null, { timeout: 60000 }); await p.waitForTimeout(1500);
  try { await S[sc](p); } catch (e) { console.log(sc, 'SENARYO HATASI', e.message.slice(0, 500)); await p.screenshot({ path: out + 'x.png' }); } await b.close();
})();
