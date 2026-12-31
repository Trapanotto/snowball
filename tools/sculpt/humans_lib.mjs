// Shared bake-time helpers for people: posing the game skeleton in Node, body volumes the clothes rest on, skin weights, and the
// "sculpt in pose, store in rest pose" trick: garments are simulated in the posture they are mostly seen in and then un-skinned.
import { Rig, Pose } from '../../src/actors/rig.js';
import { HUMAN } from '../../src/actors/human/spec.js';
import { clamp, lerp, smooth, norm, sub, add, mul, dot, len, cross } from './sdf.mjs';
export const rig = new Rig(HUMAN), B = rig.index, NB = rig.n;
export const J = Object.fromEntries(HUMAN.bones.map(b => [b.name, b.at]));
export const sgn = s => (s === 'R' ? 1 : -1);

/** fn(P: Pose) sets the posture; returns per bone rotation (3x3, row major) + joint position, half bones resolved */
export function posture(fn = null) {
  const P = new Pose(rig).reset(); fn?.(P); for (const b of HUMAN.bones) if (b.half) { const q = P.q[B[b.half]], h = P.q[B[b.name]]; h.identity().slerp(q, 0.5); } P.fk();
  return P;
}
/** 12 numbers per bone: rest space -> posed space */
export function matrices(P) {
  const M = new Float64Array(NB * 12); for (let i = 0; i < NB; i++) { const q = P.W[i], p = P.P[i], a = rig.at[i]; const { x, y, z, w } = q; const r = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]; for (let k = 0; k < 9; k++) M[i * 12 + k] = r[k]; for (let k = 0; k < 3; k++) M[i * 12 + 9 + k] = [p.x, p.y, p.z][k] - (r[k * 3] * a.x + r[k * 3 + 1] * a.y + r[k * 3 + 2] * a.z); } return M;
}
export const mpoint = (M, b, p) => { const o = b * 12; return [0, 1, 2].map(k => M[o + k * 3] * p[0] + M[o + k * 3 + 1] * p[1] + M[o + k * 3 + 2] * p[2] + M[o + 9 + k]); };
export const mdir = (M, b, p) => { const o = b * 12; return [0, 1, 2].map(k => M[o + k * 3] * p[0] + M[o + k * 3 + 1] * p[1] + M[o + k * 3 + 2] * p[2]); };
/** blended matrix of vertex i */
const blendM = (M, si, sw, i, A) => { A.fill(0); for (let j = 0; j < 4; j++) { const w = sw[i * 4 + j]; if (!w) continue; const o = si[i * 4 + j] * 12; for (let k = 0; k < 12; k++) A[k] += M[o + k] * w; } return A; };
export function lbs(M, si, sw, pos, out = new Float64Array(pos.length)) { const A = new Float64Array(12); for (let i = 0; i < pos.length / 3; i++) { blendM(M, si, sw, i, A); const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]; for (let k = 0; k < 3; k++) out[i * 3 + k] = A[k * 3] * x + A[k * 3 + 1] * y + A[k * 3 + 2] * z + A[9 + k]; } return out; }
/** inverse skinning of positions and normals: afterwards the game's skinning reproduces the posed sculpt exactly */
export function unskin(M, si, sw, pos, nor = null) {
  const A = new Float64Array(12), n = pos.length / 3, P = new Float32Array(n * 3), N = nor ? new Float32Array(n * 3) : null; for (let i = 0; i < n; i++) {
    blendM(M, si, sw, i, A); const [a, b, c, d, e, f, g, h, l] = A; const det = a * (e * l - f * h) - b * (d * l - f * g) + c * (d * h - e * g), s = 1 / det; const I = [(e * l - f * h) * s, (c * h - b * l) * s, (b * f - c * e) * s, (f * g - d * l) * s, (a * l - c * g) * s, (c * d - a * f) * s, (d * h - e * g) * s, (b * g - a * h) * s, (a * e - b * d) * s];
    const x = pos[i * 3] - A[9], y = pos[i * 3 + 1] - A[10], z = pos[i * 3 + 2] - A[11]; for (let k = 0; k < 3; k++) P[i * 3 + k] = I[k * 3] * x + I[k * 3 + 1] * y + I[k * 3 + 2] * z;
    if (N) { const q = norm([0, 1, 2].map(k => I[k * 3] * nor[i * 3] + I[k * 3 + 1] * nor[i * 3 + 1] + I[k * 3 + 2] * nor[i * 3 + 2])); N[i * 3] = q[0]; N[i * 3 + 1] = q[1]; N[i * 3 + 2] = q[2]; }
  } return { positions: P, normals: N };
}

// ---- body volumes ----------------------------------------------------------------------------------------------------------
const both = f => ['L', 'R'].flatMap(s => f(s, sgn(s)));
/** round cones {b, a, c, ra, rc} and ellipsoids {b, c, r} in rest space. pad: clothes worn underneath */
export function bodyParts({ pad = 0.008, legPad = 0.006, boots = 'snow', belly = 0, bust = 0, slim = 1, wide = 1, hands = true } = {}) {
  const p = pad, l = legPad, k = slim, w = wide; const E = (b, c, r) => ({ b, c, r }), C = (b, a, c, ra, rc) => ({ b, a, c, ra, rc });
  const L = [
    E('hips', [0, 0.955, 0.006], [0.168 * k + p, 0.125 + p, 0.112 + p]), E('spine', [0, 1.10, -0.004 - belly * 0.35], [0.147 * k + p + belly * 0.4, 0.15 + p, 0.106 + p + belly]), E('chest', [0, 1.285, 0.012], [0.158 * w + p, 0.19 + p, 0.114 + p]),
    ...both((s, g) => { const S = J['upperArm' + s], El = J['lowerArm' + s], H = J['hand' + s]; const on = (a, b, t, dy = 0, dz = 0) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) + dy, lerp(a[2], b[2], t) + dz]; return [
      E('hips', [0.078 * g, 0.905, 0.048], [0.092 + l, 0.098 + l, 0.092 + l]), E('chest', [0.074 * g, 1.315 - bust * 0.5, -0.058 - bust * 0.5], [0.085 + p, 0.068 + p + bust * 0.5, 0.050 + p + bust]), E('chest', [0.085 * g, 1.325, 0.078], [0.080 + p, 0.10 + p, 0.045 + p]),
      C('clavicle' + s, [0.045 * g, 1.415, 0.022], [0.150 * g * w, 1.390, 0.018], 0.050 + p, 0.046 + p), C('chest', [0.022 * g, 1.490, 0.034], [0.130 * g, 1.415, 0.030], 0.042 + p * 0.6, 0.038 + p * 0.8), // shoulder girdle, trapezius
      E('upperArm' + s, [S[0] + 0.006 * g, S[1] - 0.014, S[2]], [0.058 + p, 0.050 + p, 0.060 + p]), C('upperArm' + s, on(S, El, 0.05), on(S, El, 0.95), 0.051 + p, 0.041 + p),
      C('lowerArm' + s, on(El, H, 0.02), on(El, H, 0.27), 0.043 + p, 0.044 + p), C('lowerArm' + s, on(El, H, 0.27), on(El, H, 0.96), 0.044 + p, 0.029 + p * 0.7),
      C('upperLeg' + s, [0.092 * g, 0.905, 0.000], [0.110 * g, 0.530, -0.004], 0.090 * k + l, 0.058 + l), C('upperLeg' + s, [0.100 * g, 0.800, -0.022], [0.112 * g, 0.580, -0.020], 0.070 + l, 0.050 + l),
      E('halfKnee' + s, [0.112 * g, 0.502, -0.014], [0.055 + l, 0.062 + l, 0.056 + l]), C('lowerLeg' + s, [0.112 * g, 0.480, -0.004], [0.122 * g, 0.130, 0.018], 0.051 + l, 0.038 + l), E('lowerLeg' + s, [0.116 * g, 0.365, 0.026], [0.050 + l, 0.115 + l, 0.050 + l]),
      ...(hands ? [C('hand' + s, add(H, mul(foreDir(g), 0.004)), add(H, mul(foreDir(g), 0.086)), 0.034, 0.042)] : []),
      ...(boots === 'snow' ? [C('lowerLeg' + s, [0.120 * g, 0.330, 0.026], [0.122 * g, 0.120, 0.020], 0.074, 0.068), C('foot' + s, [0.123 * g, 0.075, 0.050], [0.132 * g, 0.060, -0.135], 0.072, 0.056)] : boots === 'hike' ? [C('lowerLeg' + s, [0.120 * g, 0.220, 0.024], [0.122 * g, 0.110, 0.020], 0.056, 0.055), C('foot' + s, [0.123 * g, 0.060, 0.045], [0.130 * g, 0.045, -0.130], 0.055, 0.045)] : []),
    ]; }),
    C('neck', [0, 1.450, 0.034], [0, 1.580, 0.012], 0.062, 0.057),
  ]; return L;
}
/** posed smooth union of the parts, evaluated without allocations (this is the inner loop of the cloth solver) */
export class Collider {
  constructor(parts, k = 0.035) { this.k = k; this.parts = parts; this.n = parts.length; this.D = new Float64Array(this.n * 24); this.g = new Float64Array(3); }
  pose(M) { const D = this.D; this.parts.forEach((q, i) => { const o = i * 24, b = B[q.b]; if (q.a) { const a = mpoint(M, b, q.a), c = mpoint(M, b, q.c); D[o] = 0; for (let j = 0; j < 3; j++) { D[o + 1 + j] = a[j]; D[o + 4 + j] = c[j] - a[j]; } D[o + 7] = q.ra; D[o + 8] = q.rc; D[o + 9] = 1 / (D[o + 4] ** 2 + D[o + 5] ** 2 + D[o + 6] ** 2 || 1e-9); D[o + 20] = (a[0] + c[0]) / 2; D[o + 21] = (a[1] + c[1]) / 2; D[o + 22] = (a[2] + c[2]) / 2; D[o + 23] = len(sub(a, c)) / 2 + Math.max(q.ra, q.rc); } else { const c = mpoint(M, b, q.c); D[o] = 1; for (let j = 0; j < 3; j++) { D[o + 1 + j] = c[j]; D[o + 4 + j] = q.r[j]; } for (let r = 0; r < 9; r++) D[o + 10 + r] = M[b * 12 + r]; D[o + 20] = c[0]; D[o + 21] = c[1]; D[o + 22] = c[2]; D[o + 23] = Math.max(...q.r); } }); return this; }
  d(x, y, z) {
    const D = this.D, k = this.k; let m = 1e9; for (let i = 0, o = 0; i < this.n; i++, o += 24) {
      const bx = x - D[o + 20], by = y - D[o + 21], bz = z - D[o + 22]; const far = Math.sqrt(bx * bx + by * by + bz * bz) - D[o + 23]; if (far > m + k) continue; let d; const px = x - D[o + 1], py = y - D[o + 2], pz = z - D[o + 3];
      if (D[o] === 0) { let t = (px * D[o + 4] + py * D[o + 5] + pz * D[o + 6]) * D[o + 9]; t = t < 0 ? 0 : t > 1 ? 1 : t; const qx = px - D[o + 4] * t, qy = py - D[o + 5] * t, qz = pz - D[o + 6] * t; d = Math.sqrt(qx * qx + qy * qy + qz * qz) - (D[o + 7] + (D[o + 8] - D[o + 7]) * t); }
      else { const ux = D[o + 10] * px + D[o + 13] * py + D[o + 16] * pz, uy = D[o + 11] * px + D[o + 14] * py + D[o + 17] * pz, uz = D[o + 12] * px + D[o + 15] * py + D[o + 18] * pz; const a = D[o + 4], b = D[o + 5], c = D[o + 6]; const ax = ux / a, ay = uy / b, az = uz / c; const k0 = Math.sqrt(ax * ax + ay * ay + az * az); if (k0 < 1e-6) d = -Math.min(a, b, c); else { const gx = ax / a, gy = ay / b, gz = az / c; d = (k0 * (k0 - 1)) / Math.sqrt(gx * gx + gy * gy + gz * gz); } }
      const h = k - Math.abs(m - d); m = m < d ? m : d; if (h > 0) m -= (h * h) / (4 * k);
    } return m;
  }
  /** gradient (unit) into this.g */
  grad(x, y, z, e = 0.002) { const a = this.d(x + e, y - e, z - e), b = this.d(x - e, y - e, z + e), c = this.d(x - e, y + e, z - e), d = this.d(x + e, y + e, z + e); const g = this.g; g[0] = a - b - c + d; g[1] = -a - b + c + d; g[2] = -a + b - c + d; const l = Math.hypot(g[0], g[1], g[2]) || 1; g[0] /= l; g[1] /= l; g[2] /= l; return g; }
}

// ---- skin weights: analytic splits along the skeleton, so folds never get torn by distance based guesses ---------------------------------
const armDir = g => norm([0.198 * g, -0.203, 0.008]), foreDir = g => norm([0.182 * g, -0.186, -0.026]);
const S01 = t => { t = clamp(t); return t * t * (3 - 2 * t); };
/** parent -> half -> child partition over a joint; t = signed distance / radius */
const joint3 = t => (t <= 0 ? [1 - S01(t + 1), S01(t + 1), 0] : [0, 1 - S01(t), S01(t)]);
const acc = (W, b, w) => { if (w > 1e-4) W[b] = (W[b] || 0) + w; };
/** kinds: 'top' (torso + sleeves), 'pants', 'glove', 'boot', 'head', or a bone name for rigid parts */
const thighShare = (x, y, z) => { const g = x >= 0 ? 1 : -1, c = J['upperLeg' + (g > 0 ? 'R' : 'L')]; const j = joint3(dot([x - c[0], y - c[1] - 0.005, z - c[2]], norm([0.30 * g, -1, 0.10])) / 0.095); return j[1] * 0.5 + j[2]; };
export function weightsAt(kind, x, y, z, o = {}) {
  const W = {}, s = x >= 0 ? 'R' : 'L', g = sgn(s), ax = Math.abs(x);
  if (kind === 'top' || kind === 'glove') {
    const el = J['lowerArm' + s], wr = J['hand' + s]; const p = [x, y, z]; const j = kind === 'glove' ? [0, 0, 1] : joint3((ax - 0.192 - Math.max(0, 1.262 - y) * 0.75) / (o.rs ?? 0.072)); // armhole: upright down to the armpit, below that the border runs outwards between sleeve and flank
    const torso = j[0]; if (torso > 0) { const h = 1 - S01((y - 0.98) / 0.17), c = S01((y - 1.14) / 0.20), sp = Math.max(0, 1 - h - c); const cl = S01((ax - 0.045) / 0.12) * S01((y - 1.25) / 0.13) * 0.75; const nk = o.collar ? S01((y - 1.470) / 0.06) * S01((0.13 - ax) / 0.04) : 0; const hem = o.hem ? S01((0.965 - y) / 0.12) * o.hem * lerp(lerp(0.10, 0.45, S01((0.84 - y) / 0.12)), 1, S01((0.10 - z) / 0.16)) : 0; // thighs push the front of the hem, the back rests on the seat
      const side = S01(x / (o.long ? 0.11 : 0.16) * 0.5 + 0.5), fl = o.long && y < 0.985 ? thighShare(x, y, z) * S01((0.985 - y) / 0.085) * lerp(1, 0.86, S01((z + 0.04) / 0.10)) : 0; // long coats: share of the thigh's swing the cloth takes part in, the same as the trousers below it
      const [hp, hf, fu] = o.long ? [Math.max(0, 1 - 2 * fl), 1 - Math.abs(2 * fl - 1), Math.max(0, 2 * fl - 1)] : [1 - hem, hem, 0]; acc(W, 'hips', torso * h * hp); acc(W, 'halfLegR', torso * h * hf * side); acc(W, 'halfLegL', torso * h * hf * (1 - side)); acc(W, 'upperLegR', torso * h * fu * side); acc(W, 'upperLegL', torso * h * fu * (1 - side)); acc(W, 'spine', torso * sp); acc(W, 'chest', torso * c * (1 - cl) * (1 - nk * 0.8)); acc(W, 'neck', torso * c * nk * 0.8 * (1 - cl)); acc(W, 'clavicle' + s, torso * c * cl); }
    acc(W, 'halfArm' + s, j[1]); if (j[2] > 0) { const e = joint3(dot(sub(p, el), norm(add(armDir(g), foreDir(g)))) / (o.re ?? 0.07)); acc(W, 'upperArm' + s, j[2] * e[0]); acc(W, 'halfElbow' + s, j[2] * e[1]); const hd = o.wrist === false ? 0 : S01(dot(sub(p, wr), foreDir(g)) / 0.05 + 0.6); acc(W, 'lowerArm' + s, j[2] * e[2] * (1 - hd)); acc(W, 'hand' + s, j[2] * e[2] * hd); }
  } else if (kind === 'pants') {
    const hp = J['upperLeg' + s], kn = J['lowerLeg' + s], an = J['foot' + s]; const k = o.crotch ?? 0.835; const sideR = y > k ? S01((x / (0.05 + (y - k) * 0.6)) * 0.5 + 0.5) : x >= 0 ? 1 : 0;
    for (const [q, m] of [['R', sideR], ['L', 1 - sideR]]) { if (m <= 0) continue; const gg = sgn(q), c = J['upperLeg' + q]; const t = dot([x - c[0], y - c[1] - 0.005, z - c[2]], norm([0.30 * gg, -1, 0.10])) / 0.095; const j = joint3(t); const wa = S01((y - 1.0) / 0.10) * 0.5; acc(W, 'hips', m * j[0] * (1 - wa)); acc(W, 'spine', m * j[0] * wa); acc(W, 'halfLeg' + q, m * j[1]); if (j[2] > 0) { const e = joint3((kn[1] + 0.004 - y) / 0.10); acc(W, 'upperLeg' + q, m * j[2] * e[0]); acc(W, 'halfKnee' + q, m * j[2] * e[1]); const f = S01((an[1] + 0.06 - y) / 0.09) * (o.cuff ?? 0.5); acc(W, 'lowerLeg' + q, m * j[2] * e[2] * (1 - f)); acc(W, 'foot' + q, m * j[2] * e[2] * f); } }
  } else if (kind === 'boot') { const an = J['foot' + s]; const t = S01((an[1] + 0.075 - y + (z - an[2]) * -0.25) / 0.10); acc(W, 'lowerLeg' + s, 1 - t); acc(W, 'foot' + s, t); }
  else if (kind === 'head') { const t = S01((y - 1.515 - (z - 0.01) * 0.25) / 0.075); const c = 1 - S01((y - 1.44) / 0.055); acc(W, 'head', t); acc(W, 'neck', (1 - t) * (1 - c)); acc(W, 'chest', (1 - t) * c); }
  else acc(W, kind, 1);
  return W;
}
/** weights for every vertex of a mesh, evaluated at `at` (the undeformed pattern positions) */
export function skinBy(m, fn, at = m.positions) { const n = at.length / 3, si = (m.skinIndex = new Uint8Array(n * 4)), sw = (m.skinWeight = new Float32Array(n * 4)); for (let i = 0; i < n; i++) { const W = Object.entries(fn(at[i * 3], at[i * 3 + 1], at[i * 3 + 2], i)).sort((a, b) => b[1] - a[1]).slice(0, 4); const t = W.reduce((a, q) => a + q[1], 0) || 1; W.forEach(([b, w], j) => { if (B[b] === undefined) throw new Error('bone ' + b); si[i * 4 + j] = B[b]; sw[i * 4 + j] = w / t; }); } return m; }
export { clamp, lerp, smooth, norm, sub, add, mul, dot, len, cross, armDir, foreDir, S01 };
