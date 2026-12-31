// Carpentry kit for the village bakes: weathered boards, hewn beams, logs, field stone, tools, snow strips, icicles, plus a light baker.
// Everything ends up in one vertex layout: position, normal, uv (texture space, one photographed plank per board), color (target albedo, sqrt encoded), pack.
// pack = [ambient openness, baked lamp light (sqrt), surface kind (0 wood, 0.5 plain paint / iron, 1 stone / plaster), snow dust]
import * as THREE from 'three';
import { rng, clamp, lerp, smooth, noise2, fbm2, noise3, fbm3, add, sub, mul, dot, cross, norm, len, mix3 } from './sdf.mjs';
export { rng, clamp, lerp, smooth, noise2, fbm2, noise3, fbm3, add, sub, mul, dot, cross, norm, len, mix3 };

export const WOOD = 0, PLAIN = 0.5, STONE = 1;
/** barnwood.avif holds 13 planks: v range of plank k without its dark joint */
export const plankV = (k, t) => { k = ((k % 13) + 13) % 13; const top = 1 - (40 + 78.77 * k + 5) / 1024, bot = 1 - (40 + 78.77 * (k + 1) - 5) / 1024; return lerp(bot, top, t); };
const TILE = 2; // metres of wood per texture width

/** weather tones, linear albedo */
export const TONE = { burnt: [0.036, 0.017, 0.011], black: [0.014, 0.008, 0.006], red: [0.158, 0.038, 0.014], orange: [0.300, 0.088, 0.023], slate: [0.066, 0.076, 0.090], silver: [0.113, 0.095, 0.082], grey: [0.071, 0.054, 0.045], honey: [0.300, 0.165, 0.070], fresh: [0.520, 0.330, 0.160], iron: [0.030, 0.027, 0.026], rust: [0.110, 0.042, 0.018] };

export class Build {
  constructor(seed = 1) { this.r = rng(seed); this.seed = seed; this.P = []; this.N = []; this.T = []; this.C = []; this.K = []; this.I = []; this.weather = null; this.lod = 0; }
  get count() { return this.P.length / 3; }
  vert(p, n, u, v, c, mat = WOOD, dust = 0) { const i = this.count; this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]); this.T.push(u, v); if (this.weather) c = this.weather(p, n, c, mat); this.C.push(c[0], c[1], c[2]); this.K.push(1, 0, mat, dust); return i; }
  /** triangle, wound so that it faces the way its vertex normals point */
  tri(a, b, c) { const P = this.P, N = this.N; const e1 = [P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]], e2 = [P[c * 3] - P[a * 3], P[c * 3 + 1] - P[a * 3 + 1], P[c * 3 + 2] - P[a * 3 + 2]]; const g = cross(e1, e2); if (len(g) < 1e-9) return; const s = g[0] * (N[a * 3] + N[b * 3] + N[c * 3]) + g[1] * (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) + g[2] * (N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]); if (s >= 0) this.I.push(a, b, c); else this.I.push(a, c, b); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  /** loft a cross-section along rings. rings: [{c, X, Y}] ; sec(i) -> [{a, b, na, nb, v}] ; col(i, j) -> rgb ; caps: tint factor or null */
  sweep(rings, sec, { closed = true, u0 = 0, tile = TILE, col, mat = WOOD, dust = 0, capA = null, capB = null } = {}) {
    let L = 0, prev = null; let S0 = null, S1 = null;
    for (let i = 0; i < rings.length; i++) {
      const R = rings[i], S = sec(i); if (i) L += len(sub(R.c, rings[i - 1].c)); const row = [];
      for (let j = 0; j < S.length; j++) { const q = S[j]; row.push(this.vert(add(R.c, add(mul(R.X, q.a), mul(R.Y, q.b))), norm(add(mul(R.X, q.na), mul(R.Y, q.nb))), u0 + (L + (q.l || 0)) / tile, q.v, col(i, j), mat, dust)); }
      if (prev) { const n = S.length; for (let j = 0; j < (closed ? n : n - 1); j++) { const k = (j + 1) % n; this.quad(prev[j], prev[k], row[k], row[j]); } }
      prev = row; if (!i) S0 = S; S1 = S;
    }
    const cap = (R, S, dir, f) => { const c0 = mul(col(0, 0), f), rim = S.map(q => this.vert(add(R.c, add(mul(R.X, q.a), mul(R.Y, q.b))), dir, u0 + 0.13 + q.a * 0.9, plankV(3, 0.5) + q.b * 0.09, c0, mat, dust)); for (let j = 1; j < S.length - 1; j++) this.tri(rim[0], rim[j], rim[j + 1]); };
    const ax = i => norm(sub(rings[Math.min(i + 1, rings.length - 1)].c, rings[Math.max(i - 1, 0)].c));
    if (capA !== null) cap(rings[0], S0, mul(ax(0), -1), capA); if (capB !== null) cap(rings[rings.length - 1], S1, ax(rings.length - 1), capB);
  }
  /** One weathered board from a to b. n = outward normal, w x t = section. Bowed, twisted, cupped, uneven edges, ragged ends. back: also model the hidden face. */
  board(a, b, n, w, t, { segs = 4, tone = TONE.burnt, wob = 0.004, bow = 0.006, twist = 0.012, rag = 0.012, back = false, bevel = 0.006, dust = 0, k = null, vary = 0.35, capA = 0.7, capB = null, cup = 0.003, thin = false } = {}) {
    const r = this.r; if (this.lod) { segs = 1; back = false; wob = bow = twist = 0; } if (this.lod || thin) capA = capB = null;
    const ax = norm(sub(b, a)), L = len(sub(b, a)), X = norm(cross(n, ax)), Y = cross(ax, X), row = k ?? r.int(0, 12), u0 = r() * 3, s = r() * 90, bw = (r() - 0.5) * 2 * bow, tw = (r() - 0.5) * 2 * twist, cu = (r() - 0.5) * 2 * cup, flip = r() < 0.5, e = r.range(-rag, rag), e2 = r.range(-rag, rag);
    const rings = []; for (let i = 0; i <= segs; i++) { const f = i / segs, g = tw * (f - 0.5) * 2, cg = Math.cos(g), sg = Math.sin(g); rings.push({ c: add(add(a, mul(ax, L * f)), add(mul(X, noise2(f * L * 0.8, s) * wob), mul(Y, bw * Math.sin(f * 3.14)))), X: add(mul(X, cg), mul(Y, sg)), Y: add(mul(Y, cg), mul(X, -sg)) }); }
    const V = q => plankV(row, flip ? 1 - q : q);
    const sec = i => { const f = (i / segs) * L, l = w / 2 + noise2(f * 2.3, s + 7) * wob, h = w / 2 + noise2(f * 2.3, s + 17) * wob, T = t / 2, q = bevel;
      const S = this.lod || thin ? [[-l, T, 0, 1, 0], [h, T, 0, 1, 1]] : back ? [[-l, -T, -1, 0, 0.01], [-l, T - q, -1, 0.15, 0], [-l + q, T, -0.12, 1, 0.05], [0, T + cu, 0, 1, 0.5], [h - q, T, 0.12, 1, 0.95], [h, T - q, 1, 0.15, 1], [h, -T, 1, 0, 0.99], [h, -T, 0, -1, 1], [-l, -T, 0, -1, 0]] : [[-l, -T * 0.6, -1, 0.05, 0], [-l + q, T, -0.16, 1, 0.05], [0, T + cu, 0, 1, 0.5], [h - q, T, 0.16, 1, 0.95], [h, -T * 0.6, 1, 0.05, 1]];
      return S.map(p => ({ a: p[0], b: p[1], na: p[2], nb: p[3], v: V(p[4]) })); };
    const n0 = this.count; this.sweep(rings, sec, { closed: back, u0, col: i => { const f = i / segs; return mul(tone, Math.max(0.2, 1 + noise2(f * L * 1.1, s + 40) * vary + noise2(f * L * 4, s + 60) * vary * 0.4)); }, dust, capA, capB });
    if (!this.lod && rag) for (let i = n0; i < this.count; i++) { const p = sub([this.P[i * 3], this.P[i * 3 + 1], this.P[i * 3 + 2]], a), d = dot(p, ax), q = dot(p, X) / w; const o = d < 0.001 ? e * q * 0.8 + e2 * Math.sin(q * 11 + s) : d > L - 0.001 ? e2 * q * 0.8 + e * Math.sin(q * 11 + s) : 0; if (o) for (let c = 0; c < 3; c++) this.P[i * 3 + c] += ax[c] * o; } // sawn by hand
    return this;
  }
  /** hewn beam a -> b, section w (along `side`) x h. Chamfered, slightly crooked. */
  beam(a, b, w, h, { side = null, segs = 4, tone = TONE.burnt, bevel = 0.014, wob = 0.008, bow = 0.01, taper = 1, caps = 1.3, capA = true, capB = true, dust = 0, vary = 0.3, mat = WOOD } = {}) {
    const r = this.r; if (this.lod) { segs = 1; bevel = 0; caps = null; } const ax = norm(sub(b, a)), L = len(sub(b, a)); let X = side || (Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : norm(cross([0, 1, 0], ax))); X = norm(sub(X, mul(ax, dot(X, ax)))); const Y = cross(ax, X); const s = r() * 90, u0 = r() * 3, row = r.int(0, 12), bx = (r() - 0.5) * 2 * bow, by = (r() - 0.5) * 2 * bow;
    const rings = []; for (let i = 0; i <= segs; i++) { const f = i / segs; rings.push({ c: add(add(a, mul(ax, L * f)), add(mul(X, bx * Math.sin(f * 3.14) + noise2(f * L, s) * wob * 0.5), mul(Y, by * Math.sin(f * 3.14)))), X, Y }); }
    const sec = i => { const f = i / segs, q = lerp(1, taper, f); const W = (w / 2) * q + noise2(f * L * 1.7, s + 3) * wob, H = (h / 2) * q + noise2(f * L * 1.7, s + 9) * wob, B = bevel * (1 + noise2(f * L * 2.6, s + 21) * 0.7); const v = (j, t) => plankV(row + j, t);
      if (this.lod) return [[-W, -H, 0, -1, 0, 0], [W, -H, 0, -1, 0, 1], [W, -H, 1, 0, 1, 0], [W, H, 1, 0, 1, 1], [W, H, 0, 1, 2, 0], [-W, H, 0, 1, 2, 1], [-W, H, -1, 0, 3, 0], [-W, -H, -1, 0, 3, 1]].map(p => ({ a: p[0], b: p[1], na: p[2], nb: p[3], v: v(p[4], p[5]) }));
      return [[-W + B, -H, 0, -1, 0, 0], [W - B, -H, 0, -1, 0, 1], [W, -H + B, 1, 0, 1, 0], [W, H - B, 1, 0, 1, 1], [W - B, H, 0, 1, 2, 0], [-W + B, H, 0, 1, 2, 1], [-W, H - B, -1, 0, 3, 0], [-W, -H + B, -1, 0, 3, 1]].map(p => ({ a: p[0], b: p[1], na: p[2], nb: p[3], v: v(p[4], p[5]) })); };
    this.sweep(rings, sec, { u0, col: i => mul(tone, 1 + noise2((i / segs) * L * 1.3, s + 40) * vary), dust, mat, capA: caps && capA ? caps : null, capB: caps && capB ? caps : null }); return this;
  }
  /** round log / pole through points; radii per point or number. endTone: cut faces */
  log(pts, rad, { seg = 9, tone = TONE.grey, rough = 0.06, caps = 1.6, dust = 0, mat = WOOD, rows = 4, vary = 0.25, squash = 1 } = {}) {
    const r = this.r; if (this.lod) seg = Math.max(4, seg >> 1); const s = r() * 90, u0 = r() * 3, row = r.int(0, 12); const R = i => (Array.isArray(rad) ? rad[i] : rad); let X = null; const rings = pts.map((c, i) => { const ax = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)])); X = X ? norm(sub(X, mul(ax, dot(X, ax)))) : norm(cross(Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], ax)); return { c, X, Y: cross(ax, X) }; });
    const sec = i => Array.from({ length: seg + 1 }, (_, j) => { const a = ((j % seg) / seg) * Math.PI * 2; const q = R(i) * (1 + noise2(Math.cos(a) * 1.3 + s, Math.sin(a) * 1.3 + i * 0.35) * rough * 2); return { a: Math.cos(a) * q, b: Math.sin(a) * q * squash, na: Math.cos(a), nb: Math.sin(a), v: plankV(row, 0) - (j / seg) * 0.077 * rows }; });
    this.sweep(rings, sec, { closed: false, u0, col: i => mul(tone, 1 + noise2(i * 0.9, s + 40) * vary), dust, mat, capA: caps, capB: caps }); return this;
  }
  /** plain convex slab from a polygon (list of [x,y,z]) extruded by vector d */
  slab(poly, d, { tone = TONE.iron, mat = PLAIN, dust = 0, uvs = 0.5 } = {}) { const n = norm(d), c = poly.reduce((s, p) => add(s, mul(p, 1 / poly.length)), [0, 0, 0]); const t = p => [p[0] * uvs + p[2] * uvs, p[1] * uvs]; for (const [o, m] of [[[0, 0, 0], mul(n, -1)], [d, n]]) { const mid = this.vert(add(c, o), m, ...t(c), tone, mat, dust), q = poly.map(p => this.vert(add(p, o), m, ...t(p), tone, mat, dust)); for (let i = 0; i < q.length; i++) this.tri(mid, q[i], q[(i + 1) % q.length]); }
    for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; const m = norm(cross(sub(b, a), d)), out = dot(m, sub(mix3(a, b, 0.5), c)) > 0 ? m : mul(m, -1); const v = [a, b, add(b, d), add(a, d)].map(p => this.vert(p, out, ...t(p), tone, mat, dust)); this.quad(...v); } return this; }
  /** box with rounded edges for paint / iron / stone things */
  box(c, h, { tone = TONE.iron, mat = PLAIN, bevel = 0.004, dust = 0, rot = null } = {}) { const a = add(c, [0, 0, -h[2]]), b = add(c, [0, 0, h[2]]); const n0 = this.count; this.beam(a, b, h[0] * 2, h[1] * 2, { side: [1, 0, 0], segs: 1, tone, bevel: Math.min(bevel, h[0] * 0.5, h[1] * 0.5), wob: 0, bow: 0, caps: 1, dust, mat, vary: 0 }); if (rot) this.turn(n0, rot, c); return this; }
  /** surface of revolution around `axis` through c. prof: [[r, h], ...] */
  lathe(c, prof, { axis = [0, 1, 0], seg = 14, tone = TONE.iron, mat = PLAIN, dust = 0, closedTop = false } = {}) { const ax = norm(axis), X = norm(cross(Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], ax)), Y = cross(ax, X); if (this.lod) seg = 6; const nr = prof.map((p, i) => { const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)]; return norm([b[1] - a[1], -(b[0] - a[0]), 0]); }); let prev = null; prof.forEach((p, i) => { const row = []; for (let j = 0; j <= seg; j++) { const a = (j / seg) * Math.PI * 2, d = add(mul(X, Math.cos(a)), mul(Y, Math.sin(a))); row.push(this.vert(add(c, add(mul(d, p[0]), mul(ax, p[1]))), norm(add(mul(d, nr[i][0]), mul(ax, nr[i][1]))), (j / seg) * p[0] * 3, p[1] * 0.5, tone, mat, dust)); } if (prev) for (let j = 0; j < seg; j++) this.quad(prev[j], prev[j + 1], row[j + 1], row[j]); prev = row; }); return this; }
  /** rotate everything added since vertex n0 by euler e around pivot c */
  turn(n0, e, c = [0, 0, 0]) { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...e)), v = new THREE.Vector3(); for (let i = n0; i < this.count; i++) { v.set(this.P[i * 3] - c[0], this.P[i * 3 + 1] - c[1], this.P[i * 3 + 2] - c[2]).applyMatrix4(m); this.P[i * 3] = v.x + c[0]; this.P[i * 3 + 1] = v.y + c[1]; this.P[i * 3 + 2] = v.z + c[2]; v.set(this.N[i * 3], this.N[i * 3 + 1], this.N[i * 3 + 2]).applyMatrix4(m); this.N[i * 3] = v.x; this.N[i * 3 + 1] = v.y; this.N[i * 3 + 2] = v.z; } return this; }
  move(n0, d) { for (let i = n0; i < this.count; i++) for (let c = 0; c < 3; c++) this.P[i * 3 + c] += d[c]; return this; }
  /** bend the finished building a little: nothing old is straight. f(x,y,z) -> offset */
  warp(f, n0 = 0) { for (let i = n0; i < this.count; i++) { const o = f(this.P[i * 3], this.P[i * 3 + 1], this.P[i * 3 + 2]); for (let c = 0; c < 3; c++) this.P[i * 3 + c] += o[c]; } return this; }
  /** field-stone wall face. o = lower left corner, U = unit direction along, len, height, n = outward normal. Irregular courses, recessed mortar. */
  stones(o, U, L, H, n, { size = 0.36, depth = 0.075, cell = 0.05, tone = [0.115, 0.108, 0.104], cuts = [], seed = 3, dust = 0.1, top = null } = {}) {
    if (this.lod) { cell = 0.6; } const nx = Math.max(2, Math.round(L / cell)), ny = Math.max(2, Math.round(H / cell)); const id = [], F = (s, y) => { const q = s / size, p = y / (size * 0.62); let d1 = 9, d2 = 9, k = 0; const iy = Math.floor(p); for (let j = iy - 1; j <= iy + 1; j++) { const sh = (j & 1) * 0.5 + h2(j, seed) * 0.3; const ix = Math.floor(q + sh); for (let i = ix - 1; i <= ix + 1; i++) { const cx = i + 0.5 - sh + (h2(i, j * 3 + seed) - 0.5) * 0.62, cy = j + 0.5 + (h2(i * 5 + 1, j + seed * 7) - 0.5) * 0.5; const dx = Math.abs(q - cx), dy = Math.abs(p - cy) * 0.92; const d = Math.pow(dx ** 3 + dy ** 3, 1 / 3); if (d < d1) { d2 = d1; d1 = d; k = i * 57 + j * 131; } else if (d < d2) d2 = d; } } return [d2 - d1, k]; };
    const hgt = (s, y) => { if (this.lod) return [0, 5]; const [e, k] = F(s + noise2(s * 3, y * 3) * 0.03, y + noise2(s * 3 + 9, y * 3) * 0.03); return [smooth(0.0, 0.26, e) * depth + (h2(k, 3) - 0.5) * 0.03 + noise2(s * 7, y * 7 + seed) * 0.010 + noise2(s * 19, y * 19) * 0.004, k, e]; };
    const grid = []; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const s = (i / nx) * L, y = (j / ny) * (top ? top(s) : H); const [h, k, e = 1] = hgt(s, y), E = 0.03; const dx = (hgt(s + E, y)[0] - hgt(s - E, y)[0]) / (2 * E), dy = (hgt(s, y + E)[0] - hgt(s, y - E)[0]) / (2 * E); const p = add(add(o, mul(U, s)), [0, j ? y : y - 0.5, 0]); const N = norm(sub(sub(n, mul(U, dx)), [0, dy, 0])); const g = h2(k, 11), m = smooth(0.02, 0.16, e); const c = mul(mix3([0.05, 0.047, 0.045], mul([tone[0] * (0.95 + g * 0.2), tone[1], tone[2] * (1.12 - g * 0.24)], 0.55 + h2(k, 17) * 0.95), this.lod ? 1 : m), 1); grid.push(this.vert(add(p, mul(n, h)), N, (s + h2(k, 5) * 3) / 1.7, (y + h2(k, 9) * 3) / 1.7, c, STONE, dust)); }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const s = ((i + 0.5) / nx) * L, y = ((j + 0.5) / ny) * H; if (cuts.some(c => s > c[0] && s < c[1] && y > c[2] && y < c[3])) continue; const a = j * (nx + 1) + i; this.quad(grid[a], grid[a + 1], grid[a + nx + 2], grid[a + nx + 1]); } return this;
  }
  /** single field stone: sphere cut by random planes, edges worn, r = half extents */
  boulder(c, r, { seed = 1, detail = 3, cuts = 13, tone = [0.115, 0.108, 0.104], dust = 0.3, yaw = 0 } = {}) {
    const q = rng(seed * 77 + 3), pl = Array.from({ length: cuts }, () => { const u = q.range(-1, 1), a = q() * 6.283, s = Math.sqrt(1 - u * u); return [[Math.cos(a) * s, u, Math.sin(a) * s], q.range(0.62, 0.95)]; }), geo = new THREE.IcosahedronGeometry(1, this.lod ? 1 : detail), P = geo.attributes.position, map = new Map(), id = [], cy = Math.cos(yaw), sy = Math.sin(yaw);
    const f = d => { let m = 1, k = 0; for (const [n, h] of pl) { const t = dot(d, n); if (t > 0.05) { const v = h / t; k += Math.exp(-v * 14); } } m = -Math.log(k + Math.exp(-14)) / 14; m *= 1 + noise3(d[0] * 3 + seed, d[1] * 3, d[2] * 3) * 0.05 + noise3(d[0] * 9 + seed, d[1] * 9, d[2] * 9) * 0.016; const x = d[0] * m * r[0], z = d[2] * m * r[2]; return [c[0] + x * cy + z * sy, c[1] + d[1] * m * r[1], c[2] - x * sy + z * cy]; };
    for (let i = 0; i < P.count; i++) { const d = norm([P.getX(i), P.getY(i), P.getZ(i)]), key = d.map(v => v.toFixed(3)).join(); let k = map.get(key); if (k === undefined) { const e = 0.05, T = norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), S = cross(d, T), p = f(d); let n = norm(cross(sub(f(norm(add(d, mul(T, e)))), p), sub(f(norm(add(d, mul(S, e)))), p))); if (dot(n, sub(p, c)) < 0) n = mul(n, -1); const g = 0.75 + 0.5 * h2(seed, 7); const w = Math.abs(n[1]) > 0.7 ? [p[0], p[2]] : Math.abs(n[0]) > 0.7 ? [p[2], p[1]] : [p[0], p[1]]; k = this.vert(p, n, w[0] / 1.7 + seed * 0.31, w[1] / 1.7, mul(tone, g * (0.8 + 0.3 * noise3(d[0] * 2, d[1] * 2 + seed, d[2] * 2))), STONE, dust); map.set(key, k); } id.push(k); }
    for (let i = 0; i < id.length; i += 3) this.tri(id[i], id[i + 1], id[i + 2]); return this;
  }
  mesh() { return { positions: new Float32Array(this.P), normals: new Float32Array(this.N), index: new Uint32Array(this.I), uv: new Float32Array(this.T), color: new Float32Array(this.C), pack: new Float32Array(this.K) }; }
}
const h2 = (x, y) => { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export { h2 };

// ---- snow bits that are lofted instead of sculpted -------------------------------------------------------------------------------
/** snow lying on a ledge from a to b: half-round strip, uneven, with gaps. out = direction the ledge sticks out */
export function snowStrip(B, a, b, w, h, { step = 0.07, seed = 1, gap = 0.1, out = [0, 0, 1], taper = 0.12 } = {}) {
  const L = len(sub(b, a)), n = Math.max(3, Math.round(L / (B.lod ? 0.5 : step))), ax = norm(sub(b, a)), X = norm(sub(out, mul(ax, dot(out, ax)))), Y = norm(cross(ax, X)), up = Y[1] < 0 ? mul(Y, -1) : Y; const rings = [], sz = [];
  for (let i = 0; i <= n; i++) { const f = i / n, s = f * L; const g = clamp((fbm2(s * 1.7 + seed * 3.3, seed, 3) + 0.55 - gap) * 1.8) * smooth(0, taper, s) * smooth(0, taper, L - s); sz.push(g); rings.push({ c: add(add(a, mul(ax, s)), mul(X, noise2(s * 3.1, seed + 5) * w * 0.12)), X, Y: up }); }
  const m = B.lod ? 3 : 7; B.sweep(rings, i => Array.from({ length: m + 1 }, (_, j) => { const t = Math.PI * (j / m), g = sz[i], q = 1 + noise2(i * 0.6 + j * 1.7, seed + 2) * 0.16; return { a: -Math.cos(t) * (w / 2) * (0.35 + 0.65 * g) * q, b: (Math.pow(Math.sin(t), 0.75) * h * g - 0.006) * q, na: -Math.cos(t), nb: Math.sin(t) + 0.25, v: 0 }; }), { closed: false, col: () => [1, 1, 1] });
}
/** one icicle hanging below p. flare: how much wider it is where it grows out of the snow */
export function icicle(B, p, l, r, seed = 1, flare = 0) { const s = rng(seed), n = B.lod ? 2 : 6, k = B.lod ? 3 : 6; const pts = Array.from({ length: n + 1 }, (_, i) => { const f = i / n; return { c: add(p, [noise2(f * 2, seed) * r * 0.9 * f, -l * f, noise2(f * 2, seed + 9) * r * 0.9 * f]), q: r * Math.pow(1 - f, 0.72) * (1 + noise2(f * 7, seed + 4) * 0.28) * (i ? 1 : 1 + flare) + 0.0012 }; }); const X = [1, 0, 0], Y = [0, 0, 1]; B.sweep(pts.map(q => ({ c: q.c, X, Y })), i => Array.from({ length: k + 1 }, (_, j) => { const a = ((j % k) / k) * Math.PI * 2; return { a: Math.cos(a) * pts[i].q, b: Math.sin(a) * pts[i].q, na: Math.cos(a), nb: Math.sin(a), v: 0 }; }), { closed: false, col: i => mul([0.55, 0.66, 0.72], 1 - 0.25 * (i / n)) }); }

// ---- output: the light is baked by village_bake.mjs ---------------------------------------------------------------------------------
/** albedo is stored as sqrt so that dark wood keeps its nuances in 8 bits */
export const encodeColor = m => { for (let i = 0; i < m.color.length; i++) m.color[i] = Math.sqrt(clamp(m.color[i])); return m; };
/** Snap everything to coarse, bit aligned steps (1 mm, 2 degrees ...): invisible, but the .bin shrinks by a third. A degenerate triangle pins the quantisation range of save(). */
export function squeeze(m, { p = 1024, n = 32, uv = 1024, c = 64, k = 64 } = {}) {
  const N = m.positions.length / 3, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < N * 3; i++) { const q = m.positions[i] = Math.round(m.positions[i] * p) / p, a = i % 3; if (q < lo[a]) lo[a] = q; if (q > hi[a]) hi[a] = q; } const E = [1, 2, 4, 8, 16, 32].find(e => e * 0.9999 >= Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2])), ext = (E * 65535) / 65536;
  const grow = (a, s, x, y) => { const b = new Float32Array(a.length + 2 * s); b.set(a); b.set(x, a.length); b.set(y, a.length + s); return b; }; const out = { positions: grow(m.positions, 3, lo, [lo[0] + ext, lo[1], lo[2]]), normals: grow(m.normals.map(v => Math.round(v * n) / n), 3, [0, 1, 0], [0, 1, 0]), index: new Uint32Array([...m.index, N, N, N + 1]) };
  if (m.uv) { const u = m.uv; for (let t = 0; t < m.index.length; t += 3) void t; let mn = 1e9, mx = -1e9; for (const v of u) { mn = Math.min(mn, v); mx = Math.max(mx, v); } const sh = -Math.floor(mn), U = [1, 2, 4, 8, 16, 32].find(e => e * 0.9999 >= mx + sh); out.uv = grow(u.map(v => Math.round((v + sh) * uv) / uv), 2, [0, 0], [(U * 65535) / 65536, 0]); }
  if (m.color) out.color = grow(m.color.map(v => Math.round(v * c) / c), 3, [0, 0, 0], [0, 0, 0]); if (m.pack) out.pack = grow(m.pack.map((v, i) => (i % 4 === 2 ? v : Math.round(v * k) / k)), 4, [1, 0, 0, 0], [1, 0, 0, 0]); out.sphere = [...lo.map((v, a) => (v + hi[a]) / 2), Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2]; return out;
}
