// Bir maçı arayüz üzerinden sonuna kadar oynatır (çizim kapalı, hızlı). node tests/match.cjs mod out.png [saniye]
const { chromium } = require('playwright');
const [, , mode, out, sec = '80'] = process.argv; const T = { 'uc-bant': 3, 'tek-bant': 5, serbest: 10, 'dort-top': 5, sekiz: 1, dokuz: 1, snooker: 1 };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 640, height: 400 } }); const errs = [];
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); }); p.on('pageerror', e => errs.push(e.message + (e.stack || '').slice(0, 300)));
  await p.addInitScript(() => localStorage.setItem('ist.set', JSON.stringify({ quality: 'dusuk', auto: false, guide: 'uzun' })));
  await p.goto(process.env.URL || 'http://localhost:5199/'); await p.waitForFunction(() => window.game, null, { timeout: 60000 });
  const r = await p.evaluate(async ([mode, target, sec]) => {
    const g = window.game, { think } = await import('/src/ai/ai.ts'); const rend = g.gfx.render.bind(g.gfx); g.gfx.render = () => {};
    g.start({ mode, opp: 'ai', level: 2, target, reds: 6, cloth: 'yesil' }); const t0 = performance.now(), log = { shots: [0, 0], fouls: 0, putBack: 0, think: 0, ph: {} }; let now = 0, seed = 7;
    while (performance.now() - t0 < sec * 1000 && g.phase !== 'over') {
      if (g.phase === 'aim') {
        if (g.rules.canPutBack && log.putBack < 2) { log.putBack++; g.putBack(); continue; }
        const d = think(g.rules.clone(), g.st, 2, seed++); if (d.place) g.tryPlace(g.rules.cueBall(), ...d.place); if (g.badPlace) return 'KÖTÜ YER';
        if (d.nominate > 0) g.nominate(d.nominate); g.phi = d.shot.phi; g.setSpin(d.shot.a, d.shot.b); g.extra = d.shot.theta; g.setPower(Math.pow((d.shot.speed - .12) / (g.rules.spec.phys.maxCue - .12), 1 / 1.45)); g.tick(0.016, now); if (d.call >= 0) g.setCall(d.call); const k = g.rules.turn; g.shoot(); if (g.phase !== 'stroke') return 'VURULAMADI ' + g.phase; log.shots[k]++;
      }
      if (g.phase === 'think') { const a = performance.now(); await new Promise(r => setTimeout(r, 5)); log.think += performance.now() - a; if (g.phase === 'aiaim') log.shots[1]++; }
      g.fast = true; now += 0.05; g.tick(0.05, now); for (const v of g.st.pos) if (!Number.isFinite(v)) return 'NaN';
      if (Math.random() < 0.02) await new Promise(r => setTimeout(r, 0));
    }
    log.phase = g.phase; log.score = g.scores(); log.over = g.rules.over; log.stats = g.rules.stats; g.gfx.render = rend; await new Promise(r => setTimeout(r, 1800)); log.dlg = document.querySelector('#dlg h2')?.textContent; log.saved = localStorage.getItem('ist.match')?.length ?? 0; return log;
  }, [mode, T[mode], +sec]);
  console.log(mode, JSON.stringify(r)); if (errs.length) console.log(mode, 'HATALAR', [...new Set(errs)].slice(0, 5)); await p.screenshot({ path: out }); await b.close();
})();
