// Action-cam operator: hangs behind the ball at a distance that grows with it, breathes, leans into turns, gets thrown around by hits. Sections direct it with Section.shot
import * as THREE from 'three/webgpu';
import { damp, clamp, lerp, smooth, noise2 } from '../core/math.js';
const _w = new THREE.Vector3(), _e = new THREE.Euler(), CALM = matchMedia('(prefers-reduced-motion: reduce)'); // system setting: less movement
/** What a section may ask for in shot(q, ball, o), called every frame with these defaults:
 *  zoom: factor on the distance | rise: height angle above the slope (rad) | lean: turn of the picture (rad, > 0 lifts its right side) | pan: look aside (rad, > 0 right) | tilt: look up (rad)
 *  kick 0..1: worm's-eye view while flying off a kicker | rate: how fast all of these ease in (1/s) | aim {x, y, z}, aimK 0..1: keep this point in the upper half, `room` of the way up | stay: the camera never goes further than this z | top: never higher than this y */
const SHOT = { zoom: 1, rise: 0.18, lean: 0, pan: 0, tilt: 0, kick: 1, rate: 2.2, aim: null, aimK: 0, room: 0.45, stay: -Infinity, top: Infinity }, EASED = ['zoom', 'rise', 'lean', 'pan', 'tilt'];
export class ChaseCam {
  constructor(world) { this.w = world; this.pos = new THREE.Vector3(); this.look = new THREE.Vector3(); this.quat = new THREE.Quaternion(); this.fov = 68; this.roll = 0; this.trauma = 0; this.t = 0; this.first = true; this.vy = 0; this.r = 0.2; this.ceiling = Infinity; this.pitch = 0; this.want = { ...SHOT }; this.shot = { ...SHOT }; }
  shake(a) { if (CALM.matches) a *= 0.2; this.trauma = Math.min(1, this.trauma + a); }
  reset() { this.first = true; this.trauma = 0; }
  /** p: { pos, vel, vis, speed, grounded, air, launch } */
  update(dt, p) {
    this.t += dt; const P = p.pos, V = p.vel, w = this.w, F = this.first, sec = w.cur; const o = Object.assign(this.want, SHOT), S = this.shot; sec?.shot?.(-P.z - sec.s0, p, o); { const w = o.rate * 2, e = Math.exp(-w * dt), Vs = (this.sv ??= {}); for (const n of EASED) { if (F) { S[n] = o[n]; Vs[n] = 0; continue; } const x = S[n] - o[n], v = Vs[n] || 0, m = (v + w * x) * dt; Vs[n] = (v - w * m) * e; S[n] = o[n] + (x + m) * e; } } // sets off as gently as it arrives: a new scene must not stop the camera
    const r = (this.r = F ? p.vis : damp(this.r, p.vis, 3, dt)); const small = 1 - smooth(0.12, 0.46, r); const air = !p.grounded && p.air > 0.1, up = air && p.launch > 1.5 ? o.kick * smooth(0.1, 0.28, p.air) * (1 - smooth(0.75, 1.35, p.air)) : 0; // off a kicker: look up at the ball against the sky, then come over it for the landing
    this.vz = F ? -V.z : damp(this.vz, -V.z, 2.4, dt); const dist = Math.max(1.1, (1.4 + r * 3.75 + small * 2.3) * S.zoom + (this.push = F ? 0 : damp(this.push ?? 0, clamp((-V.z - this.vz) * 0.07, -0.6, 0.9), 10, dt)));
    // slope of the shot: ground behind the ball against ground ahead of it; in the air the flight path counts too
    const g0 = w.ground(P.x, P.z + dist, P.y + 1.5).y, g1 = w.ground(P.x, P.z - 6, P.y + 1.5).y; let sl = clamp(Math.atan2(g0 - g1, dist + 6), -0.3, 0.42); if (air) sl = lerp(sl * (1 - up), clamp(Math.atan2(-V.y, -V.z), -0.35, 0.5), 0.35); this.slope = F ? sl : damp(this.slope, sl, air ? 2 + 7 * up : 3.4, dt);
    const vx = clamp(V.x, -12, 12), a = this.slope + S.rise + Math.max(0, 0.12 * smooth(0.45, 0.95, r) - Math.max(0, S.rise - SHOT.rise)) /* a big ball hides what it is about to hit: look over it */ + small * 0.13 - 0.25 * up; _w.set(P.x - vx * 0.1, P.y + Math.sin(a) * dist, P.z + Math.cos(a) * dist); this.vy = F ? V.y : damp(this.vy, V.y, 4.5, dt);
    if (F) this.pos.copy(_w); else { this.pos.x = damp(this.pos.x, _w.x, 7.5, dt); this.pos.y = damp(this.pos.y + this.vy * dt * (1 - up), _w.y, air ? 4.5 + 8 * up : 7, dt); this.pos.z = _w.z; }
    this.pos.z = Math.max(this.pos.z, o.stay); this.pos.y = Math.min(this.pos.y, o.top, this.ceiling); const floor = Math.max(w.terrain.heightAt(this.pos.x, this.pos.z), w.ground(this.pos.x, this.pos.z, P.y + 0.8).y) + 0.36 + r * 0.28; if (this.pos.y < floor) this.pos.y = Math.min(floor, this.ceiling);
    const s = -P.z, T = w.track, bend = (T.cxAt(s + 16) - T.cxAt(s)) * 0.55; const lx = P.x + vx * 0.22 + bend; this.look.x = F ? lx : damp(this.look.x, lx, 6, dt); let yaw = -Math.atan2(this.look.x - this.pos.x, dist + 13) - S.pan;
    const half = (this.fov * Math.PI) / 360, off = Math.atan(0.21 * Math.tan(half)), back = Math.max(this.pos.z - P.z, 0.6); let pitch = -(this.slope + off) + S.tilt + 0.1 * up; const A = o.aim, k = A ? o.aimK : 0; if (k > 0) { const d = Math.max(this.pos.z - A.z, 1); pitch = lerp(pitch, Math.max(pitch, Math.atan2(A.y - this.pos.y, d) - half * o.room), k); yaw = lerp(yaw, -Math.atan2(A.x - this.pos.x, d), k * 0.6); }
    const toBall = Math.atan2(P.y - this.pos.y, back); pitch = clamp(pitch, toBall - half * 0.42, toBall + half * lerp(0.5, 0.86, Math.max(k, clamp(S.tilt * 5)))); this.pitch = F ? pitch : damp(this.pitch, pitch, 9, dt); // never lose the ball
    const swing = CALM.matches ? 0.3 : 1, rollT = clamp(-vx * 0.026, -0.25, 0.25) * swing + noise2(this.t * 0.35, 5.1) * 0.02 - S.lean * swing; this.roll = F ? rollT : damp(this.roll, rollT, 5, dt); this.first = false;
    this.trauma = Math.max(0, this.trauma - dt * 1.5); const q = this.trauma * this.trauma, f = this.t * 17, hh = clamp(p.speed / 26); const n = (o, am) => noise2(f * 0.8 + o * 13.7, o * 7.1) * am * q + noise2(this.t * 1.35 + o * 5.3, o * 3.7) * 0.0065 * (0.35 + hh) + (p.grounded ? noise2(this.t * 7.5 + o * 9.1, o) * 0.0026 * hh : 0);
    this.quat.setFromEuler(_e.set(this.pitch + n(1, 0.09), yaw + n(2, 0.08), this.roll + n(3, 0.1), 'YXZ')); const f0 = 66 + hh * 9 + (air && !F ? 2 : 0), asp = w.ctx.camera.aspect, f1 = asp < 1 ? (Math.atan(Math.tan((f0 * Math.PI) / 360) / Math.sqrt(asp)) * 360) / Math.PI : f0; /* upright windows see higher, not narrower */ this.fov = F ? f1 : damp(this.fov, f1, 3, dt);
  }
  apply(cam) { cam.position.copy(this.pos); cam.quaternion.copy(this.quat); cam.fov = this.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); }
}
