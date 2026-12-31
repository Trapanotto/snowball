// Leather glove: the pattern is the inflated open hand, then the hand inside closes around the ball and the leather has to follow: creases, tension and bulges come from the simulation.
import { mesh, refine, bakeAO, clamp, lerp, smooth, fbm3, compact } from './sdf.mjs'; import { V, FINGERS, OPEN, GRIP, AXG, NAMES, PALM, BALL, LEATHER, FOREL, FORER } from './thrower_rig.mjs';
import { Body, drape, topology, trim, largest, relax, subdivide, normalsOf, decimate, smoothField } from './thrower_cloth.mjs'; import { handMoves, handCones, weigh, blurWeights } from './thrower_body.mjs';
const { add, sub, mul, dot, len, cross, mix, norm, mad } = V;
export const CUFF = -0.075; // the gauntlet ends inside the sleeve

/** relaxed hand (right one, and after the throw): fingers half curled, no ball */
export const RELAX = {}, AXR = {}; { const curl = { index: [22, 34, 20], middle: [30, 38, 22], ring: [32, 38, 24], little: [31, 38, 24] }; for (const k of ['index', 'middle', 'ring', 'little']) { const f = FINGERS[k], s = (f.spread * 0.42 * Math.PI) / 180, d0 = norm([-Math.sin(s), Math.cos(s), 0.0]), ax = norm(cross(d0, [0, 0, 1])); let a = 0; const p = [f.mcp]; for (let i = 0; i < 3; i++) { a += (curl[k][i] * Math.PI) / 180; p.push(mad(p[i], add(mul(d0, Math.cos(a)), mul(cross(ax, d0), Math.sin(a))), f.L[i])); } RELAX[k] = p; AXR[k] = ax; } const c = OPEN.thumb[0], a = mad(c, norm([-0.0300, 0.0360, 0.0260]), FINGERS.thumb.L[0]), b = mad(a, norm([-0.0060, 0.0400, 0.0110]), FINGERS.thumb.L[1]), t = mad(b, norm([0.0080, 0.0300, 0.0100]), FINGERS.thumb.L[2]); RELAX.thumb = [c, a, b, t]; AXR.thumb = norm(cross(sub(b, c), sub(PALM, a))); }

const segsOf = P => { const s = []; let b = 1; s.push({ bone: 0, a: [-0.012, 0.006, 0], b: [-0.020, 0.070, 0.002], r: 0.018 }, { bone: 0, a: [0.012, 0.006, 0], b: [0.026, 0.064, 0.002], r: 0.018 }, { bone: 0, a: [0, 0.006, 0], b: [0.002, 0.082, 0], r: 0.018 }, { bone: 16, a: [-0.012, CUFF, 0], b: [-0.012, -0.012, 0], r: 0.018 }, { bone: 16, a: [0.012, CUFF, 0], b: [0.012, -0.012, 0], r: 0.018 }); for (const n of NAMES) for (let i = 0; i < 3; i++) s.push({ bone: b++, a: P[n][i], b: P[n][i + 1], r: FINGERS[n].r[i], r2: FINGERS[n].r[Math.min(i + 1, FINGERS[n].r.length - 1)] }); return s; };
/** seams in the cut pose: [signed distance, length along the seam] metres */
export function seams(p) {
  let best = [1, 0]; const put = (d, l) => { if (Math.abs(d) < Math.abs(best[0])) best = [d, l]; }; const [x, y, z] = p;
  let near = null; for (const n of NAMES) { let s0 = 0; for (let i = 0; i < 3; i++) { const a = OPEN[n][i], b = OPEN[n][i + 1], ab = sub(b, a), L = len(ab), t = dot(sub(p, a), ab) / (L * L), tc = clamp(t, i ? 0 : -0.25, i === 2 ? 1.4 : 1), q = sub(p, mad(a, ab, tc)), d = len(q); if (!near || d < near.d) near = { d, n, i, t: tc, s: s0 + tc * L, q, a, b, u: norm(ab) }; s0 += L; } }
  if (near.d < 0.021 && !(near.i === 0 && near.t < 0.10 && near.n !== 'thumb') && !(near.n === 'thumb' && near.i === 0 && near.t < 0.8)) { const nrm = near.n === 'thumb' ? norm(cross(near.u, [0.75, 0.62, -0.2])) : [0, 0, 1], h = dot(sub(p, near.a), norm(mad(nrm, near.u, -dot(nrm, near.u)))), side = dot(cross(near.u, nrm), near.q) > 0 ? 1 : -1; put(h - 0.0045, near.s + side); put(-h - 0.0060, near.s + side + 0.003); }
  if (z > 0 && near.n !== 'thumb' || near.i === 0) { const c = [-0.034, 0.047], a = Math.atan2(y - c[1], x - c[0]), r = Math.hypot((x - c[0]) / 0.031, (y - c[1]) / 0.043), dd = (r - 1) * 0.034; if (z > 0.002 && x > -0.055) put(dd, a * 0.036); } // thumb is let into the palm
  if (z < -0.004 && y < 0.098 && y > 0.030) for (const [i, x0] of [-0.022, 0.0035, 0.0285].entries()) put(x - (x0 + (y - 0.09) * [0.10, 0.02, -0.12][i]), y + i * 0.3); // three points on the back
  put(y - (-0.018 + 0.004 * Math.sin(x * 40)), Math.atan2(z, x) * 0.042); // cuff is sewn on
  return best;
}

const dip = (d, w, h) => h * (-Math.exp(-((d / w) ** 2)) + 0.42 * Math.exp(-(((d - 2.1 * w) / (1.5 * w)) ** 2)) + 0.42 * Math.exp(-(((d + 2.1 * w) / (1.5 * w)) ** 2)));
/** folds the leather remembers: they are cut into the pattern, the simulation bends and squeezes them further */
function memory([x, y, z]) { if (z < 0.002) return 0; let h = 0; const m = smooth(-0.020, 0.006, x + (y - 0.03) * 0.3) * (1 - 0.6 * smooth(0.044, 0.056, x)); for (const [y0, k, d, ph] of [[0.0520, 0.16, 0.0036, 0.4], [0.0395, 0.10, 0.0052, 1.9], [0.0265, 0.02, 0.0050, 3.1], [0.0140, -0.06, 0.0044, 5.0]]) h += dip(y - (y0 + k * (x - 0.02) + 0.0016 * Math.sin(x * 95 + ph)), 0.0033, d * (0.75 + 0.35 * Math.sin(x * 60 + ph * 2))); return h * m; }
/** fine creases at the joints and pleats under the elastic, added on the finished surface */
function fine(p) { let h = 0; const [x, y, z] = p; for (const [k, n] of NAMES.entries()) for (let i = 1; i < 3; i++) { const j = OPEN[n][i], u = norm(sub(OPEN[n][i + 1], OPEN[n][i - 1])), q = sub(p, j), s = dot(q, u); if (Math.abs(s) > 0.016 || len(q) > 0.026) continue; const up = n === 'thumb' ? norm(cross(u, [0.75, 0.62, -0.2])) : [0, 0, 1], c = dot(norm(mad(q, u, -s)), up), side = dot(q, cross(u, up)); const pal = smooth(0.15, 0.75, c), back = smooth(0.2, 0.8, -c); for (let e = -1; e <= 1; e++) { const r = Math.sin(k * 7.3 + i * 3.1 + e * 5.7); h += pal * dip(s - e * 0.0052 - r * 0.0012 - side * r * 0.10, 0.0011, 0.0010 * (0.8 + 0.5 * r)); h += back * dip(s - e * 0.0040 + r * 0.0011 - side * r * 0.16, 0.0009, 0.00042 * (0.9 + 0.6 * r)); } }
  const a = Math.atan2(z, x) * 0.040, w = Math.exp(-(((y + 0.016) / 0.012) ** 2)); if (w > 0.02) { const t = a / 0.0072 + 0.35 * Math.sin(a * 210) + (y + 0.01) * 9 * Math.sin(a * 330); h += w * 0.0017 * (Math.abs(Math.sin(t * Math.PI)) ** 0.7 - 0.62); } return h; }
/** two Taubin steps: takes the grain of the simulation mesh out, leaves the folds */
export function soothe(m, n = 2) { for (let i = 0; i < n; i++) for (const k of [0.55, -0.50]) m.positions = smoothField(m.index, m.positions, 3, 1, k); return m; }

export async function glove() {
  const cut = new Body(0.012).set(handCones(OPEN, 0)); const ease = (x, y, z) => { const c = 1 - smooth(-0.045, 0.012, y); return LEATHER + 0.0012 + c * 0.0085 + 0.0016 * smooth(0.02, 0.06, y); };
  const sdf = (x, y, z) => cut.d(x, y, z) - ease(x, y, z); let m = mesh(sdf, [-0.15, CUFF - 0.02, -0.06], [0.16, 0.25, 0.07], 0.0026); trim(m, (x, y) => CUFF - y); m = largest(m); relax(m, sdf, 8); console.log('  glove pattern', m.positions.length / 3, 'v');
  { const N = normalsOf(m.positions, m.index), P = m.positions; for (let i = 0; i < P.length; i += 3) { const h = memory([P[i], P[i + 1], P[i + 2]]); for (let k = 0; k < 3; k++) P[i + k] += N[i + k] * h; } }
  const P0 = Float32Array.from(m.positions), segs = segsOf(OPEN); let W = weigh(P0, segs, 0.0065); W = blurWeights(W, m.index, 17, 3);
  const run = (target, axes, fore, opts) => { const M = handMoves(target, axes, fore), body = new Body(0.010); const joints = t => { const o = {}; NAMES.forEach((n, k) => { const B = M.at(t); o[n] = [0, 1, 2].map(i => B[1 + k * 3 + i].p); o[n].push(M.point(n + 2, OPEN[n][3], t)); }); return o; };
    return drape(m, { move: (t, X) => M.carry(X, W, t), body: t => body.set(handCones(joints(t), 0, p => M.point('fore', p, t))), frames: 70, moveFrames: 34, substeps: 14, gap: p => LEATHER * 0.9, gravity: [0, -1.5, -1], friction: 0.45, selfGap: 0.0032,
      slack: (p, d) => { const el = Math.exp(-(((p[1] + 0.004) / 0.0075) ** 2)), round = 1 - d[1] * d[1]; let s = 1 - 0.36 * el * round; if (p[2] > 0) s *= 1 + 0.10 * d[1] * d[1] * Math.exp(-(((p[1] - 0.030) / 0.026) ** 2)); s *= 1 + 0.03 * fbm3(p[0] * 60 + 5, p[1] * 60, p[2] * 60, 2); return s; },
      stiff: p => 0.22 + (p[2] > 0 ? 0.42 * Math.exp(-(((p[1] - 0.033) / 0.026) ** 2)) : 0) + 0.5 * smooth(0.0, -0.05, p[1]), press: p => (7 * smooth(-0.02, 0.03, p[1]) + 4) * (p[2] > 0 ? 1 - 0.85 * Math.exp(-(((p[1] - 0.033) / 0.024) ** 2)) : 1), pin: p => (p[1] < CUFF + 0.006 ? 0.6 : 0.10 * Math.exp(-(((p[1] + 0.006) / 0.005) ** 2))), ...opts }); };
  const g = run(GRIP, AXG, FOREL, { outside: [[...PALM, BALL + 0.0006]], log: 'grip' }), r = run(RELAX, AXR, FORER, { log: 'relaxed' });
  for (const q of [g, r]) soothe(q);
  // finish: the relaxed shape travels as a second position set through subdivision and decimation
  let f = { positions: g.positions, index: g.index, normals: normalsOf(g.positions, g.index), pat: P0, rel: r.positions, w: new Float32Array(P0.length / 3 * 17) }; for (let i = 0; i < P0.length / 3; i++) for (let k = 0; k < 4; k++) f.w[i * 17 + W.index[i * 4 + k]] += W.weight[i * 4 + k];
  const s = subdivide(f), s2 = subdivide({ positions: r.positions, index: g.index, normals: f.normals }); s.rel = s2.positions; { const q = subdivide({ positions: P0, index: g.index, normals: f.normals }); s.pat = q.positions; } f = s; const n = f.positions.length / 3; f.nrel = normalsOf(f.rel, f.index);
  f.f_seam = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const q = seams([f.pat[i * 3], f.pat[i * 3 + 1], f.pat[i * 3 + 2]]); f.f_seam[i * 2] = clamp(q[0], -0.012, 0.012); f.f_seam[i * 2 + 1] = q[1]; }
  // seams pull the leather in, the strip beside them puffs up a little
  const press = (P, N) => { for (let i = 0; i < n; i++) { const d = Math.abs(f.f_seam[i * 2]), h = -0.0009 * Math.exp(-((d / 0.0016) ** 2)) + 0.0004 * Math.exp(-(((d - 0.0038) / 0.0020) ** 2)) + fine([f.pat[i * 3], f.pat[i * 3 + 1], f.pat[i * 3 + 2]]); for (let k = 0; k < 3; k++) P[i * 3 + k] += N[i * 3 + k] * h; } }; press(f.positions, f.normals); press(f.rel, f.nrel); f.normals = normalsOf(f.positions, f.index); f.nrel = normalsOf(f.rel, f.index);
  return f;
}
