import { Renderer } from './render.js';
import { Quality, store } from './quality.js';
import { Game, R0, RMIN } from './game.js';
import { Audio } from '../audio/audio.js';
import { display, results, notify } from '../ui/display.js';
import { W, EDGE, center, height } from './terrain.js';
import { clamp } from './math.js';
const $ = id => document.getElementById(id), root = document.documentElement, de = /^de/i.test(navigator.language || 'de'); root.lang = de ? 'de' : 'en';
const T = de ? { go: 'Tippen zum Werfen', how: ['Ziehen lenkt, Tippen springt', 'Maus oder Pfeile lenken, Klick oder Leertaste springt'], best: 'Rekord', fresh: 'Neuer Rekord', again: 'Tippen für den nächsten Wurf', pause: 'Pause', no: 'Dieses Spiel braucht WebGL 2. Bitte den Browser aktualisieren.', sound: 'Ton', back: 'Weiter' } : { go: 'Tap to throw', how: ['Drag to steer, tap to jump', 'Mouse or arrows steer, click or space jumps'], best: 'Best', fresh: 'New best', again: 'Tap to throw again', pause: 'Paused', no: 'This game needs WebGL 2. Please update your browser.', sound: 'Sound', back: 'Resume' };
const canvas = $('c'), fmt = n => Math.floor(n).toLocaleString(de ? 'de-CH' : 'en');
// Ab Stufe 2 glättet das Spiel selbst; dann braucht die Leinwand keine eigene Glättung
const guess = new URLSearchParams(location.search).get('q') || store.get('snowball.q') || '1';
const gl = canvas.getContext('webgl2', { alpha: false, antialias: +guess === 1, depth: true, stencil: false, powerPreference: 'high-performance' });
if (!gl) { $('t2').textContent = T.no; $('action').textContent=T.no; root.dataset.m = 'title'; } else boot();

function boot() {
  const Q = new Quality(gl), ren = new Renderer(canvas, gl), audio = new Audio(); let best = +store.get('snowball.best') || 0, paused = false, touch = Q.touch, last = 0, sm = 16.7, pending = null, lastD = '', lastW = -1;

  const mode = display;
  const ui = {
    tip(key) {
      if(store.get('snowball.tip.'+key)) return
      store.set('snowball.tip.'+key,1)
      notify(key==='ice'?(de?'Auf Eis verlierst du Schnee':'Ice wears away snow'):(de?'Groß genug für Zäune':'Big enough to break fences'))
    },
    veil(show) { $('veil').classList.toggle('on',show) },
    buzz(ms) { if (touch) try { navigator.vibrate?.(ms); } catch { /* nicht erlaubt */ } },
    over(d) { const n = Math.floor(d) > best && d > 20; if (n) { best = Math.floor(d); store.set('snowball.best', best); setTimeout(() => audio.hit('best'), 450); } results(d,best,n,game.maxR,game.people,game.maxAir); },
    lap(n,m) { notify((de?'Runde ':'Lap ')+n+'  ·  +'+m+' m',2.3) },
  };
  const game = new Game(ren, audio, ui);
  const title = () => mode('title');
  const icons = () => { $('snd').setAttribute('aria-pressed', audio.on); $('snd').setAttribute('aria-label', T.sound); $('pau').setAttribute('aria-label', paused ? T.back : T.pause); };
  const mute = () => { audio.mute(audio.on); store.set('snowball.mute', audio.on ? 0 : 1); icons(); }; icons();
  const pause = v => { if (v && game.mode !== 'play' || v === paused) return; paused = v; if (v) { $('t1').textContent = T.pause; $('t2').textContent = ''; $('t3').textContent = game.dist > 0 ? fmt(game.dist) + ' m' : ''; } mode(v ? 'pause' : 'play'); audio.hold(v); drag = null; game.dir = 0; keys.clear(); last = 0; icons(); };
  /** Die eine Taste des Spiels: werfen, springen, weiter. */
  const act = () => { if (!window.__t) return; audio.start(); if (paused) return pause(false); if (game.mode === 'play') game.jump(); else if (game.mode === 'title' || game.over > .7) { game.begin(); mode('play'); } };

  // Eingabe
  let drag = null; const keys = new Set(), span = () => innerWidth > innerHeight ? Math.min(innerWidth, 900) * .55 : innerWidth * .85;
  const setTouch = e => { const t = e.pointerType !== 'mouse'; if (t !== touch) { touch = t; if (window.__t && game.mode === 'title') title(); } };
  canvas.addEventListener('pointerdown', e => {
    e.preventDefault(); setTouch(e); if (e.pointerType === 'mouse') { if (e.button === 0) act(); return; }
    if (game.mode !== 'play' || paused) { act(); if (game.mode === 'play') drag = { id: e.pointerId, x: e.clientX, y: e.clientY, u: game.tu, t: 0, moved: true, sx: e.clientX, sy: e.clientY, st: e.timeStamp }; return; }
    if (drag) { game.jump(); return; } // zweiter Finger springt
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, u: game.tu, t: e.timeStamp, moved: false, sx: e.clientX, sy: e.clientY, st: e.timeStamp }; try { canvas.setPointerCapture(e.pointerId); } catch { /* Finger schon weg */ }
  });
  addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') { if (game.mode === 'play' && !paused && !keys.size) game.steer((e.clientX / innerWidth - .5) * 2.3 * W); return; }
    if (!drag || drag.id !== e.pointerId) return; const dx = e.clientX - drag.x; if (Math.abs(dx) > 9 || Math.abs(e.clientY - drag.y) > 14) drag.moved = true;
    const u = drag.u + dx / span() * W * 2; game.steer(u); if (Math.abs(u) > EDGE) { drag.u = game.tu; drag.x = e.clientX; } // am Rand nachführen, damit Umkehren sofort wirkt
    // Wischen: gemessen an einem Punkt, der dem Finger langsam folgt. Langsames Abdriften löst so keinen Sprung aus
    const n = e.timeStamp, k = 1 - Math.exp((drag.st - n) / 150), vx = e.clientX - drag.sx, vy = e.clientY - drag.sy; drag.st = n;
    if (vy < -40 && -vy > Math.abs(vx) * 1.2 && !drag.up) { drag.up = drag.moved = true; game.jump(); } if (vy > -10) drag.up = false; drag.sx += vx * k; drag.sy += vy * k;
  });
  const lift = e => { if (!drag || drag.id !== e.pointerId) return; if (!drag.moved && e.type === 'pointerup' && e.timeStamp - drag.t < 260) game.jump(); drag = null; };
  const wake = () => { if (!paused && !document.hidden && audio.ac) audio.start(); }; for (const n of ['pointerup', 'touchend', 'click']) addEventListener(n, wake); // iOS gibt den Ton erst beim Loslassen frei
  addEventListener('pointerup', lift); addEventListener('pointercancel', lift); addEventListener('contextmenu', e => e.preventDefault());
  const KEY = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }, dir = () => { let d = 0; for (const k of keys) d += KEY[k]; game.dir = Math.sign(d); };
  addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey) return; const c = e.code; if (c in KEY) { keys.add(c); dir(); e.preventDefault(); return; }
    if (e.repeat) { if (c === 'Space') e.preventDefault(); return; }
    if (['Space', 'Enter', 'ArrowUp', 'KeyW'].includes(c)) { if (e.target.tagName === 'BUTTON' && c !== 'ArrowUp' && c !== 'KeyW') return; e.preventDefault(); act(); } else if (c === 'Escape' || c === 'KeyP') pause(!paused); else if (c === 'KeyM') mute();
  });
  addEventListener('keyup', e => { if (e.code in KEY) { keys.delete(e.code); dir(); if (!keys.size) game.steer(game.b.x - center(game.b.s)); } });
  $('snd').onclick = e => { if (!paused) audio.start(); mute(); e.currentTarget.blur(); }; $('pau').onclick = e => { pause(!paused); e.currentTarget.blur(); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { keep(); pause(true); audio.hold(true); } else { last = 0; if (!paused) audio.hold(false); Q.reset(); } }); addEventListener('blur', () => { keys.clear(); dir(); pause(true); });
  const keep = () => { if (game.mode === 'play' && game.dist > best && game.dist > 20) store.set('snowball.best', Math.floor(game.dist)); };
  let rz = 0; addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { ren.resize(); if (paused) last = 0; }, 60); });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); keep(); lost = true; }); canvas.addEventListener('webglcontextrestored', () => location.reload()); let lost = false, padA = false, padP = false;
  const pad = () => { const p = navigator.getGamepads?.()?.[0]; for (const g of navigator.getGamepads?.() || []) if (g?.connected) { const x = Math.abs(g.axes[0]) > .16 ? g.axes[0] : (g.buttons[15]?.pressed ? 1 : 0) - (g.buttons[14]?.pressed ? 1 : 0), a = [0, 1, 2, 3].some(i => g.buttons[i]?.pressed), s = g.buttons[9]?.pressed; if (x) { game.dir = x; padX = true; } else if (padX) { padX = false; game.dir = 0; game.steer(game.b.x - center(game.b.s)); } if (a && !padA) act(); padA = a; if (s && !padP) pause(!paused); padP = s; return; } }; let padX = false;

  const swap = (t, s) => { ren.use(t, s); Q.setTier(t); ren.resize(Q.scale); };
  const frame = now => {
    requestAnimationFrame(frame); if (lost || document.hidden) return; const raw = last ? now - last : 16.7; last = now; pad();
    if (pending && ren.ready(pending.set)) { const p = pending; pending = null; swap(p.t, p.set); last = 0; }
    if (!paused) {
      sm = Math.abs(raw - sm) > sm * .6 ? raw : sm + (raw - sm) * .25; game.update(clamp(sm, 1, 50) / 1000);
      const ch = pending ? null : Q.frame(raw, game.mode !== 'play'); if (ch === 'scale') ren.resize(Q.scale); else if (ch) { const t = Q.tier + (ch === 'up' ? 1 : -1); if (ch === 'up') Q.scale = .85; pending = { t, set: ren.compile(t) }; }
      const d = fmt(game.dist); if (game.mode === 'play' && d !== lastD) { lastD = d; $('d').textContent = d; }
      const k = Math.round(clamp((game.b.r - RMIN) / 1.7, 0, 1) * 200) / 2; if (k !== lastW) { lastW = k; $('s').style.transform = `scaleX(${Math.max(k, 3) / 100})`; root.classList.toggle('low', game.mode === 'play' && game.b.r < R0 * .85); }
    } else if (ren.w === drawnW && ren.h === drawnH) return;
    if (ren.broken) { ren.broken = false; pending = null; Q.max = 1; swap(1, ren.compile(1)); } // kein HDR auf diesem Gerät
    drawnW = ren.w; drawnH = ren.h; game.draw();
  };
  let drawnW = 0, drawnH = 0; const tc = performance.now(), set = ren.compile(Q.tier), wait = () => { if (!ren.ready(set)) return requestAnimationFrame(wait); const t1 = performance.now(); swap(Q.tier, set); window.__p = [tc, t1, performance.now()].map(Math.round); requestAnimationFrame(t => { frame(t); title(); root.classList.add('on'); window.__t = performance.now(); }); }; wait();
  if (new URLSearchParams(location.search).has('test')) window.__g = { h: height, c: center, game, ren, Q, act, pause, frame, get paused() { return paused; } };
}
