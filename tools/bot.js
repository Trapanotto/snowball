// Läuft in der Seite: Bots spielen ohne Bild. auto 1 = folgt der freien Spur, 2 = holt auch Schneehaufen, 0 = lenkt nie, -1 = klebt am Rand. Zweiter Wert: Bilder je Sekunde.
((runs, fps = 60) => { const g = __g.game, out = []; __g.pause(true); g.a.update = () => {}; g.a.hit = g.a.smash = g.a.best = () => {}; const t0 = performance.now();
  for (const auto of runs) { g.auto = Math.max(auto, 0); g.begin(); g.dir = auto < 0 ? 1 : 0; g.over = 0; let n = 0, hi = 0, air = 0, rs = [], rm = 0; const from = g.b.s;
    while (g.mode === 'play' && g.dist < 5000 && n++ < 24000 && performance.now() - t0 < 30000) { g.update(1 / fps); const h = g.b.y - __g.h(g.b.x, g.b.s); hi = Math.max(hi, h); if (!g.b.ground) air++; if (n % 600 === 0) rs.push(+g.b.r.toFixed(2)); rm = Math.max(rm, g.b.r); }
    if (![g.b.x, g.b.y, g.b.s, g.b.r, g.c.x, g.c.y, g.c.ly].every(Number.isFinite)) out.push('NaN!'); out.push({ auto, dist: g.dist | 0, sek: n / fps | 0, hoch: +hi.toFixed(1), luft: +(air / n).toFixed(2), rmax: +rm.toFixed(2), r: rs.slice(0, 14) }); }
  return { ms: performance.now() - t0 | 0, out }; })
