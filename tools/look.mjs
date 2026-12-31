// Quick look at several places of the game at once: every argument is one page, pages run side by side.
//   node tools/look.mjs out.jpg [--w 1280 --h 720 --cols 2 --skip a,b --q "seed=7"] "piste,groomer :: __dev.to('groomer',30,.7) ;; __dev.advance(.5,20)" "piste,blau :: …"
import { spawn } from 'node:child_process'; import { existsSync, rmSync } from 'node:fs';
const A = process.argv.slice(2), out = A.shift(), O = { w: 1280, h: 720, cols: 2, skip: '', q: 'seed=7', base: 'freeze&auto&dev', t: 75 }, pages = [];
while (A.length) { const a = A.shift(); if (a.startsWith('--')) O[a.slice(2)] = A.shift(); else pages.push(a); }
const run = (cmd, args, ms) => new Promise(r => { const p = spawn(cmd, args); let o = ''; p.stdout.on('data', d => o += d); p.stderr.on('data', d => o += d); const t = setTimeout(() => { p.kill(); o += '\n!! timed out'; }, ms); p.on('close', () => { clearTimeout(t); r(o); }); });
const stem = out.replace(/\.jpg$/, ''), files = []; const t0 = Date.now();
await Promise.all(pages.map(async (pg, i) => {
  const [sc, shots] = pg.split('::').map(s => s.trim()), list = shots.split(';;').map(s => s.trim()), name = `${stem}_p${i}`; list.forEach((_, k) => { const f = `${name}_${k}.jpg`; files.push([i, k, f]); if (existsSync(f)) rmSync(f); });
  const single = list.length === 1; const url = `http://localhost:${process.env.PORT || 5199}/?${O.base}&${O.q}${O.skip ? '&skip=' + O.skip : ''}${sc ? '&scenes=' + sc : ''}`;
  const o = await run('node', ['tools/shot.mjs', url, `${name}.jpg`, '--w', O.w, '--h', O.h, '--timeout', '40000', '--shots', shots], O.t * 1000);
  const L = o.split('\n'), info = L.filter(l => /^\d+ \{/.test(l)).map(l => { try { const j = JSON.parse(l.slice(l.indexOf('{'))); return `  ${l.split(' ')[0]} ${j.state} ${j.sec} q${j.q} u${j.u} r${j.r} v${j.v} ${j.kind}${j.air ? ' air' + j.air : ''} people${j.people}`; } catch { return l.slice(0, 200); } });
  const err = [...new Set(L.filter(l => /error|missing|!!/i.test(l) && !/not built yet/.test(l)).map(l => l.slice(0, 190)))]; console.log(`page ${i} [${sc}]\n${info.join('\n')}${err.length ? '\n  !! ' + err.slice(0, 3).join('\n  !! ') + (err.length > 3 ? `\n  !! … ${err.length - 3} more` : '') : ''}`);
}));
files.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const have = files.map(f => f[2]).filter(existsSync); const cw = Math.min(960, Math.round(1920 / O.cols)), ch = Math.round(cw * O.h / O.w);
if (have.length) await run('node', ['tools/sheet.mjs', out, O.cols, cw, ch, ...have], 20000); console.log(`${have.length}/${files.length} pictures, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
