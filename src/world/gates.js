// Rows across the run with one way through, as ski areas build them where people get too fast: staggered nets, bales and boards, a band of rock, a belt of young spruces.
// The first lap has none (it follows the film). From the second lap on they decide how far you get: nobody rolls straight on through all of them.
import { clamp, lerp, smooth } from '../core/math.js';
const STYLE = { start: ['net', 'rock', 'wood'], piste: ['net', 'rock', 'wood', 'net'], groomer: ['rock', 'wood', 'net'], park: ['wood', 'net'], blau: ['belt', 'rock', 'belt'] };
const EDGE = 6; // metres beyond the markers that are closed as well

/** a row at section metre q, open `half` metres to both sides of g. put(mod, kind, u, q, options) */
const ROWS = {
  net(put, R, q, g, half, w) { for (const k of [-1, 1]) { let a = g + k * half, p = q; put('piste', 'marker', a, p, { seed: 5 }); for (let i = 0; i < 6 && Math.abs(a) < w + 1; i++) { const b = a + k * 2.92, n = p - 0.75; put('piste', 'net', (a + b) / 2, (p + n) / 2, { yaw: Math.atan2(k * (n - p), 2.92), scale: 1.005, seed: i + 1 }); a = b; p = n; } } return w + 1; },
  wood(put, R, q, g, half, w) { for (const k of [-1, 1]) { let a = g + k * (half + 0.7), p = q; for (let i = 0; i < 6 && Math.abs(a) < w + 0.5; i++) { put('piste', 'bale', a, p, { yaw: R.range(-0.25, 0.25), seed: R.int(1, 99) }); if (i > 3) { a += k * 1.9; p -= 0.4; continue; } put('piste', i % 2 ? 'crate' : 'banner', a + k * (i % 2 ? 1.35 : 2.4), p - 0.35, { yaw: k * R.range(-0.12, 0.02), seed: R.int(1, 99) }); a += k * (i % 2 ? 2.6 : 4.7); p -= 0.7; } } return w; },
  rock(put, R, q, g, half, w) { for (const k of [-1, 1]) { let a = g + k * (half + 0.9), i = 0; while (Math.abs(a) < w + 0.5 && i < 5) { const big = i % 2 === 0; put('rocks', big ? R.pick(['boulderB', 'boulderC']) : R.pick(['boulderA', 'boulderB']), a, q - i * 0.9 + R.range(-1.3, 1.3), { yaw: R.range(0, 6), scale: R.range(0.72, 1), sink: 0.16 }); a += k * R.range(2.9, 3.9); i++; } } for (const k of [-1, 1]) put('piste', 'marker', g + k * (half - 0.35), q - 2.6, { seed: 5 }); return w; },
  belt(put, R, q, g, half, w) { for (const k of [-1, 1]) { let a = g + k * (half + 0.2); for (let i = 0; i < 7 && Math.abs(a) < w + 1; i++) { put('tree', 'young', a, q - i * 0.5 + R.range(-1.6, 1.6), { scale: R.range(0.75, 1.25) }); a += k * R.range(1.5, 2.3); } } return w; },
};
/** where a row may stand: in sight a second and a half before the ball is there (not right behind a brow or a kicker), away from kickers and from the groomer */
const free = (sec, q) => !(sec.brow || []).some(b => q > b - 3 && q < b + 40) && !sec.features.some(f => (f.type === 'kicker' && q > f.q0 - 12 && q < f.q1 + 40) || (f.type === 'heap' && q > f.q0 - 2 && q < f.q1 + 2)) && !(sec.meet && Math.abs(q - sec.meet) < 24) && !(sec.set || []).some(([k, a, , n]) => (k === 'slalom' && q > a - 4 && q < a + n * 9 + 3) || (k !== 'slalom' && Math.abs(q - a) < 5));

export function gates(sec, W, R) {
  const kinds = STYLE[sec.name], line = sec.line2 || sec.line; if (sec.film || !kinds || !line) return; const d = sec.diff ?? 0.4, wide = typeof sec.width === 'function' ? sec.width : () => sec.width, step = lerp(52, 28, smooth(0.35, 0.9, d)), half = lerp(3.95, 2.45, d); let g0 = null, q0 = 0; sec.fixed ||= [];
  const put = (mod, kind, u, q, o) => { if (mod === 'tree') return void sec.fixed.push({ u, q, kind, scale: o.scale }); sec.at(q, () => W.prop(mod, kind, u, q, sec, o)); };
  for (let q = (sec.first ? 80 : 20) + R.range(0, 12); q < sec.length - 9; q += 2) {
    if (!free(sec, q)) continue; const w = wide(q), g = clamp(line(q), -w + 3, w - 3); if (g0 !== null && Math.abs(g - g0) > (q - q0) * 0.17) continue; // so far to the side in so short a time: nobody could make it
    const w1 = ROWS[R.pick(kinds)](put, R, q, g, half, w); for (const k of [-1, 1]) for (let a = w1 + 1.6; a < w + EDGE; a += R.range(1.9, 2.8)) put('tree', 'young', k * a, q + R.range(-1.5, 1.5), { scale: R.range(0.7, 1.2) });
    (W.rows ||= []).push({ s: sec.s0 + q, g, half }); // riders take the way through as well
    g0 = g; q0 = q; q += step * R.range(0.8, 1.2);
  }
}
