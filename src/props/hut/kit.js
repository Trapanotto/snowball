// Modelling kit of the hut. Everything lands in "soups" (growable vertex lists), identical in Node (light bake) and in the browser, so baked light can be stored per vertex index.
// uv of wood: board atlas (see wood.js): every face of every beam picks its own strip and offset. uv of other things: metres.
import * as THREE from 'three';
import { rng, noise2, clamp } from '../../core/math.js';
export { rng, noise2, clamp };
const LEN = 3.6, WID = 0.3, ROWS = 8, ENDS = 12;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]), norm = a => mul(a, 1 / (len(a) || 1)), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const BEAM = [0, 1, 2], BOARD = [3, 4, 5, 6], ANY = [0, 1, 2, 3, 4, 5, 6];
export const WHITE = [1, 1, 1];

/** vertices: position, normal, uv, colour (0..2, 1 = neutral), a free parameter per vertex, optional light map uv */
export class Soup {
  constructor(name, { lm = false } = {}) { this.name = name; this.p = []; this.n = []; this.t = []; this.c = []; this.i = []; this.l = lm ? [] : null; this.sh = []; this.sheet = null; this.xf = null; }
  get count() { return this.p.length / 3; } get tris() { return this.i.length / 3; }
  v(p, n, u, v, c = WHITE, a = 1) { const k = this.p.length / 3; if (this.xf) { p = this.xf.p(p); n = this.xf.n(n); } this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.t.push(u, v); this.c.push(c[0], c[1], c[2], a); if (this.l) { const s = this.sheet; this.sh.push(s); if (s) { const d = sub(p, s.o); this.l.push(dot(d, s.u) / s.W, dot(d, s.v) / s.H); } else this.l.push(-1, -1); } return k; }
  tri(a, b, c) { this.i.push(a, b, c); }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  /** append a THREE geometry (sculpted part, lathe, tube ...) with a transform and tint; keeps uv */
  add(g, { m = null, tint = WHITE, a = 1, uv = null, color = false } = {}) {
    const P = g.attributes.position, N = g.attributes.normal, T = g.attributes.uv, C = color ? g.attributes.color : null, A = g.attributes.ao; const b = this.count; const v = new THREE.Vector3(), n = new THREE.Vector3(), nm = m ? new THREE.Matrix3().getNormalMatrix(m) : null;
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i); if (m) { v.applyMatrix4(m); n.applyMatrix3(nm).normalize(); } const c = C ? [C.getX(i) * tint[0], C.getY(i) * tint[1], C.getZ(i) * tint[2]] : tint; this.v([v.x, v.y, v.z], [n.x, n.y, n.z], uv ? uv[0] : T ? T.getX(i) : 0, uv ? uv[1] : T ? T.getY(i) : 0, c, A ? A.getX(i) * a : a); }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.i.push(b + g.index.getX(i)); else for (let i = 0; i < P.count; i++) this.i.push(b + i); return this;
  }
  /** copy of another soup under a matrix */
  copy(s, m, { tint = null } = {}) { const b = this.count, v = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m); for (let i = 0; i < s.count; i++) { v.fromArray(s.p, i * 3).applyMatrix4(m); n.fromArray(s.n, i * 3).applyMatrix3(nm).normalize(); const c = [s.c[i * 4], s.c[i * 4 + 1], s.c[i * 4 + 2]]; this.v([v.x, v.y, v.z], [n.x, n.y, n.z], s.t[i * 2], s.t[i * 2 + 1], tint ? [c[0] * tint[0], c[1] * tint[1], c[2] * tint[2]] : c, s.c[i * 4 + 3]); } for (const k of s.i) this.i.push(b + k); return this; }
  /** atlas = [w, h]: turns sheet coordinates into atlas uv */
  geometry(atlas = null) {
    const g = new THREE.BufferGeometry(), n = this.count; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); const N = new Int8Array(n * 4); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) N[i * 4 + j] = Math.round(clamp(this.n[i * 3 + j], -1, 1) * 127); g.setAttribute('normal', new THREE.BufferAttribute(N, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.t), 2));
    const C = new Uint8Array(n * 4); for (let i = 0; i < n * 4; i++) C[i] = Math.round(clamp(this.c[i], 0, 2) * 127.5); g.setAttribute('tint', new THREE.BufferAttribute(C, 4, true)); if (this.l) { const L = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const q = this.sh[i].rect; L[i * 2] = (q[0] + clamp(this.l[i * 2], 0, 1) * q[2]) / atlas[0]; L[i * 2 + 1] = (q[1] + clamp(this.l[i * 2 + 1], 0, 1) * q[3]) / atlas[1]; } g.setAttribute('uv1', new THREE.BufferAttribute(L, 2)); }
    g.setIndex(new THREE.BufferAttribute(n < 65536 ? new Uint16Array(this.i) : new Uint32Array(this.i), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

// ---- wood ---------------------------------------------------------------------------------------------------------------------
/** strip centre in the atlas with a random shift that keeps a face of width w inside the strip */
const lane = (r, w, set) => { const k = set[Math.floor(r() * set.length)], play = Math.max(0, WID - w) * 0.5 - 0.004; return { v0: (k + 0.5) / ROWS + (r() * 2 - 1) * Math.max(0, play) / WID / ROWS, u0: r() * 1, k: Math.min(1, (WID - 0.008) / w) / WID / ROWS, s: r() < 0.5 ? -1 : 1, su: (r() < 0.5 ? -1 : 1) / LEN }; };
/** squared timber from a to b, section w (sideways) x h (along up). Chamfered, slightly crooked and hewn. seg: vertex spacing along the length (light is baked per vertex). */
export function timber(S, a, b, w, h, { up = [0, 1, 0], bevel = 0.012, seg = 0.6, seed = 1, tint = WHITE, dir = 0, crook = 0.003, hew = 0.0012, caps = 3, set = BEAM, vary = 0.12, a0 = 1, taper = 1 } = {}) {
  const r = rng(seed * 7919 + 17); const z = norm(sub(b, a)), L = len(sub(b, a)); let u = up; if (Math.abs(dot(norm(u), z)) > 0.985) u = [1, 0, 0]; const x = norm(cross(u, z)), y = cross(z, x); const n = Math.max(1, Math.round(L / seg)), bv = Math.min(bevel, w * 0.4, h * 0.4);
  const tone = 1 + (r() * 2 - 1) * vary, warm = (r() * 2 - 1) * vary * 0.35; const T = [tint[0] * tone, tint[1] * tone * (1 - warm), tint[2] * tone * (1 - warm * 2)];
  const F = [[1, 0], [0, 1], [-1, 0], [0, -1]], W = [h, w, h, w].map(q => q - 2 * bv), l = W.map(q => lane(r, q + bv, set)); const hw = w / 2, hh = h / 2; const ph = r() * 9, base = S.count; const H = [0, 1, 2, 3].map(() => r() * 40);
  const start = [[hw, -hh + bv], [hw - bv, hh], [-hw, hh - bv], [-hw + bv, -hh]], end = [[hw, hh - bv], [-hw + bv, hh], [-hw, -hh + bv], [hw - bv, -hh]];
  const N = F.map(f => add(mul(x, f[0]), mul(y, f[1])));
  const qs = []; for (let i = 0; i <= n; i++) qs.push(i / n); if (L > 0.9 && seg < 2) for (const e of [0.05, 0.2]) { qs.push(e / L, 1 - e / L); } qs.sort((p, q) => p - q); const nq = qs.length - 1;
  for (const q of qs) {
    const s = q * L, k = 1 + (taper - 1) * q; const e = Math.sin(q * Math.PI); const cx = crook * e * Math.sin(ph + q * 2.1), cy = crook * e * Math.cos(ph * 1.7 + q * 1.6); const c = add(add(a, mul(z, s)), add(mul(x, cx), mul(y, cy)));
    const J = H.map(o => hew ? noise2(s * 1.3 + o, o) * hew * 2.2 : 0); const P = (c2, j) => add(c, add(mul(x, (c2[0] + Math.sign(c2[0]) * J[j]) * k), mul(y, (c2[1] + Math.sign(c2[1]) * J[j]) * k)));
    for (let f = 0; f < 4; f++) { const m = l[f], uu = m.u0 + s * m.su; const pa = P(start[f], (f + 3) % 4), pb = P(end[f], f), pd = P(start[(f + 1) % 4], f); S.v(pa, N[f], uu, m.v0 - m.s * m.k * W[f] / 2, T, a0); S.v(pb, N[f], uu, m.v0 + m.s * m.k * W[f] / 2, T, a0); S.v(pd, N[(f + 1) % 4], uu, m.v0 + m.s * m.k * (W[f] / 2 + bv * 1.2), T, a0); }
  }
  for (let i = 0; i < nq; i++) for (let f = 0; f < 4; f++) { const o = base + i * 12 + f * 3, p = o + 12; S.quad(o, o + 1, p + 1, p); S.quad(o + 1, o + 2, p + 2, p + 1); }
  for (const e of [0, 1]) { if (!(caps & (1 << e))) continue; const nn = mul(z, e ? 1 : -1), c = e ? b : a, k = e ? taper : 1, cu = (Math.floor(r() * ENDS) + 0.5) / ENDS, cv = 7.5 / ROWS, g = Math.min(1, 0.27 / Math.max(w, h)); const ring = []; for (let f = 0; f < 4; f++) for (const q of [start[f], end[f]]) { const qx = q[0] * k, qy = q[1] * k; ring.push(S.v(add(c, add(mul(x, qx), mul(y, qy))), nn, cu + qx * g / LEN, cv + qy * g / WID / ROWS, [T[0] * 0.92, T[1] * 0.9, T[2] * 0.88], a0)); } for (let i = 1; i < 7; i++) if (e) S.tri(ring[0], ring[i], ring[i + 1]); else S.tri(ring[0], ring[i + 1], ring[i]); }
  return S;
}
/** plain board: timber with crisp small edges */
export const board = (S, a, b, w, t, o = {}) => timber(S, a, b, w, t, { bevel: Math.min(0.004, t * 0.3), crook: 0.0015, hew: 0, set: BOARD, vary: 0.1, ...o });
/** axis aligned box as a board; grain 'x' | 'y' | 'z' */
export function slab(S, c, w, h, d, { grain = 'x', ...o } = {}) { const e = grain === 'x' ? [w / 2, 0, 0] : grain === 'y' ? [0, h / 2, 0] : [0, 0, d / 2]; const [sw, sh, up] = grain === 'x' ? [d, h, [0, 1, 0]] : grain === 'y' ? [w, d, [0, 0, 1]] : [w, h, [0, 1, 0]]; return timber(S, sub(c, e), add(c, e), sw, sh, { up, bevel: 0.005, crook: 0, hew: 0, set: BOARD, ...o }); }

/** Light-mapped plane: o = corner, u/v = unit axes, W x H metres, res = metres per texel of its light map */
export const sheet = (id, o, u, v, W, H, res, extra = {}) => ({ id, o, u: norm(u), v: norm(v), W, H, res, n: norm(cross(u, v)), ...extra });
/** Boards laid on a sheet along its u axis. span(v) -> [[u0,u1],...] free stretches at height v (equal count for neighbouring v). Edges are rounded into a groove by vertex normals and tint. */
export function boards(S, sh, { w = 0.18, seed = 1, tint = WHITE, piece = [2.6, 4.6], groove = 0.007, dark = 0.22, tilt = 0.55, set = BOARD, vary = 0.12, span = null, lift = 0, gap = 0, a0 = 1 } = {}) {
  const r = rng(seed * 104729 + 7), rows = Math.max(1, Math.round(sh.H / w)), bw = sh.H / rows; S.sheet = sh; const at = (u, v, d = 0) => add(add(sh.o, mul(sh.u, u)), add(mul(sh.v, v), mul(sh.n, d + lift)));
  for (let j = 0; j < rows; j++) {
    const v0 = j * bw + gap / 2, v1 = (j + 1) * bw - gap / 2; const A = span ? span(v0 + 1e-4) : [[0, sh.W]], B = span ? span(v1 - 1e-4) : [[0, sh.W]];
    for (let q = 0; q < Math.min(A.length, B.length); q++) { // cut every free stretch into planks of random length
      const [a0u, a1u] = A[q], [b0u, b1u] = B[q]; const L = Math.max(a1u - a0u, b1u - b0u); if (L < 0.02) continue; const cuts = [0]; let c = (r() * 0.7 + 0.3) * piece[1]; while (c < L - 0.5) { cuts.push(c / L); c += r.range(piece[0], piece[1]); } cuts.push(1);
      for (let k = 0; k < cuts.length - 1; k++) { // every plank lies a little higher or lower, but only its middle: at the seams all meet, or snow and sky shine through
        const m = lane(r, bw, set), tone = 1 + (r() * 2 - 1) * vary, wm = (r() * 2 - 1) * vary * 0.4; const T = [tint[0] * tone, tint[1] * tone * (1 - wm), tint[2] * tone * (1 - wm * 2)], D = mul(T, dark); const h = (r() - 0.5) * 0.0016;
        const g = groove, e = Math.min(0.006, L * 0.1), I = []; const cols = [[v0, D, -tilt, 0], [v0 + g, T, 0, 0], [v1 - g, T, 0, 0], [v1, D, tilt, 0]];
        const us = [[cuts[k], 0, 1], [cuts[k], e, 0], [cuts[k + 1], -e, 0], [cuts[k + 1], 0, 1]];
        for (const [c0, off, end] of us) for (const [vv, col, tl] of cols) { const f = (vv - v0) / (v1 - v0); const u0 = a0u + (b0u - a0u) * f, u1 = a1u + (b1u - a1u) * f; const u = clamp(u0 + (u1 - u0) * c0 + off, u0, u1); const n = tl ? norm(add(sh.n, mul(sh.v, tl))) : sh.n; I.push(S.v(at(u, vv, tl || end ? -0.003 : h), n, m.u0 + u * m.su, m.v0 + (vv - (v0 + v1) / 2) * m.s * m.k, end ? D : col, a0)); }
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { const o = a * 4 + b; S.quad(I[o], I[o + 4], I[o + 5], I[o + 1]); }
      }
    }
  }
  S.sheet = null; return S;
}
/** plain light-mapped wall with rectangular holes [[u0,v0,u1,v1],...]; uv in metres */
export function plate(S, sh, { holes = [], tint = WHITE, cell = 1.2, a0 = 1, top = null } = {}) {
  const cut = (L, k) => { const s = new Set([0, L]); for (const h of holes) { s.add(clamp(h[k], 0, L)); s.add(clamp(h[k + 2], 0, L)); } const a = [...s].sort((p, q) => p - q), o = []; for (let i = 0; i < a.length - 1; i++) { const n = Math.max(1, Math.ceil((a[i + 1] - a[i]) / cell)); for (let j = 0; j < n; j++) o.push(a[i] + (a[i + 1] - a[i]) * j / n); } o.push(L); return o; };
  const U = cut(sh.W, 0), V = cut(sh.H, 1); S.sheet = sh; const id = new Map(); const P = (i, j) => { const k = i * 4096 + j; if (!id.has(k)) { const v = top ? Math.min(V[j], top(U[i])) : V[j]; id.set(k, S.v(add(sh.o, add(mul(sh.u, U[i]), mul(sh.v, v))), sh.n, U[i], v, tint, a0)); } return id.get(k); };
  for (let i = 0; i < U.length - 1; i++) for (let j = 0; j < V.length - 1; j++) { const u = (U[i] + U[i + 1]) / 2, v = (V[j] + V[j + 1]) / 2; if (holes.some(h => u > h[0] && u < h[2] && v > h[1] && v < h[3])) continue; if (top && v > top(u)) continue; S.quad(P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)); }
  S.sheet = null; return S;
}
// ---- round things ---------------------------------------------------------------------------------------------------------------
/** revolve [[r,y],...] around Y; uv in metres; colour per profile point optional */
export function lathe(S, prof, { seg = 20, at = [0, 0, 0], tint = WHITE, m = null, a0 = 1, col = null, wobble = 0, sharp = 0.6, aoFn = null } = {}) {
  const n = prof.length, N = []; for (let i = 0; i < n; i++) { const p = prof[Math.max(0, i - 1)], q = prof[Math.min(n - 1, i + 1)]; const d = [q[0] - p[0], q[1] - p[1]], l = Math.hypot(...d) || 1; N.push([d[1] / l, -d[0] / l]); }
  // split corners sharper than `sharp` radians so rims stay crisp
  const rows = []; let vv = 0; for (let i = 0; i < n; i++) { if (i) vv += Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]); if (i && i < n - 1) { const a = Math.atan2(prof[i][1] - prof[i - 1][1], prof[i][0] - prof[i - 1][0]), b = Math.atan2(prof[i + 1][1] - prof[i][1], prof[i + 1][0] - prof[i][0]); let dA = Math.abs(a - b); if (dA > Math.PI) dA = 2 * Math.PI - dA; if (dA > sharp) { rows.push([i, [Math.sin(a), -Math.cos(a)], vv, 1]); rows.push([i, [Math.sin(b), -Math.cos(b)], vv, 0]); continue; } } rows.push([i, N[i], vv, 0]); }
  const b = S.count, v3 = new THREE.Vector3(), n3 = new THREE.Vector3(), nm = m ? new THREE.Matrix3().getNormalMatrix(m) : null;
  for (const [i, nn, v] of rows) for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), w = wobble ? 1 + wobble * noise2(c * 1.3 + prof[i][1] * 3, s * 1.3 + 7) : 1; v3.set(prof[i][0] * c * w, prof[i][1], prof[i][0] * s * w); n3.set(nn[0] * c, nn[1], nn[0] * s); if (m) { v3.applyMatrix4(m); n3.applyMatrix3(nm).normalize(); } S.v([v3.x + at[0], v3.y + at[1], v3.z + at[2]], [n3.x, n3.y, n3.z], (k / seg) * Math.PI * 2 * Math.max(0.03, prof[i][0]), v, col ? col[i] : tint, aoFn ? aoFn(prof[i][0], prof[i][1]) : a0); }
  const R = seg + 1; for (let j = 0; j < rows.length - 1; j++) { if (rows[j][3]) continue; for (let k = 0; k < seg; k++) { const o = b + j * R + k; S.quad(o, o + R, o + R + 1, o + 1); } } return S;
}
/** round bar / wire along points with radius r (number or fn(t)) */
export function wire(S, pts, r, { seg = 7, tint = WHITE, a0 = 1, div = null, closed = false, caps = true } = {}) {
  const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), closed); const n = div || Math.max(2, (pts.length - 1) * 4), fr = c.computeFrenetFrames(n, closed), b = S.count, L = c.getLength(); const R = typeof r === 'function' ? r : () => r;
  for (let i = 0; i <= n; i++) { const t = i / n, p = c.getPointAt(t), A = fr.normals[i], B = fr.binormals[i], rr = R(t); for (let k = 0; k <= seg; k++) { const a = (k / seg) * Math.PI * 2, x = -Math.cos(a), y = Math.sin(a); const nn = [A.x * x + B.x * y, A.y * x + B.y * y, A.z * x + B.z * y]; S.v([p.x + nn[0] * rr, p.y + nn[1] * rr, p.z + nn[2] * rr], nn, t * L, (k / seg) * rr * 6.283, tint, a0); } }
  for (let i = 0; i < n; i++) for (let k = 0; k < seg; k++) { const o = b + i * (seg + 1) + k; S.quad(o, o + seg + 1, o + seg + 2, o + 1); }
  if (caps && !closed) for (const e of [0, n]) { const p = c.getPointAt(e / n), T = fr.tangents[e], s = e ? 1 : -1; const m = S.v([p.x, p.y, p.z], [T.x * s, T.y * s, T.z * s], 0, 0, tint, a0); const ring = []; for (let k = 0; k < seg; k++) { const o = b + e * (seg + 1) + k; ring.push(S.v([S.p[o * 3], S.p[o * 3 + 1], S.p[o * 3 + 2]], [T.x * s, T.y * s, T.z * s], 0, 0, tint, a0)); } for (let k = 0; k < seg; k++) { const p1 = ring[k], p2 = ring[(k + 1) % seg]; if (e) S.tri(m, p2, p1); else S.tri(m, p1, p2); } }
  return S;
}
/** box with rounded edges and plain metre uvs for painted things */
export function brick(S, c, w, h, d, { bevel = 0.006, tint = WHITE, a0 = 1, rot = 0, m = null } = {}) {
  const b = Math.min(bevel, w * 0.45, h * 0.45, d * 0.45), H = [w / 2, h / 2, d / 2], co = Math.cos(rot), si = Math.sin(rot), v3 = new THREE.Vector3(), nm = m ? new THREE.Matrix3().getNormalMatrix(m) : null; const put = (p, n) => { let q = [c[0] + p[0] * co + p[2] * si, c[1] + p[1], c[2] - p[0] * si + p[2] * co], k = [n[0] * co + n[2] * si, n[1], -n[0] * si + n[2] * co]; if (m) { v3.set(...q).applyMatrix4(m); q = [v3.x, v3.y, v3.z]; v3.set(...k).applyMatrix3(nm).normalize(); k = [v3.x, v3.y, v3.z]; } return S.v(q, k, p[0] + p[2] * 0.7, p[1] + p[2] * 0.3, tint, a0); };
  // 24 vertices with face normals; the chamfers join them, so normals roll smoothly over every edge
  const id = {}; for (let a = 0; a < 3; a++) for (const s of [-1, 1]) for (const i of [-1, 1]) for (const j of [-1, 1]) { const u = (a + 1) % 3, v = (a + 2) % 3, p = [0, 0, 0], n = [0, 0, 0]; p[a] = s * H[a]; p[u] = i * (H[u] - b); p[v] = j * (H[v] - b); n[a] = s; const sg = [0, 0, 0]; sg[a] = s; sg[u] = i; sg[v] = j; id[a + ':' + sg.join()] = put(p, n); }
  const g = (a, x, y, z) => id[a + ':' + [x, y, z].join()]; const Q = (p, q, r, s, n) => { const V = k => [S.p[k * 3], S.p[k * 3 + 1], S.p[k * 3 + 2]]; const e = cross(sub(V(q), V(p)), sub(V(r), V(p))); const nn = [S.n[p * 3] + S.n[q * 3] + S.n[r * 3] + S.n[s * 3], S.n[p * 3 + 1] + S.n[q * 3 + 1] + S.n[r * 3 + 1] + S.n[s * 3 + 1], S.n[p * 3 + 2] + S.n[q * 3 + 2] + S.n[r * 3 + 2] + S.n[s * 3 + 2]]; if (dot(e, nn) > 0) S.quad(p, q, r, s); else S.quad(p, s, r, q); };
  for (const s of [-1, 1]) { Q(g(0, s, -1, -1), g(0, s, 1, -1), g(0, s, 1, 1), g(0, s, -1, 1)); Q(g(1, -1, s, -1), g(1, 1, s, -1), g(1, 1, s, 1), g(1, -1, s, 1)); Q(g(2, -1, -1, s), g(2, 1, -1, s), g(2, 1, 1, s), g(2, -1, 1, s)); }
  for (const s of [-1, 1]) for (const t of [-1, 1]) { Q(g(0, s, t, -1), g(0, s, t, 1), g(1, s, t, 1), g(1, s, t, -1)); Q(g(1, -1, s, t), g(1, 1, s, t), g(2, 1, s, t), g(2, -1, s, t)); Q(g(0, s, -1, t), g(0, s, 1, t), g(2, s, 1, t), g(2, s, -1, t)); }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { const A = g(0, x, y, z), B = g(1, x, y, z), C = g(2, x, y, z); if (x * y * z > 0) S.tri(A, B, C); else S.tri(A, C, B); }
  return S;
}
/** turn triangles that disagree with their vertex normals */
export function fixWinding(S) { const { p, n, i } = S; for (let t = 0; t < i.length; t += 3) { const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3; const e = cross([p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]]); if (e[0] * (n[a] + n[b] + n[c]) + e[1] * (n[a + 1] + n[b + 1] + n[c + 1]) + e[2] * (n[a + 2] + n[b + 2] + n[c + 2]) < 0) { const q = i[t + 1]; i[t + 1] = i[t + 2]; i[t + 2] = q; } } return S; }
export const M4 = (pos = [0, 0, 0], rot = [0, 0, 0], scl = 1) => new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot, 'YXZ')), Array.isArray(scl) ? new THREE.Vector3(...scl) : new THREE.Vector3(scl, scl, scl));
/** shelf packer for the light map atlas */
export function pack(sheets, W) { const L = sheets.map(s => ({ s, w: Math.max(4, Math.ceil(s.W / s.res)) + 2, h: Math.max(4, Math.ceil(s.H / s.res)) + 2 })).sort((a, b) => b.h - a.h || b.w - a.w || (a.s.id < b.s.id ? -1 : 1)); let x = 0, y = 0, row = 0; for (const e of L) { if (x + e.w > W) { x = 0; y += row; row = 0; } e.s.rect = [x + 1, y + 1, e.w - 2, e.h - 2]; x += e.w; row = Math.max(row, e.h); } return Math.ceil((y + row) / 4) * 4; }
