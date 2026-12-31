// Prüft echte Eingaben in Echtzeit: Maus, Tasten, Finger, Pause, Rundenende, Neustart.
import puppeteer from 'puppeteer-core'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(fs.readFileSync(path.resolve(import.meta.dirname, '../dist/index.html'))); }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
const kill = setTimeout(() => { console.log('ZEITLIMIT'); process.exit(3); }, 60000), nap = ms => new Promise(r => setTimeout(r, ms)); let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'gut ' : 'FEHL', (performance.now() / 1000).toFixed(1) + 's', n, x); };
const b = await puppeteer.launch({ executablePath: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
try { for (const touch of process.argv[2] === 'touch' ? [true] : process.argv[2] === 'maus' ? [false] : [false, true]) {
  const p = await b.newPage(); p.on('pageerror', e => ok('Seitenfehler', false, e.message)); p.on('console', m => { if (m.type() === 'error') ok('Konsole', false, m.text()); });
  await p.setViewport(touch ? { width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true } : { width: 900, height: 560 }); await p.goto(`http://127.0.0.1:${srv.address().port}/?test&q=0`); await p.waitForFunction('window.__t', { timeout: 20000 });
  const g = x => p.evaluate(x), u = () => g('__g.game.b.x-__g.h.length*0-(__g.c(__g.game.b.s))'), wait = c => p.waitForFunction(c, { timeout: 8000, polling: 30 }).then(() => true, () => false);
  ok('Titel', await g('document.documentElement.dataset.m') === 'title'); await nap(300);
  const cdp = await p.createCDPSession(), T = (type, ...pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
  if (touch) { await T('touchStart', [200, 600, 1]); await T('touchEnd'); } else await p.mouse.click(450, 300);
  ok('Wurf startet', await wait("__g.game.mode==='play'")); await g('__g.game.touch=()=>{}'); await wait('__g.game.b.ground');
  if (touch) {
    const u0 = await g('__g.game.tu=0'); await T('touchStart', [200, 600, 1]); for (let i = 1; i <= 8; i++) { await T('touchMove', [200 + i * 14, 600, 1]); await nap(16); } ok('Ziehen rechts', await wait('__g.game.tu>4'), await g('__g.game.tu'));
    await T('touchStart', [250, 600, 1], [80, 500, 2]); ok('Zweiter Finger springt', await wait('!__g.game.b.ground')); await T('touchEnd'); ok('Finger weg', true); ok('Gelandet', await wait('__g.game.b.ground'), await g('JSON.stringify([__g.game.b.y,__g.game.b.vy,__g.game.mode,__g.paused])'));
    await T('touchStart', [200, 600, 1]); await T('touchEnd'); ok('Tippen springt', await wait('!__g.game.b.ground&&__g.game.b.vy>0'));
  } else {
    await p.mouse.move(860, 300); ok('Maus rechts', await wait('__g.game.b.x-__g.c(__g.game.b.s)>4')); await p.keyboard.down('ArrowLeft'); ok('Pfeil links', await wait('__g.game.b.x-__g.c(__g.game.b.s)<-2')); await p.keyboard.up('ArrowLeft'); await wait('__g.game.b.ground');
    await p.keyboard.press('Space'); ok('Leertaste springt', await wait('!__g.game.b.ground')); await p.keyboard.press('KeyP'); const d = await g('__g.game.dist'); await nap(250); ok('Pause hält', await g('__g.game.dist') === d && await g('__g.paused')); await p.keyboard.press('KeyP'); ok('Weiter', await wait(`__g.game.dist>${d}`)); const s = await g('__g.Q.scale'); await p.setViewport({ width: 560, height: 900 }); ok('Drehen', await wait('__g.ren.c.height>__g.ren.c.width')); await p.keyboard.press('KeyM'); ok('Stumm', await g("localStorage['snowball.mute']==='1'"));
  }
  await g('__g.game.die()'); ok('Rundenende', await wait("document.documentElement.dataset.m==='over'"), await g("document.getElementById('t1').textContent+' / '+document.getElementById('t2').textContent")); await wait('__g.game.over>.8'); if (touch) { await T('touchStart', [200, 600, 1]); await T('touchEnd'); } else await p.keyboard.press('Space'); ok('Neuer Wurf', await wait("__g.game.mode==='play'&&__g.game.b.r>.3")); await p.close();
} } catch (e) { ok('Ablauf', false, e.message); } clearTimeout(kill); await b.close(); srv.close(); process.exit(bad ? 1 : 0);
