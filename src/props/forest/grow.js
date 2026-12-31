// Growth rules of the spruces: single boughs (skeleton + the snow lying on them) and whole trees (which bough sits where).
// Pure maths without three.js, shared by the browser and by the offline snow bake (tools/sculpt/forest.mjs): same seeds, same shapes.
import { rng, lerp, clamp, smooth, noise2 } from '../../core/math.js';
export const D2R = Math.PI / 180;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]), norm = a => mul(a, 1 / (len(a) || 1)), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** Bough library. +X points away from the trunk, Y up, metres.
 *  L length, lat longest side branch, step spacing of side branches, hang how far they fall (0 plate .. 1 curtain), droop sag of the main axis, up lift of its tip,
 *  ang angle of the side branches to the axis (at the trunk, at the tip), twig/sub length and spacing of the needled twigs, fall share of side branches that hang straight down, snow load */
export const TYPES = [
  { name: 'broad', L: 2.5, lat: 0.84, step: 0.058, hang: 0.74, droop: 0.42, up: 0.34, ang: [80, 34], twig: 0.135, sub: 0.030, t0: 0.06, snow: 0.80, seed: 11, fall: 0.36, web: 0.050 },
  { name: 'curtain', L: 2.35, lat: 0.74, step: 0.052, hang: 1.00, droop: 0.54, up: 0.18, ang: [76, 36], twig: 0.140, sub: 0.031, t0: 0.07, snow: 0.58, seed: 29, fall: 0.52 },
  { name: 'fan', L: 1.7, lat: 0.70, step: 0.054, hang: 0.72, droop: 0.38, up: 0.40, ang: [76, 34], twig: 0.125, sub: 0.030, t0: 0.06, snow: 0.76, seed: 37, fall: 0.34, web: 0.046 },
  { name: 'comb', L: 1.55, lat: 0.60, step: 0.049, hang: 1.02, droop: 0.50, up: 0.14, ang: [74, 36], twig: 0.130, sub: 0.031, t0: 0.07, snow: 0.54, seed: 43, fall: 0.52 },
  { name: 'short', L: 1.05, lat: 0.47, step: 0.048, hang: 0.68, droop: 0.34, up: 0.30, ang: [72, 34], twig: 0.115, sub: 0.030, t0: 0.06, snow: 0.72, seed: 59, fall: 0.3 },
  { name: 'spray', L: 0.78, lat: 0.35, step: 0.040, hang: 0.66, droop: 0.30, up: 0.22, ang: [70, 34], twig: 0.105, sub: 0.030, t0: 0.09, snow: 0.78, seed: 61, fall: 0.25 },
  { name: 'tip', L: 0.46, lat: 0.19, step: 0.036, hang: 0.18, droop: 0.02, up: 0.16, ang: [60, 32], twig: 0.085, sub: 0.029, t0: 0.10, snow: 0.6, seed: 73, fall: 0 },
  { name: 'leader', L: 0.95, lat: 0.075, step: 0.050, hang: 0.0, droop: 0, up: 0, ang: [48, 28], twig: 0.045, sub: 0.030, t0: 0.04, snow: 0.35, seed: 83, round: true },
  { name: 'dead', L: 1.25, lat: 0.34, step: 0.11, hang: 0.34, droop: 0.34, up: 0.0, ang: [68, 44], twig: 0.10, sub: 0.075, t0: 0.14, snow: 0.42, seed: 97, bare: true },
  { name: 'snag', L: 0.72, lat: 0.2, step: 0.12, hang: 0.15, droop: 0.14, up: -0.05, ang: [60, 45], twig: 0.07, sub: 0.07, t0: 0.2, snow: 0.38, seed: 103, bare: true },
  { name: 'laden', L: 0.98, lat: 0.40, step: 0.044, hang: 0.62, droop: 0.74, up: 0.04, ang: [72, 34], twig: 0.105, sub: 0.030, t0: 0.05, snow: 1.75, seed: 109, fall: 0.22, web: 0.085 },
  { name: 'ladenS', L: 0.56, lat: 0.25, step: 0.038, hang: 0.55, droop: 0.62, up: 0.06, ang: [68, 34], twig: 0.090, sub: 0.029, t0: 0.06, snow: 1.75, seed: 127, fall: 0.12, web: 0.085 },
  { name: 'shrub', L: 1.15, lat: 0.50, step: 0.095, hang: -0.22, droop: -0.10, up: 0.0, ang: [44, 30], twig: 0.17, sub: 0.085, t0: 0.20, snow: 0.20, seed: 131, bare: true, slim: 0.62 },
];

/** line that starts at p in direction d and is bent towards the ground on its way */
function fall(p, d, L, hang, K, r, wob = 0.12) { const pts = [p]; let q = p; for (let k = 0; k < K; k++) { const s = (k + 0.5) / K; const e = norm([d[0] + (r() - 0.5) * wob, d[1] - hang * 2.0 * Math.pow(s, 1.15) + (r() - 0.5) * wob * 0.7, d[2] + (r() - 0.5) * wob]); q = add(q, mul(e, L / K)); pts.push(q); } return pts; }
export function along(pts, s) { const n = pts.length - 1, f = clamp(s) * n, i = Math.min(n - 1, Math.floor(f)); return mix3(pts[i], pts[i + 1], f - i); }
export function dirAt(pts, s) { const n = pts.length - 1, i = Math.min(n - 1, Math.floor(clamp(s) * n)); return norm(sub(pts[i + 1], pts[i])); }

/** Skeleton: axis (17 points), lats: side branches { t, side, len, pts[5], tw: [{ a, b, len, s }] }, tips: twigs that sit directly on the axis */
export function growBough(o) {
  const r = rng(o.seed * 101 + 7), L = o.L, n = 16, axis = []; const bend = (r() - 0.5) * 0.16, wob = r() * 6.28, kink = o.bare ? 0.022 : 0.010;
  for (let i = 0; i <= n; i++) { const t = i / n; axis.push([L * (t - 0.12 * o.droop * t * t), L * (-o.droop * 0.40 * Math.pow(t, 1.7) + o.up * 0.34 * Math.pow(t, 3.4)) + L * kink * 0.6 * noise2(t * 5 + wob, 3.1), L * (bend * Math.sin(t * 2.6) + kink * noise2(t * 6, wob))]); }
  const lats = []; let side = r() < 0.5 ? -1 : 1, t = o.t0;
  while (t < 0.975) {
    const shape = lerp(o.bare ? 0 : 0.42, 1, smooth(o.t0 - 0.06, o.t0 + 0.32, t)) * Math.pow(1 - t, 0.62) * 1.28 + 0.12; const drop = r() < (o.fall || 0), L1 = o.lat * shape * r.range(0.58, 1.24) * (r() < 0.10 ? 0.5 : 1) * (drop ? 0.72 : 1); const p = along(axis, t), T = dirAt(axis, t);
    const al = lerp(o.ang[0], o.ang[1], Math.pow(t, 0.8)) * D2R + (r() - 0.5) * 0.3; let S = norm(cross(T, [0, 1, 0])); if (o.round) { const a = r() * 6.283; S = add(mul(S, Math.cos(a)), mul(cross(S, T), Math.sin(a))); side = 1; } S = mul(S, side);
    let d = add(mul(T, Math.cos(al)), mul(S, Math.sin(al))); if (!o.round) d = add(d, [0, o.bare ? (r() - 0.55) * 0.9 : -0.02 - 0.16 * o.hang + (r() - 0.5) * 0.24, 0]); if (drop) d = add(mul(d, 0.55), [0, -r.range(0.5, 1.1), 0]); d = norm(d);
    const pts = fall(p, d, L1, o.hang * r.range(0.75, 1.2), 4, r, o.bare ? 0.35 : 0.22), l = { t, side, len: L1, pts, tw: [] };
    const m = Math.max(1, Math.round(L1 / o.sub)); let sd = r() < 0.5 ? -1 : 1;
    if (!o.bare || r() < 0.6) for (let j = 0; j < m; j++) {
      const s = 0.10 + 0.88 * (j + r() * 0.7) / m, ld = dirAt(pts, s), a = along(pts, s); const tl = Math.max(0.026, Math.min(L1 * 0.62, o.twig * (1.12 - 0.52 * s) * r.range(0.48, 1.26))); let W = cross(ld, [0, 1, 0]); W = len(W) < 0.35 ? norm(add(mul(S, 0.4 * sd), mul(T, sd))) : norm(W); W = mul(W, sd); sd = -sd;
      const an = (o.bare ? 55 : 45) * D2R + (r() - 0.5) * 0.7; let e = add(mul(ld, Math.cos(an)), mul(W, Math.sin(an))); e = norm(add(e, [0, o.round ? 0.1 : (o.bare ? (r() - 0.5) : -(0.12 + 0.75 * o.hang) * r.range(0.4, 1.25)), 0])); l.tw.push({ a, b: add(a, mul(e, tl)), len: tl, s });
    }
    lats.push(l); if (r() > 0.13) side = -side; t += (o.step / L) * r.range(0.62, 1.38) * (1 - 0.3 * t);
  }
  const tips = []; { const p = axis[n], T = dirAt(axis, 1), S = norm(cross(T, [0, 1, 0])); if (!o.bare) for (const [k, l] of [[0, 1], [-0.5, 0.75], [0.55, 0.7]]) tips.push({ a: p, b: add(p, mul(norm(add(T, mul(S, k))), o.twig * l * 1.05)), len: o.twig * l * 1.05, s: 1 }); }
  return { o, L, axis, lats, tips };
}

/** Snow resting on a bough: flattened capsules along the axis and along the side branches for as long as those are not too steep to hold it. Returns { f(x,y,z) (roughly metres, negative inside), caps, lo, hi } */
export function snowField(b, amount = 1) {
  const { o, L, axis, lats } = b, r = rng(o.seed * 53 + 5), caps = []; const S = o.snow * amount, big = Math.pow(L / 2.0, 0.45);
  const put = (a, c, ra, rb) => { const m = Math.max(ra, rb), lift = o.bare ? 0.75 : 0.50; caps.push([a[0], a[1] + ra * lift, a[2], c[0], c[1] + rb * lift, c[2], ra, rb, m]); };
  if (o.round) { for (const l of lats) if (r() < 0.45) { const p = along(l.pts, 0.75); put(p, along(l.pts, 0.98), 0.016 * r.range(0.7, 1.4), 0.01); } }
  else if (o.bare) { let on = true, run = 0; for (let i = 0; i < 16; i++) { if (--run < 0) { on = r() < 0.72; run = r.int(1, 4); } if (on) { const w = 0.021 * S / 0.42 * (1 - 0.6 * i / 16) * r.range(0.8, 1.15); put(axis[i], axis[i + 1], w, w * 0.9); } } for (const l of lats) if (r() < 0.55) put(along(l.pts, 0.02), along(l.pts, 0.55), 0.011, 0.007); }
  else {
    // ridge: thick over the outer half, thin at the trunk where the branches above keep the snow off; two or three places where it has slid down
    const gap = [r.range(0.10, 0.30), r.range(0.40, 0.95)], gw = [r.range(0.03, 0.07), r.range(0.0, 0.05)]; const rad = t => S * big * (0.026 + 0.050 * smooth(0.02, 0.40, t) * (1 - 0.74 * smooth(0.50, 1.0, t))) * (1 + 0.42 * noise2(t * 8 + o.seed, 1.7)); const hole = t => gap.reduce((k, g, i) => k * (1 - 0.8 * smooth(gw[i], 0, Math.abs(t - g))), 1);
    for (let i = 0; i < 32; i++) { const t0 = i / 32, t1 = (i + 1) / 32; const a = rad(t0) * hole(t0), c = rad(t1) * hole(t1); if (a > 0.012 || c > 0.012) put(along(axis, t0), along(axis, t1), Math.max(a, 0.008), Math.max(c, 0.008)); }
    for (const l of lats) { // fingers: break off, with a round end, where the branch gets too steep. Some are missing
      if (r() < 0.24) continue; const keep = r.range(0.30, 0.95), slip = r.range(0.22, 0.80); let prev = null; const w0 = S * big * lerp(0.034, 0.026, l.t) * Math.min(1, 0.35 + l.len / 0.3) * r.range(0.40, 1.5), brk = r() < 0.4 ? r.range(0.15, 0.5) : 9;
      for (let k = 0; k <= 8; k++) { const s = (k / 8) * keep, p = along(l.pts, s), d = dirAt(l.pts, s); const hold = smooth(-0.80, -0.30, d[1]); const w = w0 * (1 - 0.26 * k / 8) * (0.75 + 0.25 * hold) * (1 + 0.55 * noise2(s * 9 + l.t * 40, 2.2)) * (1 - 0.75 * smooth(0.10, 0.0, Math.abs(s - brk))); if (hold < slip) break; const q = add(p, [0, -0.004, 0]); if (prev) put(prev.q, q, prev.w, w); prev = { q, w }; }
      for (const tw of l.tw) if (r() < 0.30 && tw.b[1] - tw.a[1] > -0.55 * tw.len && tw.s < keep) put(tw.a, mix3(tw.a, tw.b, 0.8), w0 * 0.42 * r.range(0.7, 1.2), w0 * 0.24);
    }
  }
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const c of caps) for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], c[j] - c[8] - 0.03, c[j + 3] - c[8] - 0.03); hi[j] = Math.max(hi[j], c[j] + c[8] + 0.03, c[j + 3] + c[8] + 0.03); }
  // coarse grid over x: only the capsules nearby are evaluated
  const cell = 0.08, nx = Math.max(1, Math.ceil((hi[0] - lo[0]) / cell)), grid = Array.from({ length: nx }, () => []); for (const c of caps) { const a = clamp(Math.floor((Math.min(c[0], c[3]) - c[8] - 0.07 - lo[0]) / cell), 0, nx - 1), e = clamp(Math.floor((Math.max(c[0], c[3]) + c[8] + 0.07 - lo[0]) / cell), 0, nx - 1); for (let i = a; i <= e; i++) grid[i].push(c); }
  const K = o.bare || o.round ? 0.012 : (o.web || 0.030) * big, FL = 1.15, UN = 2.3; // smooth-union radius; flattening above and below the centre line
  const f = (x, y, z) => { const g = grid[clamp(Math.floor((x - lo[0]) / cell), 0, nx - 1)]; let d = 0.09; for (let i = 0; i < g.length; i++) { const c = g[i]; const bx = c[3] - c[0], by = c[4] - c[1], bz = c[5] - c[2]; const px = x - c[0], py = y - c[1], pz = z - c[2]; let t = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz + 1e-9); t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = px - bx * t, ez = pz - bz * t; let ey = py - by * t; ey *= ey < 0 ? UN : FL; const e = Math.sqrt(ex * ex + ey * ey + ez * ez) - (c[6] + (c[7] - c[6]) * t); const h = K - Math.abs(d - e); d = Math.min(d, e); if (h > 0) d -= (h * h) / (4 * K); } return d; };
  return { f, caps, lo, hi };
}

// ---- whole trees ---------------------------------------------------------------------------------------------------------
/** kinds as the game sees them; heights in metres at scale 1. crown: widest radius, base: height of the lowest living bough, smash: radius of a snowball that breaks it (the ball ends at 1.22 m) */
export const KINDS = [
  { name: 'spruceA', type: 'tree', H: 22, crown: 3.60, base: 0.7, r0: 0.165, seed: 3, pitch: [-30, 24], dens: 1.0, smash: 1.14 },
  { name: 'spruceB', type: 'tree', H: 18, crown: 3.35, base: 0.4, r0: 0.145, seed: 8, pitch: [-24, 28], dens: 1.0, smash: 1.08 },
  { name: 'spruceC', type: 'tree', H: 26, crown: 3.85, base: 1.3, r0: 0.195, seed: 14, pitch: [-34, 20], dens: 0.95, smash: 1.2 },
  { name: 'spruceD', type: 'tree', H: 15, crown: 2.85, base: 0.3, r0: 0.120, seed: 21, pitch: [-22, 30], dens: 1.05, smash: 1.0 },
  { name: 'spruceE', type: 'tree', H: 20, crown: 2.55, base: 0.9, r0: 0.145, seed: 27, pitch: [-36, 18], dens: 1.0, smash: 1.08 },
  { name: 'young', type: 'young', H: 1.7, crown: 0.68, base: 0.10, r0: 0.022, seed: 33, pitch: [-30, 22], dens: 1.0, smash: 0.42 },
  { name: 'sapling', type: 'young', H: 3.3, crown: 1.10, base: 0.14, r0: 0.042, seed: 39, pitch: [-34, 20], dens: 1.0, smash: 0.75 },
  { name: 'standA', type: 'stand', H: 24, crown: 4.0, base: 5.9, r0: 0.165, seed: 45, pitch: [-4, 26], dens: 0.80, smash: 1.08 },
  { name: 'standB', type: 'stand', H: 20, crown: 3.7, base: 4.5, r0: 0.125, seed: 51, pitch: [-2, 28], dens: 0.80, smash: 0.95 },
  { name: 'stump', type: 'prop', H: 0.72, crown: 0.36, base: 0, r0: 0.20, seed: 57, smash: 1.0 },
  { name: 'log', type: 'prop', H: 0.50, crown: 2.3, base: 0, r0: 0.17, seed: 61, smash: 0.9 },
  { name: 'bush', type: 'bush', H: 1.2, crown: 0.75, base: 0, r0: 0.03, seed: 67, smash: 0.3 },
];
const BYLEN = [[0, 1], [2, 3], [4], [5], [6]], YOUNG = [[10], [10], [10], [10, 11], [11]]; // bough types by length class

/** trunk centre line at height h (slight lean and an S-bend, never a straight pole) */
export function trunkAt(k, h) { const r = rng(k.seed * 17 + 1), a = r() * 6.283, b = r() * 6.283, l = r.range(0.004, 0.014), s = r.range(0.05, 0.13) * (k.H / 20); const u = h / k.H; return [Math.cos(a) * l * h + Math.cos(b) * s * Math.sin(u * 5.1), h, Math.sin(a) * l * h + Math.sin(b) * s * Math.sin(u * 4.3 + 0.4)]; }
export const trunkR = (k, h) => { const u = clamp(h / k.H); return k.r0 * (Math.pow(1 - u, 0.86) * 0.96 + 0.035) * (1 + 0.55 * Math.exp(-h / (k.r0 * 2.0))); };

/** crown radius, u: 0 crown base .. 1 top */
export const profile = (k, u) => { const v = clamp(1 - u); return k.crown * (Math.pow(v, 0.84) * (1.06 - 0.30 * smooth(0.70, 1.0, v)) + 0.012); };

/** how much snow a bough carries: some have lost theirs, others bend under it */
const load = v => (v < 0.3 ? lerp(0.08, 0.42, v / 0.3) : lerp(0.75, 1.3, (v - 0.3) / 0.7));
/** bend of a bough: it falls by bend * x^2 (x: metres from the trunk in the bough library), a little different for each one so that a crown is no bundle of straight rods. Packed as 0..1 for the GPU */
export const BEND = [-0.04, 0.24], packBend = b => clamp((b - BEND[0]) / (BEND[1] - BEND[0]));

/** order in which the storeys of a tree switch their level of detail (0..1): eight slabs in shuffled order, the same for all levels */
export const thrAt = (k, h) => ([3, 6, 1, 4, 7, 2, 5, 0][Math.floor(clamp((h - k.base) / (k.H - k.base), 0, 0.999) * 8)] + 0.5) / 8;

/** boughs of one tree: [{ type, p:[x,y,z], az, pitch, roll, s, ao: [at the trunk, at the tip], h: 0..1 height in the crown, thr: 0..1 order in which boughs change their level of detail, tone }] */
export function plantTree(k) {
  if (k.type === 'prop') return [];
  if (k.type === 'bush') { const r = rng(k.seed), n = 11; return Array.from({ length: n }, (_, i) => { const az = i * 2.4 + r.range(-0.4, 0.4), pitch = lerp(84, 34, Math.sqrt((i + 0.5) / n)) * D2R, d = r.range(0.01, 0.09); return { type: 12, p: [Math.cos(az) * d, 0.02, -Math.sin(az) * d], az, pitch, roll: r() * 6.283, s: r.range(0.62, 1.08), h: 0, snow: 0.25 + 0.6 * smooth(1.2, 0.6, pitch), ao: [0.7, 1], thr: (i + 0.5) / n, tone: r() }; }); }
  const r = rng(k.seed * 911 + 3), out = [], young = k.type === 'young', H = k.H; const base = k.base, CH = H - base; const lumps = Array.from({ length: 5 }, () => [r() * 6.283, r.range(0.2, 0.9), r.range(-0.22, 0.25)]); // one-sided gaps and bulges keep the outline irregular
  const push = (h, az, L, pitch, cls, o = {}) => { h = Math.max(h, 0.12); pitch = Math.max(pitch, -Math.asin(clamp((h + 0.12) / (L * 1.05))) + 0.16); const list = (young ? YOUNG : BYLEN)[cls]; let type = o.type ?? list[Math.floor(r() * list.length)]; let s = clamp(L / TYPES[type].L, young ? 0.45 : 0.62, 1.42); const c = trunkAt(k, h), tr = trunkR(k, h) * 0.6; out.push({ type, p: [c[0] + Math.cos(az) * tr, h, c[2] - Math.sin(az) * tr], az, pitch, roll: (r() - 0.5) * (cls > 2 ? 1.7 : 0.5), s, h: clamp((h - base) / CH), ...o, snow: (o.snow ?? (young ? r.range(0.72, 1.08) : load(r()))) * (young ? 1 : lerp(1, 0.34, smooth(0.42, 0.90, (h - base) / CH))) }); }; // the steep boughs of the upper third shed their snow
  let h = base, az = r() * 6.283; const top = H - (young ? 0.48 : 0.75);
  while (h < top) {
    const u = (h - base) / CH, R = profile(k, u); const cnt = young ? r.int(4, 6) : (R > 0.7 ? r.int(4, 6) : r.int(3, 5)); const jit = 0.42;
    for (let i = 0; i < cnt; i++) {
      const a = az + (i / cnt) * 6.283 + (r() - 0.5) * jit * 2; let f = r.range(0.80, 1.16); for (const l of lumps) f += l[2] * Math.exp(-(((u - l[1]) / 0.13) ** 2)) * Math.max(0, Math.cos(a - l[0])); if (r() < 0.07) f *= 0.55; 
      const pit = lerp(k.pitch[0], k.pitch[1], Math.pow(u, 1.15)) * D2R + (r() - 0.5) * 0.36, L = R * f / (0.92 * Math.cos(pit)); if (L < 0.12) continue; push(h + (r() - 0.5) * 0.42 * Math.min(1, R * 0.7), a, L, pit, L > 1.95 ? 0 : L > 1.27 ? 1 : L > 0.9 ? 2 : L > 0.58 ? 3 : 4);
    }
    az += 1.1 + r() * 1.3; h += (young ? lerp(0.17, 0.13, u) * (H / 2.4) ** 0.35 : lerp(0.66, 0.36, Math.pow(u, 1.3)) * lerp(0.58, 1, smooth(0.15, 0.8, R))) * r.range(0.82, 1.2) / k.dens;
    // twiggy boughs between the whorls close the crown around the trunk
    if (!young && u < 0.9) for (let i = r.int(1, 3); i > 0; i--) { const L = R * r.range(0.34, 0.72), pit = lerp(k.pitch[0], k.pitch[1], u) * D2R + (r() - 0.7) * 0.5; if (L > 0.3) push(h - r.range(0.05, 0.6), r() * 6.283, L, pit, L > 1.95 ? 0 : L > 1.27 ? 1 : L > 0.8 ? 2 : 3, { snow: r.range(0.4, 0.85) }); }
  }
  // the top: a thin leader above short whorls of rising twigs that stay inside the outline
  const lead = young ? 0.42 : 0.95; push(H - lead, 0, lead, 90 * D2R, 4, { type: 7, s: lead / TYPES[7].L, snow: 0.6 });
  for (let q = young ? 0.19 : 0.34; q < (young ? 0.50 : 0.98); q += young ? 0.085 : r.range(0.24, 0.32)) { const n = r.int(3, 5), a0 = r() * 6.283, R = young ? 0.03 + q * 0.42 : 0.08 + q * 0.26; for (let i = 0; i < n; i++) push(H - q, a0 + i / n * 6.283 + (r() - 0.5) * 0.7, R, (young ? r.range(18, 44) : r.range(34, 58)) * D2R, 4, young && q > 0.27 ? { type: 11, s: clamp(R * r.range(0.9, 1.3) / 0.56, 0.2, 1) } : { type: 6, s: clamp(R * r.range(0.8, 1.35) / 0.46, 0.22, 1), snow: young ? 1 : 0.55 }); }
  if (k.type === 'stand') { // dead lower twigs in whorls, a few thin living boughs just below the crown
    let q = 0.7, a = r() * 6.283; while (q < base + 0.8) { const n = r.int(2, 5); for (let i = 0; i < n; i++) push(q + (r() - 0.5) * 0.3, a + i / n * 6.283 + (r() - 0.5), r.range(0.5, 1.6) * (0.65 + 0.5 * q / base), r.range(-16, 12) * D2R, 2, { type: r() < 0.62 ? 8 : 9 }); a += 1.9; q += r.range(0.28, 0.52); }
    for (let i = 0; i < 6; i++) push(base - r.range(0.1, 1.5), r() * 6.283, r.range(0.7, 1.5), r.range(-20, 2) * D2R, 2, { type: r.pick([4, 3, 5]), snow: r.range(0.5, 1) }); // further down they would hang over the foot of the trunk like brooms
  } else if (!young) for (let i = 0; i < 7; i++) push(r.range(0.35, base + 0.6), r() * 6.283, r.range(0.5, 1.1), r.range(-35, 0) * D2R, 2, { type: r() < 0.5 ? 8 : 9 });
  // sky seen by the root and the tip of a bough: dark inside the crown and low down, open at the rim and at the top
  for (const b of out) { const l = TYPES[b.type].L * b.s, room = Math.max(0, b.p[1] + l * Math.sin(b.pitch) - 0.05) / (l * l); /* the lowest ones must not dive into the ground */ b.bend = TYPES[b.type].round || young ? 0 : Math.min((r() < 0.12 ? r.range(0.07, 0.15) : r.range(-0.03, 0.06)) * (0.5 + b.snow) + 0.01, room) /* one in eight is bowed by its load, the others stand out level: all of them hanging would be a weeping spruce */ * b.s; const R = profile(k, b.h), reach = TYPES[b.type].L * b.s * Math.cos(b.pitch); b.ao = [lerp(0.20, 0.55, Math.pow(b.h, 1.5)), clamp(lerp(0.70, 1.0, smooth(0.45, 1.0, reach / (R + 0.05))) * lerp(0.80, 1.0, b.h))]; if (TYPES[b.type].bare) b.ao = [0.55, 0.8]; b.thr = clamp(thrAt(k, b.p[1]) + (r() - 0.5) * 0.09, 0, 0.98); b.tone = r(); }
  return out;
}
