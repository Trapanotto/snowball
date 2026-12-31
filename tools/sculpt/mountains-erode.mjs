// Landscape evolution for the backdrop: implicit stream-power incision (Braun & Willett 2013) plus hillslope creep.
// Works on a regular grid of metres; gives branching gullies, spurs and rounded shoulders that no noise function has.
const DXI = [1, -1, 0, 0, 1, -1, 1, -1], DYI = [0, 0, 1, -1, 1, 1, -1, -1], SQ = Math.SQRT1_2;
let _buf = null; // work arrays are reused between steps
/** steepest-descent receivers, upstream order and drainage area. wrapX joins the left and right edge, scale[row] = metric factor (log-polar grids are conformal) */
export function flow(h, W, H, dx, fixed, wrapX = false, scale = null) {
  const N = W * H; if (!_buf || _buf.N !== N) _buf = { N, rcv: new Int32Array(N), len: new Float32Array(N), cnt: new Int32Array(N + 1), at: new Int32Array(N + 1), don: new Int32Array(N), order: new Int32Array(N), stack: new Int32Array(N), area: new Float64Array(N) };
  const { rcv, len, cnt, at, don, order, stack, area } = _buf; cnt.fill(0); if (scale) for (let j = 0; j < H; j++) area.fill((dx * scale[j]) ** 2, j * W, j * W + W); else area.fill(dx * dx); const O = DXI.map((a, k) => a + DYI[k] * W);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const n = j * W + i, z = h[n]; let best = 0, r = n, l = 1; if (!fixed[n]) { const inner = i > 0 && i < W - 1 && j > 0 && j < H - 1;
      for (let k = 0; k < 8; k++) { let m = n + O[k]; if (!inner) { let x = i + DXI[k]; const y = j + DYI[k]; if (y < 0 || y >= H) continue; if (x < 0 || x >= W) { if (!wrapX) continue; x = (x + W) % W; } m = y * W + x; } const s = k < 4 ? z - h[m] : (z - h[m]) * SQ; if (s > best) { best = s; r = m; l = k < 4 ? 1 : Math.SQRT2; } } }
    rcv[n] = r; len[n] = l * dx * (scale ? scale[j] : 1); if (r !== n) cnt[r + 1]++;
  }
  for (let n = 0; n < N; n++) cnt[n + 1] += cnt[n]; at.set(cnt); for (let n = 0; n < N; n++) if (rcv[n] !== n) don[at[rcv[n]]++] = n;
  let c = 0; for (let n = 0; n < N; n++) if (rcv[n] === n) { let sp = 0; stack[sp++] = n; while (sp) { const q = stack[--sp]; order[c++] = q; for (let k = cnt[q], e = cnt[q + 1]; k < e; k++) stack[sp++] = don[k]; } }
  for (let k = c - 1; k >= 0; k--) { const n = order[k]; if (rcv[n] !== n) area[rcv[n]] += area[n]; }
  return { rcv, len, order, area, count: c };
}
/** K: erodibility field or number, m: area exponent, D: creep in m2 per step */
export function erode(h, W, H, dx, { steps = 60, K = 0.02, m = 0.45, D = 0, uplift = null, fixed, wrapX = false, scale = null }) {
  const N = W * H, q = new Float32Array(N), kc = typeof K === 'number' ? K : 0, dc = typeof D === 'number' ? D : 0, half = m === 0.5;
  for (let s = 0; s < steps; s++) {
    if (uplift) for (let n = 0; n < N; n++) if (!fixed[n]) h[n] += uplift[n];
    const f = flow(h, W, H, dx, fixed, wrapX, scale);
    for (let i = 0; i < f.count; i++) { const n = f.order[i], r = f.rcv[n]; if (r === n) continue; const F = ((kc || K[n]) * (half ? Math.sqrt(f.area[n]) : Math.pow(f.area[n], m))) / f.len[n]; if (h[n] > h[r]) h[n] = (h[n] + F * h[r]) / (1 + F); }
    if (D) { q.set(h); for (let j = 1; j < H - 1; j++) { const z = 1 / (dx * (scale ? scale[j] : 1)) ** 2; for (let i = 0; i < W; i++) { const n = j * W + i; if (fixed[n]) continue; const a = i ? n - 1 : wrapX ? n + W - 1 : n, b = i < W - 1 ? n + 1 : wrapX ? n - W + 1 : n; h[n] = q[n] + Math.min(0.24, (dc || D[n]) * z) * (q[a] + q[b] + q[n - W] + q[n + W] - 4 * q[n]); } } }
  }
  return h;
}
/** natural cubic-ish interpolation through [x, y] pairs (monotone friendly) */
export function curve(pts) {
  const n = pts.length, d = [], t = []; for (let i = 0; i < n - 1; i++) d[i] = (pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]); t[0] = d[0]; t[n - 1] = d[n - 2]; for (let i = 1; i < n - 1; i++) t[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  return x => { if (x <= pts[0][0]) return pts[0][1]; if (x >= pts[n - 1][0]) return pts[n - 1][1]; let i = 0; while (x > pts[i + 1][0]) i++; const h = pts[i + 1][0] - pts[i][0], u = (x - pts[i][0]) / h, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * pts[i][1] + (u3 - 2 * u2 + u) * h * t[i] + (3 * u2 - 2 * u3) * pts[i + 1][1] + (u3 - u2) * h * t[i + 1]; };
}
export function blur(a, W, H, r, wrapX = false) { const t = new Float32Array(a.length), o = new Float32Array(a.length); for (let p = 0; p < 2; p++) { const src = p ? o : a; for (let j = 0; j < H; j++) { let sum = 0; const ix = i => (wrapX ? (i + W * 4) % W : Math.max(0, Math.min(W - 1, i))); for (let i = -r; i <= r; i++) sum += src[j * W + ix(i)]; for (let i = 0; i < W; i++) { t[j * W + i] = sum / (2 * r + 1); sum += src[j * W + ix(i + r + 1)] - src[j * W + ix(i - r)]; } } for (let i = 0; i < W; i++) { let sum = 0; const iy = j => Math.max(0, Math.min(H - 1, j)); for (let j = -r; j <= r; j++) sum += t[iy(j) * W + i]; for (let j = 0; j < H; j++) { o[j * W + i] = sum / (2 * r + 1); sum += t[iy(j + r + 1) * W + i] - t[iy(j - r) * W + i]; } } } return o; }
