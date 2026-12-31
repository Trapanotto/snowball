// Open pistes: groomed run, blue run in the shade, the groomer coming up, the snow park.
import { Section, safeLine, PISTE_KEY } from '../section.js';
import { kicker, island, berm, rubble, heap } from '../features.js';
import { smooth, noise2, clamp, lerp, damp } from '../../core/math.js';
import { KINDS } from '../../props/forest/grow.js';
import { skied, relief, brows, onBrow, oldTracks, cutTracks, bars, carve, markers, nets, lampPole, gunSite, gunHeap, mast, slalom, snag, DUSK, LANE } from './common.js';

/** First lap, metres. In the film groomer (passed at 06.7 s), kicker (lip at 09.1 s), last lamp light (09.9 s) and forest (11.5 s) follow in one breath, the next event is always in the picture already. meet: where the ball overtakes the machine, foot: where the ramp begins */
const FILM = { run: 116, meet: 100.3, foot: 10.4, ramp: 14, park: 40, blue: 58 }, LIP = FILM.run + FILM.foot + FILM.ramp; // LIP: seen from the start of the groomer scene
/** the flood lights along these runs stand higher than the one at the start (rad): the ball's shadow ends inside the picture, crumbs of snow cast shorter ones */
const HIGH = 0.66, EVENING = [0.68, 0.74, 0.84]; // and how dark the camera shows the sky above lit snow
/** flood light left on the way to a kicker, d metres past its lip: the run lies in blue shade there, only wall and landing are lit */
const SHADE = 0.025, shade = d => smooth(-36, -27, d);
/** film: right behind the machine the lamps end, its head light takes over there. The churned snow on the right keeps the light longest, and a hint of it stays on the ball's way */
const gloom = (u, d) => smooth(-44.4, -39, d - 14 * smooth(1.1, 2.8, u) + 5 * smooth(-0.8, -2.4, u)), hint = (u, d) => d < -34.4 ? 0 : smooth(1.1, 0.2, Math.abs(u)) * Math.min(0.4, 0.4 * Math.exp(-(d + 32.4) / 4.5) + 0.05 * smooth(-8, -18, d));

/** what all open runs share: snow that has been skied all day, lamp light in pools, brows, tracks */
class Run extends Section {
  constructor(o) { super({ comb: 0.8, churn: o.film ? 0.18 : 0.4, /* on a groomed run the ball presses its trail smooth */ calm: o.film ? 1 : 0, /* 0..1: how smooth the snow is. The film shows broad soft waves of light, ribs and cuts would turn into yellow and blue needles in the motion blur */ pools: 0.35, brow: [], shutter: 1.05, ...o }); } // shutter: 1/60 s as in the film, the snow under the camera blurs to soft streaks
  height(u, q, x, s, h) {
    let k = 1 - smooth(15, 21, Math.abs(u)); if (k > 0) for (const f of this.features) if (f.type === 'kicker' && q > f.q - 3 && q < f.lip + 3) k *= Math.max(smooth(f.w / 2 + 0.6, f.w / 2 + 2.6, Math.abs(u - f.u)), smooth(f.q, f.q - 3, q), smooth(f.lip, f.lip + 3, q)); // cut walls stay smooth
    return super.height(u, q, x, s, h + k * (this.calm ? 0.45 * relief(x, s) + 0.05 * noise2(x / 3.4 + 2, s / 13) : relief(x, s)));
  }
  surface(u, q, x, s, w, o) { skied(u, x, s, w, o, this.comb); if (this.calm) { const k = this.calm * smooth(w + 1, w - 1, Math.abs(u)); o[0] = lerp(o[0], 0.5, k); o[1] *= 1 - 0.85 * k; } for (const f of this.features) if (f.surf && q > f.q0 && q < f.q1) f.surf(u, q, o); }
  /** the lamps stand on the right */
  light(u, q, x, s, w, o) { super.light(u, q, x, s, w, o); o[0] *= (1 - this.pools * smooth(-0.15, 0.45, noise2(u / 3.3 + 7, s / 19))) * (this.film ? lerp(0.92, 1.08, smooth(-7, 7, u)) : lerp(0.82, 1.22, smooth(-7, 7, u))); for (const f of this.features) if (f.lit && q > f.q0 && q < f.q1) f.lit(u, q, o); }
  /** low enough to see the ball against forest and sky now and then, lowest on the brows */
  shot(q, ball, o) { o.rise = 0.11 - 0.09 * onBrow(this.brow, q); }
  update(dt, W) { cutTracks(this, W); if (W.cur !== this) return; carve(W); if (this.lamp) this._raise(W, dt); }
  /** lets the key light climb to this.lamp, too slowly to be noticed */
  _raise(W, dt) { const k = W.keyIs, A = W.ctx.atmo; if (k !== W.key || k[0] !== PISTE_KEY[0] || k[1] !== PISTE_KEY[1]) return; const e = damp(A.elevation, this.lamp, 1.2, dt), a = damp(A.azimuth, k[0], 1.6, dt); if (Math.abs(e - A.elevation) + Math.abs(a - A.azimuth) > 1e-5) A.setKey(a, e); }
  /** riders wait beside the way, set off when the ball comes and most of them ride along with it for a while. They keep to the free line, like the ball */
  people(W, R, n, kinds, gap) {
    const L = this.length; for (let i = 0; i < n; i++) { const q = 6 + (i + R() * 0.6) * (Math.max(L - 78, 20) / n), t = R.pick(kinds), k = R.sign(), off = k * R.range(0.4, 1.1), ph = R.range(0, 6), sp = R.range(9, 11.5), amp = R.range(0.9, Math.max(1, gap - 1)), wave = R.range(5, 7), close = R() < 0.6 ? R.range(0.75, 1) : 0;
      this.at(q, () => { const a = W.human(t, i + q | 0); if (a) W.npcs.rider(a, { u: this.line(q) + off, s: this.s0 + q, speed: sp, amp, wave, clip: t.startsWith('ski') ? 'ski' : 'ride', phase: ph, release: W.freeHuman, line: s => this.line(clamp(s - this.s0, 0, L)) + off, start: 42, hold: true, close, end: this.s1 - 4, side: k }); }); }
  }
}
const RIDERS = ['boarderNavy', 'skierOrange', 'skierOrange', 'boarderRed', 'boarderYellow'];

export class Piste extends Run {
  constructor(o = {}) { super({ name: 'piste', length: 175, width: 15, slope: 0.185, ...(o.name ? {} : { wake: 0.2, flood: 0.66, lamp: HIGH, dome: EVENING, amb: [0.7, 0.78, 0.9] }), ...o }); }
  plan(R) {
    const L = this.length, W = this.width, d = this.diff ?? 0.4; this.line = safeLine(R, L, W * 0.55); this.brow = []; for (let b = R.range(24, 34); b < L - 20; b += R.range(54, 64)) this.brow.push(b); if (typeof this.slope === 'number') this.slope = brows(this.slope, this.brow);
    const n = Math.round(L / 34), cell = (L - 40) / n; for (let i = 0; i < n; i++) { const q = 22 + (i + 0.5 + R.range(-0.1, 0.1)) * cell; this.features.push(island({ u: this.line(q) + R.range(-2.2, 2.2), q, ru: R.range(2.2, 3.8), rq: R.range(0.34, 0.42) * cell, h: R.range(0.18, 0.3), seed: R.range(0, 99) })); } // they may not overlap: the depth of the snow (World.softAt) knows only one of them
    this.old = oldTracks(R, 9, -W + 2, W - 2); this.places(R, d);
  }
  /** what stands on the run and why. Low things keep away from the back of a brow: whoever comes over it has to see them in time */
  places(R, d) {
    const L = this.length, free = []; let a = 16; for (const b of this.brow) { if (b - 5 - a > 5) free.push([a, b - 5]); a = b + 25; } if (L - 10 - a > 5) free.push([a, L - 10]); this.set = []; const gun = R() < 0.7 ? R.int(0, free.length - 1) : -1;
    free.forEach(([q0, q1], i) => { const side = R.sign(); if (i === gun && q1 - q0 > 12) { const q = lerp(q0 + 6, q1 - 4, R()); this.set.push(['gun', q, side]); this.features.push(gunHeap(heap, this, R, q, side)); } else if (q1 - q0 > 24 && R() < 0.6) this.set.push(['slalom', q0, side, Math.min(6, Math.floor((q1 - q0) / 9))]); const n = Math.max(1, Math.round((q1 - q0) / lerp(26, 13, d))); for (let j = 0; j < n; j++) this.set.push([R() < 0.45 ? 'mast' : 'snag', q0 + (j + R.range(0.2, 0.8)) * ((q1 - q0) / n), -side]); });
  }
  spawn(W, R) {
    const d = this.diff ?? 0.4, gap = lerp(3.3, 2.4, d), L = this.length; markers(this, W, 8, L - 6, 18); let masts = 0;
    for (const [k, q, side, n] of this.set || []) { if (k === 'gun') { gunSite(this, W, R, q, side); nets(this, W, side, q + 3, q + 15); } else if (k === 'mast' && ++masts < 3) mast(this, W, R, q, side, gap); else if (k === 'slalom') this._race(W, R, slalom(this, W, R, q, side, gap, n), q); else snag(this, W, R, q, side, gap); }
    lampPole(this, W, this.width + 5, L * 0.3); lampPole(this, W, this.width + 5, L * 0.85); if (R() < 0.5) nets(this, W, R.sign(), L * 0.42, L * 0.42 + 24); this.people(W, R, this.riders ?? R.int(2, 4), RIDERS, gap);
  }
  /** somebody is training between the short poles */
  _race(W, R, c, q) { const t = R.pick(['skierOrange', 'boarderRed']); this.at(q, () => { const a = W.human(t, q | 0); if (a) W.npcs.rider(a, { u: c.way(q), s: this.s0 + q - 2, speed: 8.5, amp: 0, wave: 6, clip: t.startsWith('ski') ? 'ski' : 'ride', release: W.freeHuman, line: s => c.way(clamp(s - this.s0, q, c.end)), start: 36, hold: true, end: Math.min(this.s0 + c.end + 24, this.s1 - 3) }); }); }
}

/** the lamps end here: the run dives over a brow into the blue shade, spruces close in, a gap of light between them */
export class BluePiste extends Piste {
  constructor(o = {}) { super({ name: 'blau', length: 140, width: 11, right: 22, left: 14, flood: DUSK, tint: 1, riders: 1, wake: 0.2, pools: 0, edge: 3, exposure: 0.66, moon: o.film ? 0 : 1, dome: [2.3, 1.36, 1.18], amb: [0.48, 0.74, 0.87], ballAmb: [1.25, 1.12, 1.04], sat: 1.04, white: [1, 1.1, 1], ...o, ...(o.film ? { amb: [0.7, 0.8, 0.9], ballAmb: [0.95, 0.84, 0.76], length: FILM.blue, right: 6, left: 5, blend: 1.5, width: q => lerp(10, 4.1, smooth(0, 28, q)), slope: q => lerp(0.32, 0.19, smooth(11, 27, q)) } : {}) }); }
  plan(R) {
    if (this.film) { this.line = safeLine(R, this.length, 1.2); this.fixed = [{ u: -2.7, q: 37, kind: 'young', scale: 0.3 }, { u: -3.3, q: 42.5, kind: 'young', scale: 0.42 }]; return; }
    super.plan(R); const d = this.diff ?? 0.4; this.fixed = []; for (let q = 30; q < this.length - 14; q += lerp(34, 16, d) * R.range(0.8, 1.3)) { const u = this.line(q) + R.sign() * R.range(3.2, 6); if (Math.abs(u) < this.width - 1) this.fixed.push({ u, q, kind: 'young', scale: R.range(0.7, 1.1) }); }
  }
  places() {}
  surface(u, q, x, s, w, o) { super.surface(u, q, x, s, w, o); o[0] *= 0.25; o[2] = Math.max(o[2], 0.22); }
  /** the last warm light runs out along the ground */
  light(u, q, x, s, w, o) { super.light(u, q, x, s, w, o); const k = 1 - smooth(1, 9, q); o[0] = o[0] * smooth(0, 24, q) + (this.film ? 0.07 * smooth(4, -1, q) : (0.13 + 0.36 * smooth(6, 1.5, q)) * k) * smooth(0.9, 0.15, Math.abs(u - this.line(q) - 0.2)); o[1] = this.film ? lerp(0.6, 1, smooth(2, 12, q)) : smooth(2, 20, q); o[2] *= this.film ? lerp(0.8, 1.42, smooth(2, 9, q)) : lerp(0.84, 1, smooth(2, 16, q)); }
  treeKind(u, q, r, w, kinds) { if (!this.film) return super.treeKind(u, q, r, w, kinds); const k = filmKind(r); this.tall = KINDS[k].H; return k; }
  treeSize(u, q, w, x, s) { return this.film ? lerp(11, 18, smooth(-2, 22, q)) * (1 + 0.25 * noise2(x / 7 + 3, s / 9)) / this.tall : 1; }
  tree(u, q, x, s, w) { const e = Math.abs(u) - w; if (this.film) return e < 1.3 + 0.9 * noise2(s / 6, u < 0 ? 2.5 : 9.1) ? 0 : 0.92; return e < 2 ? 0 : clamp(smooth(2, 7, e) * (0.62 + 0.4 * noise2(x / 21, s / 21))); }
  spawn(W, R) { if (this.film) return; markers(this, W, 8, this.length - 6, 18); this.people(W, R, this.riders, RIDERS.slice(0, 4) /* the yellow suit would glow in the dusk */, 2.8); }
  /** the lamp in the back still lights the ball when the snow around it is blue already, so it may not turn yet */
  enter(W) { const p = W.sections[this.index - 1]; if (p && p.flood > 0.3) { W.setKey(p.use); this.late = true; } }
  update(dt, W, ball, q) { super.update(dt, W); if (this.late && q > 26) { this.late = false; W.setKey(this.use); } this.exposure = this.film ? lerp(lerp(0.74, 1.27, smooth(0, 14, q)), 1.12, smooth(14, 23, q)) : lerp(0.72, 1.24, smooth(0, 18, q)); this.eye = 4; this.ballLit = lerp(1, 3.4, 1 - smooth(9, 24, q)) + (this.film ? 3 * smooth(2.5, 0, q) : 3 * smooth(8, 4, q)); if (this.film) { this.wake = lerp(0.2, 0.05, smooth(0, 6, q)); /* the powder would veil the place where the ball touches the snow, and it seems to float */ this.ballAmb = q < 9 ? COOL : BLUE; this.ballSide = WEST; this.shutter = 0.55; this.amb = q < 11 ? NIGHT : SHADY; this.grow = q < 24 ? 7 : 1; } }
  shot(q, ball, o) { o.kick = 0; if (this.film) { o.rise = lerp(0.1, 0.05, smooth(4, 16, q)); o.zoom = 1 + lerp(0.75, 0.25, smooth(9, 27, q)); /* it runs ahead of the camera, see Park.shot */ } else o.rise = 0.09 - 0.07 * onBrow(this.brow, q); }
}

const EAST = [0.45, 0], COOL = [-0.35, 0.95, 1.18], BLUE = [1.22, 1.17, 1.07], WEST = [-0.16, 0.06], NIGHT = [1.05, 1.06, 1.22], SHADY = [0.72, 0.8, 0.88]; // film: the warm glow has to go fast, then the plain blue of the shade
const HEAD = [1.2, 1.15, 1], EARLY = [1, 0.95, 0.9], EVEN = [1.75, 1.2, 0.9], FLARE = [3.4, 1.35, 0.8]; // the ball's own share of the light around it
/** film: the run swings to the right first and then back, so machine and kicker lie to the left of the ball's way as long as they are far. dx per metre */
const TURN = q => lerp(-0.09, 0.24, smooth(4, 60, q)) * (1 - smooth(70, 124, q));
const FAR = 96.9, SIZE = 1.14; // where the groomer is while the hand still holds the ball. Next to a ball of a metre and a half it has to look mighty
/** a snow groomer at work: it drives down ahead of the ball and gets overtaken at arm's length (as in the film), or it climbs towards you. Behind it the lane is fresh, with churned lumps on both sides */
export class GroomerRun extends Run {
  constructor(o = {}) { super({ name: 'groomer', length: o.film ? FILM.run : 190, width: o.film ? 12 : 13, slope: 0.17, right: 14, left: -14, wake: 0.5, lamp: HIGH, dome: EVENING, flood: o.film ? 0.66 : 0.62, pools: o.film ? 0.28 : 0.35, amb: o.film ? [0.62, 0.7, 0.81] : [0.7, 0.78, 0.88], moon: o.film ? 0 : 1, ballLit: 1.45, ballAmb: EVEN, ...(o.film ? { bend: TURN } : {}), ...o }); }
  plan(R) {
    const film = this.film, L = this.length; this.dir = film || R() < 0.5 ? 1 : -1; this.side = film || R() < 0.72 ? 1 : -1; this.meet = FILM.meet; const S = this.side, base = (this.lane = film ? LANE : S * R.range(4.6, 5.6)), D = this.dir, M = this.meet;
    if (!film) { this.brow = [R.range(38, 48), M + R.range(34, 42)]; this.slope = brows(0.175, this.brow); this.set = [['mast', M + 24, -S]]; for (let q = this.brow[1] + 40; q < L - 8; q += lerp(22, 13, this.diff ?? 0.4)) this.set.push(['snag', q, R.sign()]); }
    this.line = film ? q => lerp(lerp(lerp(-0.4, 1.9, smooth(24, 60, q)), -0.6, smooth(M - 23, M - 4, q)), 0.12, smooth(M + 3, M + 24, q)) : safeLine(R, L, 3.2); /* film: straight behind the machine, then a swerve around it at the last moment */ this.line2 = film ? null : q => clamp(this.line(q) - S * 3.4 * (1 - smooth(M + 6, M + 20, q)), -9, 9); // the way the autopilot takes: clear of the machine until they have met
    const way = film ? q => lerp(lerp(base, 2.35, smooth(16, 60, q)), 3.7, smooth(M - 13, M - 1, q)) : () => base, [b0, b1] = D > 0 ? [-9, M] : [62, L - 6]; this.features.push(berm({ u: q => way(q) - S * 2.8, q0: b0, q1: D > 0 ? M - (film ? 17 : 12) : b1, h: film ? 0.22 : 0.3, w: film ? 0.85 : 0.7 }), berm({ u: q => way(q) + S * 2.9, q0: b0, q1: b1, h: 0.34 }));
    if (!film) this.features.push(island({ u: -S * 6, q: 40, ru: 3.4, rq: 14, seed: 3 })); if (film) this.features.push(rubble({ u: 3, q0: M - 4, q1: L + 6, w: 1.7, h: 0.17 }), rubble({ u: -4.6, q0: M - 4, q1: L + 4, w: 1.6, h: 0.12, seed: 9 })); else this.features.push(island({ u: -S * 3.5, q: 118, ru: 2.8, rq: 13, seed: 8 }), island({ u: -S * 7.5, q: 165, ru: 3, rq: 11, seed: 5 }), rubble({ u: base, q0: D > 0 ? M + 2 : 20, q1: D > 0 ? M + 30 : 66, w: 2.8, seed: 4 }));
    this.old = [...oldTracks(R, film ? 9 : 6, -S * 9.5, -S * 1), ...oldTracks(R, 3, S * 7.5, S * 11), ...(film ? [{ clods: 38, u: () => 2.7, w: 1.95, q0: M - 6, q1: L + 9 }, { clods: 12, u: () => -4, w: 2, q0: M - 4, q1: L + 2 }] : [-2.8, 2.9].map(k => ({ clods: 9, u: q => way(q) + S * k, w: 0.55, q0: Math.max(b0, 0), q1: b1 }))), ...[-1, 1].map(k => ({ belt: 0.8, q0: Math.max(b0, 0), q1: film ? M - 11 : b1, u: q => way(q) + k * 1.43 * SIZE }))]; // the last metres it presses in itself, see move()
  }
  spawn(W, R) {
    const film = this.film, S = this.side; if (!film) { markers(this, W, 6, this.length, 20); lampPole(this, W, this.width + 5, 62); lampPole(this, W, this.width + 6, 150); } this.at(this.meet + 60, () => { const g = W.A.groomer; if (!g) return; g.show(true); g.setLights?.(true); g.group.scale.setScalar(SIZE); g.squat?.(film ? 0.52 : 1); this.g = { s: this.s0 + this.meet, u: this.lane, v: 0, vu: 0, cols: g.colliders.map(c => W.grid.add({ ...conv(c), prop: null, tag: 'vehicle' })) }; this.move(W, 0, null); W.keep({ s: this.s0 + this.meet + 50, remove: () => { this.g?.cols.forEach(c => W.grid.remove(c)); this.g = null; if (!W.sections.some(c => c !== this && c.g)) g.show(false) /* another groomer scene may already have the one machine */; } }); }, 430);
    for (const [q, u, t, start] of film ? [[33, -6.4, 'boarderNavy', 27]] : [[24, -S * 6.5, 'skierOrange', 42], [100, -S * 5, 'boarderNavy', 42]]) this.at(q, () => { const a = W.human(t, q); if (a) W.npcs.rider(a, { u, s: this.s0 + q, speed: 9.5, amp: 1.6, wave: 5.6, clip: t.startsWith('ski') ? 'ski' : 'ride', release: W.freeHuman, start, hold: true, close: film || t === 'boarderNavy' ? 0 : 0.8, line: film || t !== 'boarderNavy' ? null : s => clamp(this.line(s - this.s0) - S * 8, -12, 12) /* beside the bales at the mast */, end: this.s1 - 4 }); });
    for (const [k, q, side] of this.set || []) (k === 'mast' ? mast : snag)(this, W, R, q, side, 3.1);
  }
  /** wherever the ball comes from, they meet at the same spot. In the film scene the machine is in sight from the start, far below. On the last metres it swings over to the ball's side, slowly enough that a player who steers away gets away */
  move(W, dt, ball) {
    const g = W.A.groomer, o = this.g, D = this.dir, B = this.s0 + this.meet; let s; if (this.film && this.s0 > 60) { const k = clamp((B - W.ballS) / (B - 7), -0.5, 1); s = B - (B - FAR) * (k < 0 ? 0.05 * k : k * (0.05 + 0.95 * k)) /* the driver brakes when it comes past */; } else s = B - D * 0.19 * clamp(B - W.ballS, -90, 150); o.v = dt > 0 ? clamp(Math.abs(s - o.s) / dt, 0, 5) : 0; o.s = s;
    const a = s - W.ballS; let vu = 0; if (ball && a < 62 && a > 1) { const S = this.side, b = S * (ball.pos.x - W.track.cxAt(-ball.pos.z)), goal = this.film && a > 17 ? clamp(b, 1, 1.7) /* straight ahead of the ball, then it makes room */ : clamp((this.film ? lerp(Math.min(b, -0.7), b, smooth(9, 5, a)) + 0.16 : b + 0.5) + 2.2 * SIZE + ball.r, 2.4, this.film ? 4.6 : 4.8); vu = S * clamp((goal - S * o.u) * 2.4, a > 9 ? -1.1 : 0, this.film ? 2.6 : 1.3); } if (dt > 0) { o.vu = damp(o.vu, vu, 4, dt); o.u += o.vu * dt; } // slowly towards the ball, faster out of its way
    const T = W.track, cx = (T.cxAt(o.s + 3) - T.cxAt(o.s - 3)) / 6 /* the lane bends */, x = W.xAt(o.s, o.u), z = -o.s, h = (a, b) => W.terrain.heightAt(x + a * SIZE, z + b * SIZE), y = (h(-1.8, -2.2) + h(1.8, -2.2) + h(-1.8, 2.2) + h(1.8, 2.2)) / 4, pitch = Math.atan2(h(0, 2.2) - h(0, -2.2), 4.4 * SIZE), roll = Math.atan2(h(1.8, 0) - h(-1.8, 0), 3.6 * SIZE), turn = clamp(o.vu / Math.max(o.v, 3) * 0.3, -0.05, 0.05), yaw = (D > 0 ? 0 : Math.PI) - D * turn - cx + (this.film ? 0.1 * smooth(4, 9, a) * smooth(24, 14, a) : 0) /* turns its nose towards the ball's way and straightens up again */, C = Math.cos(yaw), Q = Math.sin(yaw); g.place(x, y, z, yaw, -D * pitch, D * roll); if (this.film && a < 31) { const e = s - 2.5 * SIZE; o.cut ??= e; if (e - o.cut > 0.6) { o.cut += 0.6; for (const k of [-1, 1]) bars(W.ctx.trail, W.xAt(o.cut, o.u + k * 1.43 * SIZE), -o.cut, 0.8); } } /* bars of its tracks */ g.beam = smooth(-16.5, -10.5, a) * (this.film ? lerp(1, 1.9, smooth(-5, -10, a)) : 1); g.high = this.film ? smooth(-2, -6, a) : 0; g.glow = this.film ? smooth(26, 14, a) : 0; /* as soon as the ball is ahead of them its way lies in blue shade again */ g.update((dt || W.real || 0), { speed: o.v / SIZE, turn: D * turn }); o.cols.forEach((c, i) => { const l = g.colliders[i].c; c.cos = C; c.sin = Q; W.grid.move(c, x + (l[0] * C + l[2] * Q) * SIZE, y + (l[1] + Math.sin(pitch) * D * l[2]) * SIZE, z + (l[2] * C - l[0] * Q) * SIZE); });
  }
  light(u, q, x, s, w, o) { super.light(u, q, x, s, w, o); if (this.film) o[0] = Math.max(o[0] * lerp(1.38, 1, smooth(74, 97, q)) /* makes up for the lower lamp, see update() */ * (1 - 0.85 * Math.exp(-(((u - 1 + 0.42 * (q - 71)) / 1.1) ** 2)) * smooth(67.5, 70, q) * smooth(79.5, 76.5, q)) /* a hollow in the shade, lower left at 05.0 s */ * lerp(1, SHADE, gloom(u, q - LIP)), hint(u, q - LIP)); }
  tree(u, q, x, s, w) { return this.film ? filmTrees(u, s, w) : super.tree(u, q, x, s, w); }
  treeKind(u, q, r, w, kinds) { if (!this.film) return super.treeKind(u, q, r, w, kinds); const k = filmKind(r); this.tall = KINDS[k].H; return k; }
  treeSize(u, q, w, x, s) { return this.film ? filmSize(u, x, s) / this.tall : super.treeSize(u, q, w, x, s); }
  /** film: further away while the machine is still far down, close behind the ball when they pass it */
  shot(q, ball, o) { super.shot(q, ball, o); if (!this.film) return; o.lean = 0.24 * smooth(6, 40, q) * (1 - smooth(62, 84, q)); o.zoom = 1 + 0.27 * smooth(34, 60, q) * (1 - smooth(66, 88, q)); }
  update(dt, W, ball, q) {
    if (this.film) this.lamp = lerp(0.44, HIGH, smooth(74, 97, q)); /* long blue shadows first, short ones beside the machine */ super.update(dt, W); if (this.g) this.move(W, dt, ball); if (!this.film || !ball.bias) return; this.shutter = lerp(0.62, 0.42, smooth(this.meet - 14, this.meet - 8, q)); /* the machine flies past at arm's length and is still sharp */
    this.wake = lerp(lerp(0.5, 0.36, smooth(56, 72, q)), 0.12, smooth(this.meet - 8, this.meet - 1, q)); this.ballLit = lerp(lerp(0.3, 0.7, smooth(72, 80, q)), 1.2, smooth(80, 90, q)); this.ballFill = q > 90 ? HEAD : null; this.grow = q > 15 ? 3.6 : 1; /* no patches of deep snow here, they would catch the eye */ this.ballAmb = q > this.meet - 5 ? FLARE : q > 80 ? EVEN : EARLY; /* the head light catches it, the glow fades in the shade behind */ const k = smooth(30, 50, q) * (1 - smooth(LIP - 6, LIP + 4, q)); const u = this.line(q); ball.bias.x = u + (this.line(q + 6) - u) * 3.4 /* the pull is soft: aim ahead by as much as it lags behind */; ball.bias.k = 3 * k * (1 - Math.min(1, Math.abs(ball.steer) * 2)); // a hint of guidance: behind the machine, around it, along the wall. Whoever steers feels nothing of it
  }
}
/** groomer collider -> world collider, move() keeps it on the machine */
const conv = c => c.type === 'box' ? { type: 'box', x: 0, y: 0, z: 0, hx: c.h[0] * SIZE, hy: c.h[1] * SIZE, hz: c.h[2] * SIZE, cos: 1, sin: 0, ext: Math.hypot(c.h[0], c.h[2]) * SIZE, smash: Infinity, live: true } : { type: c.type, x: 0, y: 0, z: 0, r: c.r, hh: c.hh ?? c.r, ext: c.r, smash: Infinity, live: true };
/** the film's run is a wide lane through the forest: spruces close on both sides */
const filmTrees = (u, s, w) => { const e = Math.abs(u) - w - (u < 0 ? 1.4 : 2.2) - 1.3 * noise2(s / 9, u < 0 ? 3.7 : 8.1); return e < 0 ? 0 : 0.86 - 0.3 * smooth(14, 40, e); };
/** broad kinds with snow on their boughs, from afar they close to one dark group: spruceD and spruceB */
const filmKind = r => r() < 0.6 ? 3 : 1;
/** height in metres: low on the left, where the valley lies, taller on the right */
const filmSize = (u, x, s) => (u < 0 ? 9.5 : 12.5) * (1 + 0.3 * noise2(x / 9 + 3, s / 11));

const OPEN = [0.68, 0.83, 0.9], DUSKY = [0.62, 0.76, 0.8]; // the sky's share in the snow: a bit less where the lamps end
const FADE = [2.6, 1.22, 0.78], LATE = [1.9, 1.2, 0.95], GLOW = [2.9, 1.6, 1.05], DIM = [1, 1.13, 1.12], WARM = [11, 2.2, 0.48]; // the ball in the shade and in the light of a kicker
/** the crew builds a kicker on a flat, behind it the landing falls away */
const tables = (base, lips) => q => { let a = base; for (const l of lips) a = lerp(a, lerp(lerp(0.035, 0.33, smooth(l + 6, l + 13, q)), base, smooth(l + 25, l + 40, q)), smooth(l - 22, l - 10, q)); return a; };
/** snow park: upright kickers beside the way. Somebody rides ahead of the ball and throws a backflip right beside it */
export class Park extends Run {
  constructor(o = {}) { super({ name: 'park', length: o.film ? FILM.park : 185, width: o.film ? 11 : 14, wake: 0.3, comb: 0.5, lamp: o.film ? 0.52 : 0.6, dome: [0.78, 0.84, 0.92], flood: 0.62, ballLit: 1.35, tint: o.film ? 0.28 : 0.18, amb: o.film ? OPEN : [0.62, 0.72, 0.8], ballAmb: LATE, right: o.film ? 0 : 12, left: o.film ? 3 : -8, blend: o.film ? 6 : 26, slope: 0.185, moon: o.film ? 0 : 1, ...o }); }
  plan(R) {
    const film = this.film, S = (this.side = film || R() < 0.6 ? -1 : 1), d = this.diff ?? 0.4, make = (side, q, L, H, w) => kicker({ u: side * ((film ? 1.6 : 2.4) + w / 2), q, w, L, H, side: 0.1, batter: 0.1, curve: 0.3, comb: film ? 0 : 0.25, foot: film ? 1.5 : 1.2, crown: film ? 0.9 : 0.35 }); // how far its wall stands from the middle of the run
    this.k1 = make(S, film ? FILM.foot : 58, FILM.ramp, film ? 2.7 : R.range(2.6, 3), film ? 4 : 5.6); this.k2 = film ? null : make(-S, 122, 13, 2.2 + d * 0.8, 5.6); this.jumps = this.k2 ? [this.k1, this.k2] : [this.k1]; this.features.push(...this.jumps); this.blocks = this.jumps; if (film) { const k = this.k1, b = kicker({ u: k.u - k.w / 2, q: k.q + 0.5, w: 1.6, L: k.L - 0.5, H: k.H - 0.4, side: 5, batter: 0.5, curve: 0.3, comb: 0, crown: 0.9 }), own = b.add; b.add = (x, s) => Math.max(0, own(x, s) - k.add(x, s)); this.features.push(b); this.blocks = [k, b]; } /* snow is heaped against its far side */ this.slope = tables(0.185, this.jumps.map(k => k.lip));
    const wild = safeLine(R, this.length, 4); this.line = q => { let u = film ? 0.1 : wild(q); for (const k of this.jumps) u = lerp(u, film ? 0.1 : Math.sign(k.u) * 0.2, smooth(k.q - 16, k.q - 2, q) * (1 - smooth(k.lip + 6, k.lip + 20, q))); return u; }; if (!film) for (const k of this.jumps) this.features.push(island({ u: Math.sign(k.u) * -0.2, q: k.q + 5, ru: 1.4, rq: 13, h: 0.1, seed: k.q })); // fresh snow along the wall lures the ball there
    if (film) this.features.push(rubble({ u: 3, q0: -6, q1: 14, w: 1.7, h: 0.17 })); else this.features.push(island({ u: -S * 4.5, q: 30, ru: 3, rq: 12, seed: 1 }), island({ u: S * 4, q: 104, ru: 3, rq: 12, seed: 7 }), island({ u: -S * 3, q: 165, ru: 4, rq: 11, seed: 4 })); this.old = oldTracks(R, film ? 3 : 7, film ? 0 : -12, film ? 6 : 12, { boards: 0.8, q1: film ? 16 : 1e3 }); if (film) this.old.push({ clods: 38, u: () => 2.7, w: 1.95, q0: -9, q1: 14 });
  }
  /** film: the flat is a table, to the right it falls off towards the trees */
  height(u, q, x, s, h) { return super.height(u, q, x, s, h) - (this.film ? 1.5 * smooth(3, 10.5, u) * smooth(-15, -2, q - this.k1.lip) : 0); }
  light(u, q, x, s, w, o) {
    super.light(u, q, x, s, w, o); const torn = 2.2 * noise2(u / 0.9, s / 14); let pool = 0, ramp = 0, wall = 0; for (const k of this.blocks) { const d = q - k.lip, a = Math.abs(u - k.u) - k.w / 2; pool = Math.max(pool, this.film ? smooth(-13.6, -7.6, d - 6.7 * smooth(-1.7, -0.3, u)) * lerp(1.06, 0.97, smooth(-3, 2.5, d)) * lerp(0.8, 1, smooth(-2.6, -0.8, u)) * (1 - smooth(2.6, 7.8, d + torn * 0.7)) : smooth(-11, -5, d) * lerp(1, 0.64, smooth(3, 7.5, d)) * (1 - smooth(8.5, 12, d + torn * 0.7))); ramp = Math.max(ramp, (this.film ? smooth(0.7, -0.3, a) : smooth(2.2, 0.2, a)) * smooth(-k.L - 6, -k.L + 2, d) * (1 - smooth(0, 2, d))); wall = Math.max(wall, smooth(1.4, 0.4, a) * smooth(-k.L - 1, -k.L + 2, d) * (1 - smooth(1, 3, d))); }
    const first = this.jumps[0].lip, last = this.k2 ? this.k2.lip : 1e4, dark = (this.film ? gloom(u, q - first) : shade(q - first)) * (1 - smooth(last + 24, last + 38, q)); o[0] *= lerp(1, lerp(SHADE, this.film ? 2.6 : 2.05, Math.max(pool, 0.3 * ramp)), dark) * lerp(1, 0.4, wall); o[2] *= lerp(1, 1.05, dark); if (this.film) o[0] = Math.max(o[0], hint(u, q - first), 0.13 * smooth(0.9, 0.15, Math.abs(u - 0.4)) * smooth(5, 9, q - first) * smooth(14, 11, q - first)); /* the last streak of light behind the ball, see BluePiste */
  }
  /** film: close on the right behind the landing, but none between it and the lamps: their shadows would put the light out */
  tree(u, q, x, s, w) { if (!this.film) return super.tree(u, q, x, s, w); const d = q - this.k1.lip; if (u > 0 && u < 26 && d > -4 - 0.35 * (u + 4) && d < 11 - 0.35 * (u - 6)) return 0; return filmTrees(u, s, u < 0 ? w : lerp(w, 4.8, smooth(-22, -9, d))); }
  treeKind(u, q, r, w, kinds) { if (!this.film) return super.treeKind(u, q, r, w, kinds); const k = filmKind(r); this.tall = KINDS[k].H; return k; }
  treeSize(u, q, w, x, s) { return this.film ? filmSize(u, x, s) / this.tall : super.treeSize(u, q, w, x, s); }
  /** the ball rolls out of the shade into the light of the kicker, and it still glows when the snow behind it has turned blue */
  update(dt, W, ball, q) { super.update(dt, W); let b = 1.35; for (const k of this.jumps) { const d = q - k.lip; if (d > -30 && d < -6) b = 0.5; else if (d >= -6 && d < 20) b = this.film ? (d < 1 ? 0.9 : d < 4 ? 1.3 : d < 7 ? 1.9 : 3) : d < 5 ? 1.6 : d < 10 ? 3.2 : 6; } this.ballLit = b; const a = q - this.k1.lip, z = this.k2 ? q - this.k2.lip : a; if (this.film) { this.ballSide = a > 3 ? EAST : null; this.amb = a > 6 ? DUSKY : OPEN; this.ballAmb = a < -14 ? FADE : a < -5 ? DIM : a < 3 ? GLOW : a < 11 ? WARM : COOL; return; }
    const p = Math.abs(z) < Math.abs(a) ? z : a; this.ballAmb = a < -34 || z > 30 || p > -5 && p < 11 ? LATE : a < -25 || p >= 11 && p < 19 ? FADE : DIM; } // white in the light, it cools down slowly, plain blue grey in the shade between the kickers
  /** down to the snow and eyes up beside the wall: there he hangs above the ball against the sky */
  shot(q, ball, o) { let k = 0, up = 0; for (const j of this.jumps) { const d = q - j.lip; k = Math.max(k, smooth(-22, -5, d) * (1 - smooth(11, 24, d))); up = Math.max(up, smooth(-26, -14, d) * (1 - smooth(7, 20, d))); } o.rise = lerp(0.11, 0, k); o.tilt = 0.17 * up; if (this.film) o.zoom = 1 + 0.75 * smooth(6, 13, q - this.k1.lip); }
  spawn(W, R) {
    const film = this.film, S = this.side, d = this.diff ?? 0.4; if (film) { this.wake = 0.12; this.shutter = 0.55; this.grow = 7; } this._jumper(W, 'boarderOrange', 3, this.k1, 'backflip', film ? 66 : R.range(30, 44), 17, film ? 9.4 : 9, film ? this.s1 + 46 : undefined); if (film) { const s = this.s0 + this.k1.lip - 4; this.at(this.k1.lip - 4, () => { const x = W.xAt(s, 5.4), g = W.ctx.glows.add([x, W.terrain.heightAt(x, -s) + 3.9, -s], [1, 0.88, 0.66], 0.55, 2.4); W.keep({ s: s + 12, remove: () => g.remove() }); }, 460); return; } // one lamp shines through the spruces: only a spark, its light would drown the blue shade in front of the kicker
    markers(this, W, 6, this.length, 19); lampPole(this, W, this.width + 5, this.k1.lip + 6); lampPole(this, W, this.width + 5, this.k2.lip + 4); if (R() < 0.75) this._jumper(W, 'boarderRed', 5, this.k2, 'airSpread', R.range(24, 34), 16, 9);
    for (const k of this.jumps) for (const e of [-1, 1]) this.at(k.lip, () => W.prop('piste', 'marker', k.u + e * (k.w / 2 - 0.25), k.lip - 0.5, this, { seed: 7, scale: 0.6, sink: 0.05 })); // lip of the jump, seen from above
    // boxes and rails stand in lines on the flats, a banner in front of them. Straw bales close the ends
    const line = (q, u) => { if (Math.abs(u - this.line(q)) < lerp(3.2, 2.5, d)) return; this.at(q, () => W.prop('piste', R() < 0.5 ? 'box' : 'rail', u, q, this, { yaw: 0 })); this.at(q - 5, () => W.prop('piste', 'bale', u + 1.1, q - 5.2, this, { yaw: 0.2, seed: q | 0 })); }; line(R.range(24, 32), -S * 8); line(this.k1.lip - 6, -S * R.range(6.5, 9)); line(this.k2.lip - 5, S * R.range(6.5, 9)); line(this.k2.lip + 40, -S * R.range(3.5, 7)); this.at(this.k1.q - 8, () => W.prop('piste', 'banner', S * (this.width - 1), this.k1.q - 8, this, { yaw: S * -0.5 })); this.at(this.k2.q - 6, () => W.prop('piste', 'banner', -S * (this.width - 1), this.k2.q - 6, this, { yaw: S * 0.5 }));
    this.people(W, R, R.int(1, 2), RIDERS.slice(0, 3), 2.6);
  }
  /** he rides ahead of the ball, `far` metres on the way to the kicker, and lets it catch up: `near` metres are left when he leaves the lip. In the air he seems to hang while the ball rolls up to him, then he stays beside it, so the trick always happens in front of the camera, however fast the ball is */
  _jumper(W, type, seed, k, trick, run, far, near, end) {
    this.at(k.q, () => { const a = W.human(type, seed); if (!a) return; const lip = this.s0 + k.lip, foot = lip - k.L, S = Math.sign(k.u), n = W.npcs.jumper(a, { sec: this, k, u: k.u - S * (this.film ? 0.9 : 1.2), trick, run, near: this.film ? 0.9 : 1.3, after: S * -2.5, release: W.freeHuman, ...(end ? { end } : {}) }), up = n.update; let v = 0, last = null; n.yaw = 0; play0(n);
      n.update = (m, dt, ball, w) => {
        if (m.stage === 1) { if (!m.hung) { m.hung = true; m.vy = 4.7; m.T = this.film ? 1.02 : 1.2; } const t = m.air || 0, gap = m.s + ball.pos.z - (this.film ? 1.6 : 3.6 + 5 * Math.max(0, t - 0.7)); m.vs = damp(m.vs, clamp(-ball.vel.z - (this.film && t > 0.74 ? 11 : clamp(gap * 7, -4, 12.5)), 3.5, 20), 14, dt); } if (m.stage !== 0) { const air = m.stage === 1; up(m, dt, ball, w); if (air && trick === 'backflip') { const p = clamp((m.air || 0) / (m.T * 0.92)); m.yaw = S * 1.15 * smooth(0, 0.34, p) * (1 - smooth(0.74, 0.98, p)); } return; } /* he lies across his way while he turns over: the camera sees the whole board, and the head swings round towards the ball */ const sb = -ball.pos.z, d = lip - sb, goal = sb + lerp(near, far, smooth(near, near + 40, d)), vg = last === null || dt <= 0 ? 0 : clamp((goal - last) / dt, 0, 20); last = goal; m.go = true; m.off ??= false; if (!m.off && m.s - sb < far + 24) m.off = true; // it takes him three seconds to get up to speed
        const want = m.off ? clamp(vg + (goal - m.s) * 0.55, m.s < foot - 2 ? 0 : 4, 19) : 0; v += clamp(want - v, -9 * dt, 6 * dt); const e = Math.exp(-2.6 * dt); m.v = 10.5 + (v - 10.5) / e; up(m, dt, ball, w); if (m.stage !== 0) return; const c = smooth(foot - 3, foot - 17, m.s), ph = m.s / 5.4, amp = 1.5 * c * smooth(2, 7, v); m.x += amp * Math.sin(ph) + S * (this.film ? 5 * smooth(foot - 2, foot - 24, m.s) : 1.1 * c); m.yaw = damp(m.yaw, -Math.atan(amp * Math.cos(ph) / 5.4), 8, dt); w.npcs.onGround(m); a.p.lean = m.bend = damp(m.bend || 0, clamp(-Math.sin(ph) * v * v * amp / 286, -0.9, 0.9), 6, dt); if (Math.abs(a.p.lean) > 0.3) w.npcs.ev.spray?.(m, Math.abs(a.p.lean) * v * (this.film ? 0.4 : 1));
      };
    }, 430);
  }
}
/** he stands and waits until the ball comes */
const play0 = n => { n.actor.p.crouch = 0.3; };
