// Oyunu tarayıcıda sürer. kullanım: node tests/play.cjs senaryo out-prefix [w h]
const { chromium } = require('playwright');
const [, , sc, out, w = '960', h = '540'] = process.argv;
const scen = {
  async menu(p) { await p.screenshot({ path: out + '.png' }); },
  async carom(p) {
    await p.click('text=Antrenman'); await p.click('#start'); await p.click('#d-open'); await p.waitForTimeout(2500); await p.screenshot({ path: out + '1.png' });
    await p.evaluate(() => { const g = window.game; g.setSpin(0.35, 0.2); g.setPower(0.6); g.aimAt(0.75, 0.05); }); await p.waitForTimeout(1500); await p.screenshot({ path: out + '2.png' });
    await p.click('#fire'); await p.waitForTimeout(3500); await p.screenshot({ path: out + '3.png' });
    await p.waitForFunction(() => window.game.phase === 'aim', null, { timeout: 60000 }); console.log('stats', await p.evaluate(() => JSON.stringify(window.game.rules.stats[0]))); await p.screenshot({ path: out + '4.png' });
  },
  async snooker(p) {
    await p.click('#modes button:nth-child(7)'); await p.waitForTimeout(1500); await p.screenshot({ path: out + '0.png' });
    await p.click('text=Bilgisayar'); await p.click('#start'); await p.click('#d-open'); await p.waitForTimeout(2500); await p.screenshot({ path: out + '1.png' });
    await p.evaluate(() => { const g = window.game; g.setPower(0.4); g.aimAt(1.25, 0.20); }); await p.waitForTimeout(600); await p.keyboard.press('Enter'); await p.waitForFunction(() => window.game.phase === 'aiaim', null, { timeout: 60000 }); await p.waitForTimeout(1200); await p.screenshot({ path: out + '2.png' });
    await p.waitForFunction(() => window.game.phase === 'aim' && window.game.rules.stats[1].shots > 0, null, { timeout: 90000 }); await p.waitForTimeout(1500); await p.screenshot({ path: out + '3.png' }); console.log(await p.evaluate(() => JSON.stringify([window.game.rules.frame, window.game.rules.stats])));
  },
};
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: +w, height: +h } });
  p.on('console', m => { if (m.type() === 'error' || /THREE|ERROR/i.test(m.text())) console.log('LOG', m.text().slice(0, 900)); }); p.on('pageerror', e => console.log('ERR', e.message, (e.stack || '').slice(0, 500)));
  await p.addInitScript(q => { if (!localStorage.getItem('ist.set')) localStorage.setItem('ist.set', JSON.stringify({ quality: q, auto: false })); }, process.env.Q || 'dusuk');
  const t0 = Date.now(); await p.goto(process.env.URL || 'http://localhost:5199/'); await p.waitForFunction(() => window.game, null, { timeout: 60000 }); console.log('açılış ms', Date.now() - t0); await p.waitForTimeout(1500);
  try { await scen[sc](p); } catch (e) { console.log('SENARYO HATASI', e.message.slice(0, 400)); await p.screenshot({ path: out + 'x.png' }); }
  await b.close();
})();
