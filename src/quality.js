// Vier Qualitätsstufen und die Regelung, die im Betrieb zwischen ihnen und der Auflösung vermittelt.
import { clamp } from './math.js';
/** mp = Obergrenze in Megapixeln, sh = Schattenproben, sm = Schattenkarte, nl = Lampen, lod = Abstände für nahe/mittlere Bäume, decor = Walddichte */
export const TIERS = [
  { post: 0, dpr: 1, mp: .55, sh: 1, sm: 512, nl: 0, lod: [0, 26], decor: .4, far: 230, parts: 110, flakes: 120, grid: [27, 58], ball: 3, shR: 30 },
  { post: 0, dpr: 1.75, mp: 1.1, sh: 1, sm: 1024, nl: 2, lod: [0, 60], decor: .65, far: 300, parts: 260, flakes: 350, grid: [35, 80], ball: 4, shR: 46 },
  { post: 1, dpr: 2, mp: 2.4, sh: 2, sm: 2048, nl: 4, lod: [28, 160], decor: .85, far: 360, parts: 600, flakes: 900, grid: [49, 120], ball: 4, shR: 60, msaa: 4, bloom: 4 },
  { post: 1, dpr: 2, mp: 6, sh: 3, sm: 3072, nl: 6, lod: [70, 220], decor: 1, far: 420, parts: 1200, flakes: 2600, grid: [65, 170], ball: 5, shR: 78, msaa: 4, bloom: 6, rays: 1 },
];
const KEY = 'snowball.q';
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { /* privater Modus */ } } };

export class Quality {
  constructor(gl) {
    const forced = new URLSearchParams(location.search).get('q');
    this.touch = matchMedia('(pointer:coarse)').matches;
    this.max = this.touch ? 2 : 3;
    const e = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
    let t = this.touch ? 1 : 2;
    if (/swiftshader|llvmpipe|software|basic render/i.test(name)) t = 0;
    else if (/Mali-(4|T|G3|G5[12])|Adreno.*?[ (](3|4|50|51)\d|PowerVR|Videocore/i.test(name) || cores <= 2 || mem <= 2) t = 0;
    else if (/RTX|Radeon.*(RX|Pro)|GTX 1[06]|Arc.*A\d|Apple M\d/i.test(name) && !this.touch) t = 3;
    else if (/Intel/i.test(name)) t = 1;
    const saved = parseInt(store.get(KEY) || '', 10);
    this.fixed = /^[0-3]$/.test(forced || '');
    this.tier = this.fixed ? +forced : saved >= 0 && saved <= 3 ? Math.min(saved, this.max) : Math.min(t, this.max);
    this.scale = 1; this.bad = 9; this.roof = 9; this.reset();
  }
  reset() { this.a = []; this.sum = 0; this.good = 0; this.hold = 40; this.before = 0; this.fails = 0; this.huge = 0; this.best = this.best || 99; }
  /** Jedes Bild: gibt 'scale', 'down', 'up' oder null zurück. idle = Titel oder Rundenende, nur dort wird hochgestuft. */
  frame(ms, idle) {
    if (this.fixed) return null;
    if (ms > 250) { if (++this.huge < 3) return null; ms = Math.min(ms, 1000); } else this.huge = 0; // einzelne Aussetzer zählen nicht
    if (this.hold > 0) { this.hold -= Math.max(1, ms / 16.7); return null; }
    const a = this.a; a.push(ms); this.sum += ms; if (a.length < 40 && !(a.length >= 8 && this.sum > 700)) return null;
    a.sort((x, y) => x - y); const n = Math.ceil(a.length * .88); let avg = 0; for (let i = 0; i < n; i++) avg += a[i] / n; this.a = []; this.sum = 0; // die langsamsten Bilder sind meist Ruckler von aussen
    this.best = Math.min(this.best, avg);
    if (this.cap && avg < this.cap * .7) { this.cap = 0; this.bad = 9; }
    if (this.cap && avg < this.cap * 1.12) return null;       // Gerät drosselt selbst (z. B. Stromsparmodus mit 30 Bildern)
    const limit = this.best < 10 ? 12.2 : 18.6;                 // 120-Hz-Schirme: mindestens gut 80 Bilder, sonst knapp 60
    if (avg > limit) {
      this.good = 0; const low = this.tier > 1 ? .7 : .6; this.roof = Math.min(this.roof, this.scale); // diese Auflösung war zu viel: nicht gleich wieder versuchen
      if (this.before && avg > this.before * .95) this.fails++; else this.fails = 0;
      this.before = avg; this.hold = 12;
      if (this.best < 10 && this.fails >= 1 && Math.abs(avg - 16.7) < .8) { this.best = 16.7; this.fails = this.before = 0; this.scale = 1; this.roof = 9; return 'scale'; } // Schirm läuft jetzt mit 60 Hz
      if (this.fails >= 2 && this.tier === 0) { if (Math.abs(avg - 33.3) < 1) { this.cap = avg; this.scale = 1; this.fails = this.before = 0; this.bad = 9; return this.max > 0 ? 'up' : 'scale'; } return null; }
      if (avg < 45 && this.scale > low + .02 && this.fails < 2) { this.scale = Math.max(low, this.scale * clamp(Math.sqrt(limit / avg), .75, .93)); return 'scale'; }
      if (this.tier > 0) { this.bad = Math.min(this.bad, this.tier); this.scale = .85; this.fails = this.before = 0; return 'down'; }
      if (this.scale > .62) { this.scale = Math.max(.6, this.scale * .8); return 'scale'; }
      return null;
    }
    this.before = 0; this.fails = 0;
    if (++this.good >= 3) {
      const next = Math.min(1, this.scale * 1.12); if (idle && this.scale < 1 && next < this.roof * .98) { this.good = 0; this.hold = 12; this.scale = next; return 'scale'; }
      if (idle && this.scale >= 1 && this.tier < this.max && this.tier + 1 < this.bad) { this.good = 0; return 'up'; }
      if (!idle && this.scale < .8 && this.good >= 14 && this.scale * 1.1 < this.roof * .98) { this.good = 6; this.hold = 12; this.scale = Math.min(.8, this.scale * 1.1); return 'scale'; } // lange ruhig: Schärfe kommt auch unterwegs zurück
    }
    return null;
  }
  setTier(t) { this.tier = t; this.hold = 50; this.roof = 9; this.a = []; this.sum = 0; if (!this.fixed) store.set(KEY, t); }
}
export { store };
