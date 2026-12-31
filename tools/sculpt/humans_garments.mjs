// Garment patterns: closed volumes cut open at hem, cuffs and collar, meshed evenly, then draped by humans_cloth.mjs.
import { mesh, refine, smin, ellipsoid, limb, fbm3, noise3 } from './sdf.mjs';
import { J, B, sgn, bodyParts, Collider, matrices, posture, weightsAt, skinBy, norm, sub, dot, add, mul, clamp, lerp, smooth, armDir, foreDir, S01 } from './humans_lib.mjs';
import { drape, trim, largest, relax, topology } from './humans_cloth.mjs';

/** elliptical tube along Y: rows [y, rx, rz, cz], exponent e (2 = ellipse, more = boxier) */
export const column = (rows, e = 2.2) => (x, y, z) => { let i = 0; while (i < rows.length - 2 && y > rows[i + 1][0]) i++; const a = rows[i], b = rows[i + 1], t = clamp((y - a[0]) / (b[0] - a[0])); const s = t * t * (3 - 2 * t) * 0.5 + t * 0.5; const rx = lerp(a[1], b[1], s), rz = lerp(a[2], b[2], s), cz = lerp(a[3], b[3], s); const q = (Math.abs(x / rx) ** e + Math.abs((z - cz) / rz) ** e) ** (1 / e); return Math.max((q - 1) * Math.min(rx, rz), Math.max(rows[0][0] - y, y - rows[rows.length - 1][0]) - 0.02); };
/** tube through joints with radii */
export const tubeR = (pts, r) => (x, y, z) => { let d = 1e9; for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], ba = sub(b, a), l2 = dot(ba, ba); const p = [x - a[0], y - a[1], z - a[2]], t = clamp(dot(p, ba) / l2); const q = Math.hypot(p[0] - ba[0] * t, p[1] - ba[1] * t, p[2] - ba[2] * t) - lerp(r[i], r[i + 1], t); d = Math.min(d, q); } return d; };
export const sideOf = x => (x >= 0 ? 'R' : 'L');
/** distance along the sleeve from the shoulder joint (m) and from its axis */
export function armCoord(p) { const s = sideOf(p[0]), S = J['upperArm' + s], E = J['lowerArm' + s], W = J['hand' + s]; const u = sub(E, S), l = sub(W, E); const lu = Math.hypot(...u), ll = Math.hypot(...l); const mid = norm(add(norm(u), norm(l))); return dot(sub(p, E), mid) < 0 ? dot(sub(p, S), u) / lu : lu + dot(sub(p, E), l) / ll; }
export const ARM = Math.hypot(0.198, 0.203, 0.008), FORE = Math.hypot(0.182, 0.186, 0.026);

/** jacket, sweater, shirt: torso rows + sleeve radii + collar */
export function topShape({ rows, sleeve, collar, blend = 0.05, shoulder = 0.007, body, e = 2.2 }) {
  const tor = column(rows, e); const arms = ['L', 'R'].map(s => { const S = J['upperArm' + s], E = J['lowerArm' + s], W = J['hand' + s], f = foreDir(sgn(s)); return tubeR([add(S, [-0.02 * sgn(s), -0.018, 0]), mul(add(S, E), 0.5), E, mul(add(E, W), 0.5), add(W, mul(f, 0.03))], sleeve); });
  const up = new Collider(body.filter(p => /chest|clavicle|upperArm/.test(p.b)), 0.04).pose(matrices(posture())); const col = collar ? column(collar, 2) : null;
  return (x, y, z) => { let d = smin(tor(x, y, z), up.d(x, y, z) - shoulder, 0.035); d = smin(d, arms[x < 0 ? 0 : 1](x, y, z), blend); if (col) d = smin(d, col(x, y, z), 0.028); return d; };
}
export function topPattern(o) {
  const { hem, hemFront = 0, hemBack = 0.03, cuff = 0.0, collarTop, cell = 0.0125 } = o, f = topShape(o); const m = mesh(f, [-0.66, hem - 0.05, -0.27], [0.66, 1.64, 0.27], cell); refine(m, f, { iterations: 2, eps: 0.002 });
  trim(m, (x, y, z) => hem + (z > 0 ? -hemBack : hemFront) * Math.min(1, Math.abs(z) / 0.13) - y); trim(m, (x, y, z) => (Math.abs(x) > 0.3 ? armCoord([x, y, z]) - (ARM + FORE + cuff) : -1)); trim(m, (x, y, z) => (Math.abs(x) < 0.16 && y > 1.44 ? collarTop(x, y, z) : -1)); largest(m); relax(m, f, 8, 0.5); return m;
}
/** trousers: hip rows + leg radii at hip, mid thigh, knee, mid shin, hem. The legs are cut apart right up to the crotch: anything else reads as a skirt */
export function pantsShape({ rows, leg, hem = 0.075, crotch = 0.842, blend = 0.04, gap = 0.0075, legZ = [0.002, -0.004, -0.004, 0.012, 0.024], legX = [0.100, 0.108, 0.114, 0.120, 0.123] }) {
  const hips = column(rows, 2.3), y = [0.88, 0.69, 0.505, 0.30, hem - 0.02]; const f1 = tubeR(y.map((v, i) => [legX[i], v, legZ[i]]), leg); return (x, q, z) => { const d = smin(hips(x, q, z), Math.min(f1(x, q, z), f1(-x, q, z)), blend); return -smin(-d, Math.max(Math.abs(x) - gap, q - crotch), 0.02); };
}
export function pantsPattern(o) { const { waist = 0.99, hem = 0.075, cell = 0.0125 } = o; const f = pantsShape(o); const m = mesh(f, [-0.27, hem - 0.05, -0.24], [0.27, waist + 0.05, 0.26], cell); refine(m, f, { iterations: 2, eps: 0.002 }); trim(m, (x, y, z) => y - waist); trim(m, (x, y, z) => hem + (z - 0.02) * -0.06 - y); largest(m); relax(m, f, 8, 0.5); return m; }
/** jacket and trousers in one piece */
export function suitPattern(top, pants) { const cell = top.cell ?? 0.0125, a = topShape(top), b = pantsShape(pants), hem = pants.hem ?? 0.1; const f = (x, y, z) => smin(a(x, y, z), b(x, y, z), 0.03); const m = mesh(f, [-0.66, hem - 0.05, -0.27], [0.66, 1.64, 0.27], cell); refine(m, f, { iterations: 2, eps: 0.002 }); trim(m, (x, y, z) => hem + (z - 0.02) * -0.06 - y); trim(m, (x, y, z) => (Math.abs(x) > 0.3 ? armCoord([x, y, z]) - (ARM + FORE + (top.cuff ?? 0)) : -1)); trim(m, (x, y, z) => (Math.abs(x) < 0.16 && y > 1.44 ? top.collarTop(x, y, z) : -1)); largest(m); relax(m, f, 8, 0.5); return m; }
/** hood lying on the back: a double-walled pouch with a roll that runs around the collar. Closed volume, so the simulation can crumple it */
export function hoodPattern({ cell = 0.0125, size = 1, drop = 0 } = {}) {
  const out = ellipsoid([0, 1.392 - drop, 0.172], [0.168 * size, 0.142 * size, 0.088]), inn = ellipsoid([0, 1.462 - drop * 0.5, 0.166], [0.138 * size, 0.135 * size, 0.050]); const roll = [[0.092, 1.478, -0.050], [0.116, 1.480, -0.004], [0.122, 1.486, 0.050], [0.092, 1.492, 0.116], [0, 1.494, 0.146]]; const pts = [...roll, ...roll.slice(0, 4).reverse().map(p => [-p[0], p[1], p[2]])]; const rt = tubeR(pts, [0.014, 0.022, 0.029, 0.034, 0.036, 0.034, 0.029, 0.022, 0.014]);
  const f = (x, y, z) => smin(-smin(-out(x, y, z), inn(x, y, z), 0.02), rt(x, y, z), 0.03); const m = mesh(f, [-0.2, 1.22 - drop, -0.12], [0.2, 1.6, 0.3], cell); refine(m, f, { iterations: 2, eps: 0.002 }); largest(m); relax(m, f, 6, 0.5); return m;
}

export * from '../../src/actors/human/poses.js';
