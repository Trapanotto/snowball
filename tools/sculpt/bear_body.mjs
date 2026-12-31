// Signed distance model of an adult brown bear: skin surface without fur. World space: faces -Z, right side is x > 0, soles on y = 0.
import { E, L, field, smin } from './bear_lib.mjs';
import { noise3, fbm3, clamp, smooth, norm, cross, sub, add, mul } from './sdf.mjs';
import { BEAR, JAW_OPEN } from '../../src/actors/bear/spec.js';
export const J = Object.fromEntries(BEAR.bones.map(b => [b.name, b.at]));

// ---- head: built in its own frame, x right, y up, f forward (metres from the atlas) -------------------------------------------
export const HEAD = { o: J.head, pitch: -0.30, s: 1.09 }; const cp = Math.cos(HEAD.pitch), sp = Math.sin(HEAD.pitch), hs = HEAD.s;
/** head frame -> world */
export const H = (x, y, f) => [x * hs + HEAD.o[0], HEAD.o[1] + (y * cp + f * sp) * hs, HEAD.o[2] + (y * sp - f * cp) * hs];
export const toH = (x, y, z) => { y -= HEAD.o[1]; z -= HEAD.o[2]; return [x / hs, (y * cp + z * sp) / hs, (y * sp - z * cp) / hs]; };
/** the muzzle was laid out long and is pushed together along f: layout -> head frame and back */
export const g = f => (f > 0.2 ? 0.2 + (f - 0.2) * 0.78 : f), gi = f => (f > 0.2 ? 0.2 + (f - 0.2) / 0.78 : f);
export const TMJ = [0, -0.038, 0.084]; // jaw hinge in the head frame
const ca = Math.cos(JAW_OPEN), sa = Math.sin(JAW_OPEN);
/** closed jaw frame -> opened position (head frame) */
export const jawOpen = (x, y, f) => { y -= TMJ[1]; f -= TMJ[2]; return [x, TMJ[1] + y * ca - f * sa, TMJ[2] + y * sa + f * ca]; };
const jawClose = (x, y, f) => { y -= TMJ[1]; f -= TMJ[2]; return [x, TMJ[1] + y * ca + f * sa, TMJ[2] - y * sa + f * ca]; };
export const EYE = [0.0585, 0.0225, 0.2230], EYE_R = 0.0140, EYE_DIR = norm([0.60, 0.08, 0.80]);

const basis = (u, n) => { const N = norm(n), U = norm(sub(u, mul(N, u[0] * N[0] + u[1] * N[1] + u[2] * N[2]))), W = cross(U, N); return [...W, ...U, ...N]; }; // columns: width, up, normal
export const EAR = { base: [0.099, 0.080, 0.030], up: norm([0.62, 0.78, -0.16]), n: norm([0.40, -0.10, 0.90]), h: 0.032, r: [0.046, 0.044, 0.024] }; export const EAR_M = basis(EAR.up, EAR.n);
const earN = [EAR_M[6], EAR_M[7], EAR_M[8]], earU = [EAR_M[3], EAR_M[4], EAR_M[5]], earC = add(EAR.base, mul(earU, EAR.h));
const eyeM = basis([0, 1, 0], EYE_DIR);

const skull = field([
  E([0, 0.018, 0.062], [0.117, 0.096, 0.119], 0.03), // cranium
  E([0, 0.026, 0.132], [0.090, 0.050, 0.070], 0.04), // forehead: a flat slope down to the eyes, not a dome
  E([0.063, 0.035, 0.072], [0.065, 0.072, 0.094], 0.04), // temporalis
  E([0.094, -0.026, 0.118], [0.058, 0.066, 0.098], 0.06, [0, 0.30, 0]), // zygoma and cheek fat
  E([0.084, -0.076, 0.078], [0.054, 0.070, 0.090], 0.06), // masseter
  E([0.050, 0.041, 0.194], [0.036, 0.016, 0.032], 0.03, [0, 0, -0.25]), // brow
  L([0, -0.002, 0.195], [0, -0.013, g(0.358)], 0.053, 0.042, 0.032), // nasal bridge
  L([0.030, -0.026, 0.205], [0.024, -0.031, g(0.352)], 0.047, 0.039, 0.03), // side walls of the muzzle
  L([0.056, -0.066, 0.160], [0.031, -0.0605, g(0.350)], 0.027, 0.0285, 0.022), // flews hang over the lower lip
  E([0, -0.038, g(0.363)], [0.036, 0.029, 0.017], 0.014), // premaxilla
  E([0.060, -0.014, 0.205], [0.034, 0.030, 0.052], 0.035), // under the eye
  E([0, 0.022, 0.196], [0.031, 0.029, 0.040], 0.03), // glabella
  // eye: socket hollow, lids, slit
  E(add(EYE, mul(EYE_DIR, 0.017)), [0.025, 0.016, 0.012], 0.018, eyeM, -1), E(EYE, [0.0185, 0.0170, 0.0170], 0.012, eyeM), E(add(EYE, mul(EYE_DIR, 0.0125)), [0.0126, 0.0076, 0.0120], 0.003, eyeM, -1),
  // ear: thick rounded cup
  E(earC, EAR.r, 0.026, EAR_M), E(add(earC, add(mul(earN, 0.026), mul(earU, 0.004))), [0.030, 0.029, 0.020], 0.012, EAR_M, -1),
  // palate
  E([0, -0.074, g(0.278)], [0.025, 0.030, 0.066], 0.012, null, -1),
]);
const jaw = field([
  E([0.070, -0.082, 0.100], [0.044, 0.050, 0.066], 0.04), // angle
  L([0.044, -0.090, 0.130], [0.013, -0.082, g(0.316)], 0.034, 0.023, 0.03), // mandible
  E([0, -0.082, g(0.322)], [0.029, 0.024, 0.025], 0.025), // chin
  L([0, -0.100, 0.110], [0, -0.091, g(0.300)], 0.042, 0.024, 0.04), // floor
  E([0, -0.050, g(0.255)], [0.024, 0.024, 0.069], 0.012, null, -1), // tongue bed
]);
/** head without neck, mouth open */
export const headF = (x, y, z) => { const p = toH(x, y, z); const a = skull(p[0], p[1], p[2]); const q = jawClose(p[0], p[1], p[2]); const b = jaw(q[0], q[1], q[2]); const k = 0.004 + 0.060 * smooth(0.205, 0.105, p[2]); return smin(a, b, k) * hs; };

/** distances to skull and lower jaw separately (head frame, right side) */
export const headParts = p => { const q = jawClose(p[0], p[1], p[2]); return [skull(p[0], p[1], p[2]), jaw(q[0], q[1], q[2])]; };

// ---- paws ------------------------------------------------------------------------------------------------------------------
const yaw = (c, a) => (x, z) => { const u = x - c[0], w = z - c[1], s = Math.sin(a), q = Math.cos(a); return [c[0] + u * q + w * s, c[1] - u * s + w * q]; };
const TX = [-0.066, -0.0335, 0.001, 0.0355, 0.065], TF = [0.048, 0.071, 0.078, 0.069, 0.042];
export const FP = { c: [J.handR[0], J.handR[2]], a: -0.13 }, HP = { c: [J.footR[0], J.footR[2]], a: 0.14 }; // front paws turn in, hind paws out
const fp = field([
  E([0.187, 0.053, -0.446], [0.084, 0.049, 0.090], 0.03), E([0.187, 0.034, -0.400], [0.064, 0.036, 0.054], 0.03), L([0.187, 0.150, -0.386], [0.187, 0.074, -0.428], 0.063, 0.060, 0.03),
  ...TX.map((x, i) => E([0.187 + x, 0.032, -0.455 - TF[i]], [0.0185, 0.024, 0.036], 0.014)), ...TX.slice(1).map((x, i) => L([0.187 + (x + TX[i]) / 2, 0.056, -0.500 - TF[i] * 0.45], [0.187 + (x + TX[i]) / 2, 0.030, -0.500 - TF[i]], 0.004, 0.005, 0.012, -1)),
]);
const hp = field([
  E([0.172, 0.052, 0.588], [0.054, 0.052, 0.064], 0.03), E([0.178, 0.052, 0.495], [0.065, 0.050, 0.140], 0.04), E([0.183, 0.046, 0.420], [0.072, 0.043, 0.074], 0.03),
  ...TX.map((x, i) => E([0.184 + x, 0.031, 0.382 - TF[i] * 0.62], [0.0178, 0.023, 0.031], 0.013)), ...TX.slice(1).map((x, i) => L([0.184 + (x + TX[i]) * 0.5, 0.052, 0.370 - TF[i] * 0.4], [0.184 + (x + TX[i]) * 0.5, 0.028, 0.370 - TF[i] * 0.62], 0.004, 0.005, 0.012, -1)),
]);
/** toe tips and directions for the claws: { p, d } in world space */
export const claws = (hind = false) => TX.map((x, i) => { const P = hind ? HP : FP, un = yaw(P.c, -P.a); const c = hind ? [0.184 + x, 0.041, 0.382 - TF[i] * 0.62 - 0.021] : [0.187 + x, 0.043, -0.455 - TF[i] - 0.024]; const q = un(c[0], c[2]); const u = Math.sin(x * 2.2), w = -Math.cos(x * 2.2), C = Math.cos(P.a), D = Math.sin(P.a); return { p: [q[0], c[1], q[1]], d: [u * C - w * D, 0, u * D + w * C] }; });

// ---- trunk and limbs -------------------------------------------------------------------------------------------------------
const scap = basis(sub([0.105, 1.03, -0.25], [0.19, 0.735, -0.53]), [1, 0.25, 0.10]);
const body = field([
  E([0, 0.768, -0.12], [0.268, 0.312, 0.47], 0.08), // rib cage
  E([0, 0.680, 0.205], [0.302, 0.298, 0.40], 0.12), // belly
  E([0, 0.868, 0.210], [0.208, 0.175, 0.44], 0.10), // loin
  E([0, 0.838, 0.540], [0.236, 0.228, 0.32], 0.10), // rump
  E([0, 0.990, -0.325], [0.135, 0.150, 0.25], 0.12), // hump
  E([0.150, 0.880, -0.385], [0.150, 0.240, 0.084], 0.07, scap), // shoulder blade with its muscles
  E([0.200, 0.735, -0.505], [0.100, 0.130, 0.116], 0.07), // point of the shoulder
  L([0.195, 0.74, -0.510], [0.208, 0.49, -0.345], 0.132, 0.106, 0.06), // upper arm
  E([0.214, 0.610, -0.305], [0.088, 0.160, 0.118], 0.06, [0.18, 0, 0]), // triceps
  E([0, 0.655, -0.510], [0.170, 0.165, 0.150], 0.10), // brisket
  L([0, 0.920, -0.40], [0, 0.930, -0.68], 0.198, 0.142, 0.08), // neck, upper
  L([0, 0.785, -0.45], [0, 0.812, -0.71], 0.200, 0.140, 0.09), // neck, lower
  L([0.080, 0.880, -0.70], [0.170, 0.765, -0.50], 0.095, 0.110, 0.08), // neck side
  L([0.207, 0.485, -0.342], [0.188, 0.160, -0.385], 0.103, 0.064, 0.05), // forearm
  E([0.208, 0.395, -0.322], [0.080, 0.120, 0.084], 0.05), // forearm flexors
  E([0.210, 0.510, -0.268], [0.046, 0.062, 0.048], 0.04), // elbow
  E([0.164, 0.645, 0.475], [0.142, 0.250, 0.215], 0.08, [-0.32, 0, 0]), // thigh
  E([0.132, 0.810, 0.580], [0.128, 0.155, 0.205], 0.08), // gluteals
  L([0.172, 0.620, 0.450], [0.192, 0.415, 0.380], 0.152, 0.110, 0.07), // above the knee
  L([0.148, 0.690, 0.680], [0.184, 0.420, 0.525], 0.110, 0.078, 0.07), // hamstrings
  L([0.192, 0.405, 0.388], [0.174, 0.140, 0.542], 0.100, 0.069, 0.05), // shank
  E([0.188, 0.330, 0.490], [0.070, 0.110, 0.074], 0.05, [-0.45, 0, 0]), // calf
  L([0.174, 0.145, 0.552], [0.172, 0.060, 0.590], 0.064, 0.053, 0.04), // hock, heel
  E([0.205, 0.560, 0.290], [0.070, 0.115, 0.130], 0.09), // flank fold
  L([0, 0.895, 0.805], [0, 0.795, 0.885], 0.050, 0.034, 0.04), // tail
]);
const HC = H(0, 0, 0.17);
/** the whole animal */
export function bearF(x, y, z) {
  // nothing alive is symmetric: bend space a little, then mirror
  const wx = noise3(x * 1.7 + 3.1, y * 1.7, z * 1.7) * 0.007, wy = noise3(x * 1.9, y * 1.9 + 7.7, z * 1.9) * 0.006; const near = clamp((y - 0.10) / 0.12); x += wx * near; y += wy * near; const X = Math.sqrt(x * x + 6e-5);
  let d = body(X, y, z);
  const hx = X - HC[0], hy = y - HC[1], hz = z - HC[2]; if (hx * hx + hy * hy + hz * hz < 0.36 * 0.36) { const h = headF(X, y, z); const f = toH(X, y, z)[2]; d = smin(d, h, 0.02 + 0.05 * smooth(0.16, 0.02, f)); }
  if (y < 0.30) { if (z < 0) { const q = FY(X, z); d = smin(d, fp(q[0], y, q[1]), 0.03); } else { const q = HY(X, z); d = smin(d, hp(q[0], y, q[1]), 0.03); } d = -smin(-d, y - 0.003 - 0.004 * clamp((0.05 - Math.abs(d)) / 0.05), 0.014); }
  if (d > 0.05 || d < -0.05) return d;
  const face = clamp((-z - 0.70) / 0.08); const a = 1 - face * 0.80; return d - (fbm3(x * 6.5, y * 6.5, z * 6.5, 3) * 0.0060 + noise3(x * 19, y * 19, z * 19) * 0.0013) * a * clamp(y / 0.15);
}
const FY = yaw(FP.c, FP.a), HY = yaw(HP.c, HP.a);
