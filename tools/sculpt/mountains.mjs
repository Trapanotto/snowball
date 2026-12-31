// Offline world builder for the backdrop: two polar height maps around the viewer plus land use, written to public/mesh/mountains.bin.
//   far : the massif across the valley, linear radius 4..15 km        near : hills of our own side, log-polar 0.42..5.6 km (conformal, so erosion stays correct)
// Per map: height, forest density (meadows, pistes, tree line), sky visibility. Plus village lights. Nothing here ships except the ~400 KB result.
// usage: node tools/sculpt/mountains.mjs [--preview <dir>] [--dry (write nothing)]
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
import { erode, flow, curve, blur } from './mountains-erode.mjs';
import { noise2, fbm2, ridge2, clamp, lerp, smooth, rng, hash2 } from '../../src/core/math.js';
const rad = Math.PI / 180, tand = e => Math.tan(e * rad), atand = t => Math.atan(t) / rad; const T0 = performance.now(), tick = s => console.log(s.padEnd(22), ((performance.now() - T0) / 1000).toFixed(1) + ' s');
const VALLEY = -470;

// ---- polar grid helper ------------------------------------------------------------------------------------------------
class Polar {
  constructor(o) { Object.assign(this, o); this.N = this.W * this.H; this.da = (this.a1 - this.a0) / this.W; this.wrap = this.a1 - this.a0 > 359; }
  az(i) { return this.a0 + (i + 0.5) * this.da; } r(j) { return this.log ? this.r0 * Math.exp((j + 0.5) * this.k) : this.r0 + (j + 0.5) * this.k; }
  col(a) { return (a - this.a0) / this.da - 0.5; } row(r) { return this.log ? Math.log(r / this.r0) / this.k - 0.5 : (r - this.r0) / this.k - 0.5; }
  at(m, fi, fj) { const { W, H } = this; fj = clamp(fj, 0, H - 1.001); if (!this.wrap) fi = clamp(fi, 0, W - 1.001); const i = Math.floor(fi), j = Math.floor(fj), t = fi - i, u = fj - j, i0 = ((i % W) + W) % W, i1 = (i0 + 1) % W; const a = j * W, b = a + W; return lerp(lerp(m[a + i0], m[a + i1], t), lerp(m[b + i0], m[b + i1], t), u); }
  sample(m, az, r) { return this.at(m, this.col(az), this.row(r)); }
  half(f) { return new Polar({ ...this, W: Math.round(this.W * f), H: Math.round(this.H * f), k: this.k / f }); }
}
/** what the viewer can see: cells behind a nearer crest get 0. trees = canopy height that may still peek over it */
function visibility(P, h, trees = 26, slack = 0.0022) { const v = new Uint8Array(P.N); for (let i = 0; i < P.W; i++) { let m = -9; for (let j = 0; j < P.H; j++) { const n = j * P.W + i, r = P.r(j); if ((h[n] + trees) / r > m - slack) v[n] = 1; m = Math.max(m, h[n] / r); } } return v; }
/** fraction of the sky dome each cell sees, from horizon angles in 12 directions */
function skyView(P, h, reach) { const o = new Float32Array(P.N), pos = (i, j) => { const a = P.az(i) * rad, r = P.r(j); return [Math.sin(a) * r, -Math.cos(a) * r]; }; for (let j = 0; j < P.H; j++) for (let i = 0; i < P.W; i++) { const n = j * P.W + i, [x, z] = pos(i, j); let s = 0; for (let k = 0; k < 12; k++) { const c = Math.cos((k / 12) * 6.283), q = Math.sin((k / 12) * 6.283); let t = 0; for (let d = reach / 24; d <= reach; d *= 1.55) { const X = x + c * d, Z = z + q * d; const H = P.sample(h, Math.atan2(X, -Z) / rad, Math.hypot(X, Z)); t = Math.max(t, (H - h[n]) / d); } s += 1 / (1 + t * t); } o[n] = s / 12; } return o; }
/** warped voronoi parcel: F1, F2 and a stable random number per cell */
function cell(x, y, seed) { const ix = Math.floor(x), iy = Math.floor(y); let f1 = 9, f2 = 9, id = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const cx = ix + a, cy = iy + b, dx = cx + 0.15 + 0.7 * hash2(cx + seed, cy * 3 + 1) - x, dy = cy + 0.15 + 0.7 * hash2(cx * 5 + 2, cy + seed * 7) - y; const d = Math.sqrt(dx * dx + dy * dy); if (d < f1) { f2 = f1; f1 = d; id = hash2(cx * 11 + seed * 3, cy * 17 - seed); } else if (d < f2) f2 = d; } return [f1, f2, id]; }

// Composition is painted the way a location scout would: outlines in view space (degrees), projected on the hills. ref() converts picture coordinates of my layout sketch.
const PITCH = 28 * rad; const ref = (X, Y) => { const x = X / 2 - 360.5, y = 450 - Y / 2, u = y * Math.cos(PITCH) - 600 * Math.sin(PITCH), f = 600 * Math.cos(PITCH) + y * Math.sin(PITCH); return [Math.atan2(x, f) / rad, Math.atan2(u, Math.hypot(x, f)) / rad]; };
const poly = (...p) => { const q = []; for (let i = 0; i < p.length; i += 2) q.push(ref(p[i], p[i + 1])); return q; }, deg = (...p) => { const q = []; for (let i = 0; i < p.length; i += 2) q.push([p[i], p[i + 1]]); return q; };
// Meadows of the massif as seen from the piste: x, y, width, height in layout pixels, tilt in degrees (rising to the right). They set the rhythm in front; the rest of the horizon is filled by parcels.
const MEADOWS = [
  143, 152, 34, 5, 0, 166, 158, 62, 8, 5, 240, 153, 30, 4, 0, 271, 160, 14, 4, 0, 283, 179, 22, 5, -4, 312, 183, 84, 6, 2, 243, 209, 20, 4, 0, 292, 210, 52, 9, 6, 330, 216, 30, 5, 0, 376, 219, 40, 13, -4, 172, 227, 46, 10, 8, 150, 222, 18, 5, 0, 216, 238, 36, 6, 16, 357, 236, 26, 6, 0,
  478, 172, 40, 9, 34, 521, 170, 38, 7, 22, 541, 190, 24, 15, 0, 588, 184, 20, 4, 0, 612, 201, 78, 13, -3, 672, 206, 70, 13, -2, 728, 212, 66, 7, -5, 705, 185, 32, 5, 0, 651, 221, 38, 5, -3, 662, 160, 9, 6, 0, 775, 238, 24, 6, -12, 545, 217, 20, 4, 0,
  704, 273, 30, 13, -8, 757, 269, 28, 6, -16, 792, 107, 14, 7, 34, 782, 121, 16, 4, 0, 865, 252, 54, 7, 4, 873, 267, 34, 4, 0, 918, 178, 74, 7, 0, 905, 190, 28, 12, 18, 968, 187, 40, 8, -4, 951, 127, 30, 7, -10, 891, 120, 22, 5, 0, 935, 118, 18, 4, 0, 832, 226, 12, 4, 0,
  1010, 272, 62, 19, -16, 1065, 175, 38, 7, -10, 1034, 162, 20, 5, -20, 1115, 183, 24, 5, -6, 1115, 148, 13, 5, 0, 1130, 116, 42, 6, -18, 1105, 253, 30, 5, -34, 1137, 282, 62, 14, -8, 1084, 285, 20, 7, 0, 1118, 297, 52, 7, -4,
  1195, 205, 52, 7, -10, 1250, 210, 46, 6, -8, 1149, 215, 26, 5, 0, 1300, 209, 24, 8, -20, 1249, 236, 32, 6, -10, 1200, 172, 22, 4, 0, 1322, 229, 78, 9, -13, 1345, 174, 54, 8, -6, 1352, 195, 34, 5, -10, 1402, 224, 62, 8, -20, 1396, 262, 62, 9, -15, 1324, 272, 54, 9, -30, 1290, 297, 72, 9, -10, 1346, 290, 62, 9, -12, 1210, 252, 24, 5, -8, 1180, 238, 20, 4, 0,
  // the inhabited valley floor and its terraces: long pale strips, wood lines between them
  766, 301, 122, 17, 0, 742, 318, 84, 10, 0, 792, 326, 70, 9, 3, 716, 331, 78, 10, 0, 770, 343, 96, 9, -2, 752, 355, 104, 8, 0, 826, 303, 22, 5, 0, 894, 291, 66, 12, 0, 902, 313, 108, 9, 2, 868, 325, 40, 7, 0, 936, 331, 84, 11, -2, 898, 343, 70, 8, 0, 960, 348, 66, 7, 0, 948, 362, 104, 6, 0,
  982, 309, 68, 13, -8, 1022, 321, 56, 13, -9, 1064, 334, 72, 12, -5, 1012, 340, 60, 8, 0, 1088, 350, 94, 12, 0, 1141, 325, 88, 18, -6, 1150, 343, 104, 9, 4, 1214, 306, 74, 19, -6, 1188, 328, 56, 9, -4, 1236, 324, 58, 9, -8, 1060, 306, 38, 6, -8, 1268, 311, 50, 8, -12, 1226, 341, 70, 8, 4, 1030, 357, 60, 7, 0, 840, 352, 34, 6, 0,
  870, 399, 146, 17, 0, 850, 410, 60, 9, 0,
];

// ==== FAR: the massif ====================================================================================================
const RF = 9000, FW = 720, far = new Polar({ W: FW, H: 300, a0: -84, a1: 84, r0: 4000, k: (168 * rad * RF) / FW, log: false });
// skyline in degrees above the horizon: forested shoulder in front, snow ridge behind it
const DOME = curve([[-84, 3], [-65, 3.4], [-54, 4.6], [-46, 5.0], [-38, 4.3], [-30, 4.0], [-24, 4.5], [-16, 5.0], [-8, 5.55], [0, 5.85], [5, 5.95], [9, 6.1], [13, 5.6], [20, 4.7], [27, 3.2], [35, 2.4], [43, 2.9], [52, 3.8], [62, 3.6], [84, 3]]);
const PEAK = curve([[-84, 4.4], [-66, 5.4], [-56, 6.6], [-48, 6.2], [-41, 5.3], [-34, 4.9], [-26, 5.2], [-20, 6.1], [-16.5, 5.8], [-13, 6.6], [-10, 6.35], [-5, 7.6], [-2, 7.65], [3, 7.0], [9, 6.65], [13, 6.4], [17, 5.9], [20, 5.2], [25, 4.7], [30, 3.6], [36, 3.2], [44, 4.2], [53, 5.0], [63, 4.4], [84, 4]]);
function buildFar() {
  const P = far, { W, H, N } = P, h = new Float32Array(N), fixed = new Uint8Array(N), crest = new Float32Array(W);
  for (let i = 0; i < W; i++) {
    const th = P.az(i), spur = noise2(th / 5.2, 4.4) * 0.7 + noise2(th / 2.3, 7.4) * 0.3; const dc = 8850 + 450 * noise2(th / 17, 3.3) + 220 * noise2(th / 6, 8.1), dp = 11300 + 700 * noise2(th / 14, 5.7) + 300 * noise2(th / 5, 1.2), hc = (crest[i] = dc * tand(DOME(th))), hp = dp * tand(PEAK(th)) + 40, L = f => lerp(VALLEY, hc, f);
    const river = 4720 + 240 * noise2(th / 11, 9.4), foot = 5850 - 330 * spur; // spurs reach out into the valley, side valleys cut back
    const f = curve([[4000, VALLEY - 120], [river - 170, VALLEY - 4], [river + 300, VALLEY], [foot, L(0.045)], [foot + 700, L(0.19 + 0.03 * noise2(th / 4, 6.6))], [foot + 1400, L(0.45)], [dc - 900, L(0.70)], [dc - 380, L(0.885)], [dc + 60, hc], [dc + 900, lerp(hc, hp, 0.26)], [dp - 320, hp - 165], [dp, hp], [dp + 500, hp - 190], [15400, hp * 0.4]]);
    for (let j = 0; j < H; j++) { const d = P.r(j), a = th * rad * RF, w = smooth(foot - 450, foot + 900, d), n = j * W + i; h[n] = f(d) + w * (190 * fbm2(a / 2100, d / 2600, 3) + 130 * fbm2(a / 800 + 7, d / 900, 3) + 28 * fbm2(a / 190, d / 190 + 9, 3)) * lerp(1, 0.75, smooth(dp - 900, dp, d)) + 5 * fbm2(a / 300, d / 300, 3) + smooth(dc + 700, dp - 250, d) * (70 * (ridge2(a / 760 + 2, d / 900, 4) - 0.45) + 46 * (ridge2(a / 250 + 5, d / 420, 3) - 0.45)); if (d < river + 340 || j === H - 1) fixed[n] = 1; }
  }
  tick('far shaped'); const K = new Float32Array(N), D = new Float32Array(N);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const n = j * W + i; K[n] = 0.0088 * (1 + 0.6 * noise2(i / 40, j / 40)); D[n] = lerp(85, 7, smooth(650, 1050, h[n] + 200 * noise2(i / 23, j / 23))); }
  erode(h, W, H, P.k, { steps: 60, K, m: 0.5, D, fixed }); const area = Float32Array.from(flow(h, W, H, P.k, fixed).area); tick('far eroded'); return { h, area, crest };
}
// Meadows, hay terraces, valley fields, clearings, avalanche tracks and the tree line of the massif -> forest density 0..1
function landFar({ h, area, crest }) {
  const P = far, M = P.half(2), o = new Float32Array(M.N), { W } = P, dx = P.k; const la = area.map(v => Math.log10(v)); const sm = blur(h, W, P.H, 2), lap = new Float32Array(P.N); for (let n = 0; n < P.N; n++) lap[n] = h[n] - sm[n];
  const slope = new Float32Array(P.N); for (let j = 1; j < P.H - 1; j++) for (let i = 1; i < W - 1; i++) { const n = j * W + i; slope[n] = atand(Math.hypot((sm[n + 1] - sm[n - 1]) / (2 * dx), (sm[n + W] - sm[n - W]) / (2 * dx))); }
  // hand-set meadows -> azimuth / elevation boxes
  const med = []; for (let k = 0; k < MEADOWS.length; k += 5) { const [x, y, w, hh, t] = MEADOWS.slice(k, k + 5), c = ref(x, y), dx1 = ref(x + 1, y)[0] - c[0], dy1 = c[1] - ref(x, y + 1)[1]; med.push([c[0], c[1] - 0.015, (w / 2) * dx1 * (y > 290 ? 1.24 : 1.10), (hh / 2) * dy1 * (y > 290 ? 1.02 : 0.82) + 0.016, Math.tan(t * rad), hash2(k, 3)]); }
  const p1 = curve([[0, 0.62], [0.05, 0.6], [0.12, 0.5], [0.22, 0.26], [0.33, 0.1], [0.5, 0.05], [1, 0.03]]), p2 = curve([[0, 0.45], [0.12, 0.42], [0.25, 0.3], [0.38, 0.2], [0.55, 0.12], [0.8, 0.09], [1, 0.05]]), p3 = curve([[0, 0.3], [0.2, 0.24], [0.4, 0.15], [0.6, 0.1], [1, 0.06]]);
  for (let j = 0; j < M.H; j++) for (let i = 0; i < M.W; i++) {
    const n = j * M.W + i, th = M.az(i), d = M.r(j), fi = P.col(th), fj = P.row(d), z = P.at(h, fi, fj), a = th * rad * RF, hc = crest[clamp(Math.round(fi), 0, W - 1)], t = clamp((z - VALLEY) / (hc - VALLEY)), s = P.at(slope, fi, fj), q = P.at(la, fi, fj), cv = P.at(lap, fi, fj), el = atand(z / d); let open = 0;
    // the traced ones: soft lens shapes, frayed by noise that knows two scales; the noise lives in metres so the edges look alike everywhere
    const n1 = noise2(a / 120, d / 70), n2 = noise2(a / 42 + 7, d / 30), n3 = noise2(a / 260 + 3, d / 130);
    for (const [ma, me, mw, mh, mt, id] of med) { const X = (th - ma) / mw; if (X < -1.2 || X > 1.2) continue; const Y = (el - me - mt * (th - ma) + n1 * 0.022 + n3 * 0.045) / mh; if (Y < -1.8 || Y > 1.8) continue; const taper = 1.12 - 1.12 * Math.pow(Math.abs(X + 0.5 * (id - 0.5) * (1 - X * X)), 1.5); if (Math.abs(Y) < taper + 0.26 * n2 * (taper + 0.25)) { const strand = noise2(a / 340 + 9 * id, el / 0.085 + 0.4 * n1) + 0.5 * Math.abs(X) - 0.012 / mh; if (strand < 0.5) { open = 1; break; } } } // the big ones part into tongues towards their ends // seen from across the valley they are strokes: long, a little wavy, pointed at both ends
    // elsewhere: parcels along the contour lines (one axis mixes distance and height), long and thin, gathered in groups
    const out = smooth(25, 33, Math.abs(th + 1)), wx = a + 95 * fbm2(a / 420, d / 420, 2) + 30 * n1 + 11 * n2, wv = d * 0.5 + z * 1.25 + 50 * fbm2(a / 380 + 9, d / 380, 2) + 20 * noise2(a / 90 + 3, d / 70) + 8 * noise2(a / 33, d / 28 + 7);
    const group = smooth(-0.3, 0.5, noise2(th / 5.5, t * 5.5 + 2.2) + 0.55 * noise2(th / 2.1, t * 13)) * 1.7 + 0.12, flat = 1 - smooth(23, 33, s) * 0.85, keep = out; // in front only the traced ones: anything scattered between them reads as spots
    if (!open) for (const [A, V, p, seed, gap] of [[430, 118, p1(t), 3, 0.1 + 0.06 * n1], [250, 62, p2(t), 11, 0.09], [130, 34, p3(t), 23, 0.12]]) { const [f1, f2, id] = cell(wx / A, wv / V, seed); if (id < p * group * flat * keep && f2 - f1 > gap) { open = 1; break; } }
    // two or three steep cuts, off to the sides
    { const u = (th + 1.3 * noise2(t * 2.6, 5.5) + 2.2 * t) / 9, k = Math.floor(u), c = hash2(k, 77); if (c > 0.45 && Math.abs(th) > 24) { const w = 0.005 + 0.008 * hash2(k, 5) + 0.006 * noise2(t * 14, k), lo = 0.26 + 0.3 * hash2(k, 9), hi = lo + 0.1 + 0.16 * hash2(k, 13), e = Math.abs(u - k - 0.3 - 0.4 * hash2(k, 3)); if (e < w && t > lo && t < hi) open = 1; } }
    // wooded gullies and stream banks; copses and rows of trees that divide the big fields
    const bank = smooth(5.25, 5.6, q) * smooth(0.03, 0.1, t) * 0.9 + smooth(8, 18, -cv) * smooth(0.12, 0.25, t) * 0.6; open *= 1 - clamp(bank); if (open > 0 && t < 0.3) { const row = Math.abs(noise2(a / 330 + 1.5, wv / 52)); if (row < 0.045 + 0.05 * n3) open *= 0.1; if (noise2(a / 75, d / 60 + 4) > 0.56) open *= 0.2; }
    // tree line: the shoulder stays wooded, everything higher opens up in tongues and islands
    const tl = Math.min(930, hc + 15) - smooth(26, 38, s) * 40; const alp = smooth(-60, 70, z - tl + 150 * fbm2(a / 520 + 3, d / 420, 3) + 60 * noise2(a / 90, d / 120)); open = Math.max(open, alp);
    o[n] = 1 - open;
  }
  tick('far land use'); return o;
}

// ==== NEAR: our own valley side ============================================================================================
const NW = 1024, near = new Polar({ W: NW, H: 420, a0: -180, a1: 180, r0: 420, k: (2 * Math.PI) / NW, log: true });
const ridgeE = curve([[-180, 10], [-150, 8], [-125, 4.5], [-105, 3.4], [-88, 4.6], [-72, 4.0], [-58, 2.6], [-46, 0.6], [-37, 0.1], [-27, 0.75], [-17, 0.95], [-9, 0.1], [-3, -2.1], [2, -4.9], [4.5, -5.5], [7, -5.1], [9.5, -4.5], [14, -3.8], [18, -3.0], [23, -2.0], [28, -0.9], [32, 0.8], [36, 2.7], [41, 4.9], [46, 7.6], [52, 10.3], [65, 14.5], [80, 18], [98, 20], [122, 17.5], [150, 13.5], [180, 10]]);
const ridgeR = curve([[-180, 1.6], [-150, 1.7], [-125, 2.0], [-105, 2.4], [-85, 2.8], [-70, 3.0], [-55, 2.7], [-42, 2.45], [-35, 2.4], [-26, 2.3], [-16, 2.2], [-8, 2.2], [-3, 2.3], [2, 2.55], [6, 2.7], [10, 2.6], [16, 2.3], [21, 2.0], [26, 1.8], [33, 1.62], [42, 1.5], [52, 1.4], [65, 1.3], [80, 1.2], [100, 1.2], [125, 1.3], [150, 1.45], [180, 1.6]]);
function buildNear() {
  const P = near, { W, H, N } = P, h = new Float32Array(N), fixed = new Uint8Array(N), scale = new Float32Array(H);
  for (let j = 0; j < H; j++) { const r = (scale[j] = P.r(j)); for (let i = 0; i < W; i++) {
    const a = P.az(i), x = Math.sin(a * rad) * r, z = -Math.cos(a * rad) * r; const R = 1000 * ridgeR(a) * (1 + 0.05 * noise2(x / 900 + 3, z / 900)), E = ridgeE(a), L = Math.log(R / P.r0), s = Math.log(r / P.r0) / L; const e0 = -15.5; let e;
    if (s <= 1) { const g = Math.pow(s, lerp(2.1, 1.7, smooth(0, 14, E))); e = lerp(e0, E, g * (1 - 0.12 * smooth(0.86, 1, s)) + 0.12 * smooth(0.86, 1, s)); } else { const q = r / R - 1; e = E - Math.max(E + 7.2, 4) * smooth(0, 0.6, q) * 0.9; }
    const n = j * W + i, w = smooth(P.r0 * 1.02, P.r0 * 1.9, r); h[n] = r * tand(e) + w * (r / 2000) ** 0.6 * (70 * fbm2(x / 820 + 1.7, z / 820, 3) + 44 * fbm2(x / 330, z / 330 + 4.2, 3) + 9 * fbm2(x / 90, z / 90, 3)); if (j === H - 1) fixed[n] = 1; } }
  tick('near shaped'); const K = new Float32Array(N); for (let n = 0; n < N; n++) K[n] = 0.012 * (1 + 0.6 * noise2((n % W) / 50, Math.floor(n / W) / 50)); erode(h, W, H, P.k, { steps: 45, K, m: 0.5, D: 14, fixed, wrapX: true, scale }); tick('near eroded'); return { h };
}
// clearings of our own hills, same picture coordinates
const SHAPES = [
  // left hill: the big clearing with two horns, a run that leaves it, a hay meadow, small gaps
  poly(350, 379, 374, 383, 384, 362, 411, 358, 406, 376, 393, 396, 414, 401, 455, 391, 472, 394, 458, 408, 482, 419, 498, 432, 468, 433, 441, 441, 426, 471, 404, 476, 386, 456, 360, 453, 337, 437, 350, 414, 361, 400),
  poly(478, 390, 510, 402, 556, 381, 558, 361, 592, 362, 594, 373, 566, 386, 516, 405, 488, 399), poly(577, 423, 604, 420, 634, 425, 628, 446, 580, 446),
  poly(46, 262, 78, 258, 112, 262, 108, 268, 74, 275, 52, 270), poly(202, 256, 250, 255, 246, 262, 206, 263), poly(428, 250, 450, 254, 447, 265, 432, 264), poly(504, 272, 518, 273, 515, 283, 505, 281), poly(558, 304, 577, 305, 571, 320, 558, 319), poly(357, 300, 366, 301, 369, 317, 361, 317), poly(195, 293, 204, 292, 207, 303, 198, 303), poly(209, 353, 222, 355, 221, 362, 210, 361), poly(273, 337, 287, 339, 288, 346, 275, 345), poly(162, 366, 178, 367, 178, 374, 163, 373), poly(68, 361, 82, 361, 83, 367, 69, 367), poly(-2, 438, 26, 439, 27, 447, -2, 448), poly(-4, 266, 20, 266, 18, 273, -4, 275), poly(740, 403, 749, 404, 748, 411, 741, 410), poly(698, 457, 718, 457, 717, 463, 700, 463), poly(121, 414, 131, 413, 132, 420, 122, 421), poly(300, 366, 310, 365, 312, 373, 303, 374), poly(640, 372, 650, 374, 648, 381, 640, 380),
  poly(767, 474, 790, 461, 809, 456, 802, 484, 777, 488),
  // right slope: wide meadow with an island of trees, the run beside it, the next alp further right
  poly(1037, 446, 1074, 410, 1120, 404, 1180, 407, 1200, 392, 1236, 392, 1244, 411, 1231, 441, 1214, 446, 1204, 425, 1180, 424, 1150, 430, 1124, 441, 1110, 466, 1086, 471, 1075, 496, 1054, 491, 1049, 470),
  poly(1262, 412, 1279, 409, 1270, 441, 1235, 466, 1214, 486, 1160, 501, 1128, 501, 1140, 488, 1190, 475, 1226, 455, 1254, 421), poly(1376, 396, 1396, 391, 1394, 405, 1380, 412), poly(1402, 422, 1427, 418, 1424, 432, 1402, 462, 1392, 444), poly(1450, 452, 1398, 486, 1358, 501, 1366, 521, 1386, 526, 1396, 546, 1450, 516, 1510, 500, 1560, 455, 1520, 440), poly(944, 462, 957, 460, 956, 480, 947, 483),
  deg(26, -4.7, 29, -4.1, 31.5, -3.0, 34, -1.8, 37, -0.4, 40.4, 1.1, 41.3, 2.0, 40.6, 2.4, 38.6, 1.8, 36, 0.7, 33.6, -0.6, 31.4, -1.7, 29, -2.9, 26.6, -3.7), /* a ski run across the flank, long and narrow: it rises behind the ball while that swings round the first bend */ deg(44, -1.9, 46.4, -1.2, 48.2, 0.2, 49, 1.7, 50, 1.5, 49.4, -0.4, 47.8, -2.1, 45.6, -3), deg(53, 5.6, 55.2, 6.6, 56.6, 8.8, 57.6, 8.4, 57, 6.2, 55, 4.9), deg(62, 1, 67, 3.4, 70, 6.6, 71.4, 6.2, 69, 2.2, 64, -0.6), deg(80, 9, 85, 12.6, 87, 12, 83, 7.6),
  // wide-screen margins on the left: one long run with a side branch, a high alp, the rest small and uneven
  deg(-31.2, -4.0, -29.8, -3.3, -28.4, -3.5, -28.7, -4.3, -30.2, -4.7), deg(-37.6, -0.5, -36.2, -0.4, -35.9, -0.9, -37, -1.1),
  deg(-49.8, 0.9, -48.7, 1.1, -47.6, 0.0, -45.6, -0.9, -44.4, -2.0, -42.2, -2.9, -40.9, -4.2, -39, -5.0, -39.4, -5.8, -41.6, -5.4, -43.0, -4.2, -45.2, -3.3, -46.6, -2.1, -48.6, -1.0), deg(-44.6, -1.9, -42.4, -1.6, -40.2, -1.9, -38.8, -2.6, -39.4, -3.0, -41.4, -2.5, -43.6, -2.7),
  deg(-55.6, -1.9, -54.4, -1.6, -54.0, -2.2, -55.2, -2.5), deg(-63.5, 1.9, -60.8, 2.7, -58, 2.4, -56.4, 1.4, -58.8, 0.9, -61, 1.2, -63, 0.8), deg(-60.4, -3.5, -59.4, -3.2, -58.9, -3.8, -60, -4.1), deg(-70.4, 0.3, -68.8, 0.9, -68.2, 0.4, -69.6, -0.4), deg(-79, 1.6, -76.6, 3.0, -74.6, 3.2, -73.4, 2.2, -75.4, 1.0, -76.8, -0.2, -78.4, 0.2), deg(-93, 0.6, -88, 2.2, -86.4, 1, -90, -1),
];
const inPoly = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
function landNear({ h }) {
  const P = near, M = P.half(2), o = new Float32Array(M.N).fill(1); const box = SHAPES.map(p => [Math.min(...p.map(q => q[0])) - 1, Math.max(...p.map(q => q[0])) + 1, Math.min(...p.map(q => q[1])) - 0.8, Math.max(...p.map(q => q[1])) + 0.8]);
  const r = rng(41), dots = []; for (let i = 0; i < 64; i++) dots.push([r.range(-180, 180), r.range(-7.5, 0.6), r.range(0.1, 0.42), r.range(0.05, 0.16), r.range(-0.5, 0.5)]); // a few thin spots in the forest, more of them make the hill look spotted
  const inside = (u, v) => { for (let q = 0; q < SHAPES.length; q++) { const b = box[q]; if (u > b[0] && u < b[1] && v > b[2] && v < b[3] && inPoly(SHAPES[q], u, v)) return 1; } return 0; };
  for (let j = 0; j < M.H; j++) for (let i = 0; i < M.W; i++) {
    const a = M.az(i), R = M.r(j), z = P.at(h, P.col(a), P.row(R)), x = Math.sin(a * rad) * R, y = -Math.cos(a * rad) * R, e = Math.atan2(z, R) / rad, k = 57.3 / R; // metres to degrees
    // the drawn outline is only a hint: it is bent, then frayed, copses are left standing and young trees creep in from the rim
    const u = a + k * (22 * noise2(x / 150, y / 150) + 13 * noise2(x / 58, y / 58) + 6 * noise2(x / 23, y / 23)), v = e + k * (7 + 8 * noise2(x / 130 + 9, y / 130) + 5 * noise2(x / 52, y / 52 + 5) + 2.5 * noise2(x / 21, y / 21 + 5)); let open = inside(u, v);
    if (open) { const c = noise2(x / 62 + 3, y / 62) + 0.4 * noise2(x / 22, y / 22 + 8), g = 5 * k; if (c > 0.7) open = 0; else if (!(inside(u + g, v) && inside(u - g, v) && inside(u, v + g * 0.6) && inside(u, v - g * 0.6))) open = 0.86; else open = noise2(x / 40, y / 40 + 21) > 0.34 ? 0.95 : 1; }
    else for (const [da, de, w, hh, sk] of dots) { const X = (u - da - sk * (v - de)) / w, Y = (v - de) / hh; if (X * X + Y * Y < 1) { if (Math.abs(a) > 26 || e > 0) open = 0.5; break; } }
    o[j * M.W + i] = 1 - open;
  }
  tick('near land use'); return o;
}

// ---- village lights: clusters on the valley floor and the terraces, a few farms and huts on the clearings --------------------------
function lights(F, fd, Nh, nd) {
  const r = rng(77), L = [], Mf = far.half(2), Mn = near.half(2), visF = visibility(far, F.h, 0, 0), open = (M, m, a, d) => M.sample(m, a, d) < 0.4; const seen = (a, d) => visF[clamp(Math.round(far.row(d)), 0, far.H - 1) * far.W + clamp(Math.round(far.col(a)), 0, far.W - 1)];
  const put = (a, d, pw, near_) => { const P = near_ ? near : far, h = P.sample(near_ ? Nh : F.h, a, d); L.push([+a.toFixed(3), Math.round(d), +(h + r.range(4, 9)).toFixed(1), +pw.toFixed(2), +r().toFixed(2), near_ ? 1 : 0]); };
  const village = (a0, d0, n, sa, sd) => { let k = 0; for (let t = 0; t < 4000 && k < n; t++) { const a = a0 + sa * r.gauss(), d = d0 + sd * r.gauss(); if (d < 4100 || !seen(a, d) || !open(Mf, fd, a, d)) continue; put(a, d, r.range(0.25, 1) ** 1.6); k++; } };
  village(3.5, 5450, 20, 1.6, 150); village(9.5, 5750, 13, 1.1, 130); village(-1.5, 6300, 7, 0.9, 120); village(17, 5900, 12, 1.6, 170); village(-24, 6350, 6, 1.4, 160); village(-13, 6900, 4, 1, 120); village(25, 6500, 7, 1.6, 200); village(-44, 5600, 14, 2.4, 260); village(40, 5700, 12, 2.6, 260); village(52, 6200, 6, 2, 260); village(-58, 6300, 7, 2.2, 260);
  for (let t = 0, k = 0; t < 9000 && k < 22; t++) { const a = r.range(-62, 60), d = r.range(6400, 8600); if (seen(a, d) && open(Mf, fd, a, d)) { put(a, d, r.range(0.15, 0.55)); k++; } }
  const nv = visibility(near, Nh, 0, 0); for (let t = 0, k = 0; t < 60000 && k < 9; t++) { const a = r.range(-60, 60), d = r.range(1300, 2300); if (!nv[clamp(Math.round(near.row(d)), 0, near.H - 1) * near.W + clamp(Math.round(near.col(a)), 0, near.W - 1)]) continue; if (open(Mn, nd, a, d) && !L.some(l => l[5] && Math.abs(l[0] - a) < 4)) { put(a, d, r.range(0.3, 0.7), true); k++; } }
  return L;
}

// ---- compact container: planar predictor, zigzag, byte planes, deflate ------------------------------------------------------------
function pack(file, maps, meta) {
  const head = { meta, maps: {} }, bufs = []; let off = 0;
  for (const [name, { W, H, data, bits, lo, hi }] of Object.entries(maps)) {
    const n = W * H, q = new Int32Array(n), top = 2 ** bits - 1; for (let i = 0; i < n; i++) q[i] = Math.round(clamp((data[i] - lo) / (hi - lo)) * top); const wide = bits > 8, b = Buffer.alloc(wide ? n * 2 : n);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i, l = i ? q[k - 1] : 0, u = j ? q[k - W] : 0, c = i && j ? q[k - W - 1] : 0; const e = q[k] - (i && j ? l + u - c : l || u); const z = e >= 0 ? e * 2 : -e * 2 - 1; b[k] = z & 255; if (wide) b[n + k] = z >> 8; }
    head.maps[name] = { W, H, bits, lo, hi, off }; bufs.push(b); off += b.length; const zl = zlib.deflateRawSync(b, { level: 9 }).length; console.log('  ', name.padEnd(12), `${W}x${H}`, bits + ' bit', (zl / 1024).toFixed(0) + ' KB');
  }
  const h = Buffer.from(JSON.stringify(head)), hl = Buffer.alloc(4); hl.writeUInt32LE(h.length); const z = zlib.deflateRawSync(Buffer.concat([hl, h, ...bufs]), { level: 9 }); const out = path.resolve(import.meta.dirname, '../../public/mesh', file + '.bin'); if (!process.argv.includes('--dry')) fs.writeFileSync(out, z); console.log('saved', out, (z.length / 1024).toFixed(0) + ' KB');
}

// ---- run --------------------------------------------------------------------------------------------------------------------
const F = buildFar(), fd = landFar(F), Nn = buildNear(), nd = landNear(Nn);
const range = a => { let lo = 1e9, hi = -1e9; for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v); } return { lo, hi }; };
const skyF = skyView(far, F.h, 1500), skyN = skyView(near, Nn.h, 500); tick('sky view'); const shrink = (P, m, f) => { const Q = P.half(f), o = new Float32Array(Q.N); for (let j = 0; j < Q.H; j++) for (let i = 0; i < Q.W; i++) { let s = 0; const k = Math.round(1 / f); for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) s += m[clamp(j * k + b, 0, P.H - 1) * P.W + clamp(i * k + a, 0, P.W - 1)]; o[j * Q.W + i] = s / k / k; } return { W: Q.W, H: Q.H, data: o }; };
const L = lights(F, fd, Nn.h, nd); console.log('lights', L.length);
const enc = m => m.map(v => 1 + Math.round(clamp(v) * 14)); // 1 open .. 15 dense
pack('mountains', { farH: { W: far.W, H: far.H, data: F.h, bits: 12, ...range(F.h) }, farF: { W: far.W * 2, H: far.H * 2, data: enc(fd), bits: 8, lo: 0, hi: 255 }, farS: { ...shrink(far, skyF, 0.5), bits: 6, lo: 0.4, hi: 1 }, nearH: { ...shrink(near, Nn.h, 0.5), bits: 13, ...range(Nn.h) }, nearF: { W: near.W * 2, H: near.H * 2, data: enc(nd), bits: 8, lo: 0, hi: 255 }, nearS: { ...shrink(near, skyN, 0.5), bits: 6, lo: 0.4, hi: 1 } },
  { far: { a0: far.a0, a1: far.a1, r0: far.r0, r1: far.r0 + far.k * far.H }, near: { a0: near.a0, a1: near.a1, r0: near.r0, r1: near.r0 * Math.exp(near.k * near.H) }, lights: L });
tick('packed');

{ // crest of our own hills with its trees, degrees above the horizon: compare it with ridgeE
  let l = ''; for (let a = -45; a <= 56; a += 3) { let e = -90, at = 0; for (let fj = 0; fj < near.H - 1; fj += 0.5) { const r = near.r(fj), v = atand((near.at(Nn.h, near.col(a), fj) + 15) / r); if (v > e) { e = v; at = r; } } l += `${a}: ${e.toFixed(1)} (${ridgeE(a).toFixed(1)}, ${(at / 1000).toFixed(1)} km)  `; } console.log('crest', l);
}
// ---- quick look (CPU): plan view and panorama, just to judge shapes before the GPU bake --------------------------------------------
const pi = process.argv.indexOf('--preview'); if (pi > 0) {
  const { default: sharp } = await import('sharp'); const dir = process.argv[pi + 1]; const Mf = far.half(2), Mn = near.half(2);
  const plan = async (P, M, h, d, f) => { const b = Buffer.alloc(M.N * 3); for (let j = 0; j < M.H; j++) for (let i = 0; i < M.W; i++) { const fi = P.col(M.az(i)), fj = P.row(M.r(j)), z = P.at(h, fi, fj), sc = P.log ? P.k * P.r(fj) : P.k; const gx = (P.at(h, fi + 1, fj) - P.at(h, fi - 1, fj)) / (2 * sc), gy = (P.at(h, fi, fj + 1) - P.at(h, fi, fj - 1)) / (2 * sc); const s = clamp((-gx * -0.5 + gy * -0.35 + 0.8) / Math.hypot(gx, gy, 1)), t = d[j * M.W + i], c = lerp(235, 60, t) * (0.35 + 0.75 * s), o = ((M.H - 1 - j) * M.W + i) * 3; b[o] = c * 0.85; b[o + 1] = c * 0.95; b[o + 2] = Math.min(255, c * 1.05); } await sharp(b, { raw: { width: M.W, height: M.H, channels: 3 } }).jpeg({ quality: 90 }).toFile(path.join(dir, f)); };
  await plan(far, Mf, F.h, fd, 'plan_far.jpg'); await plan(near, Mn, Nn.h, nd, 'plan_near.jpg');
  const PW = 1800, PH = 640, A0 = -55, A1 = 55, E0 = -15, E1 = 11, b = Buffer.alloc(PW * PH * 3); for (let k = 0; k < PW * PH; k++) { b[k * 3] = 52; b[k * 3 + 1] = 116; b[k * 3 + 2] = 176; }
  for (let x = 0; x < PW; x++) { const a = lerp(A0, A1, x / PW); let top = PH; for (const [P, M, h, d, hz, step] of [[near, Mn, Nn.h, nd, 0.05, 0.5], [far, Mf, F.h, fd, 0.3, 0.34]]) { const fi = P.col(a), mi = M.col(a); for (let fj = 0; fj < P.H - 1; fj += step) { const r = P.r(fj), z = P.at(h, fi, fj), e = Math.atan2(z, r) / rad, y = Math.round((1 - (e - E0) / (E1 - E0)) * PH); if (y >= top) continue; const sc = P.log ? P.k * r : P.k, gx = (P.at(h, fi + 1, fj) - P.at(h, fi - 1, fj)) / (2 * sc), gy = (P.at(h, fi, fj + 1) - P.at(h, fi, fj - 1)) / (2 * sc), s = clamp((gx * 0.4 - gy * 0.1 + 0.9) / Math.hypot(gx, gy, 1)), t = M.at(d, mi, M.row(r)); const c = [lerp(80, 1, t), lerp(128, 14, t), lerp(182, 44, t)].map((v, q) => lerp(v * (0.5 + 0.55 * s), [20, 80, 150][q], hz)); for (let yy = Math.max(0, y); yy < top; yy++) { const o = (yy * PW + x) * 3; b[o] = c[0]; b[o + 1] = c[1]; b[o + 2] = c[2]; } top = Math.max(0, y); } } }
  await sharp(b, { raw: { width: PW, height: PH, channels: 3 } }).jpeg({ quality: 90 }).toFile(path.join(dir, 'pano.jpg')); tick('preview');
}
