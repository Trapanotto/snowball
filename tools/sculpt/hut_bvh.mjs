// Flat SAH tree with allocation-free traversal: several times faster than the general purpose library, which matters for millions of light rays.
export class BVH {
  constructor(pos, idx, leaf = 3) {
    const n = idx.length / 3, cen = new Float32Array(n * 3), lo = new Float32Array(n * 3), hi = new Float32Array(n * 3), order = new Uint32Array(n);
    for (let i = 0; i < n; i++) { order[i] = i; for (let k = 0; k < 3; k++) { const a = pos[idx[i * 3] * 3 + k], b = pos[idx[i * 3 + 1] * 3 + k], c = pos[idx[i * 3 + 2] * 3 + k]; const l = Math.min(a, b, c), h = Math.max(a, b, c); lo[i * 3 + k] = l; hi[i * 3 + k] = h; cen[i * 3 + k] = (l + h) / 2; } }
    const box = new Float32Array(n * 12 + 24), kid = new Int32Array(n * 2 + 4); let nodes = 0; const NB = 14; // node: two child boxes and two child links (negative = leaf: ~(first * 8 + count))
    const bounds = (a, b, o) => { o[0] = o[1] = o[2] = 1e9; o[3] = o[4] = o[5] = -1e9; for (let i = a; i < b; i++) { const t = order[i] * 3; for (let k = 0; k < 3; k++) { if (lo[t + k] < o[k]) o[k] = lo[t + k]; if (hi[t + k] > o[3 + k]) o[3 + k] = hi[t + k]; } } return o; };
    const area = o => { const x = o[3] - o[0], y = o[4] - o[1], z = o[5] - o[2]; return x < 0 ? 0 : x * y + y * z + z * x; };
    const split = (a, b) => { // best binned plane
      const c0 = [1e9, 1e9, 1e9], c1 = [-1e9, -1e9, -1e9]; for (let i = a; i < b; i++) { const t = order[i] * 3; for (let k = 0; k < 3; k++) { const v = cen[t + k]; if (v < c0[k]) c0[k] = v; if (v > c1[k]) c1[k] = v; } }
      let best = 1e30, ax = -1, at = 0; for (let k = 0; k < 3; k++) { const w = c1[k] - c0[k]; if (w < 1e-6) continue; const B = Array.from({ length: NB }, () => [1e9, 1e9, 1e9, -1e9, -1e9, -1e9, 0]); for (let i = a; i < b; i++) { const t = order[i] * 3, q = B[Math.min(NB - 1, Math.floor((cen[t + k] - c0[k]) / w * NB))]; for (let j = 0; j < 3; j++) { if (lo[t + j] < q[j]) q[j] = lo[t + j]; if (hi[t + j] > q[3 + j]) q[3 + j] = hi[t + j]; } q[6]++; }
        const R = new Float64Array(NB), acc = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; let cnt = 0; const grow = q => { for (let j = 0; j < 3; j++) { if (q[j] < acc[j]) acc[j] = q[j]; if (q[3 + j] > acc[3 + j]) acc[3 + j] = q[3 + j]; } cnt += q[6]; }; for (let i = NB - 1; i > 0; i--) { grow(B[i]); R[i] = area(acc) * cnt; } acc.splice(0, 6, 1e9, 1e9, 1e9, -1e9, -1e9, -1e9); cnt = 0; for (let i = 0; i < NB - 1; i++) { grow(B[i]); const s = area(acc) * cnt + R[i + 1]; if (cnt && cnt < b - a && s < best) { best = s; ax = k; at = c0[k] + w * (i + 1) / NB; } } }
      if (ax < 0) return (a + b) >> 1; let i = a, j = b - 1; while (i <= j) { if (cen[order[i] * 3 + ax] < at) i++; else { const t = order[i]; order[i] = order[j]; order[j--] = t; } } return i === a || i === b ? (a + b) >> 1 : i; };
    const make = (a, b) => { const me = nodes++; const m = split(a, b); for (const [q, p, r] of [[0, a, m], [1, m, b]]) { box.set(bounds(p, r, []), me * 12 + q * 6); kid[me * 2 + q] = r - p <= leaf ? ~(p * 8 + (r - p)) : make(p, r); } return me; };
    make(0, n); this.box = box.slice(0, nodes * 12); this.kid = kid.slice(0, nodes * 2); this.id = order;
    const T = this.T = new Float32Array(n * 9); for (let i = 0; i < n; i++) { const t = order[i] * 3; for (let k = 0; k < 3; k++) { const v = pos[idx[t] * 3 + k]; T[i * 9 + k] = v; T[i * 9 + 3 + k] = pos[idx[t + 1] * 3 + k] - v; T[i * 9 + 6 + k] = pos[idx[t + 2] * 3 + k] - v; } }
    this.stack = new Int32Array(96); this.dist = new Float64Array(96); this.t = 0; this.u = 0; this.v = 0; this.tri = -1; this.back = false;
  }
  /** first hit within tmax: sets t, u, v, tri (index of the triangle in the source list), back */
  closest(ox, oy, oz, dx, dy, dz, tmax, any = false) {
    const { box, kid, T, stack, dist } = this, ix = 1 / (dx || 1e-12), iy = 1 / (dy || 1e-12), iz = 1 / (dz || 1e-12); let sp = 0, node = 0, best = tmax, hit = -1, hu = 0, hv = 0, bk = false;
    for (;;) {
      const o = node * 12; let a = (box[o] - ox) * ix, b = (box[o + 3] - ox) * ix; let n0 = a < b ? a : b, f0 = a < b ? b : a; a = (box[o + 1] - oy) * iy; b = (box[o + 4] - oy) * iy; if (a > b) { const t = a; a = b; b = t; } if (a > n0) n0 = a; if (b < f0) f0 = b; a = (box[o + 2] - oz) * iz; b = (box[o + 5] - oz) * iz; if (a > b) { const t = a; a = b; b = t; } if (a > n0) n0 = a; if (b < f0) f0 = b;
      a = (box[o + 6] - ox) * ix; b = (box[o + 9] - ox) * ix; let n1 = a < b ? a : b, f1 = a < b ? b : a; a = (box[o + 7] - oy) * iy; b = (box[o + 10] - oy) * iy; if (a > b) { const t = a; a = b; b = t; } if (a > n1) n1 = a; if (b < f1) f1 = b; a = (box[o + 8] - oz) * iz; b = (box[o + 11] - oz) * iz; if (a > b) { const t = a; a = b; b = t; } if (a > n1) n1 = a; if (b < f1) f1 = b;
      let k0 = f0 >= n0 && f0 > 0 && n0 < best ? kid[node * 2] : 0x7fffffff, k1 = f1 >= n1 && f1 > 0 && n1 < best ? kid[node * 2 + 1] : 0x7fffffff; const near1 = n1 < n0; if (near1) { const t = k0; k0 = k1; k1 = t; const q = n0; n0 = n1; n1 = q; }
      let next = -1; for (let s = 0; s < 2; s++) { const k = s ? k1 : k0; if (k === 0x7fffffff) continue; if (k >= 0) { if (next < 0) next = k; else { stack[sp] = k; dist[sp++] = s ? n1 : n0; } continue; }
        const e = ~k; for (let i = e >> 3, l = i + (e & 7); i < l; i++) { const p = i * 9, e1x = T[p + 3], e1y = T[p + 4], e1z = T[p + 5], e2x = T[p + 6], e2y = T[p + 7], e2z = T[p + 8]; const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (det > -1e-12 && det < 1e-12) continue; const inv = 1 / det, tx = ox - T[p], ty = oy - T[p + 1], tz = oz - T[p + 2], u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue; const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue; const t = (e2x * qx + e2y * qy + e2z * qz) * inv; if (t > 1e-5 && t < best) { if (any) return true; best = t; hit = i; hu = u; hv = v; bk = det < 0; } } }
      if (next >= 0) { node = next; continue; } let ok = false; while (sp > 0) { sp--; if (dist[sp] < best) { node = stack[sp]; ok = true; break; } } if (!ok) break;
    }
    if (hit < 0) return false; this.t = best; this.u = hu; this.v = hv; this.tri = this.id[hit]; this.back = bk; return true;
  }
}
