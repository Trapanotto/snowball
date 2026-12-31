// Procedural character rig shared by people and the bear.
// Convention: metres, Y up, the character faces -Z, its RIGHT side is +X (…R bones), LEFT is -X (…L bones), soles on y = 0.
// In the rest pose EVERY bone has identity rotation, only its joint position matters. So "rotate about X" always means the model's X axis, carried along by the parents.
import * as THREE from 'three/webgpu';
import { clamp, smooth } from '../core/math.js';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion;
const _e = new THREE.Euler(), _q = new Q4(), _q2 = new Q4(), _a = new V3(), _b = new V3(), _c = new V3(), _d = new V3(), _t = new V3(), _u = new V3(), _n = new V3(), _w = new V3(), _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4();

/** spec = { bones: [{ name, parent|null, at: [x,y,z] rest joint position in model space }] (parents first, first bone = hips),
 *           chains: { legL: { bones: [upper, lower, end], pole: [x,y,z] rest direction the middle joint points to }, … },
 *           chest: 'chest', head: 'head', radii: { bone: metres } (collision radius at each joint, for the ragdoll), mass } */
export class Rig {
  constructor(spec) {
    this.spec = spec; this.n = spec.bones.length; this.index = {}; this.parent = []; this.at = []; this.off = [];
    spec.bones.forEach((b, i) => { this.index[b.name] = i; const p = b.parent ? this.index[b.parent] : -1; if (b.parent && p === undefined) throw new Error('rig: parent after child ' + b.name); this.parent.push(p); this.at.push(new V3(...b.at)); this.off.push(p < 0 ? new V3(...b.at) : new V3(...b.at).sub(this.at[p])); });
    this.chains = {}; for (const [k, c] of Object.entries(spec.chains || {})) { const [a, b, e] = c.bones.map(n => this.index[n]); const u = this.at[b].clone().sub(this.at[a]), l = this.at[e].clone().sub(this.at[b]); this.chains[k] = { a, b, e, lu: u.length(), ll: l.length(), u0: u.clone().normalize(), l0: l.clone().normalize(), pole: new V3(...c.pole).normalize() }; }
  }
}
/** A pose under construction. Clips write into it. */
export class Pose {
  constructor(rig) { this.rig = rig; this.q = Array.from({ length: rig.n }, () => new Q4()); this.pos = new V3(); this.P = Array.from({ length: rig.n }, () => new V3()); this.W = Array.from({ length: rig.n }, () => new Q4()); }
  reset() { for (const q of this.q) q.identity(); this.pos.set(0, 0, 0); return this; }
  copy(o) { for (let i = 0; i < this.q.length; i++) this.q[i].copy(o.q[i]); this.pos.copy(o.pos); return this; }
  /** set local rotation (euler XYZ, radians). +x pitches forward-to-back: a bone pointing down swings FORWARD (-Z) for +x … check with your eyes */
  r(bone, x = 0, y = 0, z = 0) { this.q[this.rig.index[bone]].setFromEuler(_e.set(x, y, z, 'XYZ')); return this; }
  /** rotate further, in the parent frame */
  add(bone, x = 0, y = 0, z = 0) { this.q[this.rig.index[bone]].premultiply(_q.setFromEuler(_e.set(x, y, z, 'XYZ'))); return this; }
  /** move / turn the whole body: offset of the hips from rest, rotation of the hips */
  root(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) { this.pos.set(x, y, z); this.q[0].setFromEuler(_e.set(rx, ry, rz, 'YXZ')); return this; }
  /** forward kinematics in model space -> this.P (joint positions), this.W (bone orientations) */
  fk() { const { rig } = this; for (let i = 0; i < rig.n; i++) { const p = rig.parent[i]; if (p < 0) { this.P[i].copy(rig.off[i]).add(this.pos); this.W[i].copy(this.q[i]); } else { this.P[i].copy(rig.off[i]).applyQuaternion(this.W[p]).add(this.P[p]); this.W[i].multiplyQuaternions(this.W[p], this.q[i]); } } return this; }
  /** two bone IK. target: [x,y,z] in model space for the chain's end joint, pole: direction (model space) the knee / elbow should point to. Call after root/spine are set. */
  ik(chain, target, pole = null) {
    const { rig } = this, c = rig.chains[chain]; this.fk(); const o = this.P[c.a]; _d.set(...(target.isVector3 ? target.toArray() : target)).sub(o); const L = clamp(_d.length(), Math.abs(c.lu - c.ll) + 1e-3, (c.lu + c.ll) * 0.9995); _d.normalize();
    pole ? _t.set(...(pole.isVector3 ? pole.toArray() : pole)) : _t.copy(c.pole); _t.addScaledVector(_d, -_t.dot(_d)); if (_t.lengthSq() < 1e-6) _t.set(0, 0, -1).addScaledVector(_d, _d.z); _t.normalize();
    const ca = clamp((c.lu * c.lu + L * L - c.ll * c.ll) / (2 * c.lu * L), -1, 1), sa = Math.sqrt(1 - ca * ca); _u.copy(_d).multiplyScalar(ca).addScaledVector(_t, sa).normalize(); // upper bone direction
    _w.copy(o).addScaledVector(_u, c.lu); _n.copy(o).addScaledVector(_d, L).sub(_w).normalize(); // lower bone direction
    const p = rig.parent[c.a]; basisQuat(c.u0, c.pole, _u, _t, _q); this.q[c.a].copy(this.W[p]).invert().multiply(_q); basisQuat(c.l0, c.pole, _n, _t, _q2); this.q[c.b].copy(_q).invert().multiply(_q2); return this;
  }
  /** set a bone's orientation in MODEL space (euler) no matter what the parents do: feet flat on a board, head level … */
  orient(bone, x = 0, y = 0, z = 0) { this.fk(); const i = this.rig.index[bone], p = this.rig.parent[i]; _q.setFromEuler(_e.set(x, y, z, 'YXZ')); this.q[i].copy(this.W[p]).invert().multiply(_q); return this; }
  mix(from, k) { for (let i = 0; i < this.q.length; i++) { _q.copy(from.q[i]).slerp(this.q[i], k); this.q[i].copy(_q); } this.pos.lerpVectors(from.pos, this.pos, k); return this; }
}
/** quaternion that maps rest direction a0 (with side reference p0) onto a1 (with side reference p1) */
export function basisQuat(a0, p0, a1, p1, out) { const f = (a, p, m) => { _a.copy(a).normalize(); _b.copy(p).addScaledVector(_a, -p.dot(_a)); if (_b.lengthSq() < 1e-6) _b.set(_a.y, -_a.x, 0.01).addScaledVector(_a, -_b.dot(_a)); _b.normalize(); _c.crossVectors(_a, _b); m.makeBasis(_a, _b, _c); }; f(a0, p0, _m1); f(a1, p1, _m2); return out.setFromRotationMatrix(_m2.multiply(_m1.transpose())); }

/** One living character. geometry must carry skinIndex/skinWeight in the order of spec.bones (tools/sculpt/sdf.mjs `skin`). */
export class Actor {
  /** lods: [{ geometry, material, upTo: metres }] sorted near to far. clips: { name: { dur: seconds, loop: bool, fn(P, t, actor) } } — fn starts from the rest pose every frame */
  constructor(rig, { lods, clips, name = 'actor', height = 1.8 }) {
    this.rig = rig; this.clips = clips; this.root = new THREE.Group(); this.root.name = name; this.bones = {}; const list = rig.spec.bones.map((b, i) => { const o = new THREE.Bone(); o.name = b.name; o.position.copy(rig.off[i]); this.bones[b.name] = o; return o; }); list.forEach((o, i) => { if (rig.parent[i] >= 0) list[rig.parent[i]].add(o); }); this.list = list;
    this.body = new THREE.Group(); this.body.add(list[0]); this.root.add(this.body); this.root.updateMatrixWorld(true); const inv = rig.at.map(p => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z)); this.skeleton = new THREE.Skeleton(list, inv);
    this.lods = lods.map((l, i) => { const m = new THREE.SkinnedMesh(l.geometry, l.material); m.bind(this.skeleton, new THREE.Matrix4()); m.castShadow = true; m.receiveShadow = true; m.boundingSphere = new THREE.Sphere(new V3(0, height * 0.5, 0), height * 0.95); m.frustumCulled = false; m.visible = i === 0; m.name = name + ':lod' + i; this.body.add(m); return { mesh: m, upTo: l.upTo ?? Infinity }; });
    this.pose = new Pose(rig); this.from = new Pose(rig); this.fade = 0; this.fadeT = 1; this.t = 0; this.speed = 1; this.clip = null; this.ragdoll = false; this.p = { lean: 0, speed: 0, look: 0, crouch: 0, progress: 0 }; this.seed = 0; this.height = height; this.attachments = [];
  }
  /** start a clip. fade: seconds of blending from the current pose; phase: start time */
  play(name, { speed = 1, fade = 0.25, phase = 0, restart = false } = {}) { const c = this.clips[name]; if (!c) throw new Error(`${this.root.name}: no clip ${name}`); if (this.clip === c && !restart) { this.speed = speed; return this; } this.from.copy(this.pose); this.fade = fade; this.fadeT = fade > 0 && this.clip ? 0 : 1; this.clip = c; this.clipName = name; this.t = phase; this.speed = speed; this.done = false; return this; }
  update(dt, camera = null) {
    if (camera) { const d = camera.position.distanceTo(this.root.position); let hit = false; for (const l of this.lods) { const v = !hit && d < l.upTo; l.mesh.visible = v; if (v) hit = true; } }
    if (this.ragdoll || !this.clip) return; this.t += dt * this.speed; const c = this.clip; let t = this.t; if (c.dur) { if (c.loop) t %= c.dur; else if (t >= c.dur) { t = c.dur; this.done = true; } }
    this.pose.reset(); c.fn(this.pose, t, this); if (this.fadeT < 1) { this.fadeT = Math.min(1, this.fadeT + dt / this.fade); this.pose.mix(this.from, smooth(0, 1, this.fadeT)); } this.apply();
  }
  apply() { const { pose, list, rig } = this; for (let i = 0; i < list.length; i++) list[i].quaternion.copy(pose.q[i]); list[0].position.copy(rig.off[0]).add(pose.pos); }
  /** hang an object (board, cup, tray, pole) on a bone; pos/rot in model rest space, i.e. where it would be in the rest pose */
  attach(bone, object, pos = [0, 0, 0], rot = [0, 0, 0]) { const i = this.rig.index[bone]; object.position.set(...pos).sub(this.rig.at[i]); object.rotation.set(...rot); this.list[i].add(object); this.attachments.push(object); return object; }
  /** world position of a joint */
  joint(name, out = new V3()) { return this.bones[name].getWorldPosition(out); }
}
