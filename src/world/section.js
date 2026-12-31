// A stretch of the run. Subclasses in ./sections describe shape, surface, light, trees and what happens there.
import { smooth, noise2, fbm2, clamp, lerp, rng } from '../core/math.js';
export const PISTE_KEY = [1.9, 0.46];
export class Section {
  constructor(o) { Object.assign(this, { name: 'section', length: 160, slope: 0.19, width: 14, right: 17, left: -15, straight: false, key: PISTE_KEY, flood: 0.9, tint: 0, sky: 1, features: [], grow: 1, exposure: 1, wake: 0.45, treeR: 8, treeL: 12 }, o); /* further fields the game reads: eye (how fast the exposure follows, 1/s), shutter, shade (strength of the powder's own shadow), moon 0..1, sink (rad, tips the far range down), loose (the ball stirs up powder), edge (m, light blends with the scene before), ballLit, amb, dome ... */ this.items = []; }
  /** called once the section knows s0/s1 and its random generator */
  plan(R, lap) {}
  height(u, q, x, s, h) { for (const f of this.features) if (q > f.q0 && q < f.q1) h += f.add(u, q); return h; }
  surface(u, q, x, s, w, o) { const e = Math.abs(u) - w, worn = fbm2(x / 8 + 3, s / 21, 2) * 1.7, cut = smooth(0.12, 0.42, noise2(x / 4.3 + 40, s / 15)); /* a day of skiing: smooth, worn and cut-up stretches */ o[0] = (1 - smooth(-2.5, 0.2, e)) * lerp(1, 0.3, smooth(-0.35, 0.45, worn)) * (1 - 0.7 * cut); o[1] = smooth(-1.6, 1.2, e) * (1 - smooth(3, 9, e)) * 0.9 + 0.12 + 0.3 * cut * (1 - smooth(-1, 1, e)); o[2] = smooth(0, 6, e); o[3] = 0; for (const f of this.features) if (f.surf && q > f.q0 && q < f.q1) f.surf(u, q, o); }
  /** -> o = [flood 0..2, tint, sky, warm] */
  light(u, q, x, s, w, o) { const pool = 0.88 + 0.26 * noise2(s / 38, 4.2) + 0.08 * noise2(x / 9, s / 14); o[0] = this.flood * Math.max(0, pool) * (1 - 0.96 * smooth(w + 1, w + 13, Math.abs(u))); o[1] = this.tint; o[2] = this.sky * (1 - 0.3 * smooth(w + 8, w + 18, Math.abs(u))); o[3] = 0; } // the lamps point at the piste, the forest beside it stays dark
  /** tree density 0..1 at a point; kind chosen by treeKind */
  tree(u, q, x, s, w) { const e = Math.abs(u) - w, m = (u < 0 ? this.treeL : this.treeR) + 5 * noise2(s / 31, u < 0 ? 3.7 : 8.1); if (e < m) return 0; const patch = 0.5 + 0.5 * fbm2(x / 27 + 9, s / 27, 3) * 2.4; return clamp((0.2 + 0.8 * smooth(m, m + 22, e)) * (0.18 + 0.9 * patch)) * (u < 0 ? 0.85 : 1); }
  /** size of the trees: low and loose along an open piste so the mountains stay in view, full grown further out */
  treeSize(u, q, w, x, s) { const e = Math.abs(u) - w; return (u < 0 ? lerp(0.5, 0.92, smooth(8, 46, e)) : lerp(0.62, 1.02, smooth(6, 40, e))) * (1 + 0.42 * noise2(x / 11 + 3, s / 13)); }
  treeKind(u, q, r, w, kinds) { const e = Math.abs(u) - w; if (e < 9 && r() < 0.34) return r.pick(kinds.young); return r.pick(kinds.mature); }
  /** queue content: runs when the ball comes within `ahead` metres of section metre q */
  at(q, fn, ahead = 420) { this.items.push({ s: this.s0 + q, ahead, fn }); }
  spawn(W, R, lap) {}
  /** directions for the camera, see SHOT in game/camera.js. o comes with the defaults, change what this scene needs at section metre q */
  shot(q, ball, o) {}
  /** the hand lets go of the ball (first scene of a lap only) */
  thrown(W) {}
  enter(W) {} leave(W) {}
  update(dt, W, ball) {}
}
/** smooth random line through a section that always stays free of obstacles */
export function safeLine(R, L, half, step = 26) { const p = [0]; for (let q = step; q < L + step * 2; q += step) p.push(clamp(p[p.length - 1] + R.range(-1, 1) * half * 0.95, -half, half)); return q => { const f = clamp(q / step, 0, p.length - 1.001), i = Math.floor(f), t = f - i, k = t * t * (3 - 2 * t); return lerp(p[i], p[i + 1], k); }; }
