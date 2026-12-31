// Fast helpers for the bear sculpt: bounded primitives (skipped when they cannot matter), a mesher with extra resolution on the head, mesh diffusion.
import * as THREE from 'three';
import { mesh, smin, clamp, lerp } from './sdf.mjs';
const S = Math.sqrt;
export const rotM = e => { const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(e[0], e[1], e[2], 'YXZ')).elements; return [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]; }; // columns = axes
/** ellipsoid; rot = euler or column-major 3x3 basis. k = blend radius, op: 1 add, -1 carve */
export const E = (c, r, k = 0.05, rot = null, op = 1) => {
  const m = rot ? (rot.length === 9 ? rot : rotM(rot)) : null; const [cx, cy, cz] = c, ix = 1 / r[0], iy = 1 / r[1], iz = 1 / r[2];
  const f = m ? (x, y, z) => { x -= cx; y -= cy; z -= cz; const a = (m[0] * x + m[1] * y + m[2] * z) * ix, b = (m[3] * x + m[4] * y + m[5] * z) * iy, d = (m[6] * x + m[7] * y + m[8] * z) * iz; const k0 = S(a * a + b * b + d * d); if (k0 < 1e-5) return -Math.min(...r); const k1 = S(a * a * ix * ix + b * b * iy * iy + d * d * iz * iz); return (k0 * (k0 - 1)) / k1; }
    : (x, y, z) => { const a = (x - cx) * ix, b = (y - cy) * iy, d = (z - cz) * iz; const k0 = S(a * a + b * b + d * d); if (k0 < 1e-5) return -Math.min(...r); const k1 = S(a * a * ix * ix + b * b * iy * iy + d * d * iz * iz); return (k0 * (k0 - 1)) / k1; };
  return { f, c, R: Math.max(...r), k, op };
};
/** round cone a (ra) -> b (rb); `flat` = [axis, ratio] squashes the section along an axis */
export const L = (a, b, ra, rb = ra, k = 0.05, op = 1) => {
  const [ax, ay, az] = a, bx = b[0] - ax, by = b[1] - ay, bz = b[2] - az, l2 = bx * bx + by * by + bz * bz || 1e-9;
  const f = (x, y, z) => { x -= ax; y -= ay; z -= az; let t = (x * bx + y * by + z * bz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t; const s = t * t * (3 - 2 * t) * 0.35 + t * 0.65; const p = x - bx * t, q = y - by * t, r = z - bz * t; return S(p * p + q * q + r * r) - ra - (rb - ra) * s; };
  return { f, c: [ax + bx / 2, ay + by / 2, az + bz / 2], R: S(l2) / 2 + Math.max(ra, rb), k, op };
};
/** blend a list of primitives, in order */
export const field = list => { const n = list.length, F = list.map(p => p.f), CX = Float64Array.from(list, p => p.c[0]), CY = Float64Array.from(list, p => p.c[1]), CZ = Float64Array.from(list, p => p.c[2]), RR = Float64Array.from(list, p => p.R), K = Float64Array.from(list, p => p.k), OP = list.map(p => p.op);
  return (x, y, z) => { let d = 1e3; for (let i = 0; i < n; i++) { const a = x - CX[i], b = y - CY[i], c = z - CZ[i]; const lb = S(a * a + b * b + c * c) - RR[i]; if (OP[i] > 0) { if (lb > d + K[i]) continue; const v = F[i](x, y, z); d = d > 900 ? v : smin(d, v, K[i]); } else { if (lb > K[i] - d) continue; d = -smin(-d, F[i](x, y, z), K[i]); } } return d; }; };
/** surface nets in a stretched space: cells are s(z) times finer where scale(z) > 1 */
export function meshWarped(f, min, max, cell, scale, y0 = 0.85) {
  const N = 2048, zs = new Float64Array(N + 1), Z = new Float64Array(N + 1); const dz = (max[2] - min[2]) / N; let acc = 0, sm = 1; for (let i = 0; i <= N; i++) { zs[i] = min[2] + i * dz; Z[i] = acc; const s = scale(zs[i]); sm = Math.max(sm, s); acc += s * dz; }
  const inv = q => { if (q <= 0) return min[2] + q / scale(min[2]); if (q >= acc) return max[2] + (q - acc) / scale(max[2]); let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (Z[m] <= q) lo = m; else hi = m; } return lerp(zs[lo], zs[hi], (q - Z[lo]) / (Z[hi] - Z[lo])); };
  let lastQ = NaN, lz = 0, ls = 1; const g = (x, y, q) => { if (q !== lastQ) { lastQ = q; lz = inv(q); ls = scale(lz); } return f(x / ls, y0 + y / ls, lz) * ls; };
  const m = mesh(g, [min[0] * sm, (min[1] - y0) * sm, 0], [max[0] * sm, (max[1] - y0) * sm, acc], cell); const p = m.positions; for (let i = 0; i < p.length; i += 3) { const z = inv(p[i + 2]), s = scale(z); p[i] /= s; p[i + 1] = y0 + p[i + 1] / s; p[i + 2] = z; } return m;
}
export function neighbours(m) { const n = m.positions.length / 3, ix = m.index, cnt = new Uint32Array(n + 1); for (let i = 0; i < ix.length; i++) cnt[ix[i] + 1] += 2; for (let i = 0; i < n; i++) cnt[i + 1] += cnt[i]; const at = cnt.slice(), nb = new Uint32Array(ix.length * 2); for (let i = 0; i < ix.length; i += 3) for (let j = 0; j < 3; j++) { const a = ix[i + j]; nb[at[a]++] = ix[i + (j + 1) % 3]; nb[at[a]++] = ix[i + (j + 2) % 3]; } return { cnt, nb }; }
/** laplacian smoothing of any per-vertex attribute (weights, groom, colour) */
export function diffuse(m, a, size, iterations, { lambda = 0.6, mask = null, adj = neighbours(m) } = {}) { const n = m.positions.length / 3; let src = a, dst = new Float32Array(a.length); for (let it = 0; it < iterations; it++) { for (let v = 0; v < n; v++) { const s = adj.cnt[v], e = adj.cnt[v + 1]; const l = mask ? lambda * mask[v] : lambda; for (let j = 0; j < size; j++) { let t = 0; for (let q = s; q < e; q++) t += src[adj.nb[q] * size + j]; const c = src[v * size + j]; dst[v * size + j] = e > s ? c + (t / (e - s) - c) * l : c; } } [src, dst] = [dst, src]; } if (src !== a) a.set(src); return a; }
export { clamp, lerp, smin };
