// Hard-surface modelling kit for machines and piste furniture (bake time only).
// Everything is a Raw mesh (positions, normals, index). Edges are single-segment bevels whose vertices keep the normals of the neighbouring faces,
// so they shade like a real rounded fold at a fraction of the triangles.
import * as THREE from 'three';
import * as S from './sdf.mjs';
import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto';
export * from './sdf.mjs';
const { add, sub, mul, dot, cross, norm, len } = S; const smax = (a, b, k) => -S.smin(-a, -b, k);

// ---- mesh container ---------------------------------------------------------------------------------------------------
export class Raw {
  constructor() { this.p = []; this.n = []; this.i = []; }
  get count() { return this.p.length / 3; }
  v(p, n) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); return this.p.length / 3 - 1; }
  /** winding follows the vertex normals, so no builder has to care about orientation */
  t(a, b, c) {
    if (a === b || b === c || a === c) return; const { p, n } = this; const A = a * 3, B = b * 3, C = c * 3;
    const ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2], vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; if (x * x + y * y + z * z < 1e-20) return;
    const d = x * (n[A] + n[B] + n[C]) + y * (n[A + 1] + n[B + 1] + n[C + 1]) + z * (n[A + 2] + n[B + 2] + n[C + 2]); if (d < 0) this.i.push(a, c, b); else this.i.push(a, b, c);
  }
  q(a, b, c, d) { this.t(a, b, c); this.t(a, c, d); }
  add(o) { const k = this.count; for (const x of o.p) this.p.push(x); for (const x of o.n) this.n.push(x); for (const x of o.i) this.i.push(x + k); return this; }
}
export const all = (...l) => { const r = new Raw(); for (const o of l.flat()) if (o) r.add(o); return r; };
const _e = new THREE.Euler(), _q = new THREE.Quaternion();
export const M = (pos = [0, 0, 0], rot = [0, 0, 0], scl = 1) => new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(_e.set(...rot)), Array.isArray(scl) ? new THREE.Vector3(...scl) : new THREE.Vector3(scl, scl, scl));
/** basis: z axis along dir, y close to up */
export const aim = (pos, dir, up = [0, 1, 0]) => { const z = norm(dir); let u = up; if (Math.abs(dot(u, z)) > 0.98) u = Math.abs(z[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1]; const x = norm(cross(u, z)), y = cross(z, x); return new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z)).setPosition(...pos); };
export function xf(r, m, rot, scl) {
  const T = m.isMatrix4 ? m : M(m, rot, scl); const N = new THREE.Matrix3().getNormalMatrix(T), v = new THREE.Vector3(), o = new Raw(); const flip = T.determinant() < 0;
  for (let i = 0; i < r.p.length; i += 3) { v.set(r.p[i], r.p[i + 1], r.p[i + 2]).applyMatrix4(T); o.p.push(v.x, v.y, v.z); v.set(r.n[i], r.n[i + 1], r.n[i + 2]).applyMatrix3(N).normalize(); o.n.push(v.x, v.y, v.z); }
  for (let i = 0; i < r.i.length; i += 3) if (flip) o.i.push(r.i[i], r.i[i + 2], r.i[i + 1]); else o.i.push(r.i[i], r.i[i + 1], r.i[i + 2]); return o;
}
export const mirror = r => xf(r, new THREE.Matrix4().makeScale(-1, 1, 1));
export const both = r => all(r, mirror(r));
/** bend / dent a finished mesh: f(p) -> p, normals are rebuilt from the bent tangent frame */
export function warp(r, f, e = 0.004) { const o = new Raw(); o.i = r.i.slice(); for (let i = 0; i < r.p.length; i += 3) { const p = [r.p[i], r.p[i + 1], r.p[i + 2]], n = [r.n[i], r.n[i + 1], r.n[i + 2]]; const t = norm(Math.abs(n[1]) < 0.9 ? cross(n, [0, 1, 0]) : cross(n, [1, 0, 0])), b = cross(n, t); const q = f(p), qt = sub(f(add(p, mul(t, e))), q), qb = sub(f(add(p, mul(b, e))), q); const m = norm(cross(qt, qb)); const s = dot(m, sub(f(add(p, mul(n, e))), q)) < 0 ? -1 : 1; o.p.push(...q); o.n.push(...mul(m, s)); } return o; }

// ---- boxes -------------------------------------------------------------------------------------------------------------
/** box with soft edges: 24 vertices, 44 triangles */
export function rbox(w, h, d, b = 0.01) {
  const H = [w / 2, h / 2, d / 2]; b = Math.min(b, H[0] * 0.9, H[1] * 0.9, H[2] * 0.9); const r = new Raw(), id = {};
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) for (const i of [-1, 1]) for (const j of [-1, 1]) { const u = (a + 1) % 3, v = (a + 2) % 3, p = [0, 0, 0], n = [0, 0, 0]; p[a] = s * H[a]; p[u] = i * (H[u] - b); p[v] = j * (H[v] - b); n[a] = s; const g = [0, 0, 0]; g[a] = s; g[u] = i; g[v] = j; id[a + ':' + g] = r.v(p, n); }
  const I = (a, g) => id[a + ':' + g];
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const u = (a + 1) % 3, v = (a + 2) % 3; const g = (i, j) => { const o = [0, 0, 0]; o[a] = s; o[u] = i; o[v] = j; return I(a, o); }; r.q(g(-1, -1), g(1, -1), g(1, 1), g(-1, 1)); }
  for (let a = 0; a < 3; a++) { const u = (a + 1) % 3, v = (a + 2) % 3; for (const i of [-1, 1]) for (const j of [-1, 1]) { const g = e => { const o = [0, 0, 0]; o[a] = e; o[u] = i; o[v] = j; return o; }; r.q(I(u, g(-1)), I(u, g(1)), I(v, g(1)), I(v, g(-1))); } }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { const g = [x, y, z]; r.t(I(0, g), I(1, g), I(2, g)); }
  return r;
}
/** bar from a to b, section w (sideways) x h (up) */
export function bar(a, b, w, h, bev = 0.008, up = [0, 1, 0]) { const L = len(sub(b, a)); return xf(rbox(w, h, L, bev), aim(mul(add(a, b), 0.5), sub(b, a), up)); }

// ---- 2D outlines ---------------------------------------------------------------------------------------------------------
export const area2 = P => { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
export const ccw = P => (area2(P) < 0 ? [...P].reverse() : P);
/** round the corners of a closed polygon. r: radius or one per corner */
export function fillet(P, r = 0.05, seg = 4) {
  const o = [], n = P.length; for (let i = 0; i < n; i++) { const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n]; const R = Array.isArray(r) ? r[i] ?? 0 : r; const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]]; const lu = Math.hypot(...u), lv = Math.hypot(...v); if (R <= 0 || lu < 1e-6 || lv < 1e-6) { o.push(b); continue; } u[0] /= lu; u[1] /= lu; v[0] /= lv; v[1] /= lv; const cs = u[0] * v[0] + u[1] * v[1]; if (cs < -0.9995) { o.push(b); continue; } const half = Math.acos(S.clamp(cs, -1, 1)) / 2; let d = R / Math.tan(half); d = Math.min(d, lu * 0.49, lv * 0.49); const rr = d * Math.tan(half); const bis = [u[0] + v[0], u[1] + v[1]], bl = Math.hypot(...bis); const cx = b[0] + (bis[0] / bl) * (rr / Math.sin(half)), cy = b[1] + (bis[1] / bl) * (rr / Math.sin(half)); const p0 = [b[0] + u[0] * d, b[1] + u[1] * d], p1 = [b[0] + v[0] * d, b[1] + v[1] * d]; let a0 = Math.atan2(p0[1] - cy, p0[0] - cx), a1 = Math.atan2(p1[1] - cy, p1[0] - cx); let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI; for (let k = 0; k <= seg; k++) { const t = a0 + (da * k) / seg; o.push([cx + Math.cos(t) * rr, cy + Math.sin(t) * rr]); } } return o;
}
export const rect2 = (x0, y0, x1, y1, r = 0, seg = 4) => fillet([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], r, seg);
export const circle2 = (cx, cy, r, n = 20, a0 = 0) => Array.from({ length: n }, (_, i) => { const a = a0 + (i / n) * Math.PI * 2; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });
/** smooth curve through points (2D or 3D) */
export function curve(P, n = 24, closed = false, tension = 0.5) { const c = new THREE.CatmullRomCurve3(P.map(p => new THREE.Vector3(p[0], p[1], p[2] ?? 0)), closed, 'catmullrom', tension); const L = c.getSpacedPoints(n); if (closed) L.pop(); return L.map(v => (P[0].length === 3 ? [v.x, v.y, v.z] : [v.x, v.y])); }
const densify = (P, L) => { const o = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / L - 1e-6)); for (let k = 0; k < n; k++) o.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); } return o; };
const clean = P => P.filter((p, i) => { const q = P[(i + 1) % P.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-5; });
/** left normals (into the material for ccw outlines and cw holes): averaged and per edge */
const rimNormals = P => { const n = P.length, E = P.map((a, i) => { const b = P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; }); const A = P.map((_, i) => { const a = E[(i + n - 1) % n], b = E[i]; let x = a[0] + b[0], y = a[1] + b[1]; const l = Math.hypot(x, y) || 1; x /= l; y /= l; const c = Math.max(0.45, x * b[0] + y * b[1]); return { m: [x / c, y / c], n: [x, y], sharp: a[0] * b[0] + a[1] * b[1] < 0.8 }; }); return { E, A }; };
/** offset a closed ccw polygon inwards by d */
export const inset2 = (P, d) => { const { A } = rimNormals(P); return P.map((p, i) => [p[0] + A[i].m[0] * d, p[1] + A[i].m[1] * d]); };

// ---- curved sheet metal ----------------------------------------------------------------------------------------------------
/** Panel cut from a curved surface. out/holes: outlines in (u,v) metres, map(u,v) -> [x,y,z] outer surface. th = thickness, b = edge radius,
 *  cell = largest edge length, back = also build the inner face, flip = outward side is the other one. depth(u,v) optional inward offset */
export function sheet({ out, holes = [], map, th = 0.02, b = 0.005, cell = 0.16, back = false, flip = false, rim = true }) {
  const loops = [ccw(clean(out)), ...holes.map(h => [...ccw(clean(h))].reverse())].map(l => densify(l, cell)); const e = 1e-3; const r = new Raw();
  const frame = (u, v) => { const a = map(u + e, v), c = map(u - e, v), d = map(u, v + e), f = map(u, v - e); const Pu = mul(sub(a, c), 0.5 / e), Pv = mul(sub(d, f), 0.5 / e); let N = norm(cross(Pu, Pv)); if (flip) N = mul(N, -1); return { Pu, Pv, N }; };
  const P2 = [], ins = [], fr = []; const at = (u, v, d, F) => { const p = map(u, v); return d ? sub(p, mul(F.N, d)) : p; };
  const R = loops.map(rimNormals); const idx = loops.map((l, k) => l.map((p, i) => { const m = R[k].A[i].m; const q = rim ? [p[0] + m[0] * b, p[1] + m[1] * b] : p; P2.push(q); return P2.length - 1; }));
  // flat triangulation, then split long edges and flip to Delaunay
  const V2 = l => l.map(i => new THREE.Vector2(...P2[i])); let T = THREE.ShapeUtils.triangulateShape(V2(idx[0]), idx.slice(1).map(V2)); const order = idx.flat(); T = T.map(t => t.map(k => order[k])); const boundary = new Set(); const key = (a, c) => (a < c ? a * 1e6 + c : c * 1e6 + a); for (const l of idx) l.forEach((a, i) => boundary.add(key(a, l[(i + 1) % l.length])));
  const P3 = i => { fr[i] ||= map(...P2[i]); return fr[i]; }; const L3 = (a, c) => len(sub(P3(a), P3(c)));
  const delaunay = () => { for (let pass = 0; pass < 8; pass++) { const E = new Map(); T.forEach((t, k) => { for (let i = 0; i < 3; i++) { const q = key(t[i], t[(i + 1) % 3]); (E.get(q) || E.set(q, []).get(q)).push(k); } }); let n = 0; const done = new Set(); for (const [q, f] of E) { if (f.length !== 2 || boundary.has(q) || done.has(f[0]) || done.has(f[1])) continue; const A = T[f[0]], B = T[f[1]]; const s = A.filter(x => B.includes(x)), a = A.find(x => !B.includes(x)), c = B.find(x => !A.includes(x)); if (s.length !== 2) continue; const [x, y] = s; const ang = (p, m, o) => { const u = [P2[m][0] - P2[p][0], P2[m][1] - P2[p][1]], w = [P2[o][0] - P2[p][0], P2[o][1] - P2[p][1]]; return Math.atan2(Math.abs(u[0] * w[1] - u[1] * w[0]), u[0] * w[0] + u[1] * w[1]); }; if (ang(a, x, y) + ang(c, x, y) <= Math.PI + 1e-6) continue; const sgn = (p, m, o) => (P2[m][0] - P2[p][0]) * (P2[o][1] - P2[p][1]) - (P2[m][1] - P2[p][1]) * (P2[o][0] - P2[p][0]); const s1 = sgn(a, x, c), s2 = sgn(a, c, y); if (s1 * s2 <= 1e-12) continue; T[f[0]] = [a, x, c]; T[f[1]] = [a, c, y]; done.add(f[0]); done.add(f[1]); n++; } if (!n) break; } };
  delaunay();
  for (let pass = 0; pass < 9; pass++) { const mid = new Map(); let n = 0; for (const t of T) { let bi = -1, bl = cell * 1.02; for (let i = 0; i < 3; i++) { const q = key(t[i], t[(i + 1) % 3]); if (boundary.has(q)) continue; const l = L3(t[i], t[(i + 1) % 3]); if (l > bl) { bl = l; bi = i; } } if (bi >= 0) { const a = t[bi], c = t[(bi + 1) % 3], q = key(a, c); if (!mid.has(q)) { P2.push([(P2[a][0] + P2[c][0]) / 2, (P2[a][1] + P2[c][1]) / 2]); mid.set(q, P2.length - 1); n++; } } }
    if (!n) break; const T2 = []; for (const t of T) { const m = [0, 1, 2].map(i => mid.get(key(t[i], t[(i + 1) % 3]))); const c = m.filter(x => x !== undefined).length; if (!c) { T2.push(t); continue; } if (c === 3) { T2.push([t[0], m[0], m[2]], [m[0], t[1], m[1]], [m[2], m[1], t[2]], [m[0], m[1], m[2]]); continue; } if (c === 1) { const i = m.findIndex(x => x !== undefined), a = t[i], b1 = t[(i + 1) % 3], d = t[(i + 2) % 3]; T2.push([a, m[i], d], [m[i], b1, d]); continue; } const i = m.findIndex(x => x === undefined), a = t[i], b1 = t[(i + 1) % 3], d = t[(i + 2) % 3], m1 = m[(i + 1) % 3], m2 = m[(i + 2) % 3]; T2.push([d, m2, m1], [a, b1, m1], [a, m1, m2]); } T = T2; delaunay(); }
  const face = (dep, s) => { const ids = P2.map(q => { const F = frame(q[0], q[1]); return r.v(at(q[0], q[1], dep, F), mul(F.N, s)); }); for (const t of T) r.t(ids[t[0]], ids[t[1]], ids[t[2]]); return ids; };
  const top = face(0, 1), bot = back ? face(th, -1) : null; if (!rim) return r;
  loops.forEach((l, k) => { const { E, A } = R[k], n = l.length; const ring = (dep, i, nn) => { const p = l[i], F = frame(p[0], p[1]); const s = norm(add(mul(F.Pu, -nn[0]), mul(F.Pv, -nn[1]))); return r.v(at(p[0], p[1], dep, F), s); }; const c1 = [], c2 = []; const get = (cache, dep, i, e2) => { const sh = A[i].sharp; const key2 = i + (sh ? ':' + e2 : ''); return (cache[key2] ??= ring(dep, i, sh ? E[e2] : A[i].n)); };
    const C1 = {}, C2 = {}; const d1 = Math.min(b, th * 0.5), d2 = Math.max(th - (back ? b : 0), d1);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; const a = idx[k][i], c = idx[k][j]; const a1 = get(C1, d1, i, i), c11 = get(C1, d1, j, i), a2 = get(C2, d2, i, i), c22 = get(C2, d2, j, i); r.q(top[a], top[c], c11, a1); r.q(a1, c11, c22, a2); if (back) r.q(a2, c22, bot[c], bot[a]); } });
  return r;
}

// ---- extrusions, sweeps, lathes ------------------------------------------------------------------------------------------
/** closed polygon in XY extruded along z. sections: z positions (>= 2). smooth: edges below this angle (deg) shade round */
export function prism(P, z0, z1, { b = 0.004, caps = true, smooth = 35, div = 1, sections = null } = {}) {
  P = ccw(clean(P)); const n = P.length, r = new Raw(); const En = P.map((a, i) => { const c = P[(i + 1) % n], l = Math.hypot(c[0] - a[0], c[1] - a[1]); return [(c[1] - a[1]) / l, -(c[0] - a[0]) / l]; }); const cs = Math.cos((smooth * Math.PI) / 180); const vn = (i, e) => { const a = En[(i + n - 1) % n], c = En[i]; if (a[0] * c[0] + a[1] * c[1] < cs) return En[e]; const x = a[0] + c[0], y = a[1] + c[1], l = Math.hypot(x, y); return [x / l, y / l]; };
  if (!caps) b = 0; const zs = sections || Array.from({ length: div + 1 }, (_, i) => z0 + b + ((z1 - z0 - 2 * b) * i) / div); const rings = zs.map(z => P.map((_, e) => { const j = (e + 1) % n; const a = vn(e, e), c = vn(j, e); return [r.v([P[e][0], P[e][1], z], [a[0], a[1], 0]), r.v([P[j][0], P[j][1], z], [c[0], c[1], 0])]; }));
  for (let k = 0; k + 1 < rings.length; k++) for (let e = 0; e < n; e++) r.q(rings[k][e][0], rings[k][e][1], rings[k + 1][e][1], rings[k + 1][e][0]);
  if (caps) { const Q = b > 0 ? inset2(P, b) : P; const T = THREE.ShapeUtils.triangulateShape(Q.map(p => new THREE.Vector2(...p)), []); for (const [z, s, ring] of [[z0, -1, rings[0]], [z1, 1, rings[rings.length - 1]]]) { const ids = Q.map(p => r.v([p[0], p[1], z], [0, 0, s])); for (const t of T) r.t(ids[t[0]], ids[t[1]], ids[t[2]]); if (b > 0) for (let e = 0; e < n; e++) r.q(ids[e], ids[(e + 1) % n], ring[e][1], ring[e][0]); } }
  return r;
}
/** prism along an axis: profile given in the plane (a,b): 'x' -> (z,y), 'y' -> (x,z), 'z' -> (x,y) */
export const extrude = (P, axis, c0, c1, o) => { const r = prism(P, c0, c1, o); if (axis === 'z') return r; const m = new THREE.Matrix4(); if (axis === 'x') m.set(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1); else m.set(1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1); return xf(r, m); };
/** straight segments with bent corners */
export function bend(P, r = 0.06, seg = 4) { if (P.length < 3) return P; const o = [P[0]]; for (let i = 1; i < P.length - 1; i++) { const a = P[i - 1], b = P[i], c = P[i + 1]; const u = sub(a, b), v = sub(c, b), lu = len(u), lv = len(v); const d = Math.min(r, lu * 0.49, lv * 0.49); const p0 = add(b, mul(u, d / lu)), p1 = add(b, mul(v, d / lv)); for (let k = 0; k <= seg; k++) { const t = k / seg; o.push(add(add(mul(p0, (1 - t) * (1 - t)), mul(b, 2 * t * (1 - t))), mul(p1, t * t))); } } o.push(P[P.length - 1]); return o; }
/** round tube along a dense path. radius: number or fn(t 0..1). cap: 'flat' | 'round' | null */
export function tube(P, radius, { seg = 8, cap = 'flat', closed = false } = {}) {
  const n = P.length, r = new Raw(), R = typeof radius === 'function' ? radius : () => radius; const T = P.map((_, i) => norm(sub(P[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], P[closed ? (i + n - 1) % n : Math.max(0, i - 1)]))); let u = norm(Math.abs(T[0][1]) < 0.9 ? cross(T[0], [0, 1, 0]) : cross(T[0], [1, 0, 0])); const rings = [];
  for (let i = 0; i < n; i++) { u = norm(sub(u, mul(T[i], dot(u, T[i])))); const w = cross(T[i], u), rad = R(n > 1 ? i / (n - 1) : 0); const ring = []; for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2, d = add(mul(u, Math.cos(a)), mul(w, Math.sin(a))); ring.push(r.v(add(P[i], mul(d, rad)), d)); } rings.push(ring); }
  const m = closed ? n : n - 1; for (let i = 0; i < m; i++) for (let k = 0; k < seg; k++) r.q(rings[i][k], rings[i][(k + 1) % seg], rings[(i + 1) % n][(k + 1) % seg], rings[(i + 1) % n][k]);
  if (cap && !closed) for (const [i, s] of [[0, -1], [n - 1, 1]]) { const nn = mul(T[i], s), rad = R(i ? 1 : 0), ex = cap === 'round' ? rad * 0.6 : 0; const c = r.v(add(P[i], mul(nn, ex)), nn); const ids = rings[i].map(v => r.v([r.p[v * 3], r.p[v * 3 + 1], r.p[v * 3 + 2]], cap === 'round' ? norm(add([r.n[v * 3], r.n[v * 3 + 1], r.n[v * 3 + 2]], mul(nn, 0.5))) : nn)); for (let k = 0; k < seg; k++) r.t(c, ids[k], ids[(k + 1) % seg]); }
  return r;
}
export const pipe = (P, r, o = {}) => tube(o.spline ? curve(P, o.spline) : bend(P, o.bend ?? 0.08, o.bseg ?? 4), r, o);
/** revolve [[radius, height], ...] around +y. Profile corners sharper than `smooth` degrees are split */
export function lathe(P, seg = 20, { smooth = 38, a0 = 0, arc = Math.PI * 2 } = {}) {
  const r = new Raw(), n = P.length; const E = []; for (let i = 0; i + 1 < n; i++) { const dx = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1], l = Math.hypot(dx, dy) || 1; E.push([dy / l, -dx / l]); } const cs = Math.cos((smooth * Math.PI) / 180); const full = Math.abs(arc - Math.PI * 2) < 1e-6; const vn = (i, e) => { const a = E[i - 1], c = E[i]; if (!a || !c || a[0] * c[0] + a[1] * c[1] < cs) return E[e]; const x = a[0] + c[0], y = a[1] + c[1], l = Math.hypot(x, y); return [x / l, y / l]; };
  const cache = {}; const get = (i, e, k) => { const nn = vn(i, e); const kk = full ? k % seg : k; const id = `${i}:${nn[0].toFixed(3)},${nn[1].toFixed(3)}:${kk}`; if (cache[id] !== undefined) return cache[id]; const a = a0 + (kk / seg) * arc, c = Math.cos(a), s = Math.sin(a); return (cache[id] = r.v([P[i][0] * c, P[i][1], P[i][0] * s], [nn[0] * c, nn[1], nn[0] * s])); };
  for (let e = 0; e + 1 < n; e++) for (let k = 0; k < seg; k++) { const a = get(e, e, k), b = get(e, e, k + 1), c = get(e + 1, e, k + 1), d = get(e + 1, e, k); if (P[e][0] < 1e-6) r.t(a, c, d); else if (P[e + 1][0] < 1e-6) r.t(a, b, d); else r.q(a, b, c, d); }
  return r;
}
/** lathe profile given along an axis from a to b: P = [[radius, distance from a], ...] */
export const turn = (a, b, P, seg = 16, o) => { const d = sub(b, a); return xf(xf(lathe(P, seg, o), new THREE.Matrix4().makeRotationX(Math.PI / 2)), aim(a, d)); };
/** hex bolt with washer; n = outward direction */
export const bolt = (p, n, r = 0.012, h = 0.008) => xf(lathe([[r * 1.5, 0], [r * 1.04, h * 0.3], [r * 0.9, h], [0, h]], 6, { smooth: 20 }), aim(p, n).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)));
/** hydraulic cylinder: barrel at a, polished rod reaching b. returns { body, rod } */
export function ram(a, b, R = 0.05, k = 0.55, seg = 11) { const L = len(sub(b, a)), m = L * k; const body = turn(a, b, [[0, -R * 0.2], [R * 0.86, -R * 0.15], [R, 0.02], [R, m - 0.09], [R * 1.14, m - 0.085], [R * 1.14, m - 0.005], [R * 0.54, m]], seg); const rod = turn(a, b, [[R * 0.54, m - 0.01], [R * 0.54, L]], 8); const eye = (p, up) => xf(lathe([[0, -R * 0.75], [R, -R * 0.75], [R, R * 0.75], [0, R * 0.75]], 10), aim(p, up).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2))); const side = norm(cross(sub(b, a), [0, 1, 0.02])); return { body: all(body, eye(a, side), eye(b, side)), rod }; }
/** pressure hose: sagging curve with crimped steel ends. returns { rubber, metal } */
export function hose(P, r = 0.013, n = 14, seg = 5) { const c = curve(P, n); const e = (p, q) => { const d = norm(sub(q, p)); return tube([sub(p, mul(d, 0.012)), add(p, mul(d, 0.05))], r * 1.45, { seg: 6, cap: null }); }; return { rubber: tube(c, r, { seg, cap: null }), metal: all(e(c[0], c[1]), e(c[n], c[n - 1])) }; }

/** flat bar bent along a path (ribs, straps): section w along `side` x h along the path normal, sharp edges. 8 triangles per segment */
export function strip(P, side, w, h) {
  const r = new Raw(), n = P.length, S0 = norm(side); const F = P.map((p, i) => { const t = norm(sub(P[Math.min(n - 1, i + 1)], P[Math.max(0, i - 1)])); return { p, u: norm(cross(t, S0)) }; }); const ring = (i, a, b, nn) => { const { p, u } = F[i]; return r.v(add(p, add(mul(S0, a * w / 2), mul(u, b * h / 2))), nn(u)); };
  for (const [a0, b0, a1, b1, nn] of [[-1, 1, 1, 1, u => u], [-1, -1, 1, -1, u => mul(u, -1)], [1, -1, 1, 1, () => S0], [-1, -1, -1, 1, () => mul(S0, -1)]]) { let q = null; for (let i = 0; i < n; i++) { const c = [ring(i, a0, b0, nn), ring(i, a1, b1, nn)]; if (q) r.q(q[0], q[1], c[1], c[0]); q = c; } } return r;
}

// ---- belts -------------------------------------------------------------------------------------------------------------
/** closed belt around circles [[z,y,r],...] given in running order (counter-clockwise seen from -x ... order decides). returns evenly spaced samples [z,y,tz,ty] and the length */
export function beltPath(C, N = 256, sag = null) {
  const n = C.length, seg = []; const ang = []; for (let i = 0; i < n; i++) { const a = C[i], b = C[(i + 1) % n]; const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy); const base = Math.atan2(dy, dx), off = Math.acos(S.clamp((a[2] - b[2]) / d, -1, 1)); ang.push(base - off); } // outer tangent, belt on the right of the walking direction
  for (let i = 0; i < n; i++) { const c = C[i], a0 = ang[(i + n - 1) % n]; let a1 = ang[i]; while (a1 < a0 - 1e-9) a1 += Math.PI * 2; while (a1 - a0 > Math.PI * 2 - 1e-6) a1 -= Math.PI * 2; const A = Math.max(1, Math.ceil((a1 - a0) / 0.05)); for (let k = 0; k <= A; k++) { const t = a0 + ((a1 - a0) * k) / A; seg.push([c[0] + Math.cos(t) * c[2], c[1] + Math.sin(t) * c[2]]); } }
  let P = clean(seg); if (sag) { const Q = densify(P, 0.05); P = Q.map(p => { const o = sag(p[0], p[1]); return [p[0], p[1] + o]; }); } const L = [0]; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; L.push(L[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); } const tot = L[P.length]; const out = []; let k = 0; for (let i = 0; i < N; i++) { const s = (i / N) * tot; while (L[k + 1] < s) k++; const a = P[k], b = P[(k + 1) % P.length], t = (s - L[k]) / (L[k + 1] - L[k] || 1); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } const smp = out.map((p, i) => { const a = out[(i + N - 1) % N], b = out[(i + 1) % N], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [p[0], p[1], (b[0] - a[0]) / l, (b[1] - a[1]) / l]; }); return { samples: smp, length: tot };
}

// ---- snow --------------------------------------------------------------------------------------------------------------
/** signed distance to a rounded rectangle in the xz plane */
export const rrect = (cx, cz, hx, hz, r) => (x, z) => { const a = Math.abs(x - cx) - hx + r, b = Math.abs(z - cz) - hz + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - r; };
/** lying snow as a distance field. d2(x,z): footprint (<0 inside), base(x,z): support height, h(x,z): depth, k: roundness of the lip, over: metres it hangs over the edge */
export function snowField({ d2, base, h, k = 0.05, over = 0.015, rough = 0.012, freq = 7, seed = 0, lump = 0.02, lfreq = 2.6, oct = 4 }) {
  return (x, y, z) => { const b = base(x, z), n1 = S.fbm3(x * lfreq + seed, y * lfreq, z * lfreq - seed, 3); const H = h(x, z), d = d2(x, z) - over - n1 * 0.045; const top = y - (b + H * S.smooth(0.02, -0.1 - H * 0.9, d) + n1 * lump * Math.min(1, H * 14)); const s = -S.smin(-top, -d, k); const under = b - 0.02 - y; const v = Math.max(s, under); return Math.abs(v) > 0.1 ? v * 0.8 : (v - S.fbm3(x * freq, y * freq + seed, z * freq, oct, 0.55) * rough) * 0.8; };
}

/** Broken chunks of old snow: boxes cut by random planes, crumbling at the edges. list of { c, h: half size, rot: [x,y,z] }. returns an sdf that only looks at chunks nearby (grid along x and z) */
export function chunks(list, r, { k = 0.012, cell = 0.25, cut = 6, soft = 0.25 } = {}) {
  const G = new Map(), v = new THREE.Vector3(); for (const c of list) { c.q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(c.rot || [0, 0, 0]))).invert(); c.R = Math.hypot(...c.h); c.m = Math.min(...c.h); c.p = Array.from({ length: cut }, () => { const n = norm([r.range(-1, 1), r.range(-0.8, 0.8), r.range(-1, 1)]); return [...n, Math.hypot(n[0] * c.h[0], n[1] * c.h[1], n[2] * c.h[2]) * r.range(0.72, 1.05)]; }); const E = c.R + 0.1; for (let i = Math.floor((c.c[0] - E) / cell); i <= Math.floor((c.c[0] + E) / cell); i++) for (let j = Math.floor((c.c[2] - E) / cell); j <= Math.floor((c.c[2] + E) / cell); j++) { const q = i + ':' + j; (G.get(q) || G.set(q, []).get(q)).push(c); } }
  return (x, y, z, d) => { const L = G.get(Math.floor(x / cell) + ':' + Math.floor(z / cell)); if (!L) return d; const n1 = S.fbm3(x * 9, y * 9, z * 9, 3) * 0.03, n2 = S.fbm3(x * 9 + 7, y * 9, z * 9, 3) * 0.03; for (const c of L) { const w = Math.min(1, c.m / 0.05); v.set(x + n1 * w - c.c[0], y + n2 * w - c.c[1], z - n1 * w - c.c[2]); if (v.length() > c.R + 0.09) continue; v.applyQuaternion(c.q); const e = c.m * soft; let q = smax(smax(Math.abs(v.x) - c.h[0], Math.abs(v.y) - c.h[1], e), Math.abs(v.z) - c.h[2], e); for (const p of c.p) q = smax(q, v.x * p[0] + v.y * p[1] + v.z * p[2] - p[3], e); d = S.smin(d, q, k); } return d; };
}

/** S.sculpt with an optional disk cache (env SCULPT_CACHE=<dir>): the field is fingerprinted by sampling it, so unchanged snow and cloth are not remeshed on every bake */
export async function cachedSculpt(f, min, max, cell, budget, o = {}) {
  const dir = process.env.SCULPT_CACHE; if (!dir) return S.sculpt(f, min, max, cell, budget, o); const h = createHash('sha1'), r = S.rng(3); h.update(JSON.stringify([min, max, cell, budget, o])); const v = new Float32Array(900); for (let i = 0; i < v.length; i++) v[i] = f(S.lerp(min[0], max[0], r()), S.lerp(min[1], max[1], r()), S.lerp(min[2], max[2], r())); h.update(Buffer.from(v.buffer)); const file = path.join(dir, h.digest('hex') + '.json');
  try { const q = JSON.parse(fs.readFileSync(file, 'utf8')); return { positions: new Float32Array(q.p), normals: new Float32Array(q.n), index: new Uint32Array(q.i) }; } catch { /* not cached yet */ }
  const m = await S.sculpt(f, min, max, cell, budget, o); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify({ p: Array.from(m.positions), n: Array.from(m.normals), i: Array.from(m.index) })); return m;
}

// ---- parts with paint --------------------------------------------------------------------------------------------------
/** Vertex channels understood by the machine material:
 *  c4 = sqrt(linear rgb), roughness | m4 = ao, snow, grime, wear | k4 = metalness, glow, channel/16, decal/aux */
export class Part {
  constructor(name) { this.name = name; this.r = new Raw(); this.c4 = []; this.m4 = []; this.k4 = []; }
  /** mat: { c:[r,g,b] linear or fn(p,n), r, m, s, g, w, e, ch, d } ; s, g, e, w may be fn(p,n) */
  put(raw, mat, m, rot, scl) { const o = m ? xf(raw, m, rot, scl) : raw; for (const v of o.p) if (!Number.isFinite(v)) throw new Error('NaN vertex in part ' + this.name); for (const v of o.n) if (!Number.isFinite(v)) throw new Error('NaN normal in part ' + this.name); const f = (v, p, n, d = 0) => (typeof v === 'function' ? v(p, n) : v ?? d); for (let i = 0; i < o.p.length; i += 3) { const p = [o.p[i], o.p[i + 1], o.p[i + 2]], n = [o.n[i], o.n[i + 1], o.n[i + 2]]; const c = f(mat.c, p, n); this.c4.push(Math.sqrt(c[0]), Math.sqrt(c[1]), Math.sqrt(c[2]), f(mat.r, p, n, 0.6)); this.m4.push(1, f(mat.s, p, n), f(mat.g, p, n), f(mat.w, p, n)); this.k4.push(f(mat.m, p, n), f(mat.e, p, n), (mat.ch || 0) / 16, f(mat.d, p, n)); } this.r.add(o); return this; }
  both(raw, mat, m, rot, scl) { const o = m ? xf(raw, m, rot, scl) : raw; this.put(o, mat); return this.put(mirror(o), mat); }
  mesh() { const F = a => new Float32Array(a); return { positions: F(this.r.p), normals: F(this.r.n), index: new Uint32Array(this.r.i), c4: F(this.c4), m4: F(this.m4), k4: F(this.k4) }; }
  get tris() { return this.r.i.length / 3; }
}
/** toolkit mesh (sdf) -> Raw */
export const fromMesh = m => { const r = new Raw(); r.p = Array.from(m.positions); r.n = Array.from(m.normals); r.i = Array.from(m.index); return r; };
/** write baked ao (float per vertex) into the paint channel. floor keeps crevices from going pitch black */
export const applyAO = (m, floor = 0.03, gamma = 1) => { for (let i = 0; i < m.ao.length; i++) m.m4[i * 4] = floor + (1 - floor) * Math.pow(m.ao[i], gamma); delete m.ao; return m; };
/** weld-free LOD that keeps paint: borders between materials survive because colours are part of the error metric */
export async function lod(m, tris, error = 0.03, { wc = 0.6, wn = 0.25, flags = ['Permissive', 'Prune'] } = {}) {
  const { MeshoptSimplifier } = await import('meshoptimizer'); await MeshoptSimplifier.ready; const n = m.positions.length / 3; const at = new Float32Array(n * 8); for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) { at[i * 8 + j] = m.normals[i * 3 + j]; at[i * 8 + 3 + j] = m.c4[i * 4 + j]; } at[i * 8 + 6] = m.m4[i * 4 + 1]; at[i * 8 + 7] = m.m4[i * 4]; }
  const [ix, err] = MeshoptSimplifier.simplifyWithAttributes(m.index, m.positions, 3, at, 8, [wn, wn, wn, wc, wc, wc, 0.3, 0.2], null, tris * 3, error, flags); const o = S.compact({ ...m, index: ix }); console.log(`  lod ${m.index.length / 3} -> ${ix.length / 3} tris (err ${err.toFixed(4)})`); return o;
}
