// Screenshot client. Connects to tools/browser.mjs.
// usage: node tools/shot.mjs <url> <out.jpg> [--w 1600] [--h 900] [--dpr 1] [--wait 0] [--eval "js"] [--after ms] [--shots "js1;;js2"] [--timeout 45000] [--logs]
// --bench: run alone (use for timings, e.g. --eval "__dev.bench(60)")
// The page signals it is presentable with window.__ready = true (or pass --noready to just wait).
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
const a = process.argv.slice(2); const url = a[0], out = a[1];
const opt = (k, d) => { const i = a.indexOf('--' + k); return i < 0 ? d : (a[i + 1] && !a[i + 1].startsWith('--') ? a[i + 1] : true); };
const w = +opt('w', 1600), h = +opt('h', 900), dpr = +opt('dpr', 1), timeout = +opt('timeout', 45000);
// --- queue: at most 3 pages at a time, benchmarks (--bench) run alone, so parallel work does not distort pictures or timings
const LD = path.resolve(import.meta.dirname, '../.cache/locks'); fs.mkdirSync(LD, { recursive: true }); const held = []; const sleep = ms => new Promise(r => setTimeout(r, ms));
const tryLock = n => { const f = path.join(LD, n); try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); held.push(f); return true; } catch { try { const pid = +fs.readFileSync(f, 'utf8'); if (pid) { try { process.kill(pid, 0); } catch { fs.rmSync(f, { force: true }); } } } catch {} return false; } };
const busy = n => { const f = path.join(LD, n); try { const pid = +fs.readFileSync(f, 'utf8'); process.kill(pid, 0); return true; } catch { return false; } };
process.on('exit', () => held.forEach(f => fs.rmSync(f, { force: true })));
const bench = opt('bench', false); if (bench) { while (!tryLock('bench')) await sleep(120); for (let i = 0; i < 3; i++) while (!tryLock('slot' + i)) await sleep(80); }
else if (process.env.OWN) { for (;;) { if (!busy('bench') && tryLock('own')) break; await sleep(150); } } // a place of its own for the one who puts everything together
else for (;;) { if (!busy('bench')) { let ok = false; for (let i = 0; i < 3 && !ok; i++) ok = tryLock('slot' + i); if (ok) break; } await sleep(120 + Math.random() * 120); }
const ws = fs.readFileSync(path.resolve(import.meta.dirname, '../.cache/ws.txt'), 'utf8').trim();
const browser = await puppeteer.connect({ browserWSEndpoint: ws, defaultViewport: null });
const page = await browser.newPage(); await (await page.createCDPSession()).send("Emulation.setFocusEmulationEnabled", { enabled: true }); // keeps drawing when another page comes to the front
await page.evaluateOnNewDocument(() => addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = 'vite-error-overlay{display:none!important}'; document.head.append(s); })); // other people's half-saved files must not cover the picture
const logs = [];
page.on('console', m => { const t = m.text(); if (m.type() === 'error' || m.type() === 'warn' || opt('logs', false)) logs.push(`[${m.type()}] ${t.slice(0, 1200)}`); });
page.on('pageerror', e => logs.push('[pageerror] ' + (e.stack || e.message).slice(0, 1500)));
page.on('requestfailed', r => logs.push('[requestfailed] ' + r.url() + ' ' + (r.failure()?.errorText || '')));
let code = 0;
// a page that crashed or runs in an endless loop must not hold up everybody else
const drop = async why => { console.log('FAILED', why); if (logs.length) console.log(logs.slice(0, 30).join('\n')); try { const c = await browser.target().createCDPSession(); await Promise.race([c.send('Target.closeTarget', { targetId: page.target()._targetId }), sleep(1500)]); } catch {} process.exit(1); };
const dog = setTimeout(() => drop('the page did not finish within the time limit (endless loop? see --limit)'), +opt('limit', Math.min(timeout, 45000) + 60000)); page.on('error', e => drop('the page crashed: ' + e.message));
try {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: dpr });
  const t0 = Date.now();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout });
  if (!opt('noready', false)) await page.waitForFunction('window.__ready === true || window.__error', { timeout, polling: 100 });
  const err = await page.evaluate(() => window.__error || null); if (err) { logs.push('[__error] ' + err); code = 2; }
  console.log('ready after', Date.now() - t0, 'ms');
  const ev = opt('eval', null); if (ev) { const r = await page.evaluate(ev); if (r !== undefined) console.log('eval:', typeof r === 'string' ? r : JSON.stringify(r)); }
  const wait = +opt('wait', 0) || +opt('after', 0); if (wait) await new Promise(r => setTimeout(r, wait));
  const shots = opt('shots', null);
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  const type = out.endsWith('.png') ? 'png' : 'jpeg'; const q = type === 'jpeg' ? { quality: 92 } : {};
  if (!shots) { await page.screenshot({ path: out, type, ...q }); console.log('saved', out); }
  else { let i = 0; for (const js of shots.split(';;')) { const r = await page.evaluate(js); if (r !== undefined && r !== null) console.log(i, typeof r === 'string' ? r : JSON.stringify(r)); await new Promise(r => setTimeout(r, +opt('after', 250))); const p = out.replace(/(\.\w+)$/, `_${i}$1`); await page.screenshot({ path: p, type, ...q }); console.log('saved', p); i++; } }
} catch (e) { console.log('FAILED', e.message.slice(0, 600)); code = 1; try { await page.screenshot({ path: out.replace(/\.\w+$/, '_fail.jpg'), type: 'jpeg', quality: 80 }); } catch {} }
clearTimeout(dog); if (logs.length) console.log(logs.slice(0, 30).join('\n'));
await page.close(); browser.disconnect(); process.exit(code);
