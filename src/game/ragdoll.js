// Slapstick physics: a character becomes ~15 verlet points held together by its own bone lengths, tumbles through the snow, and is written back to the skeleton.
import * as THREE from 'three/webgpu';
import { basisQuat } from '../actors/rig.js';
import { clamp, lerp } from '../core/math.js';
const V = THREE.Vector3; const _u = new V(), _r = new V(), _f = new V(), _p = new V(), _a = new V(), _b = new V(), _q = new THREE.Quaternion(), _qh = new THREE.Quaternion(), _qc = new THREE.Quaternion(), _w = new THREE.Quaternion(), _w2 = new THREE.Quaternion(), UP = new V(0, 1, 0), X = new V(1, 0, 0);

export class Ragdoll {
  constructor(actor, ground) {
    this.actor = actor; this.ground = ground; const { rig } = actor, S = rig.spec; this.names = []; this.idx = {}; const add = n => { if (this.idx[n] === undefined) { this.idx[n] = this.names.length; this.names.push(n); } return this.idx[n]; };
    add('hips'); add(S.chest); add(S.head); this.chains = Object.entries(S.chains).map(([k, c]) => ({ k, a: add(c.bones[0]), b: add(c.bones[1]), e: add(c.bones[2]), bones: c.bones, c: rig.chains[k], arm: k.startsWith('arm'), right: k.endsWith('R') }));
    const n = this.n = this.names.length; this.p = Array.from({ length: n }, () => new V()); this.o = Array.from({ length: n }, () => new V()); this.prev = Array.from({ length: n }, () => new V()); this.draw = Array.from({ length: n }, () => new V()); this.rest = this.names.map(k => rig.at[rig.index[k]]); this.rad = this.names.map(k => S.radii[k] ?? 0.08); this.w = this.names.map(k => (k === 'hips' || k === S.chest ? 0.55 : 1));
    const torso = [0, 1, ...this.chains.map(c => c.a)]; this.links = []; const link = (i, j, k = 1, lo = 1, hi = 1) => this.links.push({ i, j, d: this.rest[i].distanceTo(this.rest[j]), k, lo, hi });
    for (let a = 0; a < torso.length; a++) for (let b = a + 1; b < torso.length; b++) link(torso[a], torso[b], 0.9); link(1, 2, 1); for (const c of this.chains) if (c.arm) link(2, c.a, 0.35, 0.72, 1.22); link(0, 2, 0.5, 0.86, 1.05);
    for (const c of this.chains) { link(c.a, c.b); link(c.b, c.e); const full = this.rest[c.a].distanceTo(this.rest[c.b]) + this.rest[c.b].distanceTo(this.rest[c.e]); this.links.push({ i: c.a, j: c.e, d: full, k: 0.6, lo: 0.42, hi: 1 }); }
    this.active = false; this.t = 0; this.slide = 0; this.rest_ = 0; this.scale = 1; // points between left and right limbs keep them apart
    const L = this.chains; for (let a = 0; a < L.length; a++) for (let b = a + 1; b < L.length; b++) if (L[a].arm === L[b].arm) { this.links.push({ i: L[a].b, j: L[b].b, d: 0.2, k: 0.4, lo: 1, hi: 99 }); this.links.push({ i: L[a].e, j: L[b].e, d: 0.18, k: 0.4, lo: 1, hi: 99 }); }
  }
  /** take over from animation. vel: base velocity, spin: angular velocity about the body centre (rad/s, world) */
  start(vel, spin, dt = 1 / 60) { const { actor } = this; actor.root.updateMatrixWorld(true); this.names.forEach((n, i) => { actor.bones[n].getWorldPosition(this.p[i]); }); _p.copy(this.p[0]).lerp(this.p[1], 0.5); for (let i = 0; i < this.n; i++) { _a.copy(this.p[i]).sub(_p); _b.crossVectors(spin, _a).add(vel); _b.x += (Math.random() - 0.5) * 1.6; _b.y += (Math.random() - 0.5) * 1.6; _b.z += (Math.random() - 0.5) * 1.6; this.o[i].copy(this.p[i]).addScaledVector(_b, -H); } this.active = true; actor.ragdoll = true; this.t = 0; this.still = 0; this.speed = vel.length(); this.acc = 0; this.prev.forEach((v, i) => v.copy(this.p[i])); }
  get vx() { return (this.p[0].x - this.o[0].x) / H; } get vz() { return (this.p[0].z - this.o[0].z) / H; }
  /** change the speed of the whole body */
  push(dx, dz) { for (const o of this.o) { o.x -= dx * H; o.z -= dz * H; } }
  update(dt, ball) { if (!this.active) return; this.t += dt; this.acc = Math.min(this.acc + dt, H * 6); while (this.acc >= H) { this.acc -= H; this.prev.forEach((v, i) => v.copy(this.p[i])); this._step(ball); } const P = this.p, k = this.acc / H; this.draw.forEach((v, i) => v.lerpVectors(this.prev[i], P[i], k)); this.p = this.draw; this._write(); this.p = P; } // drawn between two steps, so slow motion stays smooth
  _step(ball) {
    const { p, o, n } = this; let sp = 0;
    for (let i = 0; i < n; i++) { const P = p[i], O = o[i]; let vx = P.x - O.x, vy = P.y - O.y, vz = P.z - O.z; const l = Math.hypot(vx, vy, vz), mx = 34 * H; if (l > mx) { const k = mx / l; vx *= k; vy *= k; vz *= k; } O.copy(P); P.x += vx * 0.9985; P.y += vy * 0.9985 - 10.5 * H * H; P.z += vz * 0.9985; sp += l; }
    this.speed = sp / n / H;
    for (let it = 0; it < 5; it++) {
      for (const c of this.links) { const A = p[c.i], B = p[c.j]; const dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, l = Math.hypot(dx, dy, dz) || 1e-6; let d = 0; if (l < c.d * c.lo) d = l - c.d * c.lo; else if (l > c.d * c.hi) d = l - c.d * c.hi; else continue; const wa = this.w[c.i], wb = this.w[c.j], k = (d / l) * c.k / (wa + wb); A.x += dx * k * wa; A.y += dy * k * wa; A.z += dz * k * wa; B.x -= dx * k * wb; B.y -= dy * k * wb; B.z -= dz * k * wb; }
      if (it === 1 || it === 4) for (let i = 0; i < n; i++) { const P = p[i], r = this.rad[i]; const g = this.ground(P.x, P.z, P.y); const d = g.y + r * 0.8 - P.y; if (d > 0) { P.y += d; const O = o[i]; const s = clamp((this.t - this.slide) / 0.9), ice = g.ice ? 0.004 : lerp(g.kind === 'wood' ? 0.07 : 0.0015, 0.16, s); /* a body keeps sliding down the slope beside the ball, sideways it soon stops */ O.x += (P.x - O.x) * (g.ice ? 0.006 : lerp(0.018, 0.16, s)); O.z += (P.z - O.z) * ice; const vy = P.y - O.y; if (vy < 0) O.y = P.y + vy * 0.15; else O.y += vy * 0.55; if (d > 0.05 && this.onHit) this.onHit(P, d); } }
      if (ball && it === 2) for (let i = 0; i < n; i++) { const P = p[i], dx = P.x - ball.pos.x, dy = P.y - ball.pos.y, dz = P.z - ball.pos.z, R = ball.r + this.rad[i] * 0.7, l = Math.hypot(dx, dy, dz); if (l < R && l > 1e-4) { const k = (R - l) / l; P.x += dx * k; P.y += Math.max(dy * k, 0.01); P.z += dz * k; const O = o[i]; O.x += (P.x - O.x - ball.vel.x * H) * 0.12; O.z += (P.z - O.z - ball.vel.z * H) * 0.12; } }
    }
    if (this.speed < 0.55) this.still += H; else this.still = 0;
  }
  /** lying quietly? */
  get settled() { return this.t > 0.9 && (this.still > 0.35 || this.t > 5) || this.slide > 0 && this.t > this.slide && this.low; }
  /** hips near the ground: from here one can get up, even while still sliding */
  get low() { const h = this.p[0]; return h.y - this.ground(h.x, h.z, h.y).y < 0.42; }
  /** true when the chest faces down */
  get faceDown() { _u.copy(this.p[1]).sub(this.p[0]).normalize(); this._right(_r); _f.crossVectors(_u, _r); return _f.y < 0; } // forward = up x right for a -Z facing character
  _right(out) { out.set(0, 0, 0); for (const c of this.chains) out.addScaledVector(this.p[c.a], c.right ? 1 : -1); return out.normalize(); }
  _write() {
    const { actor, p } = this, { rig, bones } = actor, S = rig.spec; const line = (arm, out) => { out.set(0, 0, 0); for (const c of this.chains) if (c.arm === arm) out.addScaledVector(p[c.a], c.right ? 1 : -1); return out; };
    _u.copy(p[1]).sub(p[0]); _a.copy(this.rest[1]).sub(this.rest[0]); basisQuat(_a, X, _u, line(false, _r), _qh); basisQuat(_a, X, _u, line(true, _r), _qc);
    const h = bones.hips; actor.root.position.set(p[0].x, p[0].y - rig.at[0].y, p[0].z); actor.root.quaternion.identity(); actor.body.position.set(0, 0, 0); actor.body.quaternion.identity(); h.position.copy(rig.off[0]); h.quaternion.copy(_qh);
    const put = (name, qWorld) => { const b = bones[name]; const par = b.parent; worldQ(par, h, _w); b.quaternion.copy(_w.invert()).multiply(qWorld); };
    for (const b of rig.spec.bones) if (b.name !== 'hips') bones[b.name].quaternion.identity();
    put(S.chest, _qc); _u.copy(p[2]).sub(p[1]); _a.copy(this.rest[2]).sub(this.rest[1]); basisQuat(_a, X, _u, _b.copy(X).applyQuaternion(_qc), _w2); put(S.head, _q.copy(_w2));
    for (const c of this.chains) { const A = p[c.a], B = p[c.b], E = p[c.e]; _u.copy(B).sub(A); _r.copy(E).sub(B); _f.copy(E).sub(A).normalize(); _p.copy(_u).addScaledVector(_f, -_u.dot(_f)); _b.copy(c.c.pole).applyQuaternion(c.arm ? _qc : _qh); if (_p.length() < 0.05) _p.copy(_b); else _p.normalize().lerp(_b, 0.25); basisQuat(c.c.u0, c.c.pole, _u, _p, _w2); put(c.bones[0], _q.copy(_w2)); basisQuat(c.c.l0, c.c.pole, _r, _p, _w2); put(c.bones[1], _q.copy(_w2)); }
  }
  /** hand back to animation: root stands on the ground under the hips, turned so that head/feet direction stays. Bones keep their current pose for blending. */
  finish() { const { actor } = this; const down = this.faceDown, vx = (this.p[0].x - this.o[0].x) / H, vz = (this.p[0].z - this.o[0].z) / H; const p = this.p; _u.copy(p[1]).sub(p[0]); const yaw = Math.atan2(-_u.x, -_u.z); // direction from hips to head on the ground plane
    this.active = false; actor.ragdoll = false; const g = this.ground(p[0].x, p[0].z, p[0].y); const rootY = down ? yaw : yaw + Math.PI; _q.setFromAxisAngle(UP, rootY); const h = actor.bones.hips; _w.copy(_q).invert(); h.quaternion.premultiply(_w); const wy = p[0].y; actor.root.position.set(p[0].x, g.y, p[0].z); actor.root.quaternion.copy(_q); const P = actor.pose; for (let i = 0; i < actor.list.length; i++) P.q[i].copy(actor.list[i].quaternion); P.pos.set(0, wy - g.y - actor.rig.at[0].y, 0); actor.apply(); return { faceDown: down, yaw: rootY, vx, vz }; }
}
const H = 1 / 120; const chain = [];
function worldQ(b, hips, out) { chain.length = 0; let o = b; while (o && o !== hips) { chain.push(o); o = o.parent; } out.copy(hips.quaternion); for (let i = chain.length - 1; i >= 0; i--) out.multiply(chain[i].quaternion); return out; }
