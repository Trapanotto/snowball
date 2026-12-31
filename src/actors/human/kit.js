// Pose building without garbage: two-bone IK along single chains, feet placed by their sole, hands by direction + palm, gaze, grips, noise.
// Conventions (see rig.js): down-pointing bones swing forward (-Z) for +x, the spine leans forward for -x, +y turns left, knees bend with -x.
import * as THREE from 'three/webgpu';
import { basisQuat } from '../rig.js';
import { HUMAN } from './spec.js';
const V = THREE.Vector3, Q = THREE.Quaternion; const v = Array.from({ length: 20 }, () => new V()), q = Array.from({ length: 8 }, () => new Q()), e = new THREE.Euler(); const X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1);
export const sin = Math.sin, cos = Math.cos, PI = Math.PI, TAU = Math.PI * 2;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** rises from a to b, falls from c to d */
export const pulse = (x, a, b, c, d) => ss(a, b, x) * (1 - ss(c, d, x));
/** smooth aimless motion, -1..1; s separates channels and people */
export const wob = (t, s = 0) => sin(t + s * 6.1) * 0.55 + sin(t * 1.73 + s * 12.7 + 1) * 0.3 + sin(t * 2.91 + s * 4.3 + 2) * 0.15;
/** a value that holds still and then moves on, like people shifting attention: -1..1, period in seconds */
export const hop = (t, s = 0, period = 2.6, move = 0.45) => { const k = t / period + s * 17.3, i = Math.floor(k), f = clamp((k - i) * period / move), r = n => { const x = sin(n * 127.1 + s * 311.7) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; }; return lerp(r(i - 1), r(i), f * f * (3 - 2 * f)); };

const I = {}; HUMAN.bones.forEach((b, i) => { I[b.name] = i; }); const A = HUMAN.bones.map(b => new V(...b.at));
const HAND_D = { R: new V(0.696, -0.711, -0.099).normalize(), L: new V(-0.696, -0.711, -0.099).normalize() }, HAND_N = { R: new V(-0.711, -0.696, 0).normalize(), L: new V(0.711, -0.696, 0).normalize() }, HAND_T = { R: new V().crossVectors(HAND_D.R, HAND_N.R).normalize(), L: new V().crossVectors(HAND_N.L, HAND_D.L).normalize() };
const FORE = { R: A[I.handR].clone().sub(A[I.lowerArmR]).normalize(), L: A[I.handL].clone().sub(A[I.lowerArmL]).normalize() };
const SOLE = { R: new V(0.1235, 0, -0.045), L: new V(-0.1235, 0, -0.045) }, ANKLE = { R: A[I.footR].clone().sub(SOLE.R), L: A[I.footL].clone().sub(SOLE.L) };
export const side = s => (s === 'R' ? 1 : -1);
/** orientation of the frame (a, p made square to it). basisQuat of rig.js builds the rest frame anew every time; for 26 people that was a tenth of a millisecond, so here it is kept */
const FM = new THREE.Matrix4(), frame = (a, p, out) => { const x = v[15].copy(a).normalize(), y = v[16].copy(p).addScaledVector(x, -p.dot(x)); if (y.lengthSq() < 1e-6) { y.set(x.y, -x.x, 0.01); y.addScaledVector(x, -y.dot(x)); } y.normalize(); return out.setFromRotationMatrix(FM.makeBasis(x, y, v[17].crossVectors(x, y))); };
const restInv = (a, p) => frame(a, p, new Q()).invert(), HAND_I = { R: restInv(HAND_D.R, HAND_N.R), L: restInv(HAND_D.L, HAND_N.L) }, LIMB_I = new WeakMap(); const limb = c => { let r = LIMB_I.get(c); if (!r) LIMB_I.set(c, (r = [restInv(c.u0, c.pole), restInv(c.l0, c.pole)])); return r; };

/** world transform of bone i (ancestors only) */
export function up(P, i) { const p = P.rig.parent[i]; if (p < 0) { P.P[i].copy(P.rig.off[i]).add(P.pos); P.W[i].copy(P.q[i]); return P; } up(P, p); P.P[i].copy(P.rig.off[i]).applyQuaternion(P.W[p]).add(P.P[p]); P.W[i].multiplyQuaternions(P.W[p], P.q[i]); return P; }
/** hips: position offset, then yaw / pitch / roll. Remembers the yaw: gaze is given in model space */
export const root = (P, x, y, z, rx = 0, ry = 0, rz = 0) => { P.pos.set(x, y + (P.lift || 0), z); P.q[0].setFromEuler(e.set(rx, ry, rz, 'YXZ')); P.yaw = ry; return P; };
/** two bone IK: end joint to (x, y, z), middle joint towards the pole direction (model space) */
export function ik(P, name, x, y, z, px, py, pz) {
  const c = P.rig.chains[name]; up(P, c.a); const o = P.P[c.a], d = v[0].set(x, y, z).sub(o), L = clamp(d.length(), Math.abs(c.lu - c.ll) + 1e-3, (c.lu + c.ll) * 0.9992); d.normalize(); const t = v[1].set(px, py, pz); t.addScaledVector(d, -t.dot(d)); if (t.lengthSq() < 1e-6) t.set(0, 0, -1).addScaledVector(d, d.z); t.normalize();
  const ca = clamp((c.lu * c.lu + L * L - c.ll * c.ll) / (2 * c.lu * L), -1, 1), sa = Math.sqrt(1 - ca * ca), u = v[2].copy(d).multiplyScalar(ca).addScaledVector(t, sa).normalize(), m = v[3].copy(o).addScaledVector(u, c.lu), l = v[4].copy(o).addScaledVector(d, L).sub(m).normalize(); const p = P.rig.parent[c.a];
  const F = limb(c); frame(u, t, q[0]).multiply(F[0]); P.q[c.a].copy(P.W[p]).invert().multiply(q[0]); frame(l, t, q[1]).multiply(F[1]); P.q[c.b].copy(q[0]).invert().multiply(q[1]); P.W[c.a].copy(q[0]); P.P[c.b].copy(m); P.W[c.b].copy(q[1]); P.P[c.e].copy(o).addScaledVector(d, L); return P;
}
/** give a bone a model-space orientation (its parent must be up to date) */
const aim = (P, i, W) => { P.q[i].copy(P.W[P.rig.parent[i]]).invert().multiply(W); P.W[i].copy(W); return P; };
export const orient = (P, bone, x, y, z) => { const i = I[bone]; up(P, P.rig.parent[i]); return aim(P, i, q[2].setFromEuler(e.set(x, y, z, 'YXZ'))); };
/** put the middle of a sole at (x, y, z), foot turned by yaw, toes down for pitch > 0; the knee follows the toes, `out` spreads it */
export function foot(P, s, x, y, z, yaw = 0, pitch = 0, roll = 0, out = 0.15, follow = 1) { const W = q[3].setFromEuler(e.set(-pitch, yaw, roll, 'YXZ')), a = v[5].copy(ANKLE[s]).applyQuaternion(W); const g = side(s), k = yaw * follow; ik(P, 'leg' + s, x + a.x, y + a.y + (P.lift || 0), z + a.z, -sin(k) + out * g * cos(k), 0.12, -cos(k) - out * g * sin(k)); return aim(P, I['foot' + s], W); }
/** same, on a surface with its own frame (board, ski): local sole position + yaw inside the frame (B position, BQ orientation) */
export function footOn(P, s, B, BQ, x, y, z, yaw, kx, ky, kz) { const W = q[3].copy(BQ).multiply(q[4].setFromAxisAngle(Y, yaw)), t = v[5].set(x, y, z).applyQuaternion(BQ).add(B), a = v[6].copy(ANKLE[s]).applyQuaternion(W); ik(P, 'leg' + s, t.x + a.x, t.y + a.y, t.z + a.z, kx, ky, kz); return aim(P, I['foot' + s], W); }
/** hand: `grip` true puts the hollow of the hand at (x, y, z), otherwise the wrist. d = where the fingers point, n = where the palm faces, p = elbow direction */
export function hand(P, s, x, y, z, dx, dy, dz, nx, ny, nz, px, py, pz, grip = true, twist = 0.5) {
  const D = v[7].set(dx, dy, dz).normalize(), N = v[8].set(nx, ny, nz); N.addScaledVector(D, -N.dot(D)).normalize(); frame(D, N, q[5]).multiply(HAND_I[s]); if (grip) { x -= D.x * 0.085 + N.x * 0.032; y -= D.y * 0.085 + N.y * 0.032; z -= D.z * 0.085 + N.z * 0.032; } ik(P, 'arm' + s, x, y, z, px, py, pz); const f = I['lowerArm' + s], h = I['hand' + s];
  // the forearm rolls with the hand
  const r = q[6].copy(P.W[f]).invert().multiply(q[5]), a = FORE[s]; let w = 2 * Math.atan2(r.x * a.x + r.y * a.y + r.z * a.z, r.w); if (w > PI) w -= TAU; else if (w < -PI) w += TAU; q[7].setFromAxisAngle(a, w * twist); P.q[f].multiply(q[7]); P.W[f].multiply(q[7]); return aim(P, h, q[5]);
}
/** hand given by thumb direction t and palm normal n */
export const handT = (P, s, x, y, z, tx, ty, tz, nx, ny, nz, px, py, pz, twist) => { const g = side(s); return hand(P, s, x, y, z, g * (ny * tz - nz * ty), g * (nz * tx - nx * tz), g * (nx * ty - ny * tx), nx, ny, nz, px, py, pz, true, twist); };
/** hand in the frame of the chest (origin 25 cm below the shoulders, -Z = where the chest faces): gestures follow the body. x counts outwards on both sides */
export function handC(P, s, x, y, z, dx, dy, dz, nx, ny, nz, px = 0.6, py = -1, pz = 0.5, twist) { const c = I.chest, g = side(s); up(P, c); const Q = P.W[c]; const t = v[11].set(x * g, y, z).applyQuaternion(Q).add(P.P[c]), d = v[12].set(dx * g, dy, dz).applyQuaternion(Q), n = v[13].set(nx * g, ny, nz).applyQuaternion(Q), p = v[14].set(px * g, py, pz).applyQuaternion(Q); return hand(P, s, t.x, t.y, t.z, d.x, d.y, d.z, n.x, n.y, n.z, p.x, p.y, p.z, true, twist); }
/** hand holding an object: frame of the object (pos, quaternion), grip = [hollow xyz, d xyz, n xyz] inside it, given for the right hand */
export function hold(P, s, O, OQ, grip, px, py, pz, twist) { const g = side(s), t = v[11].set(grip[0] * g, grip[1], grip[2]).applyQuaternion(OQ).add(O), d = v[12].set(grip[3] * g, grip[4], grip[5]).applyQuaternion(OQ), n = v[13].set(grip[6] * g, grip[7], grip[8]).applyQuaternion(OQ); return hand(P, s, t.x, t.y, t.z, d.x, d.y, d.z, n.x, n.y, n.z, px, py, pz, true, twist); }
/** where such an object hangs on the hand bone, in rest space: [bone, pos, euler] */
export function mountOf(s, grip) { const g = side(s), d = new V(grip[3] * g, grip[4], grip[5]).normalize(), n = new V(grip[6] * g, grip[7], grip[8]); n.addScaledVector(d, -n.dot(d)).normalize(); const W = basisQuat(HAND_D[s], HAND_N[s], d, n, new Q()), w = new V(grip[0] * g, grip[1], grip[2]).addScaledVector(d, -0.085).addScaledVector(n, -0.032); const iq = W.clone().invert(), p = w.negate().applyQuaternion(iq).add(A[I['hand' + s]]), r = new THREE.Euler().setFromQuaternion(iq); return ['hand' + s, p.toArray(), [r.x, r.y, r.z]]; }
/** position of a point fixed to a bone (given in rest space), written to out */
export function pointOn(P, bone, x, y, z, out) { const i = I[bone]; up(P, i); return out.set(x, y, z).sub(A[i]).applyQuaternion(P.W[i]).add(P.P[i]); }
/** bend the back: fwd leans forward, sideR to the right, twist turns left; low = share of the lower back */
export function back(P, fwd, sideR = 0, twist = 0, low = 0.5) { P.r('spine', -fwd * low, twist * 0.42, -sideR * low); P.r('chest', -fwd * (1 - low), twist * 0.58, -sideR * (1 - low)); return P; }
export const jaw = (P, open) => P.r('jaw', -open * 0.34, 0, 0);
export const shrug = (P, l, r = l) => { P.r('clavicleL', 0, 0, -l * 0.35); P.r('clavicleR', 0, 0, r * 0.35); return P; };
/** fingers: 0 relaxed .. 1 fist; thumb: -1 up (away from the fist), 0 relaxed, 1 wrapped around */
export function fingers(P, s, curl = 0.15, thumb = 0) { const g = side(s); P.q[I['fingers' + s]].setFromAxisAngle(Z, -g * curl * 1.42); P.q[I['tips' + s]].setFromAxisAngle(Z, -g * curl * 1.62); const t = P.q[I['thumb' + s]]; if (thumb < 0) t.setFromAxisAngle(HAND_N[s], g * thumb * 0.92); else t.setFromAxisAngle(HAND_T[s], -g * thumb * 0.55).multiply(q[6].setFromAxisAngle(HAND_N[s], g * thumb * 0.25)); return P; }
/** look in a model-space direction; neck and head share the turn, the neck can only do so much */
export function gaze(P, yaw, pitch = 0, roll = 0, share = 0.42) { const c = I.chest; up(P, c); const T = q[2].setFromEuler(e.set(pitch, yaw, roll, 'YXZ')); const a = 2 * Math.acos(clamp(Math.abs(P.W[c].dot(T)), 0, 1)); if (a > 1.5) T.slerp(P.W[c], 1 - 1.5 / a); const n = q[3].copy(P.W[c]).slerp(T, share); up(P, P.rig.parent[I.neck]); aim(P, I.neck, n); return aim(P, I.head, T); }
/** turn the finished pose as a whole about a pivot (flips, tumbling) */
export function spin(P, x, y, z, Rq) { const h = v[9].copy(P.rig.off[0]).add(P.pos).sub(v[10].set(x, y, z)).applyQuaternion(Rq).add(v[10]); P.pos.copy(h).sub(P.rig.off[0]); P.q[0].premultiply(Rq); return P; }
export const eulerQ = (out, x, y, z) => out.setFromEuler(e.set(x, y, z, 'YXZ')); export const axisQ = (out, ax, a) => out.setFromAxisAngle(ax === 'x' ? X : ax === 'y' ? Y : Z, a);
/** arms by joint angles, easier to read than eulers: `down` 0 = rest (45 degrees out), 1 = hanging at the side, negative = raised; fwd swings, bend = elbow, turn = forearm inwards */
export function arm(P, s, down, fwd, bend, turn = 0.15, roll = 0) { const g = side(s); P.r('upperArm' + s, fwd, roll * g, -g * down * 0.72); P.r('lowerArm' + s, bend, turn * g, 0); return P; }
export { I as BONE, V, Q };
/** time line of poses: keys = [[t, fn(P)], ...]; allocation free with two scratch poses kept on the actor */
export function timeline(P, t, a, keys, ease = 1) { let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++; const A0 = keys[i], B0 = keys[i + 1]; const k0 = clamp((t - A0[0]) / (B0[0] - A0[0])), k = lerp(k0, k0 * k0 * (3 - 2 * k0), ease); const S = (a.scratch ??= new P.constructor(P.rig)); S.reset(); S.lift = P.lift; A0[1](S, a); P.reset(); B0[1](P, a); return P.mix(S, k); }
