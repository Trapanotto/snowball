// The brown bear: sculpted body (tools/sculpt/bear.mjs), coat of real strands (bear/fur.js, bear/hair.js), procedural clips (bear/clips.js). One animal at a time.
import * as THREE from 'three/webgpu';
import { positionLocal, normalLocal, attribute } from 'three/tsl';
import { Rig, Actor, Pose } from './rig.js';
import { BEAR } from './bear/spec.js';
import { growFur } from './bear/fur.js';
import { makeHair } from './bear/hair.js';
import { makeLook, makeSkinMaterials } from './bear/material.js';
import { CLIPS, WALK, RUN, LEGS } from './bear/clips.js';
import { clamp, damp, smooth, TAU } from '../core/math.js';

const V3 = THREE.Vector3, UP = new V3(0, 1, 0), _v = new V3(), _u = new V3(), _q = new THREE.Quaternion(); const SHADOW_LAYER = 11; // seen by the lamp only
const SIZE = 1.68; // the sculpt is an average animal, beside the snowball of the film stands a giant (1.95 m at the hump, as high as the ball). Clips and skeleton stay in the size of the sculpt, only the body is drawn larger: whatever comes from the world or goes there is converted
const PAWS = LEGS.map(l => [l.ball.x * SIZE, (l.ball.z + (l.fore ? 0 : 0.05)) * SIZE]), SINK = 0.03; // the snow gives way a little
const HIPS = BEAR.bones[0].at, BELLY = BEAR.bones.findIndex(b => b.name === 'belly');

/** how far the legs turn away from standing (rad): swing forward, spread, bend of elbow or knee. dir: which way the lower half folds */
const LIMITS = { arm: { swing: [-1.2, 1.7], out: [-0.25, 0.85], flex: [-0.45, 1.5], dir: 1 }, leg: { swing: [-0.9, 1.3], out: [-0.2, 0.7], flex: [-0.5, 1.3], dir: -1 } }; const X = new V3(1, 0, 0), TRUNK = ['hips', 'spine', 'chest'];
/** a and its child b share the turn that physics put into b alone */
const share = (a, b) => { _q.identity().slerp(b.quaternion, 0.5); a.quaternion.copy(_q); b.quaternion.premultiply(_q.invert()); };

export class BearActor extends Actor {
  constructor(ctx, rig, o) {
    super(rig, o); this.body.scale.setScalar(SIZE); this.ctx = ctx; this.tmp = new Pose(rig); this.lie = { side: 1, roll: 1.42 }; this.breath = 0; this.shed = 0; this.fresh = true;
    /** true: walk and run are driven by the distance the root really moves, so the paws never slide. false: by time (treadmill, for look-dev) */
    this.sync = true; this.gait = { k: 1, v: 0, f: 0, w: 0 }; this.head = 0; this.last = new V3(); this.plane = { h: 0, x: 0, z: 0, tw: 0 }; this.slope = { x: 0, z: 0 }; this.jelly = { y: 0, vy: 0, x: 0, vx: 0, hy: 0, hx: 0 }; this.paws = LEGS.map(() => ({ down: true, hit: false, t: 0 })); this.powder = 0; this.wasDoll = false; this.limb = LEGS.map(() => ({ a: 0, b: 0, f: 0 }));
  }
  /** height of the snow above the plane the body stands on, in the body's frame */
  ground(x, z) { const p = this.plane; return this.slope.x * x + this.slope.z * z + p.tw * SIZE * x * z; }
  touch(l, u, duty) { const w = this.paws[l.i]; if (!w.down && u < duty * 0.5) w.hit = true; w.down = true; }
  free(l) { this.paws[l.i].down = false; }
  play(name, o = {}) {
    if (name === 'getUp') { if (this.wasDoll) this._takeOver(); else if (o.side) this.lie = { side: o.side, roll: 1.42 * o.side }; } this.wasDoll = false; return super.play(name, o);
  }
  /** physics leaves the hips anywhere: turn the root under the animal so that head and feet stay where they are, and remember on which side it lies */
  _takeOver() {
    const q = this.pose.q[0], R = this.root; this.pose.pos.y = (this.pose.pos.y + HIPS[1]) / SIZE - HIPS[1]; _v.set(0, 0, -1).applyQuaternion(q); if (_v.z > 0) { _q.setFromAxisAngle(UP, Math.PI); R.quaternion.multiply(_q); q.premultiply(_q); }
    R.position.sub(_v.set(0, 0, HIPS[2] * SIZE).applyQuaternion(R.quaternion)); _u.set(0, 1, 0).applyQuaternion(q); const roll = clamp(Math.atan2(-_u.x, _u.y), -2.2, 2.2); this.lie = { side: roll < 0 ? -1 : 1, roll }; R.updateMatrixWorld(true);
    const g = this.ctx.groundAt; if (g) { const y = g(R.position.x, R.position.z); this.pose.pos.y += (R.position.y - y) / SIZE; R.position.y = y; } this.apply(); this.fresh = true;
  }
  /** does the belly see the sky? */
  _open(dt) { const u = this.look; if (!u) return; _q.copy(this.root.quaternion).multiply(this.body.quaternion); for (const n of TRUNK) _q.multiply(this.bones[n].quaternion); const up = _v.set(0, 0, -1).applyQuaternion(_q).y, back = _u.set(0, 1, 0).applyQuaternion(_q).y, o = Math.max(smooth(0.25, 0.80, up), smooth(0.45, -0.45, back)); u.open.value = this.fresh || dt <= 0 ? o : damp(u.open.value, o, 9, dt); }
  /** the tumbling body is a handful of free points: bring its joints back to what a bear can do, or the skin twists into a rag */
  _joints() {
    const { bones: b, rig, list } = this, k = this.wasDoll ? 0.35 : 1; share(b.spine, b.chest); share(b.neck, b.head); b.jaw.quaternion.setFromAxisAngle(X, -0.16);
    for (const l of LEGS) {
      const c = rig.chains[l.chain], m = l.fore ? LIMITS.arm : LIMITS.leg, s = this.limb[l.i], up = list[c.a].quaternion, low = list[c.b].quaternion, u = c.u0; const a0 = Math.atan2(-u.z, -u.y), b0 = Math.asin(u.x * l.k);
      _v.copy(u).applyQuaternion(up); let swing = Math.atan2(-_v.z, -_v.y) - a0; swing += TAU * Math.round((s.a - swing) / TAU); const out = Math.asin(clamp(_v.x * l.k, -1, 1)) - b0; _u.copy(c.l0).applyQuaternion(low); const flex = Math.acos(clamp(_u.dot(u), -1, 1)) - Math.acos(clamp(c.l0.dot(u), -1, 1));
      s.a += (clamp(swing, ...m.swing) - s.a) * k; s.b += (clamp(out, ...m.out) - s.b) * k; s.f += (clamp(flex, ...m.flex) - s.f) * k;
      const A = a0 + s.a, O = b0 + s.b; up.setFromUnitVectors(u, _v.set(Math.sin(O) * l.k, -Math.cos(O) * Math.cos(A), -Math.cos(O) * Math.sin(A))); low.setFromAxisAngle(X, s.f * m.dir); list[c.e].quaternion.setFromAxisAngle(X, l.fore ? -0.5 : -0.1); b[l.tip].quaternion.setFromAxisAngle(X, -0.3);
    }
  }
  update(dt, camera = null) {
    const { root, body, gait, clip, ctx } = this, P = root.position; if (camera) { const d = camera.position.distanceTo(P) * (camera.fov / 60); let hit = false; for (const l of this.lods) { const v = !hit && d < l.upTo; l.mesh.visible = v; hit ||= v; } if (this.hard) this.hard.visible = d < 16; }
    if (this.ragdoll) { body.position.set(0, 0, 0); body.quaternion.identity(); this.list[0].position.set(0, HIPS[1] / SIZE, 0); this._joints(); this._open(1 / 60); this.wasDoll = true; this.fresh = true; this.powder = 1; return; } // physics keeps the hips on the root
    if (!clip) return;
    // --- how fast is somebody moving us?
    _v.copy(P).sub(this.last); this.last.copy(P); const jump = this.fresh || _v.lengthSq() > 0.36, ahead = jump ? 0 : -_v.applyQuaternion(_q.copy(root.quaternion).invert()).z; if (jump) gait.v = 0; else if (dt > 0) gait.v = damp(gait.v, Math.abs(ahead) / dt, 9, dt);
    const g = clip.stride ? clip : CLIPS.walk; if (!this.sync) { gait.v = clip.stride ? (SIZE * clip.stride / clip.dur) * this.speed : 0; gait.k = 1; } else gait.k = damp(gait.k, clamp(Math.sqrt(gait.v / (SIZE * g.stride / g.dur)), 0.5, 1.12), jump ? 1e3 : 5, dt);
    { _u.set(0, 0, -1).applyQuaternion(root.quaternion); const h = Math.atan2(-_u.x, -_u.z), dh = Math.atan2(Math.sin(h - this.head), Math.cos(h - this.head)), f = Math.max(gait.v, 0.4) / (SIZE * g.stride * gait.k); this.head = h; gait.w = jump || dt <= 0 ? 0 : damp(gait.w, clamp(dh / dt / f, -0.7, 0.7), 6, dt); } // turn per clip cycle
    const df = this.sync ? (ahead * Math.hypot(1, this.plane.z)) / (SIZE * g.stride * gait.k) : clip.stride ? (dt * this.speed) / clip.dur : 0; gait.f = (gait.f + df + 1) % 1;
    // --- clip time. Walking and running advance with the distance covered
    let t; if (clip.stride) { if (this._phase !== clip) { this._phase = clip; gait.f = (this.t / clip.dur) % 1; } t = this.t = gait.f * clip.dur; } else { this._phase = null; t = this.t += dt * this.speed; if (clip.loop) t %= clip.dur; else if (t >= clip.dur) { t = clip.dur; this.done = true; } }
    this._conform(dt, clip.free);
    const { pose, tmp } = this; pose.reset(); clip.fn(pose, t, this);
    if (this.sync && !clip.free) { // legs follow the root even while a standing clip begins, and stand still when the root does
      const go = clip.stride ? smooth(0.05, 0.45, gait.v) : clip.loop ? smooth(0.06, 0.5, gait.v) : 1; if (clip.stride && go < 0.999) { tmp.reset(); this.idleT = ((this.idleT || 0) + dt) % 1; CLIPS.idle.fn(tmp, this.idleT, this); pose.mix(tmp, go); } else if (!clip.stride && clip.loop && go > 0.001) { tmp.reset(); CLIPS.walk.fn(tmp, gait.f * WALK.dur, this); pose.mix(tmp, 1 - go); }
    }
    if (this.fadeT < 1) { this.fadeT = Math.min(1, this.fadeT + dt / this.fade); pose.mix(this.from, smooth(0, 1, this.fadeT)); } this.apply(); this._loose(dt); this._open(dt); if (dt > 0 && !clip.free) this._prints(); this.fresh = false;
    // --- snow in the coat: a tumble powders the bear, shaking throws it off
    const u = this.look; if (u) { if (this.clipName === 'getUp' || this.clipName === 'sitDazed') this.powder = Math.max(this.powder, 0.8); this.powder = Math.max(0, this.powder - dt * (this.shed * 1.1 + 0.004)); u.snow.value = damp(u.snow.value, 0.30 + 0.50 * this.powder, 6, dt); }
    if (this.shed > 0.2 && dt > 0 && (this._puff = (this._puff || 0) - dt) < 0) { this._puff = 0.11; this.bones.chest.getWorldPosition(_v); ctx.fx?.burst({ pos: [_v.x, _v.y + 0.1, _v.z], dir: [0, 0.6, 0], speed: 3.2, amount: 0.10 * this.shed * (0.3 + this.powder), radius: 0.5, kind: 'snow' }); }
  }
  /** lets the body follow the slope: length axis fully, across only a little (the legs do the rest) */
  _conform(dt, off) {
    const { plane: p, slope: s, root, body, ctx } = this; if (off || !ctx.groundAt) { p.h = p.x = p.z = p.tw = s.x = s.z = 0; body.position.set(0, off ? 0 : -SINK, 0); body.quaternion.identity(); return; }
    _u.set(0, 0, -1).applyQuaternion(root.quaternion); const l = Math.hypot(_u.x, _u.z) || 1, sn = -_u.x / l, cs = -_u.z / l; let h = 0, gx = 0, gz = 0, tw = 0; for (let i = 0; i < 4; i++) { const [x, z] = PAWS[i], y = ctx.groundAt(root.position.x + x * cs + z * sn, root.position.z - x * sn + z * cs) - root.position.y; h += y / 4; gx += (y * Math.sign(x)) / 4; gz += (y * (z > 0 ? 1 : -1)) / 4; tw += y * Math.sign(x) * (z > 0 ? 1 : -1) / 4; }
    const X = 0.184 * SIZE, Z = 0.47 * SIZE; gx = clamp(gx / X, -0.8, 0.8); gz = clamp(gz / Z, -0.8, 0.8); tw = clamp(tw / (X * Z), -1, 1); const k = this.fresh ? 1 : 1 - Math.exp(-11 * dt); p.h += (h - p.h) * k; p.x += (gx - p.x) * k; p.z += (gz - p.z) * k; p.tw += (tw - p.tw) * k;
    const roll = Math.atan(p.x) * 0.4; s.x = p.x - Math.tan(roll); s.z = 0; body.position.set(0, p.h - SINK, 0); body.rotation.set(Math.atan(-p.z), 0, roll);
  }
  /** fat and belly lag behind the movement of the body */
  _loose(dt) {
    const j = this.jelly, hy = this.pose.pos.y + this.root.position.y, hx = this.pose.pos.x; if (this.fresh || dt <= 0) { j.y = j.vy = j.x = j.vx = 0; } else { const ay = clamp((hy - j.hy) / dt, -4, 4), ax = clamp((hx - j.hx) / dt, -3, 3); const n = 2, h = dt / n; for (let i = 0; i < n; i++) { j.vy += ((ay - j.vy) * 9 - j.y * 190) * h * 1; j.y += (j.vy - ay) * h; j.vx += ((ax - j.vx) * 9 - j.x * 170) * h; j.x += (j.vx - ax) * h; } j.y = clamp(j.y, -0.05, 0.05); j.x = clamp(j.x, -0.04, 0.04); } j.hy = hy; j.hx = hx;
    const o = this.rig.off[BELLY]; this.list[BELLY].position.set(o.x + j.x, o.y + j.y - 0.010 * this.breath, o.z);
  }
  /** paw prints and the powder a heavy paw kicks up */
  _prints() {
    const { ctx, root, body, paws } = this; let any = false; for (const w of paws) any ||= w.hit; if (!any) return; root.updateMatrixWorld(true);
    for (const l of LEGS) { const w = paws[l.i]; if (!w.hit) continue; w.hit = false; this.bones[l.tip].getWorldPosition(_v); _u.set(0, 0, 1).applyQuaternion(root.quaternion); const a = SIZE * (l.fore ? 0.07 : 0.13), fast = this.gait.v > 3; ctx.trail?.stamp?.(_v.x - _u.x * 0.03, _v.z - _u.z * 0.03, _v.x + _u.x * a, _v.z + _u.z * a, 0.085 * SIZE, 0.055); const f = fast ? 0.02 : 0.13; ctx.fx?.burst({ pos: [_v.x - _u.x * f, _v.y - 0.015, _v.z - _u.z * f], dir: [-_u.x * 0.6, 0.6, -_u.z * 0.6], speed: fast ? 3.2 : 0.9, amount: fast ? 0.22 : 0.03, radius: fast ? 0.12 : 0.08, kind: 'snow' }); } // a walking paw pushes the snow up in front of its toes
  }
}

export async function createBear(ctx) {
  const Q = new URLSearchParams(globalThis.location?.search || ''); const g = await ctx.loadMeshes('bear'), look = makeLook(), mat = makeSkinMaterials(ctx, look, g.meta.lmax); const ch = new MessageChannel(); let go = null; ch.port1.onmessage = () => go(); const wait = () => new Promise(r => { go = r; ch.port2.postMessage(0); }); // lets the page breathe; unlike timers this is not slowed down in a hidden tab
  for (const k of ['skin', 'mid', 'far']) { const a = g[k].attributes.groom.array, t = new Int8Array(a.length); for (let i = 0; i < a.length; i++) t[i] = i % 4 === 3 ? a[i] >> 1 : Math.round(a[i] / 127.5 * 127 - 127); g[k].setAttribute('tangent', new THREE.BufferAttribute(t, 4, true)); } // the way the hair lies (w: how steeply it stands). Under this name three turns it with the bones, like the normal
  const fur = await growFur(g.skin, { lmax: g.meta.lmax, cover: +(Q.get('cover') || 2.4), pause: wait }); ch.port1.close();
  const actor = new BearActor(ctx, new Rig(BEAR), { name: 'bear', height: 1.2 * SIZE, clips: CLIPS, lods: [{ geometry: g.skin, material: mat.skin, upTo: 5 }, { geometry: g.mid, material: mat.skin, upTo: 26 }, { geometry: g.far, material: mat.skin }] }); actor.look = look; actor.count = fur.count;
  const dress = (geo, m, parent) => { const o = new THREE.SkinnedMesh(geo, m); o.bind(actor.skeleton, new THREE.Matrix4()); o.frustumCulled = false; o.receiveShadow = true; parent.add(o); return o; };
  for (const l of actor.lods) l.mesh.castShadow = false; actor.hard = dress(g.parts, mat.parts, actor.body); // eyes, nose, claws, teeth
  { // the lamp sees a coarse body, as thick as the coat (and safely below short hair)
    const m = new THREE.MeshBasicNodeMaterial(); m.name = 'bearShadow'; const l = attribute('fur', 'vec4').x; m.positionNode = positionLocal.add(normalLocal.mul(l.mul(l).mul(g.meta.lmax).sub(0.030).mul(0.45).max(-0.006))); const s = dress(g.mid, m, actor.body); s.castShadow = true; s.receiveShadow = false; s.layers.set(SHADOW_LAYER); ctx.atmo.key.shadow.camera.layers.enable(SHADOW_LAYER); }
  const hair = actor.hair = makeHair(ctx, actor, fur, look); if (Q.has('nofur')) hair.mesh.visible = false;
  actor.root.visible = false; ctx.scene.add(actor.root); actor.play('idle', { fade: 0 }); actor.update(0, null); let free = true;
  return {
    size: SIZE, strideWalk: WALK.stride * SIZE, strideRun: RUN.stride * SIZE, durWalk: WALK.dur, durRun: RUN.dur, actor, look, hair,
    /** the one bear; a second spawn while it is out hands out the same animal */
    spawn() { free = false; actor.root.visible = true; actor.ragdoll = false; actor.wasDoll = false; actor.fresh = true; actor.sync = true; actor.powder = 0; actor.gaze = 0; actor.gait.v = 0; actor.body.position.set(0, 0, 0); actor.body.quaternion.identity(); actor.play('idle', { fade: 0, restart: true, phase: Math.random() * 10 }); return actor; },
    release(a = actor) { free = true; a.root.visible = false; a.ragdoll = false; }, update() {}, get free() { return free; },
  };
}
