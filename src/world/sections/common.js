// What all slope scenes share: the snow of a ski run, obstacles along the way, markers, nets, lamps.
import { smooth, noise2, fbm2, lerp, clamp } from '../../core/math.js';

export const blocked = (line, u, q, gap) => Math.abs(u - line(q)) < gap;
/** the last glow in the west: a weak, colourless light from one side that gives snow and ball their shape where no flood light reaches */
export const DUSK = 0.042;
/** where the groomer drives in the film scenes */
export const LANE = 5.1;

// --- the ground ------------------------------------------------------------------------------------------------------
/** metres to the next seam between two groomer lanes (see terrain/snow.js) */
const seam = u => { const f = u / 5.2 + 0.5; return (0.5 - Math.abs(f - Math.floor(f) - 0.5)) * 5.2; };
/** what a day of skiing leaves of a groomed run: ribs survive in islands only, between them the snow is scraped smooth or cut up, and most seams between the lanes are gone. comb: how clear the ribs still are. Same output as Section.surface before its features */
export function skied(u, x, s, w, o, comb = 0.8) {
  const e = Math.abs(u) - w, isle = smooth(0.0, 0.34, fbm2(x / 6.5 + 3, s / 27, 2)), cut = smooth(0.05, 0.42, noise2(x / 3.1 + 40, s / 11));
  o[0] = (1 - smooth(-2.5, 0.2, e)) * (0.08 + comb * isle) * (1 - 0.8 * cut) * lerp(0.3 * isle, 1, smooth(0.25, 0.9, seam(u))); o[1] = smooth(-1.6, 1.2, e) * (1 - smooth(3, 9, e)) * 0.9 + 0.03 + 0.3 * cut * (1 - smooth(-1, 1, e)); o[2] = smooth(0, 6, e); o[3] = 0; return o;
}
/** shallow waves 1 to 3 m wide, longer than wide: the lamps stand low, so a few centimetres give the snow its light and dark streaks */
export const relief = (x, s) => 0.034 * noise2(x / 1.7 + 11, s / 8) + 0.014 * noise2(x / 0.9 + 5, s / 3.9);
/** slope with brows: a little flatter before each of them, then the run drops away, so ball and riders stand against what lies behind. base: rise per metre or q => rise */
export const brows = (base, list, k = 1) => q => { let a = typeof base === 'function' ? base(q) : base; for (const b of list) a += k * (0.13 * smooth(b - 2, b + 7, q) * (1 - smooth(b + 15, b + 30, q)) - 0.075 * smooth(b - 22, b - 10, q) * (1 - smooth(b - 3, b + 3, q))); return a; };
/** 0..1: how close q is to one of those brows */
export const onBrow = (list, q) => { let k = 0; for (const b of list) k = Math.max(k, smooth(b - 18, b - 4, q) * (1 - smooth(b + 6, b + 18, q))); return k; };

/** tracks of everybody who was here before: two grooves for skis, one for a board, between u0 and u1. They go into the imprint map just before they come into view, so they cost nothing to draw */
export const oldTracks = (R, n, u0, u1, { q0 = -99, q1 = 1e4, boards = 0.4, turn = 1 } = {}) => Array.from({ length: n }, () => { const board = R() < boards, a = R.range(0.5, 1.4) * turn * (board ? 1.4 : 1), l = R.range(5.5, 11), p = R.range(0, 6.3), u = R.range(u0, u1), k = R.range(-0.05, 0.05), m = R.range(30, 90); return { board, q0, q1, bite: q => Math.abs(Math.sin(q / l + p)), u: q => u + k * (q - m) + a * Math.sin(q / l + p) + 0.22 * Math.sin(q / 4.1 + p * 3) }; });
/** what a caterpillar belt leaves on CUT metres: the rungs of a ladder, right across and flat, or they would turn into rows of dots in the motion blur */
export const bars = (T, x, z, half) => { for (let k = 0; k < 3; k++) { const y = z - (k * CUT) / 3, j = 0.03 * noise2(x * 3.1, z * 2.3 + k * 5); T.stamp(x - half * 0.8, y + j, x + half * 0.8, y - j, 0.065, 0.022, 0.02, true); } };
const CUT = 0.6, SEEN = 28.4, dice = (a, b) => { const h = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return h - Math.floor(h); };
/** snow that a blade has pushed aside: so many pits cut into each other that broken lumps stay between them. t: { clods: pits per step (12 for each metre of width), w: half width, u, q0, q1 } */
const clods = (T, W, s0, t, q) => { const n = t.clods * smooth(t.q0, t.q0 + 4, q) * smooth(t.q1, t.q1 - 6, q); for (let i = 0; i < n; i++) { const a = dice(q, i), b = dice(i + 0.5, q), c = dice(q + 7, i) * 6.28, e = dice(i, q + 3), l = 0.03 + 0.24 * e * e, s = s0 + q + b * CUT, x = W.xAt(s, t.u(q) + (2 * a - 1) * t.w), g = dice(i + 9, q), r = (0.045 + 0.1 * g * g) * lerp(1, 0.6, Math.abs(2 * a - 1)); T.stamp(x, -s, x + Math.cos(c) * l, -s - Math.sin(c) * l, r, 0.03 + r * (0.45 + 0.6 * e), 0.02, i % 4 === 0); } };
/** presses the tracks in sec.old, piece by piece ahead of the ball. Call it every frame */
export function cutTracks(sec, W) {
  if (!sec.old?.length) return; const T = W.ctx.trail, end = Math.min(W.ballS + SEEN - sec.s0, sec.length); let q = Math.max(sec.cutTo ?? 0, end - 42, 0);
  for (let n = 0; q < end && n < 3; n++, q += CUT) { const a = sec.s0 + q, b = a + CUT; for (const t of sec.old) { if (q < t.q0 || q > t.q1) continue; const x0 = W.xAt(a, t.u(q)), x1 = W.xAt(b, t.u(q + CUT)); if (t.belt) { bars(T, x0, -a, t.belt); continue; } if (t.clods) { clods(T, W, sec.s0, t, q); continue; } const k = t.bite(q); if (t.board) T.stamp(x0, -a, x1, -b, lerp(0.13, 0.07, k), lerp(0.008, 0.022, k), 0.012 * k); else for (const o of [-0.13, 0.13]) T.stamp(x0 + o, -a, x1 + o, -b, 0.045, 0.010, 0.003); } } sec.cutTo = q;
}
/** whoever rides past leaves tracks as well */
export function carve(W) {
  const T = W.ctx.trail; for (const n of W.npcs?.list || []) {
    const ski = n.actor.home === 'skis'; if ((!ski && n.actor.home !== 'board') || n.mode !== 'script' || n.stage === 1 || n.g?.kind !== 'snow') { n.cutX = undefined; continue; } const x = n.x, z = -n.s; if (n.cutX === undefined) { n.cutX = x; n.cutZ = z; continue; } const dx = x - n.cutX, dz = z - n.cutZ, l = Math.hypot(dx, dz); if (l < 0.3) continue;
    if (l < 3) { const nx = -dz / l * 0.13, nz = dx / l * 0.13, k = clamp(Math.abs(n.actor.p.lean) * 1.6); if (ski) for (const o of [-1, 1]) T.stamp(n.cutX + nx * o, n.cutZ + nz * o, x + nx * o, z + nz * o, 0.045, 0.02 + 0.012 * k, 0.008); else T.stamp(n.cutX, n.cutZ, x, z, lerp(0.13, 0.06, k), lerp(0.014, 0.035, k), 0.02 * k); } n.cutX = x; n.cutZ = z;
  }
}

// --- things along the way --------------------------------------------------------------------------------------------
/** sprinkle obstacles, always leaving the safe line open */
export function scatter(sec, W, R, { q0 = 20, q1 = sec.length - 10, every = 15, gap = 2.6, half = sec.width - 1.5, kinds }) { for (let q = q0 + R.range(0, every * 0.5); q < q1; q += every * R.range(0.7, 1.35)) { let u = 0, ok = false; for (let i = 0; i < 6 && !ok; i++) { u = R.range(-half, half); ok = !blocked(sec.line, u, q, gap); } if (!ok) continue; const k = R.pick(kinds); const uu = u, qq = q, seed = R.int(1, 999), yaw = R.range(-0.6, 0.6); sec.at(q, () => k(W, uu, qq, yaw, seed)); } }
export const rock = sec => (W, u, q, yaw, seed) => W.prop('rocks', ['boulderA', 'boulderB', 'boulderC'][seed % 3], u, q, sec, { yaw: yaw * 5, scale: 0.7 + (seed % 7) * 0.07, sink: 0.08 });
export const thing = (sec, kind, o = {}) => (W, u, q, yaw, seed) => W.prop('piste', kind, u, q, sec, { yaw, seed, ...o });
export const markers = (sec, W, q0, q1, step = 16) => { for (let q = q0; q < q1; q += step) for (const k of [-1, 1]) sec.at(q, () => W.prop('piste', 'marker', k * (W.track.wAt(sec.s0 + q) + 0.8), q, sec, { seed: q | 0 })); };
/** safety net along the edge: every panel is turned along the edge, so they join */
export const nets = (sec, W, side, q0, q1, out = 1.4) => { for (let q = q0; q < q1; q += 3) sec.at(q, () => { const s = sec.s0 + q, a = W.xAt(s, side * (W.track.wAt(s) + out)), b = W.xAt(s + 3, side * (W.track.wAt(s + 3) + out)); return W.prop('piste', 'net', (a + b) / 2 - W.track.cxAt(s + 1.5), q + 1.5, sec, { yaw: Math.atan2(3, b - a), scale: Math.hypot(b - a, 3) / 3, seed: q | 0 }); }); };
export const lampPole = (sec, W, u, q) => sec.at(q, () => W.prop('piste', 'floodPole', u, q, sec, { yaw: Math.sign(u) * Math.PI / 2, keep: 12 }), 460);

// --- places a ski area has. Each one keeps `gap` metres from the safe line and tells how far down it reaches ----------
const beside = (sec, q, side, gap, max) => { const l = sec.line(q); return side > 0 ? Math.max(l + gap, max) : Math.min(l - gap, -max); };
/** a snow gun at work: straw bales and a net keep skiers off its mast, a sign warns above it. Its heap of new snow is a feature, see gunHeap */
export function gunSite(sec, W, R, q, side) { const w = () => W.track.wAt(sec.s0 + q), put = (k, du, dq, o) => sec.at(q + dq, () => W.prop('piste', k, side * (w() + du), q + dq, sec, o), 460); put('snowGun', 2.2, 0, { yaw: side * (Math.PI / 2 + 0.5), keep: 10 }); for (const [du, dq, y] of [[0.5, -2.6, 0.12], [1.9, -3.1, -0.1], [3.2, -2.7, -0.2]]) put('bale', du, dq, { yaw: side * y, seed: R.int(1, 99) }); put('signTriangle', 0.3, -17, { yaw: side * -0.15, seed: 3 }); lampPole(sec, W, side * (sec.width + 5), q + 8); return q + 6; }
export const gunHeap = (heap, sec, R, q, side) => heap({ u: side * (sec.width - 6), q: q - 4, ru: 3.6, rq: 9, h: R.range(0.55, 0.85), side, seed: R.range(0, 99) });
/** a mast in the middle of the run, wrapped in bales on the uphill side, the piste is marked around it */
export function mast(sec, W, R, q, side, gap) { const u = clamp(beside(sec, q, side, gap + 1.2, 0), -sec.width + 2, sec.width - 2); if (Math.abs(u - sec.line(q)) < gap) return q; sec.at(q, () => W.prop('piste', 'floodPole', u, q, sec, { yaw: side * Math.PI / 2, keep: 12 }), 460); for (const [du, dq, y] of [[-1.05, -0.9, 0.5], [0.1, -1.55, 0], [1.2, -0.8, -0.5]]) sec.at(q + dq, () => W.prop('piste', 'bale', u + du, q + dq, sec, { yaw: y, seed: R.int(1, 99) })); for (const [du, dq] of [[-1.9, -4], [1.9, -4]]) sec.at(q + dq, () => W.prop('piste', 'marker', u + du, q + dq, sec, { seed: 7 })); return q + 3; }
/** training course: short poles left and right in turn, beside the safe line, a net below the last ones */
export function slalom(sec, W, R, q, side, gap, n = 6) { const u = q => clamp(beside(sec, q, side, gap + 1.8, 0), -sec.width + 2.5, sec.width - 2.5), way = q => u(q) + 1.7 * Math.sin((q - q0) / 9 * Math.PI), q0 = q; for (let i = 0; i < n; i++) { const g = q0 + 4.5 + i * 9, k = i % 2 ? -1 : 1; for (const d of [0, 0.85]) sec.at(g, () => W.prop('piste', 'marker', u(g) + k * (0.55 - d), g, sec, { seed: 3 + (i % 2) * 4, scale: 0.94 })); } return { q0, end: q0 + n * 9, way }; }
/** rock that sticks out of the run: marked with crossed poles, snow has drifted against it */
export function snag(sec, W, R, q, side, gap) { const u = clamp(beside(sec, q, side, gap + 0.9, 0), -sec.width + 1.5, sec.width - 1.5); if (Math.abs(u - sec.line(q)) < gap) return q; const sc = R.range(0.7, 1), k = R.pick(['boulderA', 'boulderB', 'boulderC']), yaw = R.range(0, 6); sec.at(q, () => W.prop('rocks', k, u, q, sec, { yaw, scale: sc, sink: 0.22 })); for (const du of [-1.1, 1.2]) sec.at(q - 2, () => W.prop('piste', 'marker', u + du, q - 2.1 - du * 0.2, sec, { seed: 5 })); return q + 2; }
