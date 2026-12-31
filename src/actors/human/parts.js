// Puts characters together from baked parts: picks meshes, colours zones, merges to one skinned geometry per LOD.
import * as THREE from 'three/webgpu';
import { Rig, Pose } from '../rig.js';
import { HUMAN as SPEC } from './spec.js';
import * as POSES from './poses.js';
/** surface presets: [roughness, sheen, kind, glow (shell only)] */
export const FAB = { shell: [0.66, 0.35, 1, 0], dull: [0.80, 0.30, 1, 0], twill: [0.84, 0.5, 2, 0], knit: [0.92, 0.9, 3, 0], fleece: [0.95, 1.0, 4, 0], leather: [0.58, 0.1, 5, 0], rubber: [0.7, 0.05, 5, 0], skin: [0.46, 0.15, 6, 0], hair: [0.55, 0.4, 7, 0], plastic: [0.34, 0, 0, 0], matte: [0.65, 0, 0, 0], metal: [0.35, 0, 0, 0], lens: [0.10, 0, 8, 0] };
/** shell fabric in a fluorescent colour: stays vivid in the blue shade */
export const neon = k => [0.66, 0.35, 1, k];
export const lin = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
/** right <-> left bone numbers */
const flip = SPEC.bones.map(b => { const n = b.name.replace(/[LR]$/, c => (c === 'L' ? 'R' : 'L')); return SPEC.bones.findIndex(q => q.name === n); });
const enc = x => Math.max(0, Math.min(255, Math.round(x * 255)));
const EAR = [1.69, 0.012]; // axis for `turn` (y, z)

/** parts: [{ name, mirror?: bool, keep?(x, y, z) -> bool: drops triangles that lie completely outside (hair under a hat), drop?: zone whose triangles are left out,
 *             cut?(x, y, z) -> bool: drops triangles that lie even partly outside (sleeves of a waistcoat, along the seam), open?: [metres between the fronts at the hem, at the collar, height it starts at, zones of the zip]: a zipped top worn open,
 *             puff?: metres the cloth is blown up (thick insulation), fades towards cuffs and collar,
 *             near?: true = left out of the far mesh, under?: [strap part, posture of the drape]: the strap presses this cloth down, over?: [trousers, posture, share at the back = 1]: the skirt of this top follows them, warp?(x, y, z) -> [x, y, z]: small corrections of the rest shape (long hair pressed flat by a hat), turn?: [angle, scale, metres outwards] about the ear axis (goggles pushed up), paint(zone, x, y, z, a1, a2) -> { c: [r,g,b], f: FAB entry } }] */
const lerp = (a, b, t) => a + (b - a) * t, RIG = new Rig(SPEC), MATS = {}, FIT = new Map() /* fitted jackets, shared by several types */, SLEEVE = SPEC.bones.map(b => /Arm|Elbow|hand/.test(b.name));
/** rest space -> posture a garment was draped in, one matrix per bone */
const drapeMats = name => (MATS[name] ??= (() => { const P = new Pose(RIG).reset(); POSES[name](P); for (const b of SPEC.bones) if (b.half) P.q[RIG.index[b.name]].identity().slerp(P.q[RIG.index[b.half]], 0.5); P.fk(); const one = new THREE.Vector3(1, 1, 1); return SPEC.bones.map((b, i) => new THREE.Matrix4().compose(P.P[i], P.W[i], one).multiply(new THREE.Matrix4().makeTranslation(-b.at[0], -b.at[1], -b.at[2]))); })());
const smooth = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); }, A = new THREE.Matrix4(), q3 = new THREE.Vector3(), W = new Float32Array(256);
/** skinning matrix of vertex i */
const blend = (I, w, i, M) => { A.elements.fill(0); let t = 0; for (let c = 0; c < 4; c++) t += w[i * 4 + c]; for (let c = 0; c < 4; c++) if (w[i * 4 + c]) { const e = M[I[i * 4 + c]].elements, k = w[i * 4 + c] / t; for (let u = 0; u < 16; u++) A.elements[u] += e[u] * k; } return A; };
/** weights of vertex i := own weights * (1 - k) + those collected in W * k (their sum: `sum`); bones: list of the entries used in W */
const remix = (SI, SW, i, k, bones, sum) => { for (const b of bones) W[b] *= (k * 255) / sum; for (let c = 0; c < 4; c++) { const b = SI[i * 4 + c], w = SW[i * 4 + c] * (1 - k); if (w > 0) { if (!W[b]) bones.push(b); W[b] += w; } } bones.sort((x, y) => W[y] - W[x]); let t = 0, u = 255; for (const b of bones.slice(0, 4)) t += W[b]; for (let c = 0; c < 4; c++) { const b = bones[c], w = b === undefined ? 0 : Math.round((W[b] / t) * 255); SI[i * 4 + c] = b ?? 0; SW[i * 4 + c] = w; u -= w; } SW[i * 4] += u; for (const b of bones) W[b] = 0; };
const onSleeve = (SI, SW, i) => { let t = 0; for (let c = 0; c < 4; c++) if (SLEEVE[SI[i * 4 + c]]) t += SW[i * 4 + c]; return t > 100; };
/** vertices of a baked part in the posture of the drape: positions S, normals Q */
const posed = (g, M, ok) => { const a = g.attributes, m = a.position.count, S = new Float32Array(m * 3), Q = new Float32Array(m * 3); let n = 0; const id = []; for (let i = 0; i < m; i++) { if (ok && !ok(a.position.getX(i), a.position.getY(i), a.position.getZ(i))) continue; blend(a.skinIndex.array, a.skinWeight.array, i, M); q3.fromBufferAttribute(a.position, i).applyMatrix4(A).toArray(S, n * 3); q3.fromBufferAttribute(a.normal, i).transformDirection(A).toArray(Q, n * 3); id.push(i); n++; } return { S, Q, n, id, si: a.skinIndex.array, sw: a.skinWeight.array }; };
/** presses the cloth of one part (vertices v .. v+n) flat under a strap and lets it move with the strap, so folds never poke through. Works in the posture of the drape: only there both surfaces are exact. */
function press(P, SI, SW, v, n, g, M) {
  const { S, Q, n: m, si, sw } = posed(g, M), R = 0.050, T = new Float32Array(m * 3);
  for (let i = 0; i < m; i++) { q3.set(0, 0, 0); for (let j = 0; j < m; j++) if (Math.hypot(S[i * 3] - S[j * 3], S[i * 3 + 1] - S[j * 3 + 1], S[i * 3 + 2] - S[j * 3 + 2]) < 0.032) { q3.x += Q[j * 3]; q3.y += Q[j * 3 + 1]; q3.z += Q[j * 3 + 2]; } q3.normalize().toArray(T, i * 3); }
  for (let i = v; i < v + n; i++) {
    if (onSleeve(SI, SW, i)) continue; q3.fromArray(P, i * 3).applyMatrix4(blend(SI, SW, i, M)); let best = 1, d = 0, q = -1; for (let j = 0; j < m; j++) { const x = q3.x - S[j * 3], y = q3.y - S[j * 3 + 1], z = q3.z - S[j * 3 + 2]; if (x * x + y * y + z * z > 0.0064) continue; const h = x * T[j * 3] + y * T[j * 3 + 1] + z * T[j * 3 + 2]; if (h < -0.045) continue; const l = Math.sqrt(Math.max(0, x * x + y * y + z * z - h * h)); if (l < best) { best = l; d = h; q = j; } }
    if (q < 0 || best > R) continue; const h = -Math.max(0, d + 0.007) * smooth((0.036 - best) / 0.018); /* weights reach further than the dent: a sleeve must not drag cloth over the strap */ q3.x += T[q * 3] * h; q3.y += T[q * 3 + 1] * h; q3.z += T[q * 3 + 2] * h;
    const B = []; let t = 0; for (let c = 0; c < 4; c++) if (sw[q * 4 + c]) { const b = si[q * 4 + c]; if (!W[b]) B.push(b); W[b] += sw[q * 4 + c]; t += sw[q * 4 + c]; } remix(SI, SW, i, smooth((R - best) / 0.030), B, t); q3.applyMatrix4(blend(SI, SW, i, M).invert()).toArray(P, i * 3);
  }
}
/** the skirt of a jacket or jersey moves with the trousers under it and keeps clear of them: same weights, so no thigh can poke through in any stride */
function skirt(P, SI, SW, v, n, g, M, inf, back = 1) {
  const { S, Q, n: m, id, si, sw } = posed(g, M, (x, y) => y > 0.68), nx = new THREE.Vector3(), L = []; // [vertex, position, direction, clearance missing]
  for (let i = v; i < v + n; i++) {
    const y0 = P[i * 3 + 1], z0 = P[i * 3 + 2]; if (y0 > 1.0 || onSleeve(SI, SW, i)) continue; q3.fromArray(P, i * 3).applyMatrix4(blend(SI, SW, i, M)); let t = 0, d = 0, near = 1; const B = []; nx.set(0, 0, 0);
    for (let j = 0; j < m; j++) { const x = q3.x - S[j * 3], y = q3.y - S[j * 3 + 1], z = q3.z - S[j * 3 + 2], r = x * x + y * y + z * z; if (r > 0.0081) continue; const w = Math.exp(-r * 900) + 1e-6, h = x * Q[j * 3] + y * Q[j * 3 + 1] + z * Q[j * 3 + 2]; near = Math.min(near, r); t += w; d += w * h; nx.x += w * Q[j * 3]; nx.y += w * Q[j * 3 + 1]; nx.z += w * Q[j * 3 + 2]; for (let c = 0; c < 4; c++) { const a = sw[id[j] * 4 + c], b = si[id[j] * 4 + c]; if (a) { if (!W[b]) B.push(b); W[b] += a * w; } } }
    if (!t) continue; let sum = 0; for (const b of B) sum += W[b]; const k = smooth((0.990 - y0) / 0.07) * smooth((0.085 - Math.sqrt(near)) / 0.045) * (1 - (1 - back) * smooth((z0 + 0.01) / 0.09)); nx.normalize(); L.push([i, q3.x, q3.y, q3.z, nx.x, nx.y, nx.z, k * Math.min(0.045, Math.max(0, 0.014 - d / t)), 0]); remix(SI, SW, i, k, B, sum);
  }
  // cloth and lining have to move out together: every vertex takes the largest push around it, then the field is blurred (no jagged hem); the lining (zone 6) stays a little behind, so none of it shows through the cloth
  const far = (a, b) => (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2 + (a[3] - b[3]) ** 2, inner = a => inf[(a[0] - v) * 4] === 6;
  for (const a of L) if (inner(a)) { let t = 0, near = 1, to = null; const B = []; for (const b of L) { const r = far(a, b); if (r > 0.0016 || inner(b)) continue; if (r < near) { near = r; to = b; } const w = Math.exp(-r * 6000) + 1e-9; t += w; for (let c = 0; c < 4; c++) { const s = SW[b[0] * 4 + c], k = SI[b[0] * 4 + c]; if (s) { if (!W[k]) B.push(k); W[k] += s * w; } } } if (t) { let sum = 0; for (const b of B) sum += W[b]; remix(SI, SW, a[0], 1, B, sum); for (let k = 1; k < 4; k++) a[k] += (to[k] - a[k]) * 0.55; } } // the lining is a narrow lip and moves exactly like the cloth in front of it
  for (const a of L) { let h = 0; for (const b of L) if (b[7] > h) { const r = far(a, b); if (r < 0.0013) h = Math.max(h, b[7] * smooth((0.036 - Math.sqrt(r)) / 0.024)); } a[8] = h; }
  for (const a of L) { let h = 0, t = 0; for (const b of L) { const r = far(a, b); if (r < 0.0036) { const w = Math.exp(-r * 1100); h += w * b[8]; t += w; } } h /= t; const i = a[0]; if (inner(a)) h -= 0.006; q3.set(a[1] + a[4] * h, a[2] + a[5] * h, a[3] + a[6] * h).applyMatrix4(blend(SI, SW, i, M).invert()).toArray(P, i * 3); }
}
/** opens a zipped top: both fronts slide around the body (an ellipse, a circle at the neck), so they stay on it, and their edges stand off a little */
function unzip(P, N, v, n, [low, high, y0]) {
  for (let i = v * 3; i < (v + n) * 3; i += 3) {
    const x = P[i], y = P[i + 1], E = lerp(0.78, 1, smooth((y - 1.38) / 0.08)), z = (P[i + 2] - 0.012) / E, R = Math.hypot(x, z), a = Math.atan2(x, -z), w = Math.abs(a); if (w > 1.35 || y < y0) continue;
    const gap = lerp(low, high, smooth((y - y0) / (1.52 - y0))) * smooth((y - y0) / 0.05), d = (Math.sign(a) * gap * 0.5 * smooth((1.35 - w) / 1.2)) / Math.max(R, 0.06), r = R + 0.007 * smooth((0.035 - w * R) / 0.03), c = Math.cos(d), s = Math.sin(d), nx = N[i], nz = N[i + 2];
    P[i] = Math.sin(a + d) * r; P[i + 2] = 0.012 - Math.cos(a + d) * r * E; N[i] = nx * c - nz * s; N[i + 2] = nx * s + nz * c;
  }
}
export function assemble(lib, parts, lod, worn = []) {
  const src = parts.map(p => ({ p, g: lib[`${p.name}.${lod}`] })).filter(q => q.g && !(lod && q.p.near)); let nv = 0, ni = 0; for (const { g } of [...src, ...worn]) { nv += g.attributes.position.count; ni += g.index.count; }
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), C = new Uint8Array(nv * 4), M = new Uint8Array(nv * 4), SI = new Uint16Array(nv * 4), SW = new Uint8Array(nv * 4), I = nv < 65536 ? new Uint16Array(ni) : new Uint32Array(ni); let v = 0, k = 0;
  for (const { p, g } of src) {
    const a = g.attributes, n = a.position.count, pa = a.position.array, inf = a.info.array; P.set(pa, v * 3); N.set(a.normal.array, v * 3); U.set(a.uv.array, v * 2); SI.set(a.skinIndex.array, v * 4); SW.set(a.skinWeight.array, v * 4);
    if (p.warp) for (let i = v; i < v + n; i++) { const q = p.warp(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); P[i * 3] = q[0]; P[i * 3 + 1] = q[1]; P[i * 3 + 2] = q[2]; }
    if (p.puff) for (let i = v; i < v + n; i++) { const y = P[i * 3 + 1], k = p.puff * smooth((1.44 - y) / 0.10) * smooth((y - 0.16) / 0.10) * smooth((0.575 - Math.abs(P[i * 3])) / 0.08); for (let j = 0; j < 3; j++) P[i * 3 + j] += N[i * 3 + j] * k; }
    if (p.open) unzip(P, N, v, n, p.open);
    if (p.over) { const key = p.name + lod + p.over + (p.puff || ''), c = !p.warp && FIT.get(key); if (c) { P.set(c[0], v * 3); SI.set(c[1], v * 4); SW.set(c[2], v * 4); } else { skirt(P, SI, SW, v, n, lib[`${p.over[0]}.${lod}`], drapeMats(p.over[1]), inf, p.over[2]); if (!p.warp) FIT.set(key, [P.slice(v * 3, (v + n) * 3), SI.slice(v * 4, (v + n) * 4), SW.slice(v * 4, (v + n) * 4)]); } }
    if (p.under) press(P, SI, SW, v, n, lib[`${p.under[0]}.${lod}`], drapeMats(p.under[1]));
    if (p.turn) { const [an, sc, out = 0] = p.turn, c = Math.cos(an), s = Math.sin(an); for (let i = v; i < v + n; i++) { const y = P[i * 3 + 1] - EAR[0], z = P[i * 3 + 2] - EAR[1], ny = N[i * 3 + 1], nz = N[i * 3 + 2]; P[i * 3] *= sc; P[i * 3 + 1] = EAR[0] + (y * c - z * s) * sc + out * s; P[i * 3 + 2] = EAR[1] + (y * s + z * c) * sc - out * c; N[i * 3 + 1] = ny * c - nz * s; N[i * 3 + 2] = ny * s + nz * c; } }
    for (let i = 0; i < n; i++) { const o = (v + i) * 4, r = p.paint(inf[i * 4], pa[i * 3], pa[i * 3 + 1], pa[i * 3 + 2], inf[i * 4 + 2] / 255, inf[i * 4 + 3] / 255); for (let j = 0; j < 3; j++) C[o + j] = enc(Math.sqrt(Math.min(1, r.c[j]))); C[o + 3] = inf[i * 4 + 1]; M[o] = enc(r.f[0]); M[o + 1] = enc(r.f[1]); M[o + 2] = enc(r.f[2] / 8); M[o + 3] = enc(r.f[3]); }
    let ix = g.index.array; const gone = p.open ? p.open[3] : p.drop ? [p.drop] : null; if (gone) ix = ix.filter((_, i) => { const t = i - (i % 3), a = ix[t], b = ix[t + 1], c = ix[t + 2]; if (gone.includes(inf[a * 4])) return false; if (!p.open || pa[a * 3 + 1] < p.open[2] || pa[a * 3 + 2] > -0.01) return true; const l = Math.min(pa[a * 3], pa[b * 3], pa[c * 3]), r = Math.max(pa[a * 3], pa[b * 3], pa[c * 3]); return !(l < -1e-4 && r > 1e-4); }); /* whatever still spans the opening (lining, collar) goes too */ if (p.cut) { const ok = i => p.cut(pa[i * 3], pa[i * 3 + 1], pa[i * 3 + 2]), out = []; for (let i = 0; i < ix.length; i += 3) if (ok(ix[i]) && ok(ix[i + 1]) && ok(ix[i + 2])) out.push(ix[i], ix[i + 1], ix[i + 2]); ix = out; } if (p.keep) { const ok = i => p.keep(pa[i * 3], pa[i * 3 + 1], pa[i * 3 + 2]), out = []; for (let i = 0; i < ix.length; i += 3) if (ok(ix[i]) || ok(ix[i + 1]) || ok(ix[i + 2])) out.push(ix[i], ix[i + 1], ix[i + 2]); ix = out; }
    if (p.mirror) { for (let i = v; i < v + n; i++) { P[i * 3] *= -1; N[i * 3] *= -1; for (let j = 0; j < 4; j++) SI[i * 4 + j] = flip[SI[i * 4 + j]]; } for (let i = 0; i < ix.length; i += 3) { I[k++] = ix[i] + v; I[k++] = ix[i + 2] + v; I[k++] = ix[i + 1] + v; } } else for (let i = 0; i < ix.length; i++) I[k++] = ix[i] + v;
    v += n;
  }
  // what somebody wears or carries is part of the same mesh, each piece on a bone of its own: one draw call per person instead of up to six
  for (const { g, bone } of worn) { const a = g.attributes, n = a.position.count; P.set(a.position.array, v * 3); N.set(a.normal.array, v * 3); U.set(a.uv.array, v * 2); C.set(a.color.array, v * 4); M.set(a.mat.array, v * 4); for (let i = v; i < v + n; i++) { SI[i * 4] = bone; SW[i * 4] = 255; } for (const i of g.index.array) I[k++] = i + v; v += n; }
  const G = new THREE.BufferGeometry(), A = (key, array, size, norm = false) => G.setAttribute(key, new THREE.BufferAttribute(array, size, norm)); A('position', P, 3); A('normal', N, 3); A('uv', U, 2); A('color', C, 4, true); A('mat', M, 4, true); A('skinIndex', SI, 4); A('skinWeight', SW, 4, true); G.setIndex(new THREE.BufferAttribute(k < ni ? I.slice(0, k) : I, 1)); return G;
}
