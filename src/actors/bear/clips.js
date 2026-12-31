// Procedural clips of the bear. A clip writes one pose into P: t = seconds into the clip, A = the actor (A.ground(x, z): snow height above the plane the body stands on).
// Signs: +x lifts the nose and swings a hanging leg forward, +y turns left, +z lifts the right side. The mouth opens with a negative x on the jaw.
import * as THREE from 'three/webgpu';
import { clamp, lerp, smooth, TAU } from '../../core/math.js';
import { BEAR, JAW_OPEN } from './spec.js';
const { sin, cos, PI } = Math; const at = n => BEAR.bones.find(b => b.name === n).at, V = a => new THREE.Vector3(...a);

/** metres travelled and seconds needed per clip cycle at the natural pace */
export const WALK = { stride: 1.28, dur: 1.0 }, RUN = { stride: 3.1, dur: 0.46 };
/** the four legs. k: +1 right, -1 left. ball: point of the paw that stays on the ground when the heel lifts, end: wrist / ankle as seen from there */
export const LEGS = [['arm', 'R'], ['arm', 'L'], ['leg', 'R'], ['leg', 'L']].map(([a, s], i) => { const fore = a === 'arm', end = (fore ? 'hand' : 'foot') + s, tip = (fore ? 'fing' : 'toe') + s, k = s === 'R' ? 1 : -1; const b = V(at(tip)); return { i, fore, k, chain: a + s, end, tip, blade: fore ? 'clavicle' + s : null, ball: b, rel: V(at(end)).sub(b), pole: [0.18 * k, 0, fore ? 1 : -1] }; });
const [FR, FL, HR, HL] = LEGS;

// --- small tools ---------------------------------------------------------------------------------------------------------------------
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _t = [0, 0, 0], _p = [0, 0, 0];
/** keys: time, value, time, value … eased between, held at both ends */
const keys = (t, ...k) => { if (t <= k[0]) return k[1]; for (let i = 2; i < k.length; i += 2) if (t < k[i]) return lerp(k[i - 1], k[i + 1], smooth(k[i - 2], k[i], t)); return k[k.length - 1]; };
const pulse = (a, b, x) => { const u = clamp((x - a) / (b - a)); return sin(u * PI) ** 2; };
const wave = (t, hz, p = 0) => sin(t * TAU * hz + p);
/** sets a paw down: ball of the paw at (x, z), y above the snow. heel: how far the heel is raised (rad), droop: pitch of the toes, both nose-down. on: 1 = follows the ground, 0 = free in the air */
export function paw(P, A, l, x, y, z, { heel = 0, droop = 0, yaw = 0, roll = 0, on = 1, pole = null } = {}) {
  const tx = on * Math.atan(-A.slope.z), tz = on * Math.atan(A.slope.x) + roll * l.k; _q.setFromEuler(_e.set(tx - heel, yaw * l.k, tz, 'YXZ')); _v.copy(l.rel).applyQuaternion(_q);
  _t[0] = x + _v.x; _t[1] = l.ball.y + y + on * A.ground(x, z) + _v.y; _t[2] = z + _v.z; P.ik(l.chain, _t, pole || l.pole); P.orient(l.end, tx - heel, yaw * l.k, tz); P.orient(l.tip, tx - droop, yaw * l.k, tz);
}
/** where the paws stand when nothing happens: never square like a table. [sideways, back, toes in] */
const EASE = [[0.0, 0.035, 0.10], [0.005, -0.055, 0.14], [0.01, 0.06, -0.10], [0.0, -0.05, -0.06]];
const plant = (P, A, wide = 1, legs = LEGS) => { for (const l of legs) { const e = EASE[l.i]; paw(P, A, l, (l.ball.x + e[0] * l.k) * wide, 0, l.ball.z + e[1], { yaw: e[2] }); } };
const jaw = (P, k) => P.r('jaw', -JAW_OPEN * clamp(k, 0, 1.12), 0, 0);
/** ears: back 0..1 lays them flat, flick turns one */
const ears = (P, back = 0, r = 0, l = 0) => { P.r('earR', back * 0.45, r * 0.5 - back * 0.5, r * 0.35 - back * 0.35); P.r('earL', back * 0.45, -l * 0.5 + back * 0.5, -l * 0.35 + back * 0.35); };
/** breath: belly and ribs. The belly offset is applied by the actor */
const breathe = (P, A, t, hz, amp) => { const b = wave(t, hz); A.breath = b * amp; P.add('chest', 0.010 * b * amp, 0, 0); return b; };

/** the head turns to what the scene lets him watch (A.gaze: rad, + left), and comes up a little for it */
const look = (P, A) => { const g = A.gaze || 0, u = Math.abs(g); if (u < 0.01) return; P.add('chest', 0, g * 0.10, 0); P.add('neck', 0.16 * u, g * 0.44, -g * 0.10); P.add('head', 0.10 * u, g * 0.46, g * 0.05); };

// --- gaits ---------------------------------------------------------------------------------------------------------------------------
const S = { z: 0, y: 0, heel: 0, droop: 0, load: 0, ex: 0 }; // state of one leg in its cycle
/** u: 0 = paw touches down, duty: share of the cycle on the ground, L: metres per cycle, zc: middle of the contact, H: lift, h: heel when it leaves the ground */
function cycle(l, u, duty, L, zc, H, h) {
  const half = duty * L / 2; if (u < duty) { const s = u / duty; S.z = zc - half + u * L; S.y = 0; S.heel = h * Math.pow(smooth(0.48, 1.05, s), 1.2); S.droop = 0; S.load = Math.pow(sin(PI * clamp(s)), 0.6); }
  else {
    const s = (u - duty) / (1 - duty), m = (1 - duty) * L, s2 = s * s, s3 = s2 * s; S.z = (2 * s3 - 3 * s2 + 1) * (zc + half) + (s3 - 2 * s2 + s) * m + (3 * s2 - 2 * s3) * (zc - half) + (s3 - s2) * m; // leaves and meets the ground at the speed of the ground
    S.y = H * Math.pow(sin(PI * Math.pow(s, l.fore ? 0.82 : 0.9)), 1.25); S.load = 0; const h0 = h * Math.pow(smooth(0.48, 1.05, 1), 1.2);
    S.heel = l.fore ? keys(s, 0, h0, 0.28, h0 + 0.42, 0.80, -0.16, 1, 0) : keys(s, 0, h0, 0.22, h0 + 0.18, 0.78, -0.08, 1, 0); S.droop = l.fore ? keys(s, 0, 0, 0.30, h0 + 0.62, 0.80, 0.02, 1, 0) : keys(s, 0, 0, 0.28, h0 + 0.30, 0.8, 0.0, 1, 0);
  }
  S.ex = clamp((S.z - zc) / (L * duty * 0.5), -1.2, 1.2); S.turn = u < duty ? duty / 2 - u : lerp(-duty / 2, duty / 2, smooth(duty, 1, u)); return S;
}
/** a planted paw keeps its place while the body turns over it, the lifted one is carried round */
function step(P, A, l, x, o) { const a = A.gait.w * S.turn, c = cos(a), s = sin(a); o.yaw += a * l.k; o.heel = S.heel; o.droop = S.droop; paw(P, A, l, x * c + S.z * s, S.y, S.z * c - x * s, o); }
/** four-beat walk, hind foot first, then the front foot of the same side: left hind 0, left front .22, right hind .5, right front .72 */
const BEAT = [0.72, 0.22, 0.5, 0.0];
function walk(P, t, A) {
  const f = t / WALK.dur, k = A.gait.k, L = WALK.stride * k, c = (n, p) => cos(TAU * n * (f - p)); const w = lerp(0.55, 1, clamp(k)); // slow steps are small steps
  // the trunk: tips over each supporting leg, sways towards it, bends a little like a fish
  P.root(-0.024 * w * c(1, 0.33), -0.022 + 0.011 * w * c(2, 0.33), 0, 0.012 * w * c(2, 0.20), -0.075 * w * c(1, 0.0), -0.055 * w * c(1, 0.33));
  P.r('spine', -0.020 - 0.018 * w * c(2, 0.45), 0.070 * w * c(1, 0.86), 0.030 * w * c(1, 0.15)); P.r('chest', -0.015 + 0.024 * w * c(2, 0.05), 0.075 * w * c(1, 0.72), -0.055 * w * c(1, 0.54));
  P.r('neck', -0.27 - 0.030 * w * c(2, 0.12), -0.055 * w * c(1, 0.70), 0.040 * w * c(1, 0.52)); P.r('head', 0.09 + 0.040 * w * c(2, 0.02), -0.050 * w * c(1, 0.66), 0.030 * w * c(1, 0.54)); breathe(P, A, t, 0.45, 0.6); jaw(P, 0.05 + 0.03 * c(2, 0.2)); ears(P, 0.12 + 0.05 * c(2, 0.1)); look(P, A);
  for (const l of LEGS) {
    const u = (((f - BEAT[l.i]) % 1) + 1) % 1; if (l.fore) {
      cycle(l, u, 0.63, L, -0.485, 0.135 * w, 1.05); P.r(l.blade, -0.27 * S.ex * w - 0.02, 0.05 * l.k * S.ex, l.k * (0.17 * S.load - 0.055) * w); // the shoulder blade slides: forward to reach, up under load
      step(P, A, l, lerp(0.180, 0.135, w) * l.k - 0.020 * l.k * (S.load ? 0 : sin(PI * clamp((u - 0.63) / 0.37))) * w, { yaw: 0.13 }); if (S.load) A.touch(l, u, 0.63); else A.free(l);
    } else { cycle(l, u, 0.65, L, 0.44, 0.095 * w, 0.92); step(P, A, l, lerp(0.180, 0.145, w) * l.k, { yaw: -0.08 }); if (S.load) A.touch(l, u, 0.65); else A.free(l); }
  }
}
/** gallop: both hind feet, stretch, both front feet, then everything gathered under the belly in the air */
const LEAP = [0.55, 0.41, 0.12, 0.0];
function run(P, t, A) {
  const f = t / RUN.dur, k = A.gait.k, L = RUN.stride * k, c = (n, p) => cos(TAU * n * (f - p)); const g = c(1, 0.92), tilt = c(1, 0.17); // g: 1 gathered .. -1 stretched
  P.root(0.012 * c(1, 0.3), -0.055 + 0.050 * g + 0.014 * c(2, 0.92), 0.03 * g, 0.02 + 0.13 * tilt + 0.22 * g, 0.03 * c(1, 0.1), 0.035 * c(1, 0.05)); P.r('spine', -0.24 * g - 0.02, 0, -0.02 * c(1, 0.05)); P.r('chest', -0.17 * g, 0, -0.03 * c(1, 0.5));
  P.r('neck', -0.02 - 0.06 * tilt + 0.13 * g, 0, 0); P.r('head', 0.02 - 0.05 * tilt + 0.09 * g, 0, 0.02 * c(1, 0.5)); jaw(P, 0.32 + 0.1 * c(1, 0.2)); ears(P, 0.85); A.breath = 0.8 * c(1, 0.9);
  for (const l of LEGS) {
    const u = (((f - LEAP[l.i]) % 1) + 1) % 1; if (l.fore) { cycle(l, u, 0.27, L, -0.50, 0.24, 1.15); P.r(l.blade, -0.34 * S.ex, 0, l.k * (0.16 * S.load - 0.04)); step(P, A, l, 0.125 * l.k, { yaw: 0.08 }); if (S.load) A.touch(l, u, 0.27); else A.free(l); }
    else { cycle(l, u, 0.27, L, 0.40, 0.20, 1.05); step(P, A, l, 0.150 * l.k, { yaw: -0.05 }); if (S.load) A.touch(l, u, 0.27); else A.free(l); }
  }
}

// --- standing still --------------------------------------------------------------------------------------------------------------------
/** a heavy animal at rest: weight wanders from leg to leg, ribs work, head low */
function rest(P, A, t, head = 1) {
  const s = wave(t, 0.071), s2 = wave(t, 0.113, 1.3); P.root(0.018 * s, -0.012 - 0.004 * Math.abs(s), 0.010 * s2, 0.006 * s2, 0.012 * s, -0.022 * s); P.r('spine', -0.02, 0.010 * s2, 0.012 * s); P.r('chest', -0.012, 0.012 * s2, 0.012 * s);
  P.r('neck', -0.12 * head, 0, 0); P.r('head', 0.03 * head, 0, 0); for (const l of [FR, FL]) P.r(l.blade, 0, 0, l.k * 0.05 * (1 + l.k * s));
}
function idle(P, t, A) {
  const g = A.gaze ? 0.25 : 1; rest(P, A, t); breathe(P, A, t, 0.24, 1); const u = t % 14; // looks around: a long look to the right, one to the left, nose up into the wind
  const yaw = keys(u, 0, 0, 1.2, 0, 2.3, -0.62, 4.4, -0.70, 5.7, 0.10, 6.6, 0.10, 7.7, 0.55, 9.6, 0.62, 10.8, 0), up = keys(u, 0, 0, 1.4, 0, 2.4, 0.16, 4.3, 0.12, 5.6, -0.05, 7.6, 0.10, 9.5, 0.04, 10.7, 0.02, 11.4, 0.30, 12.9, 0.26, 14, 0); const sn = pulse(11.3, 13.2, u) * wave(u, 3.1) * 0.022;
  P.add('chest', 0, g * yaw * 0.10, 0); P.add('neck', g * up * 0.55 + sn, g * yaw * 0.42, g * -yaw * 0.10); P.add('head', g * up * 0.40 + sn, g * yaw * 0.50, g * yaw * 0.06 + 0.05 * wave(u, 0.11)); look(P, A); jaw(P, 0.02 + 0.05 * pulse(11.4, 13, u)); ears(P, 0, pulse(3.1, 3.4, u) - pulse(8.2, 8.5, u), pulse(5.0, 5.3, u) + pulse(9.1, 9.35, u)); plant(P, A);
}
function sniff(P, t, A) {
  rest(P, A, t, 0.6); breathe(P, A, t, 0.5, 0.7); const u = t % 7, d = keys(u, 0, 0, 1.3, 1, 5.2, 1, 6.4, 0.12, 7, 0), side = keys(u, 1.2, 0, 2.1, 0.30, 3.6, -0.34, 4.8, 0.10, 6, 0) * d, sn = (0.5 + 0.5 * wave(u, 2.7)) * d * smooth(1, 1.5, u); // nose down to the snow, sweeping from side to side in short breaths
  P.root(0.01 * side, -0.02 - 0.035 * d, -0.03 * d, -0.05 * d, 0, 0); P.add('spine', -0.03 * d, side * 0.10, 0); P.add('chest', -0.06 * d, side * 0.18, 0); P.add('neck', -0.60 * d + 0.030 * sn, side * 0.45, 0); P.add('head', -0.06 * d - 0.045 * sn, side * 0.40, side * 0.15); jaw(P, 0.03 + 0.05 * sn); ears(P, 0.1 * d, pulse(3.2, 3.5, u), pulse(4.4, 4.7, u)); for (const l of [FR, FL]) P.add(l.blade, 0.05 * d, 0, l.k * 0.10 * d); plant(P, A, 1.04);
}
function roar(P, t, A) {
  rest(P, A, t, 0.5); const wind = pulse(0, 0.75, t), go = keys(t, 0.38, 0, 0.62, 1, 1.85, 1, 2.35, 0), shake = go * (0.022 * wave(t, 11.3) + 0.016 * wave(t, 17.7, 1)), sw = go * 0.20 * wave(t, 0.62, -2.6); // draws breath, then throws the head forward
  P.root(0, -0.02 - 0.035 * go + 0.01 * wind, 0.05 * wind - 0.05 * go, 0.05 * wind - 0.045 * go, 0, 0.3 * shake); P.add('spine', 0.02 * wind, sw * 0.15, 0); P.add('chest', 0.05 * wind - 0.05 * go, sw * 0.25, shake * 0.5); P.add('neck', 0.34 * wind - 0.20 * go + shake, sw * 0.5, 0); P.add('head', 0.12 * wind + 0.32 * go + shake * 0.8, sw * 0.6, shake * 1.5 + sw * 0.2);
  jaw(P, 0.15 * wind + 1.05 * go + shake * 2); ears(P, 0.9 * Math.max(go, wind * 0.5)); A.breath = wind * 2.4 - go * 1.4; for (const l of [FR, FL]) P.add(l.blade, 0.04 * go, 0, l.k * 0.09 * go); plant(P, A, 1.07);
}

// --- slapstick ---------------------------------------------------------------------------------------------------------------------------
/** recoils, rears up on the hind legs with the paws raised and the mouth wide open, comes down heavily. The muzzle stays above the horizon, or the open jaw would sink into the ruff of the throat */
function startle(P, t, A) {
  const back = pulse(0, 0.42, t), up = keys(t, 0.18, 0, 0.78, 1.07, 1.02, 0.97, 1.3, 1, 2.45, 0.98, 3.02, 0), hit = pulse(2.98, 3.5, t), sway = up * smooth(0.7, 1.2, t); const s1 = wave(t, 0.7) * sway, s2 = wave(t, 1.15, 0.6) * sway, a = 1.13 * up;
  P.root(0.035 * s1, -0.055 * back + lerp(-0.012, 0.045, up) - 0.055 * hit, 0.06 * back + 0.17 * up, a + 0.06 * back - 0.05 * hit + 0.02 * s2, 0.10 * s1, 0.045 * s1); P.r('spine', 0.05 * back + 0.07 * up, 0.05 * s1, 0.02 * s2); P.r('chest', 0.04 * back - 0.04 * up - 0.03 * hit, 0.07 * s1, 0.03 * s2);
  P.r('neck', 0.20 * back - 0.52 * up - 0.10 * hit - 0.08 * (1 - up), 0.05 * s2, 0); P.r('head', 0.10 * back - 0.30 * up + 0.10 * hit + 0.03 * wave(t, 9) * up, 0.10 * s2, 0.10 * s1); jaw(P, keys(t, 0.05, 0.05, 0.3, 0.55, 0.8, 1.1, 2.2, 1.0, 2.9, 0.35, 3.4, 0.08) + 0.04 * wave(t, 8) * up); ears(P, keys(t, 0, 0, 0.12, 0.9, 2.8, 0.8, 3.5, 0.1)); A.breath = 1.5 * up * wave(t, 1.1);
  for (const l of [HR, HL]) { const e = EASE[l.i]; paw(P, A, l, l.ball.x * 1.10, 0, l.ball.z + e[1] * (1 - up * 0.6), { yaw: lerp(e[2], -0.25, clamp(up)), pole: [0.45 * l.k, 0, -1] }); }
  for (const l of [FR, FL]) { // front paws leave the snow one after the other and beat the air
    const e = EASE[l.i], u = clamp(up * 1.25 - (l.k > 0 ? 0 : 0.10)), g = smooth(0, 1, u), beat = wave(t, 1.35, l.k > 0 ? 0 : 2.4) * sway; P.r(l.blade, 0.16 * g, 0, l.k * 0.06 * g); const px = lerp(l.ball.x, (0.40 - 0.05 * beat) * l.k, g), py = lerp(0, (l.k > 0 ? 1.12 : 1.02) + 0.17 * beat, g), pz = lerp(l.ball.z + e[1], -0.50 - 0.08 * beat, g) - 0.12 * sin(PI * g); // at chest height, so the face stays free
    paw(P, A, l, px, Math.max(py, 0), pz, { heel: 0.75 * sin(PI * clamp(g * 1.2)) * (1 - g) + g * (0.62 + 0.35 * beat), droop: g * (1.15 + 0.4 * beat), yaw: lerp(e[2], 0.05, g), on: 1 - g, pole: g > 0.02 ? (_p[0] = lerp(0.18, 0.45, g) * l.k, _p[1] = -g, _p[2] = lerp(1, 0.70, g), _p) : null }); if (g < 0.02 && t > 2.5) A.touch(l, 0, 1); else A.free(l);
  }
}
/** sits on its behind, front paws propped between the legs, world still turning */
function sitDazed(P, t, A) {
  const u = t % 5, sh = pulse(2.3, 3.75, u) ** 0.6, w1 = wave(t, 0.4), w2 = wave(t, 0.4, PI / 2), j = sh * wave(t, 4.6), j2 = sh * wave(t, 4.6, -0.8);
  P.root(0.035 * w1, -0.545, 0.16 + 0.02 * w2, 0.92 + 0.04 * w2, 0.05 * j, -0.05 * w1); P.r('spine', -0.16 + 0.02 * w2, 0.03 * w1, -0.05 * w1 + 0.03 * j); P.r('chest', -0.22 + 0.03 * w2, 0.05 * w1, -0.06 * w1 + 0.06 * j2);
  P.r('neck', -0.30 + 0.08 * w2 * (1 - sh), 0.10 * w1 + 0.22 * j, -0.10 * w1 + 0.10 * j); P.r('head', -0.10 + 0.09 * w2 * (1 - sh), 0.08 * w2 + 0.42 * j2, 0.16 * w1 * (1 - sh) + 0.30 * j2); jaw(P, 0.22 + 0.10 * w2 + 0.15 * sh * Math.abs(j)); ears(P, 0.35, j * 0.9, -j * 0.9); breathe(P, A, t, 0.6, 1.2);
  for (const l of [HR, HL]) paw(P, A, l, (0.36 + 0.02 * w1 * l.k) * l.k, 0.175, -0.10 + (l.k > 0 ? 0.05 : -0.03), { heel: -1.12 + 0.05 * w2, droop: -1.25, yaw: -0.38, on: 0.5, pole: [0.75 * l.k, 1, -0.25] });
  for (const l of [FR, FL]) { P.r(l.blade, 0.12, 0, l.k * 0.10); paw(P, A, l, 0.105 * l.k + 0.01 * w1, 0, -0.33 + 0.03 * l.k, { yaw: 0.22, pole: [0.5 * l.k, 0, 1] }); }
}
/** flat on its side; side: +1 = lies on its left flank */
function lie(P, A, t) {
  const s = A.lie.side, r = A.lie.roll; P.root(0, -0.585 + 0.03 * cos(r), 0, 0.03, 0, r); P.r('spine', -0.05, 0, -0.03 * s); P.r('chest', -0.04, 0.02 * s, -0.04 * s); P.r('neck', -0.10, -0.08 * s, -0.10 * s); P.r('head', 0.0, -0.04 * s, -0.12 * s); jaw(P, 0.18 + 0.05 * wave(t, 0.8)); ears(P, 0.3); A.breath = 1.6 * wave(t, 0.8);
  for (const l of LEGS) { const top = l.k * s > 0 ? 1 : 0; if (l.fore) P.r(l.blade, 0.1, 0, 0).r(l.chain.replace('arm', 'upperArm'), 0.35 - 0.25 * top, 0, -s * 0.10 * top).r(l.chain.replace('arm', 'lowerArm'), 0.30 + 0.3 * top, 0, 0).r(l.end, -0.5, 0, 0).r(l.tip, -0.3, 0, 0); else P.r(l.chain.replace('leg', 'upperLeg'), 0.25 - 0.3 * top, 0, -s * 0.12 * top).r(l.chain.replace('leg', 'lowerLeg'), -0.25 + 0.05 * top, 0, 0).r(l.end, 0.0, 0, 0).r(l.tip, -0.3, 0, 0); }
}
/** rolls onto the chest, plants the front paws, pushes the front up, then heaves the rump after it */
function getUp(P, t, A) {
  const s = A.lie.side; const roll = keys(t, 0.25, 1, 0.55, 1.03, 1.15, 0.12, 1.5, 0.02, 1.9, 0), front = keys(t, 1.0, 0, 1.75, 1), rear = keys(t, 1.75, 0, 2.55, 1.05, 2.9, 1), push = pulse(1.7, 2.6, t);
  P.root(s * 0.06 * (1 - roll) * (1 - rear), lerp(-0.565, -0.012, rear) + 0.02 * roll, 0.10 * (front - rear) - 0.05 * push, 0.40 * front * (1 - rear) - 0.05 * push + 0.02, s * 0.10 * front * (1 - rear), A.lie.roll * roll); P.r('spine', -0.10 * (1 - rear), 0, 0); P.r('chest', -0.06 * (1 - rear), 0, 0);
  P.r('neck', lerp(0.16, -0.16, front) - 0.10 * push, 0.06 * s * front * (1 - rear), 0); P.r('head', lerp(0.08, 0.02, front), 0.05 * wave(t, 0.9), 0); jaw(P, 0.10 + 0.12 * push); ears(P, 0.3 - 0.2 * rear); A.breath = 1.2 * wave(t, 0.9);
  for (const l of [FR, FL]) { const e = EASE[l.i], late = l.k * s > 0 ? 0.0 : 0.22, on = keys(t, 0.65 + late, 0, 1.10 + late, 1), lift = sin(PI * on) * 0.10; P.r(l.blade, 0.10 * (1 - rear), 0, l.k * lerp(0.26, 0.05, front)); paw(P, A, l, l.ball.x * 1.12, lift, l.ball.z + e[1] - 0.12 * (1 - rear) - 0.05 * (1 - on), { yaw: e[2], heel: 0.4 * lift * 10 * 0.5, droop: 0.4 * lift * 5 }); }
  for (const l of [HR, HL]) { const e = EASE[l.i], late = l.k * s > 0 ? 0 : 0.15, on = keys(t, 1.35 + late, 0, 1.8 + late, 1); paw(P, A, l, lerp(0.30, l.ball.x * l.k * 1.06, on) * l.k, 0.03 * sin(PI * on), lerp(0.18, l.ball.z + e[1], on), { yaw: lerp(-0.4, e[2], on), heel: 0.35 * (1 - on), pole: [lerp(1.3, 0.2, rear) * l.k, lerp(-0.1, 0, rear), lerp(-0.35, -1, rear)] }); }
  if (t < 1.35) { A.tmp.reset(); lie(A.tmp, A, t); P.mix(A.tmp, smooth(0.30, 1.30, t)); } A.shed = 0;
}
/** wet-dog shake: a twist that starts at the nose and runs down the body to the tail */
function shakeOff(P, t, A) {
  const env = d => keys(t - d, 0.12, 0, 0.42, 1, 1.35, 1, 1.75, 0), ph = d => sin(TAU * (4.7 * (t - d) + 0.35 * smooth(0, 1.4, t))); const h = env(0) * ph(0), n = env(0.03) * ph(0.035), c = env(0.09) * ph(0.075), s = env(0.16) * ph(0.115), r = env(0.24) * ph(0.155), low = env(0.05);
  P.root(-0.015 * r, -0.012 - 0.045 * low, 0, -0.01 * low, 0.05 * r, 0.24 * r); P.r('spine', -0.02, 0.05 * s, 0.34 * s - 0.24 * r); P.r('chest', -0.02, 0.06 * c, 0.42 * c - 0.34 * s); P.r('neck', -0.14 - 0.06 * low, 0.14 * n, 0.50 * n - 0.42 * c); P.r('head', 0.04, 0.10 * h, 0.72 * h - 0.50 * n); jaw(P, 0.05 + 0.12 * low * Math.abs(h)); ears(P, 0.1, 1.3 * n, -1.3 * n); A.breath = 1.2 * c;
  for (const l of [FR, FL]) P.r(l.blade, 0, 0, l.k * 0.06 * low + 0.10 * c); plant(P, A, 1 + 0.10 * low); A.shed = low * (t > 0.3 ? 1 : 0);
}
/** glued to the rolling snowball with its back (same frame as the people: body along +y, back towards +z), all four legs paddling */
function stuck(P, t, A) {
  const w = wave(t, 1.05), w2 = wave(t, 1.7, 1); P.root(0.03 * w, -0.46 + 0.02 * w2, -0.50, 1.57 + 0.03 * w, 0, 0.05 * w2); P.r('spine', 0.14, 0, 0.05 * w); P.r('chest', 0.13, 0.03 * w2, 0.06 * w); P.r('neck', -0.30 + 0.12 * w2, 0.20 * w, 0); P.r('head', -0.40 + 0.10 * w, 0.32 * w2, 0.18 * w); jaw(P, 0.55 + 0.45 * wave(t, 0.8)); ears(P, 0.6, w, w2); A.breath = 1.4 * wave(t, 1.6);
  for (const l of LEGS) { const p = TAU * (t * 1.9 + [0, 0.5, 0.35, 0.85][l.i]), a = sin(p), b = cos(p), n = l.chain.slice(3); if (l.fore) P.r(l.blade, 0.20 * a, 0, l.k * 0.08).r('upperArm' + n, 0.10 + 0.55 * a, 0, l.k * 0.32).r('lowerArm' + n, 0.55 + 0.45 * b, 0, 0).r(l.end, -0.35 - 0.45 * b, 0, 0).r(l.tip, -0.2 - 0.25 * b, 0, 0); else P.r('upperLeg' + n, 0.25 + 0.50 * a, 0, l.k * 0.30).r('lowerLeg' + n, -0.35 - 0.40 * b, 0, 0).r(l.end, 0.20 + 0.30 * b, 0, 0).r(l.tip, -0.2, 0, 0); }
}

export const CLIPS = {
  idle: { dur: 14, loop: true, fn: idle }, sniff: { dur: 7, loop: true, fn: sniff }, walk: { dur: WALK.dur, loop: true, fn: walk, stride: WALK.stride }, run: { dur: RUN.dur, loop: true, fn: run, stride: RUN.stride },
  startle: { dur: 3.6, loop: false, fn: startle }, roar: { dur: 2.7, loop: false, fn: roar }, sitDazed: { dur: 5, loop: true, fn: sitDazed }, getUp: { dur: 3.0, loop: false, fn: getUp }, shakeOff: { dur: 2.0, loop: false, fn: shakeOff }, stuck: { dur: 20, loop: true, fn: stuck, free: true },
};
