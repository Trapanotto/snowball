// Keeps the game fluid: watches how long the graphics card works on a picture and chooses how many pixels are drawn.
// There are two screws. The inner resolution (opts.scale): the scene is drawn at that share of the canvas and the temporal upscaler makes up the rest. And the canvas itself (opts.maxPixels): the browser stretches it over the window.
// The upscaler needs something to work with. So before the inner resolution sinks below FEW the canvas gets smaller; that spares upscaler, motion blur and grading a quarter of their work, and it looks better than a large canvas made up from little.
// A step of the inner resolution costs no frame and nobody sees it. Another canvas starts the picture afresh, so it comes rarely, and more rarely each time it was in vain.
// Without a clock on the card only late frames tell; steps that change nothing (slow display, busy processor) are taken back then.
import { GpuTime } from './gputime.js';
const LOW = 0.5, FEW = 0.62, ROOM = 0.7, PLENTY = 0.8, HIGH = 0.86, STEP = 0.75, GOAL = 13.4, SLOW = 14.8, CALM = 12.3, MP = 3.7e6, LEAST = 7e5; // shares, milliseconds, pixels
const FIX = 6, OUT = 4.4, IN = 9; // where the time goes, measured: what does not depend on pixels, per MP pixels of the canvas, per MP inner pixels
export class Pace {
  constructor(gfx, canvas, off = false) { this.gfx = gfx; gfx.onCut = () => this.recall(); this.mark = null; this.canvas = canvas; this.gpu = new GpuTime(gfx.renderer); this.off = off; this.full = gfx.opts.maxPixels; this.n = this.slow = this.calm = this.rest = this.wait = this.before = this.vain = 0; this.limit = Infinity; this.hold = 8; this.grown = 1e3; this.avg = 1 / 60; this.last = null; }
  get px() { return this.canvas.width * this.canvas.height; }
  /** as many pixels as the window can show */
  get most() { const r = Math.min(window.devicePixelRatio || 1, 2); return Math.min(this.full, window.innerWidth * window.innerHeight * r * r); }
  /** the canvas only gets smaller than this when there is no other way: full HD, on a fine display about one pixel per point */
  get least() { return Math.min(2e6, window.innerWidth * window.innerHeight * 1.15); }
  scale(s) { this.gfx.setScale(Math.round(Math.min(HIGH, Math.max(LOW, s)) * 100) / 100); this.gpu.clear(); this.rest = 0.3; this.calm = 0; }
  /** another canvas. limit: the last size that was too much, for a while it is only tried again when there is plenty of room */
  size(px, s) { const before = this.px; this.gfx.opts.maxPixels = px > this.most * 0.97 ? this.full : px; this.gfx.resize(); this.scale(s); this.rest = 0.6; this.slow = 0; if (px > before) this.grown = 0; else { this.hold = this.grown < 45 ? Math.min(90, this.hold * 2.5) : 8; this.wait = this.hold; this.limit = before; } }
  /** the start comes again. It needs more than the sky before it: take what was right for it last time at once, not after half a second of late pictures */
  recall() { const m = this.mark; if (this.off || !m) return; if (this.px > m.px * 1.05) this.size(m.px, m.scale); else if (this.gfx.opts.scale > m.scale) this.scale(m.scale); }
  /** draws one picture and times every sixth */
  time(draw) { const ask = ++this.n % 6 === 0 && !this.off; if (ask) this.gpu.begin(); draw(); if (ask) this.gpu.end(); }
  /** once per frame. dt: real time since the last one, playing: somebody steers, scene: 'start' is the one to remember, 'short' is over so soon that a larger canvas does not pay */
  tick(dt, playing, scene) {
    if (this.off) return; if (scene === 'start') this.mark = { px: this.px, scale: this.gfx.opts.scale }; const o = this.gfx.opts, g = this.gpu, now = this.px; this.avg += (dt - this.avg) * 0.03; this.slow = dt > 0.0195 ? this.slow + dt : Math.max(0, this.slow - dt * 0.25); this.wait -= dt; this.grown += dt; if ((this.rest -= dt) > 0) return;
    if (g.set) {
      if (g.last.length < 3) return; const ms = g.ms, room = GOAL * (FIX + ((OUT + IN * o.scale * o.scale) * now) / MP) / ms - FIX, fit = px => Math.sqrt(Math.max(0, (room * MP) / px - OUT) / IN); // fit: the inner resolution a canvas of that size can afford
      if (ms > SLOW) {
        this.calm = 0; const s = fit(now); let px = now * STEP; if (s < FEW && px > this.least) { while (fit(px) < FEW && px * STEP > this.least) px *= STEP; this.size(px, fit(px)); } else if (o.scale > LOW) this.scale(Math.min(o.scale - 0.02, s)); else if (this.slow > 3 && now > LEAST) this.size(px, fit(px));
      } else if (ms > CALM) this.calm = 0;
      else {
        this.calm += dt; let px = this.most; while (px > now * 1.05 && fit(px) < (this.wait > 0 && px > this.limit * 0.97 ? PLENTY : ROOM)) px *= STEP;
        if (px > now * 1.05) { if (scene !== 'short' && this.calm > (playing ? 1.5 : 0.5)) this.size(px, fit(px)); else if (scene === 'short' && o.scale < HIGH && this.calm > 0.7) this.scale(Math.min(o.scale + 0.06, fit(now))); } else if (o.scale < HIGH && this.calm > 0.7) this.scale(Math.min(o.scale + 0.06, fit(now)));
      }
      return;
    }
    if (!playing || this.slow < 1.6) return; this.slow = -1.6; if (this.before && this.avg > this.before * 0.95 && ++this.vain > 3) { this.off = true; o.maxPixels = this.last.px; this.gfx.setScale(this.last.scale); this.gfx.resize(); return; } if (this.before && this.avg <= this.before * 0.95) this.vain = 0;
    this.before = this.avg; if (!this.vain) this.last = { scale: o.scale, px: o.maxPixels }; if (now * STEP > this.least) this.size(now * STEP, o.scale); else if (o.scale > LOW + 0.01) this.gfx.setScale(Math.max(LOW, o.scale - 0.07)); else if (now > LEAST) this.size(now * STEP, o.scale); else this.off = true;
  }
}
