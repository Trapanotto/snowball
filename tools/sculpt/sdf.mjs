// Sculpting toolkit: model with signed distance functions in Node, polygonise with surface nets, simplify, bake AO, write a compact .bin the game loads.
// Units are metres. Y up. Everything here runs offline (bake time), nothing of it ships.
import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer';
import * as THREE from 'three'; import { MeshBVH } from 'three-mesh-bvh';
import { noise2, fbm2, clamp, lerp, smooth, rng } from '../../src/core/math.js';
export { noise2, fbm2, clamp, lerp, smooth, rng };

// ---- vector helpers -------------------------------------------------------------------------------------------------
export const V = (x = 0, y = 0, z = 0) => [x, y, z];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]), norm = a => mul(a, 1 / (len(a) || 1)), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** 3D noise built from 2D slices, ~[-1,1] */
export const noise3 = (x, y, z) => (noise2(x + z * 0.71, y - z * 0.53) + noise2(y + x * 0.37 + 19.7, z - x * 0.61) + noise2(z + y * 0.43 - 7.1, x - y * 0.29 + 3.3)) / 2.05;
export const fbm3 = (x, y, z, o = 4, g = 0.5) => { let s = 0, a = 1, n = 0; for (let i = 0; i < o; i++) { s += a * noise3(x, y, z); n += a; a *= g; x = x * 2.03 + 7.7; y = y * 2.03 - 3.1; z = z * 2.03 + 1.9; } return s / n; };

// ---- primitives: every SDF is a plain function (x,y,z) => distance ------------------------------------------------------
export const sphere = (c, r) => (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r;
export const ellipsoid = (c, r) => (x, y, z) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2]; const k0 = Math.hypot(a, b, d); if (k0 < 1e-6) return -Math.min(...r); const k1 = Math.hypot(a / r[0], b / r[1], d / r[2]); return (k0 * (k0 - 1)) / k1; };
/** round cone from a (radius ra) to b (radius rb): the workhorse for limbs, fingers, branches */
export const limb = (a, b, ra, rb = ra) => { const ba = sub(b, a), l2 = dot(ba, ba) || 1e-9; return (x, y, z) => { const px = x - a[0], py = y - a[1], pz = z - a[2]; const t = clamp((px * ba[0] + py * ba[1] + pz * ba[2]) / l2); const s = t * t * (3 - 2 * t) * 0.35 + t * 0.65; return Math.hypot(px - ba[0] * t, py - ba[1] * t, pz - ba[2] * t) - lerp(ra, rb, s); }; };
/** limb with elliptical section: `side` is the wide axis, `k` = thickness ratio along the other axis */
export const flatLimb = (a, b, ra, rb, side, k = 0.6) => { const ba = sub(b, a), l2 = dot(ba, ba) || 1e-9, d = norm(ba); const s0 = norm(sub(side, mul(d, dot(side, d)))), t0 = cross(d, s0); return (x, y, z) => { const p = [x - a[0], y - a[1], z - a[2]]; const t = clamp(dot(p, ba) / l2); const q = sub(p, mul(ba, t)); const u = dot(q, s0), v = dot(q, t0) / k, w = dot(q, d); const r = lerp(ra, rb, t); return (Math.hypot(u, v, w) - r) * Math.min(1, k * 1.15); }; };
export const box = (c, h, r = 0) => (x, y, z) => { const a = Math.abs(x - c[0]) - h[0] + r, b = Math.abs(y - c[1]) - h[1] + r, d = Math.abs(z - c[2]) - h[2] + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - r; };
export const cylinder = (c, h, r, e = 0.01, axis = 1) => (x, y, z) => { const p = [x - c[0], y - c[1], z - c[2]]; const u = p[axis]; const q = Math.hypot(p[(axis + 1) % 3], p[(axis + 2) % 3]) - r + e, v = Math.abs(u) - h + e; return Math.min(Math.max(q, v), 0) + Math.hypot(Math.max(q, 0), Math.max(v, 0)) - e; };
export const torus = (c, R, r, axis = 1) => (x, y, z) => { const p = [x - c[0], y - c[1], z - c[2]]; const u = p[axis]; return Math.hypot(Math.hypot(p[(axis + 1) % 3], p[(axis + 2) % 3]) - R, u) - r; };
export const plane = (n, d) => (x, y, z) => x * n[0] + y * n[1] + z * n[2] - d;
/** tube along a polyline with per-point radii */
export const tube = (pts, radii) => { const segs = pts.slice(1).map((p, i) => limb(pts[i], p, radii[i] ?? radii, radii[i + 1] ?? radii)); return (x, y, z) => { let d = 1e9; for (const s of segs) d = Math.min(d, s(x, y, z)); return d; }; };
// ---- operators --------------------------------------------------------------------------------------------------------
export const smin = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const union = (...f) => (x, y, z) => { let d = 1e9; for (const g of f) d = Math.min(d, g(x, y, z)); return d; };
export const blend = (k, ...f) => (x, y, z) => { let d = f[0](x, y, z); for (let i = 1; i < f.length; i++) d = smin(d, f[i](x, y, z), k); return d; };
export const cut = (a, b, k = 0) => (x, y, z) => -smin(-a(x, y, z), b(x, y, z), k);
export const inter = (a, b, k = 0) => (x, y, z) => -smin(-a(x, y, z), -b(x, y, z), k);
export const shell = (f, t) => (x, y, z) => Math.abs(f(x, y, z)) - t;
export const inflate = (f, r) => (x, y, z) => f(x, y, z) - r;
/** displace by g(x,y,z) metres (positive = outwards); keep |g| well below the local feature size */
export const displace = (f, g) => (x, y, z) => { const d = f(x, y, z); return Math.abs(d) > 0.12 ? d : d - g(x, y, z); };
export const translate = (f, t) => (x, y, z) => f(x - t[0], y - t[1], z - t[2]);
export const rotate = (f, e, c = [0, 0, 0]) => { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(e[0], e[1], e[2])).invert().elements; return (x, y, z) => { x -= c[0]; y -= c[1]; z -= c[2]; return f(m[0] * x + m[4] * y + m[8] * z + c[0], m[1] * x + m[5] * y + m[9] * z + c[1], m[2] * x + m[6] * y + m[10] * z + c[2]); }; };
export const mirrorX = f => (x, y, z) => f(Math.abs(x), y, z);
export const scale = (f, s) => (x, y, z) => f(x / s, y / s, z / s) * s;

// ---- polygoniser: naive surface nets on a sparse block grid ----------------------------------------------------------------
/** @returns {positions:Float32Array, index:Uint32Array} smooth quads split into triangles */
export function mesh(f, min, max, cell) {
  const n = [0, 1, 2].map(i => Math.ceil((max[i] - min[i]) / cell) + 2), B = 8; const sx = n[0], sy = n[1], sz = n[2]; const val = new Float32Array(sx * sy * sz).fill(1e3); const id = (i, j, k) => i + sx * (j + sy * k);
  const P = (i, a) => min[a] + (i - 0.5) * cell; const half = B * cell * 0.5 * Math.sqrt(3) * 1.25; let evals = 0;
  for (let k = 0; k < sz; k += B) for (let j = 0; j < sy; j += B) for (let i = 0; i < sx; i += B) { const d = f(P(i + B / 2 - 0.5, 0), P(j + B / 2 - 0.5, 1), P(k + B / 2 - 0.5, 2)); evals++; const full = Math.abs(d) < half + cell * 2; for (let c = k; c < Math.min(sz, k + B); c++) for (let b = j; b < Math.min(sy, j + B); b++) for (let a = i; a < Math.min(sx, i + B); a++) { val[id(a, b, c)] = full ? (evals++, f(P(a, 0), P(b, 1), P(c, 2))) : d; } }
  const vid = new Int32Array(sx * sy * sz).fill(-1), pos = [], idx = []; const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]]; const v = new Float32Array(8);
  for (let k = 0; k < sz - 1; k++) for (let j = 0; j < sy - 1; j++) for (let i = 0; i < sx - 1; i++) { let m = 0; for (let c = 0; c < 8; c++) { v[c] = val[id(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))]; if (v[c] < 0) m |= 1 << c; } if (m === 0 || m === 255) continue; let x = 0, y = 0, z = 0, q = 0; for (const [a, b] of E) if (((m >> a) & 1) !== ((m >> b) & 1)) { const t = v[a] / (v[a] - v[b]); x += lerp(a & 1, b & 1, t); y += lerp((a >> 1) & 1, (b >> 1) & 1, t); z += lerp(a >> 2, b >> 2, t); q++; } vid[id(i, j, k)] = pos.length / 3; pos.push(P(i + x / q, 0), P(j + y / q, 1), P(k + z / q, 2)); }
  for (let k = 1; k < sz - 1; k++) for (let j = 1; j < sy - 1; j++) for (let i = 1; i < sx - 1; i++) { const a = val[id(i, j, k)] < 0; for (const [d, u, w] of [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]]]) { const b = val[id(i + d[0], j + d[1], k + d[2])] < 0; if (a === b) continue; const q = [vid[id(i, j, k)], vid[id(i - u[0], j - u[1], k - u[2])], vid[id(i - u[0] - w[0], j - u[1] - w[1], k - u[2] - w[2])], vid[id(i - w[0], j - w[1], k - w[2])]]; if (q.some(t => t < 0)) continue; if (a) idx.push(q[0], q[1], q[2], q[0], q[2], q[3]); else idx.push(q[0], q[2], q[1], q[0], q[3], q[2]); } }
  return { positions: new Float32Array(pos), index: new Uint32Array(idx), evals };
}
/** snap vertices onto the true surface (keeps crisp detail) and take exact normals from the field gradient */
export function refine(m, f, { iterations = 2, eps = 0.0015 } = {}) {
  const p = m.positions, n = (m.normals = new Float32Array(p.length)); const g = (x, y, z) => [f(x + eps, y, z) - f(x - eps, y, z), f(x, y + eps, z) - f(x, y - eps, z), f(x, y, z + eps) - f(x, y, z - eps)];
  for (let i = 0; i < p.length; i += 3) { for (let k = 0; k < iterations; k++) { const d = f(p[i], p[i + 1], p[i + 2]); const q = g(p[i], p[i + 1], p[i + 2]), l = Math.hypot(...q) / (2 * eps); if (l < 0.2) break; const s = clamp(d / l, -0.02, 0.02) / (l * 2 * eps); p[i] -= q[0] * s; p[i + 1] -= q[1] * s; p[i + 2] -= q[2] * s; } const q = norm(g(p[i], p[i + 1], p[i + 2])); n[i] = q[0]; n[i + 1] = q[1]; n[i + 2] = q[2]; } return m;
}
/** reduce to a triangle budget while preserving normals; attributes listed in `keep` (Float32Array per vertex) are carried over */
export async function simplify(m, targetTris, { error = 0.02, lockBorder = false } = {}) {
  await MeshoptSimplifier.ready; if (m.index.length / 3 <= targetTris) return m; const nw = new Float32Array(m.normals);
  const [ix] = MeshoptSimplifier.simplifyWithAttributes(m.index, m.positions, 3, nw, 3, [0.35, 0.35, 0.35], null, targetTris * 3, error, lockBorder ? ['LockBorder'] : []); return compact({ ...m, index: ix });
}
export function compact(m) { const n = m.positions.length / 3, map = new Int32Array(n).fill(-1); let c = 0; const ix = new Uint32Array(m.index.length); for (let i = 0; i < ix.length; i++) { const v = m.index[i]; if (map[v] < 0) map[v] = c++; ix[i] = map[v]; } const out = { ...m, index: ix }; for (const k of Object.keys(m)) { const a = m[k]; if (!ArrayBuffer.isView(a) || k === 'index') continue; const s = a.length / n; const b = new a.constructor(c * s); for (let v = 0; v < n; v++) if (map[v] >= 0) for (let j = 0; j < s; j++) b[map[v] * s + j] = a[v * s + j]; out[k] = b; } return out; }
/** join several meshes (same attribute set) */
export function join(...ms) { const out = {}; let v = 0, t = 0; for (const m of ms) { v += m.positions.length / 3; t += m.index.length; } out.index = new Uint32Array(t); for (const k of Object.keys(ms[0])) { const a = ms[0][k]; if (!ArrayBuffer.isView(a) || k === 'index') continue; const s = a.length / (ms[0].positions.length / 3); const b = new a.constructor(v * s); let o = 0; for (const m of ms) { b.set(m[k], o); o += m[k].length; } out[k] = b; } let vo = 0, io = 0; for (const m of ms) { for (let i = 0; i < m.index.length; i++) out.index[io++] = m.index[i] + vo; vo += m.positions.length / 3; } return out; }
/** ray traced ambient occlusion per vertex (0..1), cosine weighted. `extra`: other meshes that also occlude */
export function bakeAO(m, { rays = 48, dist = 0.5, bias = 0.003, extra = [], ground = null } = {}) {
  const all = extra.length ? join(strip(m), ...extra.map(strip)) : m; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(all.positions), 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(all.index), 1)); const bvh = new MeshBVH(g); const n = m.positions.length / 3, ao = (m.ao = new Float32Array(n)); const ray = new THREE.Ray(), r = rng(5); const dirs = Array.from({ length: rays }, (_, i) => { const u = (i + 0.5) / rays, a = i * 2.39996; const s = Math.sqrt(u); return [Math.cos(a) * s, Math.sin(a) * s, Math.sqrt(1 - u)]; });
  for (let i = 0; i < n; i++) { const N = [m.normals[i * 3], m.normals[i * 3 + 1], m.normals[i * 3 + 2]], T = norm(Math.abs(N[1]) < 0.9 ? cross(N, [0, 1, 0]) : cross(N, [1, 0, 0])), Bt = cross(N, T); const rot = r() * 6.283, cr = Math.cos(rot), sr = Math.sin(rot); let open = 0; ray.origin.set(m.positions[i * 3] + N[0] * bias, m.positions[i * 3 + 1] + N[1] * bias, m.positions[i * 3 + 2] + N[2] * bias); for (const d of dirs) { const dx = d[0] * cr - d[1] * sr, dy = d[0] * sr + d[1] * cr; ray.direction.set(T[0] * dx + Bt[0] * dy + N[0] * d[2], T[1] * dx + Bt[1] * dy + N[1] * d[2], T[2] * dx + Bt[2] * dy + N[2] * d[2]); const h = bvh.raycastFirst(ray, THREE.DoubleSide, 0, dist); let o = h ? smooth(0, 1, h.distance / dist) : 1; if (ground !== null && ray.direction.y < 0) { const t = (ground - ray.origin.y) / ray.direction.y; if (t < dist) o = Math.min(o, smooth(0, 1, Math.max(0, t) / dist)); } open += o; } ao[i] = open / rays; } return m;
}
const strip = m => ({ positions: m.positions, index: m.index });
/** per-vertex colour etc.: fn(x,y,z,nx,ny,nz,i) -> array of `size` numbers in 0..1, stored under `key` */
export function paint(m, key, size, fn) { const n = m.positions.length / 3, a = (m[key] = new Float32Array(n * size)); for (let i = 0; i < n; i++) { const p = m.positions, q = m.normals; const v = fn(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], q[i * 3], q[i * 3 + 1], q[i * 3 + 2], i); for (let j = 0; j < size; j++) a[i * size + j] = v[j]; } return m; }
/** smooth skin weights: bones = [{name, a:[x,y,z], b:[x,y,z], r?}]; 4 influences, falloff `soft` metres. mask(boneIndex,x,y,z)->multiplier */
export function skin(m, bones, { soft = 0.05, mask = null } = {}) { const n = m.positions.length / 3; const si = (m.skinIndex = new Uint8Array(n * 4)), sw = (m.skinWeight = new Float32Array(n * 4)); const seg = bones.map(b => limb(b.a, b.b, b.r ?? 0, b.r2 ?? b.r ?? 0)); for (let i = 0; i < n; i++) { const x = m.positions[i * 3], y = m.positions[i * 3 + 1], z = m.positions[i * 3 + 2]; const d = seg.map((s, k) => [Math.max(s(x, y, z), 0.0005), k]); const lo = Math.min(...d.map(q => q[0])); const w = d.map(([q, k]) => [Math.exp(-((q - lo) / soft) * 2.2) * (mask ? mask(k, x, y, z) : 1), k]).sort((a, b) => b[0] - a[0]).slice(0, 4); const t = w.reduce((a, q) => a + q[0], 0) || 1; w.forEach(([q, k], j) => { si[i * 4 + j] = k; sw[i * 4 + j] = q / t; }); } return m; }

// ---- writer: attributes are quantised, meshopt encoded, then deflated ----------------------------------------------------------
/** parts: { name: mesh }, meta: any JSON. Files land in public/mesh/<file>.bin ; load with src/core/meshio.js */
export async function save(file, parts, meta = {}) {
  await MeshoptEncoder.ready; const head = { meta, parts: {} }, bufs = []; let off = 0; const put = b => { const o = off; bufs.push(b); off += b.length; const pad = (4 - (off & 3)) & 3; if (pad) { bufs.push(Buffer.alloc(pad)); off += pad; } return [o, b.length]; };
  for (const [name, src] of Object.entries(parts)) {
    let m = src; const order = new Uint32Array(m.index); const [remap, unique] = MeshoptEncoder.reorderMesh(order, true, true); const n0 = m.positions.length / 3; const re = (a, s) => { const b = new a.constructor(unique * s); for (let v = 0; v < n0; v++) if (remap[v] !== 0xffffffff) for (let j = 0; j < s; j++) b[remap[v] * s + j] = a[v * s + j]; return b; }; const ix = new Uint32Array(m.index.length); ix.set(order);
    const p = re(m.positions, 3); const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i++) { const a = i % 3; lo[a] = Math.min(lo[a], p[i]); hi[a] = Math.max(hi[a], p[i]); } const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
    const n = unique; const P = new Uint16Array(n * 4); for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) P[i * 4 + a] = Math.round(((p[i * 3 + a] - lo[a]) / ext) * 65535);
    const e = { verts: n, tris: ix.length / 3, lo, ext, attr: {} }; const enc = (arr, stride) => put(Buffer.from(MeshoptEncoder.encodeVertexBuffer(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), n, stride)));
    e.attr.position = { t: 'u16', s: 4, b: enc(P, 8) }; const N = re(m.normals, 3), Q = new Int8Array(n * 4); for (let i = 0; i < n; i++) for (let a = 0; a < 3; a++) Q[i * 4 + a] = Math.round(clamp(N[i * 3 + a], -1, 1) * 127); e.attr.normal = { t: 'i8', s: 4, b: enc(Q, 4) };
    for (const k of Object.keys(m)) { if (['positions', 'normals', 'index', 'skinIndex', 'skinWeight', 'evals'].includes(k) || !ArrayBuffer.isView(m[k])) continue; const s = m[k].length / n0, a = re(m[k], s); if (/^(uv|f_)/.test(k)) { let l0 = 1e9, h0 = -1e9; for (const v of a) { l0 = Math.min(l0, v); h0 = Math.max(h0, v); } const ex = h0 - l0 || 1, ss = Math.ceil(s / 2) * 2, F = new Uint16Array(n * ss); for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) F[i * ss + j] = Math.round(((a[i * s + j] - l0) / ex) * 65535); e.attr[k] = { t: 'f16', s: ss * 2, n: s, lo: l0, ext: ex, b: enc(F, ss * 2) }; continue; } const st = Math.ceil(s / 4) * 4, C = new Uint8Array(n * st); for (let i = 0; i < n; i++) for (let j = 0; j < s; j++) C[i * st + j] = Math.round(clamp(a[i * s + j]) * 255); e.attr[k] = { t: 'u8', s: st, n: s, b: enc(C, st) }; }
    if (m.skinIndex) { e.attr.skinIndex = { t: 'u8i', s: 4, b: enc(re(m.skinIndex, 4), 4) }; const w = re(m.skinWeight, 4), W = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { let t = 0; for (let j = 0; j < 4; j++) t += W[i * 4 + j] = Math.round(w[i * 4 + j] * 255); W[i * 4] += 255 - t; } e.attr.skinWeight = { t: 'u8', s: 4, n: 4, b: enc(W, 4) }; }
    e.index = put(Buffer.from(MeshoptEncoder.encodeIndexBuffer(new Uint8Array(ix.buffer), ix.length, 4))); head.parts[name] = e;
  }
  const h = Buffer.from(JSON.stringify(head)); const hl = Buffer.alloc(4); hl.writeUInt32LE(h.length); const pad = Buffer.alloc((4 - (h.length & 3)) & 3, 32); hl.writeUInt32LE(h.length + pad.length); const raw = Buffer.concat([hl, h, pad, ...bufs]); const z = zlib.deflateRawSync(raw, { level: 9 }); const out = path.resolve(import.meta.dirname, '../../public/mesh', file + '.bin'); fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, z);
  console.log('saved', path.relative(process.cwd(), out), (z.length / 1024).toFixed(0) + ' KB', Object.entries(head.parts).map(([k, p]) => `${k}: ${p.verts} v ${p.tris} t`).join(' | ')); return z.length;
}
/** THREE.BufferGeometry (e.g. built with src/core/geo.js) -> toolkit mesh, keeps uv and color */
export function fromGeometry(g) { const n = g.attributes.position.count; const m = { positions: new Float32Array(g.attributes.position.array), normals: new Float32Array(g.attributes.normal.array), index: new Uint32Array(g.index ? g.index.array : [...Array(n).keys()]) }; if (g.attributes.uv) m.uv = new Float32Array(g.attributes.uv.array); if (g.attributes.color) m.color = new Float32Array(g.attributes.color.array); return m; }
/** convenience: sdf -> finished mesh. budget = triangles */
export async function sculpt(f, min, max, cell, budget, { refineSteps = 2, error = 0.02 } = {}) { let m = mesh(f, min, max, cell); refine(m, f, { iterations: refineSteps, eps: cell * 0.3 }); const t0 = m.index.length / 3; m = await simplify(m, budget, { error }); console.log(`  sculpt ${t0} -> ${m.index.length / 3} tris`); return m; }
