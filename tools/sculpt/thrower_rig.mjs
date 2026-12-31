// Body plan of the thrower. The rest pose IS the title picture (left arm raised, ball in the palm), so the most looked-at frame needs no deformation at all.
// Model space: standing point at the origin, metres, Y up, facing -Z, right = +X. Plain numbers only, the game gets them through the .bin meta.
// He leans back into the slope with bent knees (hips and feet in front of the head): that is what the clip shows and what puts chest, thighs and boots into the picture.
export const V = { add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len: a => Math.hypot(a[0], a[1], a[2]), cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] };
V.norm = a => V.mul(a, 1 / (V.len(a) || 1)); V.mad = (a, b, s) => V.add(a, V.mul(b, s));
const { add, sub, mul, dot, len, cross, mix, norm, mad } = V, D = Math.PI / 180;

export const BALL = 0.052;
/** eyes of the title picture (portrait) and where they look */
export const EYE = [0, 1.66, 0.06], PITCH = -30 * D;
const F = [0, Math.sin(PITCH), -Math.cos(PITCH)], U = [0, Math.cos(PITCH), Math.sin(PITCH)], R = [1, 0, 0];
export const BALL0 = add(mad(EYE, F, 0.56), [0.002, 0.003, 0]);

// ---- hand space: origin at the wrist, +Y along the hand, +Z out of the palm, thumb at -X (left hand) ----------------------------------------
const TILT = -15 * D, LEAN = 14 * D; // the hand leans to the right in the picture and away from the eyes: the ball lies in it
const U1 = add(mul(U, Math.cos(LEAN)), mul(F, Math.sin(LEAN))), N1 = add(mul(F, -Math.cos(LEAN)), mul(U, Math.sin(LEAN)));
export const HAND = { x: norm(add(mul(R, Math.cos(TILT)), mul(U1, Math.sin(TILT)))), y: norm(add(mul(R, -Math.sin(TILT)), mul(U1, Math.cos(TILT)))), z: N1 };
export const PALM = [0.003, 0.1150, 0.0760]; // ball centre in hand space
export const toModel = (o, p, h = HAND) => add(o, add(add(mul(h.x, p[0]), mul(h.y, p[1])), mul(h.z, p[2])));
export const WRIST = sub(BALL0, sub(toModel([0, 0, 0], PALM), [0, 0, 0]));

/** r: radius of finger + lining, L: phalanx lengths, tip: where the finger tip shows around the ball (degrees in the palm plane, 90 = along the hand), spread: open hand */
export const FINGERS = {
  index: { mcp: [-0.0345, 0.0990, 0.0005], L: [0.0525, 0.0320, 0.0225], r: [0.0135, 0.0118, 0.0106], tip: 118, spread: 13 },
  middle: { mcp: [-0.0090, 0.1040, -0.0035], L: [0.0570, 0.0355, 0.0235], r: [0.0138, 0.0120, 0.0108], tip: 85, spread: 2 },
  ring: { mcp: [0.0165, 0.0985, -0.0025], L: [0.0535, 0.0330, 0.0230], r: [0.0130, 0.0114, 0.0102], tip: 53, spread: -10 },
  little: { mcp: [0.0400, 0.0870, 0.0030], L: [0.0440, 0.0265, 0.0210], r: [0.0118, 0.0104, 0.0094], tip: 21, spread: -23 },
};
export const LEATHER = 0.0024; // leather between finger and ball
/** joints of a finger that lies around the ball */
function wrap(f) {
  const c = PALM, m = norm(sub(f.mcp, c)), a = f.tip * D; let best = null; // slide the tip along its direction until the bones fit
  for (let th = 30; th < 150; th += 0.25) { const t = [Math.sin(th * D) * Math.cos(a), Math.sin(th * D) * Math.sin(a), -Math.cos(th * D)]; const axis = norm(cross(m, t)), side = norm(cross(axis, m)); const pts = [f.mcp]; let ang = 0; for (let k = 0; k < 3; k++) { const Rn = BALL + LEATHER + f.r[Math.min(k + 1, 2)] + 0.0004, p0 = pts[k], r0 = len(sub(p0, c)); // next joint at distance Rn from the ball centre and L from the last one
      const cs = Math.min(1, Math.max(-1, (r0 * r0 + Rn * Rn - f.L[k] ** 2) / (2 * r0 * Rn))); ang += Math.acos(cs); pts.push(add(c, add(mul(m, Rn * Math.cos(ang)), mul(side, Rn * Math.sin(ang))))); } const err = len(sub(norm(sub(pts[3], c)), t)); if (!best || err < best.err) best = { err, pts, axis }; }
  return best;
}
const G = {}, O = {}, AX = {}, AO = {};
for (const [k, f] of Object.entries(FINGERS)) { const w = wrap(f); G[k] = w.pts; AX[k] = w.axis; const s = f.spread * D, n = norm([-Math.sin(s), Math.cos(s), 0.08]), p = [f.mcp]; for (let i = 0; i < 3; i++) p.push(mad(p[i], n, f.L[i])); O[k] = p; AO[k] = norm(cross(n, [0, 0, 1])); }
// thumb: metacarpal, two phalanges. Stands beside the ball, nearly straight, pointing up in the picture
FINGERS.thumb = { L: [0.0560, 0.0490, 0.0360], r: [0.0185, 0.0163, 0.0146, 0.0132] };
{ const L = FINGERS.thumb.L, c = [-0.0270, 0.0260, 0.0110], a = mad(c, norm([-0.0360, 0.0390, 0.0240]), L[0]); const on = (p, d, L, r) => { let q = mad(p, norm(d), L); for (let i = 0; i < 12; i++) { const v = sub(q, PALM), R0 = BALL + LEATHER + r + 0.0006; if (len(v) < R0) q = mad(PALM, norm(v), R0); q = mad(p, norm(sub(q, p)), L); } return q; }; const b = on(a, [-0.0085, 0.0400, 0.0085], L[1], 0.0146), t = on(b, [0.0040, 0.0310, 0.0060], L[2], 0.0132); G.thumb = [c, a, b, t];
  const oa = mad(c, norm([-0.0370, 0.0320, 0.0190]), L[0]), ob = mad(oa, norm([-0.0290, 0.0420, 0.0120]), L[1]), ot = mad(ob, norm([-0.0230, 0.0420, 0.0100]), L[2]); O.thumb = [c, oa, ob, ot]; const ax = (q, b) => norm(cross(sub(q[2], q[0]), sub(b, q[1]))); AX.thumb = ax(G.thumb, PALM); AO.thumb = ax(O.thumb, add(PALM, [0.02, 0.03, 0.03])); }
export const GRIP = G, OPEN = O, AXG = AX, AXO = AO, NAMES = ['thumb', 'index', 'middle', 'ring', 'little'];

// ---- arms ----------------------------------------------------------------------------------------------------------------------------------
export const UPPER = 0.325, FORE = 0.285;
/** elbow between shoulder s and wrist w, pole = direction the elbow points to */
export function elbow(s, w, pole, a = UPPER, b = FORE) { const d = sub(w, s), L = Math.min(len(d), a + b - 1e-4), u = norm(d); const p = norm(mad(pole, u, -dot(pole, u))); const c = (a * a + L * L - b * b) / (2 * a * L); return add(s, add(mul(u, a * c), mul(p, a * Math.sqrt(Math.max(0, 1 - c * c))))); }
export const SL = [-0.200, 1.378, 0.040], SR = [0.200, 1.378, 0.040], POLE_L = [-0.42, -1, 0.28], POLE_R = [0.55, -0.35, 1];
/** second simulated shape: arm nearly straight, forward and down (swing, catch) */
export const REACH = add(SL, mul(norm([0.24, -0.40, -0.86]), 0.578)), REL = elbow(SL, REACH, POLE_L);
export const EL = elbow(SL, WRIST, POLE_L), WR = [0.345, 0.930, -0.215], ER = elbow(SR, WR, POLE_R);
/** right hand hangs relaxed, half curled: palm to the thigh, thumb forward. axes in model space */
const ry = norm([-0.10, -0.60, -0.79]), rz0 = [-0.93, -0.22, 0.10], rz = norm(mad(rz0, ry, -dot(rz0, ry)));
export const HANDR = { y: ry, z: rz, x: cross(ry, rz) }; // mirrored hand: thumb at +x'
/** the right hand is the left one in a mirror: x' = -x in hand space */
export const toRight = p => add(WR, add(add(mul(HANDR.x, -p[0]), mul(HANDR.y, p[1])), mul(HANDR.z, p[2])));

/** direction wrist -> elbow seen from the hand (both in left-hand space) */
const inHand = (h, v, k = 1) => [dot(v, h.x) * k, dot(v, h.y), dot(v, h.z)];
export const FOREL = inHand(HAND, norm(sub(EL, WRIST))), FORER = inHand(HANDR, norm(sub(ER, WR)), -1);

const bones = [], at = {}; const bone = (name, parent, p, extra = {}) => { bones.push({ name, parent, at: p.map(v => +v.toFixed(5)), ...extra }); at[name] = p; };
bone('hips', null, [0, 0.93, -0.095]); bone('spine', 'hips', [0, 1.09, -0.070]); bone('chest', 'spine', [0, 1.27, -0.020]); bone('neck', 'chest', [0, 1.450, 0.100]);
bone('clavL', 'chest', [-0.035, 1.405, 0.035]); bone('upperL', 'clavL', SL); bone('lowerL', 'upperL', EL); bone('handL', 'lowerL', WRIST);
bone('clavR', 'chest', [0.035, 1.405, 0.035]); bone('upperR', 'clavR', SR); bone('lowerR', 'upperR', ER); bone('handR', 'lowerR', WR);
for (const n of NAMES) for (let i = 0; i < 3; i++) bone(n + i + 'L', i ? n + (i - 1) + 'L' : 'handL', toModel(WRIST, G[n][i]));
for (const n of NAMES) for (let i = 0; i < 3; i++) bone(n + i + 'R', i ? n + (i - 1) + 'R' : 'handR', toRight(G[n][i]));
for (const [s, k] of [['L', -1], ['R', 1]]) { bone('thigh' + s, 'hips', [0.098 * k, 0.880, -0.105]); bone('shin' + s, 'thigh' + s, [0.124 * k, 0.492, -0.345]); bone('foot' + s, 'shin' + s, [0.145 * k, 0.024, -0.560]); }
export const SPEC = { bones, chains: { armL: { bones: ['upperL', 'lowerL', 'handL'], pole: POLE_L }, armR: { bones: ['upperR', 'lowerR', 'handR'], pole: POLE_R }, legL: { bones: ['thighL', 'shinL', 'footL'], pole: [-0.12, 0.2, -1] }, legR: { bones: ['thighR', 'shinR', 'footR'], pole: [0.12, 0.2, -1] } } };
export const AT = at;
const fx = v => (Array.isArray(v) ? v.map(fx) : +v.toFixed(5)), fo = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fx(v)]));
export const META = { spec: SPEC, ball: BALL, ball0: fx(BALL0), eye: EYE, pitch: +PITCH.toFixed(5), hand: fo(HAND), palm: PALM, handR: fo(HANDR), grip: fo(G), open: fo(O), axG: fo(AX), axO: fo(AO), names: NAMES, reach: [+len(sub(WRIST, SL)).toFixed(4), 0.578] };
