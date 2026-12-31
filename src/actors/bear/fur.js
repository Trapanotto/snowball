// Fur, CPU side: grows ~165 000 tapered locks of hair from the maps baked into the skin mesh (nothing of it is downloaded).
// A lock is one 48 byte record in the rest pose. The GPU side (hair.js) skins, culls and draws them as opaque ribbons, so the tile GPU shades every pixel once.
import { rng, smooth, lerp, clamp } from '../../core/math.js';

const hash = (x, y, z, k) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683) + Math.imul(k, 982451653)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
/** nearest jittered grid point: hair leans together towards it. o = [dx,dy,dz (to the centre), distance, h0, h1, h2]. Eight cells are enough, the rare miss is hidden by the randomness of fur */
function clump(x, y, z, c, k, o) {
  const gx = Math.floor(x / c - 0.5), gy = Math.floor(y / c - 0.5), gz = Math.floor(z / c - 0.5); let best = 1e9, bx = 0, by = 0, bz = 0;
  for (let i = 0; i < 8; i++) { const X = gx + (i & 1), Y = gy + ((i >> 1) & 1), Z = gz + (i >> 2); const px = (X + 0.12 + 0.76 * hash(X, Y, Z, k)) * c - x, py = (Y + 0.12 + 0.76 * hash(X, Y, Z, k + 1)) * c - y, pz = (Z + 0.12 + 0.76 * hash(X, Y, Z, k + 2)) * c - z; const d = px * px + py * py + pz * pz; if (d < best) { best = d; o[0] = px; o[1] = py; o[2] = pz; bx = X; by = Y; bz = Z; } }
  o[3] = Math.sqrt(best); o[4] = hash(bx, by, bz, k + 3); o[5] = hash(bx, by, bz, k + 4); o[6] = hash(bx, by, bz, k + 5); return o;
}
const noise = (x, y, z, k) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = t => t * t * (3 - 2 * t), u = f(x - X), v = f(y - Y), w = f(z - Z); const h = (i, j, l) => hash(X + i, Y + j, Z + l, k); return lerp(lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v), lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v), w) * 2 - 1; };

/** width of a lock (m) by hair length: a few hairs on the face, a finger-thin wisp in the mane; on the nearly black legs nobody sees the difference */
const widthOf = (l, lum) => lerp(1.4, 1, smooth(0.008, 0.040, lum)) * (l < 0.012 ? lerp(0.0014, 0.0023, smooth(0.004, 0.012, l)) : l < 0.03 ? lerp(0.0023, 0.0040, smooth(0.012, 0.030, l)) : lerp(0.0040, 0.0066, smooth(0.030, 0.078, l)));
/** level of detail: every lock knows the footprint (metres) from which on it is no longer needed, on a log scale of 8 bits. The arrays are sorted by it */
export const STEPS = 20, levelOf = q => clamp(Math.round((Math.log2(q) + 10) * STEPS), 0, 255); const THIN = 1.47; // twice as wide locks: a third as many
/** classes of ribbons: spike (3 vertices), blade (5), lock with split ends (11) */
export const SPIKE = 0, BLADE = 1, LOCK = 2;

/** skin: geometry with groom / fur / tone maps, lmax: metres of the longest hair, cover: how many layers of hair lie on the skin, pause(): awaited every few milliseconds so loading never blocks a frame */
export async function growFur(skin, { lmax, cover = 2.4, seed = 1, pause = null } = {}) {
  const A = skin.attributes, ix = skin.index.array, P = A.position.array, N = A.normal.array, G = A.groom.array, F = A.fur.array, T = A.tone.array, SI = A.skinIndex.array, SW = A.skinWeight.array, nt = ix.length / 3, R = rng(seed * 77 + 5); const lin = v => (v / 255) ** 2, lumOf = a => 0.21 * lin(T[a * 4]) + 0.72 * lin(T[a * 4 + 1]) + 0.07 * lin(T[a * 4 + 2]); const L0 = v => { const q = F[v * 4] / 255; return q * q * lmax; };
  // --- how many locks each triangle gets: short hair and paws get by with fewer
  const cum = new Float64Array(nt + 1);
  for (let t = 0; t < nt; t++) {
    const a = ix[t * 3], b = ix[t * 3 + 1], c = ix[t * 3 + 2]; const ax = P[b * 3] - P[a * 3], ay = P[b * 3 + 1] - P[a * 3 + 1], az = P[b * 3 + 2] - P[a * 3 + 2], bx = P[c * 3] - P[a * 3], by = P[c * 3 + 1] - P[a * 3 + 1], bz = P[c * 3 + 2] - P[a * 3 + 2]; const area = Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) / 2;
    const l = (L0(a) + L0(b) + L0(c)) / 3, ny = (N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1]) / 3; if (l < 0.002) { cum[t + 1] = cum[t]; continue; }
    const layers = cover * lerp(0.80, 1, smooth(0.008, 0.045, l)) * lerp(0.75, 1, smooth(0.05, 0.2, P[a * 3 + 1])); cum[t + 1] = cum[t] + (area * layers) / (widthOf(l, lumOf(a)) * l * (l < 0.0175 ? 0.5 : 0.64));
  }
  const n = Math.floor(cum[nt]), step = cum[nt] / n; let stride = Math.floor(n * 0.61803) | 1; const gcd = (a, b) => (b ? gcd(b, a % b) : a); while (gcd(stride, n) !== 1) stride += 2; // visiting order: any prefix covers the whole body evenly
  const tri = new Uint32Array(n); { let t = 0; for (let k = 0; k < n; k++) { const s = (k + R() * 0.999) * step; while (cum[t + 1] < s && t < nt - 1) t++; tri[k] = t; } }
  const place = new Float32Array(n * 4), shape = new Uint32Array(n * 4), look = new Uint32Array(n * 4); const sn = v => Math.round(clamp(v, -1, 1) * 127) & 255, un = v => Math.round(clamp(v) * 255); const cA = new Float64Array(7), cB = new Float64Array(7), WI = new Int32Array(12), WW = new Float64Array(12), mi = [0, 0, 0, 0], mw = [0, 0, 0, 0]; const count = [0, 0, 0], level = new Uint8Array(n); let clock = performance.now();
  for (let s = 0; s < n; s++) {
    if (pause && (s & 511) === 0 && performance.now() - clock > 3) { await pause(); clock = performance.now(); }
    const t = tri[(s * stride) % n], a = ix[t * 3], b = ix[t * 3 + 1], c = ix[t * 3 + 2]; let u = R(), w = R(); if (u + w > 1) { u = 1 - u; w = 1 - w; } const e = 1 - u - w; const m3 = (X, k) => X[a * 3 + k] * e + X[b * 3 + k] * u + X[c * 3 + k] * w, m4 = (X, k) => X[a * 4 + k] * e + X[b * 4 + k] * u + X[c * 4 + k] * w;
    const px = m3(P, 0), py = m3(P, 1), pz = m3(P, 2); let nx = m3(N, 0), ny = m3(N, 1), nz = m3(N, 2), l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; let gx = m4(G, 0) / 127.5 - 1, gy = m4(G, 1) / 127.5 - 1, gz = m4(G, 2) / 127.5 - 1; const lift = m4(G, 3) / 255; { const d = gx * nx + gy * ny + gz * nz; gx -= nx * d; gy -= ny * d; gz -= nz * d; l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l; }
    const f0 = m4(F, 0) / 255, len0 = f0 * f0 * lmax, long = smooth(0.012, 0.055, len0), shag = smooth(0.050, 0.082, len0), loose = lerp(0.55, 1, shag); // flanks and rump are sleek, mane and belly shaggy
    clump(px, py, pz, len0 > 0.032 ? 0.042 : 0.019, 11, cA); clump(px + 3.1, py, pz, 0.0125, 47, cB);
    // direction: groom, waves a hand wide, then every clump and every wisp turned a little
    const wave = noise(px * 6.5, py * 6.5, pz * 6.5, 91) * 0.34 * long, yaw = wave + (cA[4] - 0.5) * lerp(0.22, 0.46, long) * loose + (cB[4] - 0.5) * 0.26 * loose + (R() - 0.5) * lerp(0.26, 0.15, long), cy = Math.cos(yaw), sy = Math.sin(yaw); const bx = ny * gz - nz * gy, by = nz * gx - nx * gz, bz = nx * gy - ny * gx; const dx = gx * cy + bx * sy, dy = gy * cy + by * sy, dz = gz * cy + bz * sy;
    const stray = R() < 0.03 ? 1 : 0, al = clamp((0.10 + lift * 0.60) * lerp(0.80, 1, shag) + (cA[5] - 0.5) * 0.20 * long * loose + (R() - 0.5) * lerp(0.20, 0.13, long) + stray * 0.14, 0.05, 1.35), be = al * lerp(0.5, 0.2, long) - R() * 0.08; const L = len0 * (1 + 0.32 * (cA[6] - 0.44) * loose) * (0.66 + 0.48 * R()) * (1 + stray * 0.30), w0 = widthOf(len0, lumOf(a)), wd = w0 * (0.55 + 0.80 * R() * R() + 0.15 * R()) * (stray ? 0.30 : 1);
    // sideways pull towards the middle of its clump
    const pull = (o, k) => { const d = o[0] * nx + o[1] * ny + o[2] * nz; o[0] = (o[0] - nx * d) * k; o[1] = (o[1] - ny * d) * k; o[2] = (o[2] - nz * d) * k; }; const rA = clamp(cA[3] / lerp(0.012, 0.026, long)); pull(cA, lerp(0.35, 0.72, long) * loose); pull(cB, lerp(0.45, 0.60, long) * lerp(0.75, 1, shag)); let kx = cA[0] * 0.8 + cB[0] * 0.4, ky = cA[1] * 0.8 + cB[1] * 0.4, kz = cA[2] * 0.8 + cB[2] * 0.4; const mx = Math.hypot(kx, ky, kz); if (mx > L * 0.5) { const q = (L * 0.5) / mx; kx *= q; ky *= q; kz *= q; }
    const bright = 0.5 + (cA[4] - 0.5) * 0.26 * loose + (cB[5] - 0.5) * 0.20 * loose + (R() - 0.5) * lerp(0.24, 0.13, long) + noise(px * 16, py * 16, pz * 16, 17) * 0.10, ao = m4(F, 1) / 255 * (1 - 0.26 * rA * rA * long * loose); // between the clumps one looks deeper into the coat
    let m = 0; for (let j = 0; j < 3; j++) { const vv = j ? (j === 1 ? b : c) : a, k = j ? (j === 1 ? u : w) : e; for (let i = 0; i < 4; i++) { const o = SW[vv * 4 + i] * k; if (o <= 0.4) continue; const id = SI[vv * 4 + i]; let f = 0; while (f < m && WI[f] !== id) f++; if (f === m) { WI[m] = id; WW[m++] = 0; } WW[f] += o; } }
    let sum = 0; for (let i = 0; i < 4; i++) { let bk = -1; for (let f = 0; f < m; f++) if (WW[f] > 0 && (bk < 0 || WW[f] > WW[bk])) bk = f; mi[i] = mw[i] = 0; if (bk < 0) continue; mi[i] = WI[bk]; mw[i] = WW[bk]; sum += WW[bk]; WW[bk] = 0; } let r = 255; for (let i = 3; i > 0; i--) { mw[i] = Math.round((mw[i] / sum) * 255); r -= mw[i]; } mw[0] = r;
    const kind = len0 < 0.0175 ? SPIKE : len0 < 0.030 || stray ? BLADE : LOCK; count[kind]++;
    const o = s * 4; place[o] = px; place[o + 1] = py; place[o + 2] = pz; place[o + 3] = L;
    shape[o] = sn(nx) | (sn(ny) << 8) | (sn(nz) << 16) | (sn((R() - 0.5) * 2) << 24); shape[o + 1] = sn(dx) | (sn(dy) << 8) | (sn(dz) << 16) | (un(al / 1.4) << 24); shape[o + 2] = sn(kx / 0.045) | (sn(ky / 0.045) << 8) | (sn(kz / 0.045) << 16) | ((level[s] = levelOf(w0 / ((s + 0.5) / n) ** (1 / THIN))) << 24); shape[o + 3] = un(wd / 0.016) | (un(ao) << 8) | (un(m4(T, 3) / 255) << 16) | (un(long * (1 - 0.7 * m4(F, 3) / 255) * (1 - 0.5 * smooth(0.20, 0.13, m4(T, 0) / 255))) << 24); // head and dark legs are shaded like short hair, or they look speckled (the skin does the same)
    look[o] = Math.round(m4(T, 0)) | (Math.round(m4(T, 1)) << 8) | (Math.round(m4(T, 2)) << 16) | (un(bright) << 24); look[o + 1] = mi[0] | (mi[1] << 8) | (mi[2] << 16) | (mi[3] << 24); look[o + 2] = mw[0] | (mw[1] << 8) | (mw[2] << 16) | (mw[3] << 24); look[o + 3] = un(R()) | (un(cA[4]) << 8) | (un(be / 0.7 * 0.5 + 0.5) << 16) | ((kind | (Math.min(63, Math.round(w0 * 8000)) << 2)) << 24);
  }
  // --- sort: what is needed even far away comes first. from[l] = number of locks of level l and above
  const from = new Uint32Array(257), at = new Uint32Array(256); for (let s = 0; s < n; s++) at[level[s]]++; for (let l = 255; l >= 0; l--) { from[l] = from[l + 1] + at[l]; at[l] = from[l + 1]; }
  const order = new Uint32Array(n); for (let s = 0; s < n; s++) order[at[level[s]]++] = s; const sorted = []; for (const src of [place, shape, look]) { const o = new src.constructor(n * 4); for (let i = 0; i < n; i++) { const s = order[i] * 4, d = i * 4; o[d] = src[s]; o[d + 1] = src[s + 1]; o[d + 2] = src[s + 2]; o[d + 3] = src[s + 3]; } sorted.push(o); if (pause) await pause(); }
  return { n, place: sorted[0], shape: sorted[1], look: sorted[2], count, from };
}
