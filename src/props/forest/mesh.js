// Turns the skeletons of grow.js into triangles, at every level of detail. No three.js here: plain arrays, so the bake script can use the same code.
// Vertex layout (packed later): p xyz | n normal + matter | d ao, tone, v (blades: 0 twig .. 1 tip; needle ribbons: 0.5 twig, 0 and 1 needle tips), thr/seed | u two free values (see each builder)
// matter: 1 snow, -0.5 needles, -1 wood. 0.5 .. -0.6 belongs to the coarse blades: axis .. end of the side branches, the shader draws the snow lines there (see matterMask in shade.js).
import { rng, lerp, clamp, smooth, noise2 } from '../../core/math.js';
import { D2R, TYPES, KINDS, add, sub, mul, dot, len, norm, cross, mix3, along, dirAt, trunkAt, trunkR, profile, thrAt } from './grow.js';
export const NEEDLE = -0.5, WOOD = -1, SNOW = 1, REACH = 0.0190; // REACH: how far needles stand off the twig (m)

export class Mesh {
  constructor() { this.p = []; this.n = []; this.d = []; this.u = []; this.i = []; }
  get verts() { return this.p.length / 3; } get tris() { return this.i.length / 3; }
  v(p, n, m, ao, tone = 0.5, v = 0, thr = 0, a = 0, b = 0) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2], m); this.d.push(ao, tone, v, thr); this.u.push(a, b); return this.p.length / 3 - 1; }
  t(...ix) { for (const i of ix) this.i.push(i); }
  /** append another mesh through fn(position, normal) -> [position, normal]; mod(d, u) may change the d and u attributes */
  add(o, fn = null, mod = null) { const base = this.verts, uu = [0, 0]; for (let i = 0; i < o.verts; i++) { let p = [o.p[i * 3], o.p[i * 3 + 1], o.p[i * 3 + 2]], n = [o.n[i * 4], o.n[i * 4 + 1], o.n[i * 4 + 2]], d = [o.d[i * 4], o.d[i * 4 + 1], o.d[i * 4 + 2], o.d[i * 4 + 3]]; const m = o.n[i * 4 + 3]; uu[0] = o.u[i * 2]; uu[1] = o.u[i * 2 + 1]; if (mod) d = mod(d, uu, p) || d; if (fn) [p, n] = fn(p, n); this.v(p, n, m, d[0], d[1], d[2], d[3], uu[0], uu[1]); } for (const k of o.i) this.i.push(k + base); return this; }
}
const perp = d => { let U = Math.abs(d[1]) > 0.86 ? cross(d, [0.8, 0, 0.6]) : sub([0, 1, 0], mul(d, d[1])); U = norm(U); return [U, norm(cross(d, U))]; };

/** tapered tube through points; sides 3..8 */
export function tube(M, pts, r0, r1, sides, { m = WOOD, ao = 0.6, tone = 0.5, thr = 0, tip = true, aoFn = null } = {}) {
  const n = pts.length - 1; let prev = null, [U, S] = perp(dirAt(pts, 0));
  for (let k = 0; k <= n; k++) { const d = dirAt(pts, (k - 0.5) / n); U = norm(sub(U, mul(d, dot(U, d)))); S = cross(d, U); const r = lerp(r0, r1, k / n), ring = []; for (let j = 0; j < sides; j++) { const a = j / sides * 6.2832, e = add(mul(U, Math.cos(a)), mul(S, Math.sin(a))); ring.push(M.v(add(pts[k], mul(e, r)), e, m, aoFn ? aoFn(k / n, e) : ao, tone, 0, thr, k / n, j / sides)); } if (prev) for (let j = 0; j < sides; j++) { const a = prev[j], b = prev[(j + 1) % sides], c = ring[j], e = ring[(j + 1) % sides]; M.t(a, c, b, b, c, e); } prev = ring; }
  if (tip) { const t = M.v(add(pts[n], mul(dirAt(pts, 1), r1 * 1.5)), dirAt(pts, 1), m, ao, tone, 0, thr); for (let j = 0; j < sides; j++) M.t(prev[j], t, prev[(j + 1) % sides]); }
}
/** darkness inside a bough: near the axis and at the trunk the needles see little sky */
const needleAO = (t, s, y) => clamp((0.26 + 0.74 * Math.pow(s, 0.75)) * lerp(0.62, 1, smooth(0, 0.5, t)) * lerp(0.86, 1, clamp(1 + y * 2)));

/** close-up: every twig carries three rows of needles as ribbons (the single needles are cut out in the shader), wood below.  u = metres along the twig, metres left to its end + 0.1 */
export function needles0(b, buried = null) {
  const M = new Mesh(), r = rng(b.o.seed * 7 + 1), W = REACH;
  const row = (pts, l, t, s0, s1, tone) => { // one twig, polyline pts
    const n = pts.length - 1, seed = r(), roll = r() * 6.28, ext = W * 0.95; let at = 0; const rings = [];
    for (let k = 0; k <= n; k++) { const d = dirAt(pts, (k - 0.5) / n), [U, S] = perp(d), hang = smooth(0.55, 0.9, Math.abs(d[1])); if (k) at += len(sub(pts[k], pts[k - 1])); const p = k === n ? add(pts[k], mul(d, ext)) : pts[k], q = at + (k === n ? ext : 0); const ao = needleAO(t, lerp(s0, s1, k / n), p[1]); const ring = [M.v(p, U, NEEDLE, ao * 0.75, tone, 0.5, seed, q, l - q + 0.1)];
      for (const a of [-0.18, 1.571, 3.32]) { const A = lerp(a, a * 1.27 + roll, hang), e = norm(add(mul(S, Math.cos(A)), mul(U, Math.sin(A)))); const w = W * (k === 0 ? 0.72 : k === n ? 0.62 : 1) * (Math.abs(a - 1.571) < 0.1 ? 0.8 : 1); ring.push(M.v(add(p, mul(e, w)), norm(add(mul(e, 0.75), add(mul(U, 0.45), mul(d, 0.15)))), NEEDLE, ao, tone, 1, seed, q, l - q + 0.1)); } rings.push(ring); }
    for (let k = 0; k < n; k++) for (let j = 1; j <= 3; j++) { const A = rings[k], B = rings[k + 1]; M.t(A[0], A[j], B[0], B[0], A[j], B[j]); }
  };
  if (!b.o.bare) {
    for (const l of b.lats) { const pts = [along(l.pts, 0.12), along(l.pts, 0.42), along(l.pts, 0.72), l.pts[4]]; if (!buried || !(buried(pts[1]) && buried(pts[2]) && buried(pts[3]))) row(pts, l.len * 0.88, l.t, 0.12, 1, r()); for (const w of l.tw) if (!buried || !(buried(w.a) && buried(w.b) && buried(mix3(w.a, w.b, 0.5)))) row([w.a, w.b], w.len, l.t, w.s * 0.8 + 0.1, w.s * 0.8 + 0.25, r()); }
    for (const w of b.tips) row([w.a, w.b], w.len, 1, 0.9, 1, r()); for (let i = 5; i < 16; i += 1) row([b.axis[i], b.axis[i + 1]], b.L / 16, i / 16, 0.35, 0.4, r());
  }
  return M;
}
/** 4 to 9 m: one flat ribbon per twig, needles on both sides, cut out by the same shader */
export function needles1(b, buried = null) {
  const M = new Mesh(), r = rng(b.o.seed * 7 + 2), W = REACH * 1.06; if (b.o.bare) return M;
  const row = (pts, l, t, s0, s1, tone) => { const n = pts.length - 1, seed = r(), ro = (r() - 0.5) * 1.5; let at = 0, prev = null; for (let k = 0; k <= n; k++) { const d = dirAt(pts, (k - 0.5) / n), [U, S0] = perp(d), S = add(mul(S0, Math.cos(ro)), mul(U, Math.sin(ro))), N = norm(add(add(mul(U, 0.75), mul(d, 0.2)), [0, 0.25, 0])); if (k) at += len(sub(pts[k], pts[k - 1])); const e = k === n ? W * 0.95 : 0, p = add(pts[k], mul(d, e)), q = at + e, ao = needleAO(t, lerp(s0, s1, k / n), p[1]), w = W * (k === n ? 0.7 : 1); const A = M.v(add(p, mul(S, -w)), norm(add(N, mul(S, -0.6))), NEEDLE, ao, tone, 0, seed, q, l - q + 0.1), B = M.v(add(p, mul(S, w)), norm(add(N, mul(S, 0.6))), NEEDLE, ao, tone, 1, seed, q, l - q + 0.1); if (prev) M.t(prev[0], prev[1], A, A, prev[1], B); prev = [A, B]; } };
  for (const l of b.lats) { const pts = [along(l.pts, 0.10), along(l.pts, 0.55), l.pts[4]]; if (!buried || !(buried(pts[1]) && buried(pts[2]))) row(pts, l.len * 0.9, l.t, 0.2, 1, r()); for (const w of l.tw) if (!buried || !(buried(w.a) && buried(w.b))) row([w.a, w.b], w.len, l.t, w.s * 0.8 + 0.1, w.s * 0.8 + 0.25, r()); }
  for (const w of b.tips) row([w.a, w.b], w.len, 1, 0.9, 1, r()); for (let i = 5; i < 16; i += 2) row([b.axis[i], b.axis[Math.min(16, i + 2)]], b.L / 8, i / 16, 0.35, 0.4, r());
  return M;
}
/** the wood of a bough: main limb and (close up) the side branches */
export function wood(b, lod) {
  const M = new Mesh(), o = b.o, big = Math.pow(b.L / 2, 0.8), R = (o.bare ? 0.011 : 0.017) * (0.35 + 0.65 * big) * (o.slim || 1), step = lod === 0 ? 1 : lod === 1 ? 2 : 4; const pts = b.axis.filter((_, i) => i % step === 0); pts[0] = add(pts[0], [-0.12, 0.02, 0]);
  tube(M, pts, R * 1.25, R * (o.round ? 0.35 : 0.16), lod === 0 ? 6 : lod === 1 ? 4 : 3, { tone: 0.5, aoFn: (t, e) => (0.42 + 0.3 * t) * (0.75 + 0.25 * e[1]) });
  if (o.bare) for (const l of b.lats) { if (lod === 2 && l.len < 0.12) continue; tube(M, lod === 0 ? l.pts : [l.pts[0], l.pts[2], l.pts[4]], R * 0.42, R * 0.12, 3, { ao: 0.7, tone: 0.45 }); if (lod < 2) for (const w of l.tw) tube(M, [w.a, w.b], R * 0.2, R * 0.08, 3, { ao: 0.75, tone: 0.45, tip: false }); }
  else if (lod === 0) for (const l of b.lats) tube(M, [l.pts[0], l.pts[1], l.pts[2]], R * 0.26, R * 0.12, 3, { ao: 0.45, tone: 0.5, tip: false });
  return M;
}
/** 9 to 22 m: opaque spikes as thin as needled twigs. lod 2: the side branch and up to five of its twigs, lod 3: the side branch and one or two */
export function tufts(b, lod) {
  const M = new Mesh(), o = b.o, r = rng(o.seed * 13 + lod), UP = [0, 1, 0], far = lod === 3; if (o.bare) return M;
  const nrm = (d, S, k) => norm(add(add(mul(UP, 0.62), mul(d, 0.42)), mul(S, k)));
  const spike = (p, e, w, t, s, tone, w0 = 0.62, w1 = 0.86) => { const D = sub(e, p), d = norm(D), [U, S0] = perp(d), ro = (r() - 0.5) * 1.7, S = add(mul(S0, Math.cos(ro)), mul(U, Math.sin(ro))), A = needleAO(t, s, p[1]) * 0.8, E = needleAO(t, s + 0.25, e[1]), cut = r() < 0.5, at = (f, k) => add(add(p, mul(D, f)), mul(S, w * k)); const a = M.v(at(0, -w0), nrm(d, S, -0.5), NEEDLE, A, tone, 0), b = M.v(at(0, w0), nrm(d, S, 0.5), NEEDLE, A, tone, 0), x = M.v(at(cut ? 1 : 0.80, -w1), nrm(d, S, -0.5), NEEDLE, E, tone, 1), y = M.v(at(cut ? 0.80 : 1, w1), nrm(d, S, 0.5), NEEDLE, E, tone, 1); M.t(a, b, x, x, b, y); }; // a needled twig is a brush of even thickness that ends ragged: a strip, cut at a slant
  for (const l of b.lats) {
    const tone = r(), n = Math.min(l.tw.length, far ? (l.len > 0.3 ? 2 : 1) : Math.min(5, 1 + Math.round(l.len * 9))), every = l.tw.length / Math.max(1, n), k = 1 + 0.13 * Math.min(4, every - 1), end = norm(sub(l.pts[4], l.pts[3]));
    if (far) spike(along(l.pts, 0.05), add(l.pts[4], mul(end, 0.03)), 0.024, l.t, 0.45, tone, 0.8, 0.7); else { const m = along(l.pts, 0.52); spike(along(l.pts, 0.05), add(m, mul(norm(sub(m, l.pts[1])), 0.04)), 0.017, l.t, 0.3, tone, 0.8, 0.95); spike(along(l.pts, 0.48), add(l.pts[4], mul(end, 0.025)), 0.017, l.t, 0.75, tone, 0.95, 0.7); }
    for (let i = 0; i < n; i++) { const w = l.tw[Math.min(l.tw.length - 1, Math.floor((i + r()) * every))], g = norm(sub(w.b, w.a)); spike(w.a, add(w.a, mul(g, w.len * k + REACH)), 0.0148 * k * (far ? 1.15 : 1), l.t, w.s * 0.8 + 0.05, tone * 0.5 + r() * 0.5); }
  }
  for (const w of b.tips) spike(w.a, add(w.b, mul(norm(sub(w.b, w.a)), 0.03)), 0.0165, 1, 0.9, r(), 0.95, 0.42);
  if (!o.round) for (let i = 4; i < 16; i += 4) spike(add(b.axis[i], [0, -0.015, 0]), add(b.axis[Math.min(16, i + 5)], [0, -0.015, 0]), 0.040 * Math.pow(b.L / 2, 0.5) * (1 - i / 22), i / 16, 0.1, 0.4, 0.9, 0.5);
  return M;
}

/** one bough as a few triangles, snow and needles on the same surface: matter runs from 0.5 on the axis to -0.6 at the ends of the side branches, u.x = metres along the bough (where the side branch starts), u.y = snow load. lod 0: about 30 spikes (fine: 48), 1: a dozen, 2: six, 3: two, 4: one (half the bough). All faces look up. */
export function blade(b, lod, fine = false) {
  const M = new Mesh(), o = b.o, r = rng(o.seed * 17 + lod), UP = [0, 1, 0], big = Math.sqrt(b.L / 2), H = o.snow * big * (o.bare ? 0.02 : 0.055), off = rng(o.seed * 29)() * 9; // off: the same for all levels, so the snow pattern stays where it is when the level changes
  const face = (i, j, k) => { const p = q => [M.p[q * 3], M.p[q * 3 + 1], M.p[q * 3 + 2]], n = cross(sub(p(j), p(i)), sub(p(k), p(i))); if (n[1] < 0) M.t(i, k, j); else M.t(i, j, k); };
  const matter = w => 0.5 - 1.1 * w; // w: 0 axis .. 1 end of the side branch
  if (o.bare) { // a ribbon on edge, wood below, some snow along the top
    if (lod > 1) return M; const e = lod ? [0, 16] : [0, 6, 11, 16], T = norm([0, 1, r() < 0.5 ? 0.5 : -0.5]); let prev = null;
    for (const i of e) { const w = (0.014 + 0.004 * lod) * (1 - i / 22), p = b.axis[i], u = off + i / 16 * b.L, q = [M.v(add(p, mul(T, w)), [0.1, 0.9, 0.3], 0.44, 0.8, 0.4, 0, 0, u, 0.7), M.v(add(p, mul(T, -w)), [0, 0.3, 0.9], WOOD, 0.65, 0.4, 0, 0, u, 0.7)]; if (prev) M.t(prev[0], q[0], prev[1], prev[1], q[0], q[1]); prev = q; }
    if (!lod) for (const l of b.lats) if (l.len > 0.12) { const D = norm(sub(l.pts[4], l.pts[0])), S = mul(norm(cross(D, [0.1, 1, 0])), 0.008); face(M.v(add(l.pts[0], S), UP, WOOD, 0.7), M.v(sub(l.pts[0], S), UP, WOOD, 0.7), M.v(l.pts[4], UP, WOOD, 0.8)); } return M; }
  if (o.round) { const n = [9, 4, 3, 2, 1][lod]; for (let g = 0; g < n; g++) { const a = g * 2.4, t = lod === 4 ? 0.1 : g / n * 0.62, e = Math.min(1.06, t + 0.40 + 0.5 / n), D = [0, Math.cos(a), Math.sin(a)], R = o.lat * (1.05 - 0.75 * t), S = [0, -D[2], D[1]], w = 0.05 * (1 - 0.5 * t) + 0.018 * lod, p = along(b.axis, t); M.t(M.v(add(p, mul(S, -w)), D, -0.4, 0.7, 0.5), M.v(add(p, mul(S, w)), D, -0.4, 0.7, 0.5), M.v([b.L * e, D[1] * R * (n > 1 ? 1 : 0), D[2] * R * (n > 1 ? 1 : 0)], norm(add(D, [0.5, 0, 0])), -0.4, 1, 0.6, 1)); if (lod < 2) { const c = [b.L * (t + 0.16), D[1] * R * 0.6, D[2] * R * 0.6]; M.t(M.v(p, D, 0.3, 0.8), M.v(add(c, mul(S, 0.05)), D, 0.1, 0.8), M.v(add(c, [0.13, 0, 0]), D, -0.3, 1)); } } return M; }
  // axis: raised by the snow lying on it
  const ax = (t, dy = 0) => add(along(b.axis, t), [0, H * smooth(0, 0.2, t) * (1 - 0.7 * smooth(0.6, 1, t)) + dy, 0]); const tip = add(along(b.axis, 1), mul(dirAt(b.axis, 1), o.twig * 0.8));
  const V = (p, n, w, t, sd, tone, a = 1) => M.v(p, norm(n), matter(w), needleAO(t, 0.25 + 0.75 * w, 0) * a, tone, w, 0, t * b.L + off, o.snow);
  if (lod < 3) { // thin spikes, one per real side branch, both sides on one shared row of vertices along the axis
    const n = [{ broad: 15, curtain: 15, fan: 12, comb: 12, short: 9, spray: 7, tip: 5, laden: 11, ladenS: 8 }, { broad: 6, curtain: 6, fan: 5, comb: 5, short: 4, spray: 4, tip: 3, laden: 5, ladenS: 4 }, { broad: 3, curtain: 3, fan: 3, comb: 3, short: 2, spray: 2, tip: 1, laden: 3, ladenS: 2 }, { broad: 25, curtain: 26, fan: 20, comb: 21, short: 14, spray: 11, tip: 6, laden: 15, ladenS: 11 }][fine ? 3 : lod][o.name], ts = Array.from({ length: n + 1 }, (_, g) => clamp(0.02 + [0.95, 0.78, 0.70][lod] * (g + (g && g < n ? (r() - 0.5) * 0.5 : 0)) / n)), row = ts.map((t, g) => V(ax(t, 0.10 * big * noise2(t * 3.1 + off, 5.3) * smooth(0, 0.25, t)), UP, 0, t, 1, 0.5)); // the snow line rises and sinks a little on its way
    for (const sd of [-1, 1]) { const L = b.lats.filter(l => l.side === sd); for (let g = 0; g < n; g++) { const tm = (ts[g] + ts[g + 1]) / 2, near = L.filter(l => l.t >= ts[g] - 0.02 && l.t <= lerp(ts[g], ts[g + 1], lod && n < 4 ? 0.6 : 1) + 0.02), l = near.length ? (lod ? near.reduce((p, q) => (q.len > p.len ? q : p)) : r.pick(near)) : L.reduce((p, q) => (Math.abs(q.t - tm) < Math.abs(p.t - tm) ? q : p)); face(row[Math.max(0, g - 1)], row[g + 1], V(lod ? along(l.pts, lerp(0.95, 0.60, smooth(0.30, 0.78, tm))) : add(l.pts[4], mul(norm(sub(l.pts[4], l.pts[2])), o.twig * 0.45)), [0.3, 0.6, sd * 0.8], 1, tm, sd, r())); } } // each spike also covers the stretch before its own: a closed bough with a short ragged fringe, not a row of flags. Coarse levels taper towards the tip, where the real twigs thin out
    const S = norm(cross(dirAt(b.axis, 1), UP)), w = o.twig * (0.5 + 0.20 * lod), a = [0.93, 0.70, 0.58][lod]; // a slender end: boughs are widest in the middle
    face(V(add(ax(a), mul(S, -w)), UP, 0.6, a, 1, 0.5), V(add(ax(a), mul(S, w)), UP, 0.6, a, 1, 0.5), V(tip, [0.4, 0.8, 0], 1, 1, 1, 0.6)); return M;
  }
  for (const sd of [-1, 1]) {
    const L = b.lats.filter(l => l.side === sd).sort((p, q) => p.t - q.t); if (!L.length) continue; const out = [0, 0, sd]; const pick = (t0, t1) => { let best = null, W = -1; for (const l of L) if (l.t >= t0 && l.t <= t1 && l.len > W) { W = l.len; best = l; } return best || L.reduce((p, q) => (Math.abs(q.t - (t0 + t1) / 2) < Math.abs(p.t - (t0 + t1) / 2) ? q : p)); };
    const end = l => add(l.pts[4], mul(norm(sub(l.pts[4], l.pts[2])), o.twig * 0.45));
    if (lod === 4 && (sd > 0) !== (off > 4.5)) continue; // one half is enough: from the trunk to the tip, so the snow line stays
    const l = pick(0.2, 0.7), s = end(l), A = V(ax(0.0), [0, 1, sd * 0.3], 0, 0.1, sd, 0.5), S = V(s, [0.2, 0.7, sd * 0.7], 1, l.t, sd, 0.5), E = V(tip, [0.4, 0.8, 0], 0.3, 1, sd, 0.5); face(A, S, E);
  }
  return M;
}

/** rotation of a bough in its tree: Ry(az) Rz(pitch) Rx(roll), returned as a function on points and directions */
export function boughFrame(q) { const ca = Math.cos(q.az), sa = Math.sin(q.az), cp = Math.cos(q.pitch), sp = Math.sin(q.pitch), cr = Math.cos(q.roll), sr = Math.sin(q.roll); return v => { const y1 = v[1] * cr - v[2] * sr, z1 = v[1] * sr + v[2] * cr, x2 = v[0] * cp - y1 * sp, y2 = v[0] * sp + y1 * cp; return [x2 * ca + z1 * sa, y2, -x2 * sa + z1 * ca]; }; }

/** n boughs that stand in for all of them: evenly spread over the crown, the most prominent ones first */
function chosen(k, boughs, n) {
  const c = boughs.filter(q => !TYPES[q.type].bare && !TYPES[q.type].round).map(q => { const R = TYPES[q.type].L * q.s * Math.cos(q.pitch), P = profile(k, q.h); return { q, a: q.az, h: q.p[1] / (0.55 + 0.16 * P), w: R / (P + 0.1) }; }).sort((a, b) => b.w - a.w); if (c.length <= n) return c.map(b => b.q);
  let lo = 0, hi = 4, best = []; for (let i = 0; i < 9; i++) { const d = (lo + hi) / 2, D = d * d, out = []; for (const b of c) if (out.every(o => { const da = Math.abs(((o.a - b.a) % 6.2832 + 9.4248) % 6.2832 - 3.1416), dh = o.h - b.h; return dh * dh + da * da > D; })) out.push(b); if (out.length > n) lo = d; else { hi = d; best = out; } } return best.map(b => b.q);
}
const LOAD = [0.78, 0.55, 0.58, 1.30, 1.36]; // snow per level, measured: a wall of trees keeps its mean colour (within ~5 %) where two levels swap
/** a whole tree in one mesh. lods 0 to 2 keep every bough as a blade, 3 and 4 fewer and fewer half boughs. blades: [lod][type], fringe: [type] */
export function treeMesh(k, boughs, blades, fringe, lod) {
  if (k.type === 'prop') return propMesh(k, lod + 1);
  const M = new Mesh(), stand = k.type === 'stand', young = k.type === 'young'; const list = boughs;
  const put = (q, B, wide = 1, s = 1) => { if (!B || !B.tris) return; const o = TYPES[q.type], F = boughFrame(q), out = [Math.cos(q.az), 0, -Math.sin(q.az)]; const bd = q.bend || 0; M.add(B, (p, n) => [add(q.p, mul(F([p[0], p[1] - bd * p[0] * p[0], p[2] * wide]), q.s * s)), norm(add(mul(F([n[0] + 2 * bd * p[0] * n[1], n[1], n[2]]), 0.8), mul(out, 0.35)))], (d, u, p) => { u[1] *= q.snow * LOAD[lod]; if (u[0]) u[0] += q.tone * 37; /* every bough has its own snow pattern */ return [d[0] * lerp(q.ao[0], q.ao[1], clamp(p[0] / o.L)), d[1] * 0.6 + q.tone * 0.4, clamp(d[2]), q.thr]; }); };
  const inner = (q, f = 0.66) => { const o = TYPES[q.type]; return !o.bare && !o.round && o.L * q.s * Math.cos(q.pitch) < profile(k, q.h) * f; };
  if (lod < 2) for (const q of list) { const low = !young && q.p[1] < (lod ? 1.7 : 2.5), l = lod && !low || !lod && q.h < 0.6 && inner(q, 0.76) ? 1 : 0; put(q, low && !lod && !l ? fringe[q.type] : blades[l][q.type], l ? 1.08 : 1); } // the lowest boughs stand out against the snow and get finer spikes, those inside the crown coarse ones
  else if (k.type === 'bush') return M;
  else if (lod === 2) for (const q of list) { const o = TYPES[q.type]; if (o.bare) { if (stand) put(q, blades[1][q.type]); } else put(q, blades[inner(q, 0.75) ? 3 : 2][q.type], 1.12); }
  else { // half boughs, wider to cover the same area, around a dark core
    const far = lod === 4, n = Math.round((young ? 0.30 : stand ? 0.62 : k.H / 22) * (far ? 108 : 235)); for (const q of chosen(k, list, n)) put(q, blades[4][q.type], far ? 2.15 : 1.5, far ? 1.0 : 0.96); for (const q of list) if (TYPES[q.type].round) put(q, blades[lod][q.type]);
    const sides = far ? 3 : 4, seg = far ? 2 : 3; let prev = null; for (let i = 0; i <= seg; i++) { const u = i / seg * 0.94, h = lerp(k.base + 0.25, k.H, u), c = trunkAt(k, h), R = profile(k, u) * (i ? (far ? 0.27 : 0.19) : 0.12) + 0.04, ring = []; for (let j = 0; j < sides; j++) { const a = (j + i * 0.5) / sides * 6.2832, e = [Math.cos(a), 0, Math.sin(a)]; ring.push(M.v(add(c, mul(e, R)), norm([e[0], 0.6, e[2]]), 0.24, lerp(0.16, 0.36, u), 0.25, 0.1, thrAt(k, h), h * 1.6 + j * 2.3, 0.10)); } if (prev) for (let j = 0; j < sides; j++) { const n = (j + 1) % sides; M.t(prev[j], ring[j], prev[n], prev[n], ring[j], ring[n]); } prev = ring; }
  }
  if (lod < 3 && !young) { let prev = null; for (const [u, R] of [[0.66, 0.085], [0.985, 0.022]]) { const c = trunkAt(k, k.H * u), ring = []; for (let j = 0; j < 3; j++) { const a = j * 2.0944 + u * 3, e = [Math.cos(a), 0, Math.sin(a)]; ring.push(M.v(add(c, mul(e, R * k.H / 22)), e, NEEDLE, 0.4, 0.3, 0.3, thrAt(k, k.H * u))); } if (prev) for (let j = 0; j < 3; j++) { const n = (j + 1) % 3; M.t(prev[j], ring[j], prev[n], prev[n], ring[j], ring[n]); } prev = ring; } } // the leader between the topmost whorls
  // trunk; the merged trees fade in storey by storey, the trunk comes last
  if (k.type === 'bush') return M; const sides = [6, 5, 4, 3, 3][lod], seg = stand ? [8, 6, 4, 2, 1][lod] : [5, 3, 1, 1, 0][lod]; if (seg) { const top = stand ? 0.9 : lod > 1 ? 0.3 : 0.88, pts = Array.from({ length: seg + 1 }, (_, i) => { const h = lerp(-0.5, k.H * top, i / seg); return trunkAt(k, h); }); let prev = null; pts.forEach((p, i) => { const h = Math.max(0, p[1]), R = trunkR(k, h) * (lod > 2 ? 1.2 : 1), ring = []; for (let j = 0; j < sides; j++) { const a = j / sides * 6.2832 + 0.6, e = [Math.cos(a), 0, Math.sin(a)]; const shade = stand && h < k.base ? 0.55 : 0.10; ring.push(M.v(add(p, mul(e, R)), e, WOOD, shade * lerp(0.7, 1, clamp(h / 3)), 0.4, 0, 1, h)); } if (prev) for (let j = 0; j < sides; j++) { const n = (j + 1) % sides; M.t(prev[j], ring[j], prev[n], prev[n], ring[j], ring[n]); } prev = ring; }); }
  return M;
}

/** close-up trunk with bark uv in metres; root flare, shallow bulges, reaches below the ground for slopes */
export function trunkMesh(k) {
  const M = new Mesh(); if (k.type === 'bush') return M; if (k.type === 'prop') return propMesh(k, 0); const young = k.type === 'young', stand = k.type === 'stand', n = young ? 7 : 18, top = k.H * (young ? 0.92 : 0.96), seg = young ? 10 : 34, r = rng(k.seed * 5 + 2), ph = [r() * 6, r() * 6, r() * 6]; let prev = null, v = 0, last = null;
  for (let i = 0; i <= seg; i++) { const t = Math.pow(i / seg, 1.5), h = lerp(-0.7, top, t), c = trunkAt(k, h), R = trunkR(k, Math.max(0, h)), ring = []; if (last) v += len(sub(c, last)); last = c; const flare = Math.exp(-Math.max(0, h) / (k.r0 * 1.6));
    for (let j = 0; j <= n; j++) { const a = (j % n) / n * 6.28319, root = 1 + flare * 0.22 * Math.sin(a * 3 + ph[0]) + flare * 0.12 * Math.sin(a * 5 + ph[1]) + 0.05 * Math.sin(a * 2 + h * 1.3 + ph[2]) + 0.025 * Math.sin(a * 4 - h * 3.1), e = [Math.cos(a), 0, Math.sin(a)]; const ao = clamp((stand && h < k.base ? 0.88 : lerp(0.68, 0.36, smooth(0, k.base + 1.5, h))) * lerp(0.6, 1, smooth(-0.05, 0.5, h))); ring.push(M.v(add(c, mul(e, R * root)), norm([e[0], 0.12 * flare, e[2]]), WOOD, ao, 0.5, 0, 0, j / n * Math.max(1, Math.round(6.283 * k.r0 / 0.55)) * 0.55, v)); }
    if (prev) for (let j = 0; j < n; j++) M.t(prev[j], ring[j], prev[j + 1], prev[j + 1], ring[j], ring[j + 1]); prev = ring; }
  return M;
}

/** stump and fallen log with the snow on top. q: 0 close up (bark uv in metres) .. 4 far, nothing beyond. matter 0: cut wood */
export function propMesh(k, q) {
  const M = new Mesh(), r = rng(k.seed), ph = [r() * 6, r() * 6, r() * 6, r() * 6]; if (q > 4) return M; const UP = [0, 1, 0], R0 = k.r0, sh = q ? 0.8 : 1;
  /** closed or open grid of points P(i, j), normals from the neighbours, pointing away from mid(p) */
  const sheet = (ni, nj, P, m, ao, mid, tone = 1) => { const N = (i, j) => { const a = P(Math.min(ni, i + 0.5), j), b = P(Math.max(0, i - 0.5), j), c = P(i, j + 0.5), d = P(i, j - 0.5); const x = cross(sub(a, b), sub(c, d)), out = norm(sub(P(i, j), mid(P(i, j)))), n = len(x) > 1e-6 ? norm(x) : out; return dot(n, out) < 0 ? mul(n, -1) : n; }, base = M.verts; for (let i = 0; i <= ni; i++) for (let j = 0; j <= nj; j++) { const p = P(i, j), n = N(i, j); M.v(p, n, m, ao(p, n, i / ni), tone, 0, 0, p[3], p[4]); } for (let i = 0; i < ni; i++) for (let j = 0; j < nj; j++) { const a = base + i * (nj + 1) + j; M.t(a, a + nj + 1, a + 1, a + 1, a + nj + 1, a + nj + 2); } };
  if (k.name === 'stump') {
    const n = [18, 10, 7, 5, 4][q], hs = q ? [-0.2, 0.06, 0.45] : [-0.35, -0.12, 0, 0.07, 0.17, 0.31, 0.45], bump = (a, h) => 1 + Math.exp(-Math.max(0, h) / 0.16) * (0.42 + 0.30 * Math.sin(a * 3 + ph[0]) * 0.8 + 0.12 * Math.sin(a * 5 + ph[1])) + 0.04 * Math.sin(a * 2 + ph[2]);
    const at = (list, i) => { const f = clamp(i, 0, list.length - 1), a = Math.floor(f), b = Math.min(list.length - 1, a + 1); return Array.isArray(list[0]) ? [lerp(list[a][0], list[b][0], f - a), lerp(list[a][1], list[b][1], f - a)] : lerp(list[a], list[b], f - a); };
    sheet(hs.length - 1, n, (i, j) => { const a = -j / n * 6.28319, h = at(hs, i), R = R0 * bump(a, h); return [Math.cos(a) * R, h + (h > 0.4 ? 0.03 * Math.cos(a + 1) : 0), Math.sin(a) * R, j / n * 1.1, h]; }, WOOD, p => sh * lerp(0.6, 1, smooth(0.02, 0.3, p[1])), p => [0, p[1], 0]);
    const prof = q > 1 ? [[0.92, 0.445], [1.15, 0.50], [0.78, 0.63], [0, 0.665]] : [[0.90, 0.447], [1.04, 0.440], [1.13, 0.457], [1.17, 0.495], [1.14, 0.540], [1.04, 0.582], [0.85, 0.618], [0.58, 0.645], [0.29, 0.660], [0, 0.664]]; // a cushion that hangs over the edge
    sheet(prof.length - 1, n, (i, j) => { const a = -j / n * 6.28319, [f, y] = at(prof, i), top = smooth(0.46, 0.60, y), w = 1 + 0.075 * Math.sin(a * 2 + ph[3]) + 0.05 * Math.sin(a * 3 + ph[0]) + 0.035 * Math.sin(a * 5 + ph[1] + y * 9), x = Math.cos(a) * f * w, z = Math.sin(a) * f * w; return [x * R0 + 0.012, y + top * (0.035 * noise2(x * 1.3 + ph[2], z * 1.3) + 0.022 * (x * 0.8 + z * 0.5) - 0.02) + (1 - top) * 0.012 * Math.sin(a * 4 + ph[1]), z * R0, 0, 0]; }, SNOW, (p, n) => clamp(0.72 + 0.4 * n[1], 0.35, 1), () => [0, 0.53, 0]);
    const foot = [[0.94, 0.120], [1.35, 0.082], [2.0, 0.040], [2.9, -0.012], [3.7, -0.26]]; // snow piled up around the foot
    if (q < 3) sheet(foot.length - 1, n, (i, j) => { const a = -j / n * 6.28319, [f, y] = at(foot, i), R = i < 0.6 ? R0 * bump(a, y) * f : R0 * (f + (bump(a, y) - 1) * 0.6 * (1 - i / 4)) * (1 + 0.10 * Math.sin(a * 2 + ph[2]) + 0.06 * Math.sin(a * 3 + ph[1])); return [Math.cos(a) * R, y + (i < 3.4 ? 0.035 * Math.sin(a * 2 + ph[3]) + 0.018 * Math.sin(a * 5 + ph[0]) : 0), Math.sin(a) * R, 0, 0]; }, SNOW, (p, n, t) => lerp(0.62, 1, smooth(0, 0.6, t)), p => [p[0] * 0.6, p[1] - 1, p[2] * 0.6]);
  } else {
    const n = [14, 8, 6, 4, 3][q], ni = [12, 5, 2, 1, 1][q], L = 2.3, c = x => [x, 0.19 + 0.05 * Math.sin(x * 0.9 + ph[0]) - 0.03 * x / L, 0.09 * Math.sin(x * 0.8 + ph[1])], rad = x => lerp(R0 * 1.08, R0 * 0.70, (x + L) / (2 * L)) * (1 + 0.04 * Math.sin(x * 5 + ph[2])), X = i => lerp(-L, L, i / ni);
    sheet(ni, n, (i, j) => { const a = -j / n * 6.28319, x = X(i), p = c(x), R = rad(x) * (1 + 0.05 * Math.sin(a * 3 + x * 2)); return [x, p[1] + Math.sin(a) * R, p[2] + Math.cos(a) * R, j / n * 1.1, x]; }, WOOD, (p, m) => sh * clamp(0.85 + 0.35 * m[1], 0.4, 1), p => c(p[0]));
    for (const e of [-1, 1]) { const p = c(e * L), R = rad(e * L), m = M.v([e * (L + 0.015), p[1], p[2]], [e, 0, 0], 0, 0.75 * sh, 1, 0, 0, 0, 0), g = []; for (let j = 0; j < n; j++) { const a = j / n * 6.28319; g.push(M.v([e * L, p[1] + Math.sin(a) * R, p[2] + Math.cos(a) * R], [e, 0, 0], 0, 0.6 * sh, 1, 0, 0, Math.sin(a) * R, Math.cos(a) * R)); } for (let j = 0; j < n; j++) M.t(m, g[j], g[(j + 1) % n]); }
    const mi = [40, 12, 5, 2, 1][q], mj = [9, 5, 3, 2, 2][q]; // snow: a long roll on the upper side, slipped off in two places
    sheet(mi, mj, (i, j) => { const u = i / mi, x = lerp(-L * 0.985, L * 0.97, u), p = c(x), R = rad(x), v = j / mj * 2 - 1, gap = 1 - 0.8 * Math.exp(-(((u - 0.27) / 0.035) ** 2)) - 0.65 * Math.exp(-(((u - 0.71) / 0.025) ** 2)), H = 0.125 * gap * smooth(0, 0.05, u) * smooth(1, 0.94, u) * (1 + 0.62 * noise2(u * 9, 3.3) + 0.22 * noise2(u * 31, 7.7 + v)), a = v * (0.74 + 0.34 * gap + 0.22 * noise2(u * 17, v > 0 ? 1.1 : 5.9)) + 0.24 * noise2(u * 6, 9.1), rr = R * 0.97 + H * Math.pow(Math.max(0, 1 - v * v), 0.42); return [x, p[1] + Math.cos(a) * rr, p[2] + Math.sin(a) * rr, 0, 0]; }, SNOW, (p, m) => clamp(0.6 + 0.5 * m[1], 0.4, 1), p => c(p[0]));
    const bank = [[0.86, 0.180], [1.3, 0.150], [2.2, 0.115], [3.4, 0.078], [4.9, 0.0]], bi = [26, 9, 4, 2, 1][q]; // it lies half buried: snow drifted against both sides
    if (q < 3) for (const e of [-1, 1]) sheet(bi, 4, (i, j) => { const u = i / bi, x = lerp(-L * 1.05, L * 1.05, u), p = c(clamp(x, -L, L)), R = rad(clamp(x, -L, L)), f = clamp(j, 0, 4), k = Math.min(3, Math.floor(f)), t = f - k, w = lerp(bank[k][0], bank[k + 1][0], t), y = lerp(bank[k][1], bank[k + 1][1], t), end = smooth(0, 0.05, u) * smooth(1, 0.95, u); return [x, y * lerp(0.4, 1, end) + (j < 3.4 ? 0.045 * noise2(u * 6 + e * 3, 4.4 + j * 0.3) * end + (p[1] - 0.19) * 0.7 : 0), p[2] + e * R * w * (1 + 0.16 * noise2(u * 6, e * 5 + 2)), 0, 0]; }, SNOW, (p, m, t) => lerp(0.66, 1, smooth(1.0, 2.2, Math.abs(p[2] - c(clamp(p[0], -L, L))[2]) / R0)), p => [p[0], p[1] - 1, p[2] * 0.7]);
    if (q < 2) for (let i = 0; i < 4; i++) { const x = r.range(-1.9, 1.9), a = r.range(-0.4, 1.0) * (r() < 0.5 ? -1 : 1), p = c(x), d = norm([0.35, Math.cos(a), Math.sin(a)]), l = r.range(0.06, 0.38), e = add(p, mul(d, rad(x) + l * 0.6)); tube(M, [add(p, mul(d, rad(x) * 0.8)), e, add(e, mul(norm(add(d, [0.3, -0.35, 0.1])), l * 0.4))], 0.017, 0.007, q ? 3 : 6, { ao: 0.7 * sh, tone: 1 }); }
  }
  return M;
}
