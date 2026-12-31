// Everybody in the game: riders, hikers, skaters, guests, the waiter. Sculpted and tailored offline (tools/sculpt/humans*.mjs), dressed and coloured here, moved by human/clips.js.
//   const H = await createHumans(ctx); const a = H.spawn('boarderYellow', { seed: 3 }); a.root.position.set(x, y, z); a.play('thumbsUp'); a.update(dt, camera); H.release(a);
// Beyond Actor: a.type, a.gear {board, skiL, poleR, pack, tray, plateA, mug, ...}, a.dropGear(), a.seatY, a.watch (Vector3 or null = the camera): what startled / staring / cheering people look at.
import * as THREE from 'three/webgpu';
import { Rig, Actor } from './rig.js';
import { HUMAN } from './human/spec.js';
import { loadAtlas, humanMaterial } from './human/material.js';
import { assemble } from './human/parts.js';
import { TYPES } from './human/types.js';
import { CLIPS } from './human/clips.js';
import { mountOf } from './human/kit.js';
import { PAINT, LOOSE, GRIP, SKATE_H, paintGear, boardMount, skiMount } from './human/gear.js';
export const FAR = 16; // metres: from here on the light mesh is enough
const FULL = 9, CLOSE = 6.5; // in a crowd only about the FULL nearest people get the full mesh, but everybody within CLOSE metres does
const ORIGIN = [0, 0, 0], ZERO = new THREE.Matrix4().makeScale(0, 0, 0), ONE = new THREE.Matrix4();
/** everything a type carries: [name in actor.gear, piece, [bone, position, rotation, scale], can it be lost, sits on] */
const kitOf = d => { const L = []; for (const g of d.gear || []) { if (g.startsWith('board')) L.push(['board', g, boardMount(), true]); else if (g === 'skis') for (const k of 'RL') L.push(['ski' + k, 'ski', skiMount(k), true]); else if (g === 'poles') for (const k of 'RL') L.push(['pole' + k, 'pole', mountOf(k, GRIP.pole), true]); else if (g === 'pack') L.push(['pack', 'pack', ['chest', ORIGIN, ORIGIN], false]); else if (g === 'tray') L.push(['tray', 'tray', mountOf('R', GRIP.tray), true], ['plateA', 'plateA', [0, [-0.098, 0.0065, 0.012], [0, 0.5, 0], 0.76], true, 'tray'], ['plateB', 'plateB', [0, [0.100, 0.0065, -0.018], [0, 2.1, 0], 0.76], true, 'tray']); } if (d.seated) L.push(['fork', 'fork', mountOf('R', GRIP.fork), true], ['mug', 'mug', mountOf('R', GRIP.mug), true]); return L; };
/** drawn by the camera of the key light only: people in full detail throw the shadow of their light mesh, nobody can tell and it saves half of their triangles */
class ShadowOnly extends THREE.Layers { constructor(cam) { super(); this.cam = cam; } test(l) { return l === this.cam.layers; } }
const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), HALF = HUMAN.bones.filter(b => b.half), START = { board: 'ride', skis: 'ski', skates: 'skate' }; const hash = (s, k) => { const x = Math.sin(s * 127.1 + k * 311.7 + 1.3) * 43758.5453; return x - Math.floor(x); };

class Human extends Actor {
  constructor(shop, type) {
    const d = TYPES[type], [near, far] = shop.body(type), s = d.scale || 1; super(shop.rig, { lods: [{ geometry: near, material: shop.material, upTo: FAR }, { geometry: far, material: shop.material }], clips: CLIPS, name: type, height: 1.78 * s });
    this.type = type; this.shop = shop; this.def = d; this.seatY = 0.45; this.v = new Float32Array(8); this.eye = new THREE.Vector3(); this.hasEye = false; this.watch = null; this.face = 1; this.starts = 0; this.sat = false; this.root.scale.setScalar(s); this.lift = d.skates ? SKATE_H : 0; this.home = d.skates ? 'skates' : d.gear?.some(g => g.startsWith('board')) ? 'board' : d.gear?.includes('skis') ? 'skis' : ''; this.indoor = !!d.seated || type === 'waiter';
    for (const l of this.lods) l.mesh.frustumCulled = true; this.pose.lift = this.from.lift = this.lift; this.near = true;
    if (shop.sun) { const c = this.caster = new THREE.SkinnedMesh(far, shop.material), b = this.lods[0].mesh; c.bind(this.skeleton, new THREE.Matrix4()); c.boundingSphere = b.boundingSphere; c.castShadow = true; c.layers = new ShadowOnly(shop.sun); c.name = type + ':shadow'; c.userData.noMirror = true; b.castShadow = false; this.body.add(c); }
    this.root.updateMatrixWorld = function (force) { if (this.visible) THREE.Object3D.prototype.updateMatrixWorld.call(this, force); }; // whoever waits in the pool costs nothing
    for (const b of HALF) { const o = this.bones[b.name], src = this.bones[b.half]; o.updateMatrix = function () { this.quaternion.identity().slerp(src.quaternion, 0.5); THREE.Object3D.prototype.updateMatrix.call(this); }; } // elbows, knees, hips keep their volume
    // pieces of gear are bones of the body mesh (see assemble); one that is put away shrinks to nothing. Their groups are handles: position in the world, visible or not
    this.gear = {}; this.items = []; const S = this.skeleton, items = this.items; for (const [key, name, m, loose, on] of shop.kit(type)) { const g = new THREE.Group(); g.name = key; if (on) { this.gear[on].add(g); g.position.set(...m[1]); g.rotation.set(...m[2]); g.scale.setScalar(m[3]); } else super.attach(m[0], g, m[1], m[2]); this.gear[key] = g; const it = { key, name, group: g, on: on ? this.gear[on] : null, loose, prop: !!on || name === 'fork' || name === 'mug' || name === 'tray', inv: new THREE.Matrix4(), shown: true }; items.push(it); S.bones.push(g); S.boneInverses.push(it.inv); }
    S.boneMatrices = new Float32Array(S.bones.length * 16); S.update = function () { for (const it of items) { const v = it.group.visible && (!it.on || it.on.visible); if (v !== it.shown) { it.shown = v; it.inv.copy(v ? ONE : ZERO); } } THREE.Skeleton.prototype.update.call(this); };
    this.list[0].visible = false; // no mesh hangs below the bones, so the renderer need not walk through them
    this.reset(0);
  }
  /** something foreign on a bone: now the renderer has to look there */
  attach(bone, object, pos, rot) { this.list[0].visible = true; return super.attach(bone, object, pos, rot); }
  /** as good as new: gear back in place, own temper from the seed */
  reset(seed) { this.seed = seed; for (let i = 0; i < 8; i++) this.v[i] = hash(seed + 1, i); const p = this.p; p.lean = p.speed = p.look = p.crouch = p.progress = 0; this.watch = null; this.hasEye = false; this.ragdoll = false; this.feet = this.home; this.face = 1; this.clip = null; this.ct = this.cyc = this.ts = this.ls = this.turn = this.lp = undefined; this.sat = false; this.body.position.set(0, 0, 0); this.body.quaternion.identity(); this.root.rotation.set(0, 0, 0); this.pose.reset(); for (const it of this.items) { it.dropped = false; it.group.visible = !it.prop; } }
  play(name, o = {}) { const was = this.clip; if (was?.rebase && was !== this.clips[name]) this.rebase(); super.play(name, o); const c = this.clip; if (c !== was || o.restart) { this.starts++; this.sat = !!c.sit || (this.sat && (name === 'laugh' || name === 'cheer')); this.wait = 0; for (const it of this.items) if (it.prop && !it.dropped) it.group.visible = c.prop === it.name || (c.prop === 'tray' && it.name.startsWith('plate')); } return this; }
  /** moves the root under the hips: afterwards the next clip starts where this one ended */
  rebase() { const p = this.pose.pos; _v.set(p.x, 0, p.z).multiplyScalar(this.root.scale.x).applyQuaternion(_q.copy(this.root.quaternion)); this.root.position.x += _v.x; this.root.position.z += _v.z; p.x = p.z = 0; }
  update(dt, camera = null) {
    if (camera) { this.eye.copy(camera.position); this.hasEye = true; if (!this.warm) { this.warm = this.shop.gate(); this.body.visible = this.warm; } }
    if (camera) this.lods[0].upTo = this.shop.switchAt(this.root.position, camera) + (this.near ? 0.5 : 0); super.update(dt, camera); if (camera) { this.near = this.lods[0].mesh.visible; if (this.caster) this.caster.visible = this.near; }
    if (this.done && this.clip?.next && !this.ragdoll && (this.wait += dt) > 0.12) this.play(this.clip.next, { fade: 0.5 });
  }
  /** lets go of everything that is not sewn on. Returns the pieces as free objects in ctx.scene (each with .half [x, y, z] and .mass, centred on its box); they are recycled, just hide them when done */
  dropGear() { const out = []; this.root.updateMatrixWorld(true); for (const it of this.items) { if (!it.loose || it.dropped || !it.group.visible) continue; it.dropped = true; out.push(this.shop.loose(it)); } for (const it of this.items) if (it.dropped) it.group.visible = false; if (this.home !== 'skates') this.feet = ''; return out; }
}

export async function createHumans(ctx) {
  const [lib, atlas] = await Promise.all([ctx.loadMeshes('humans'), loadAtlas('humans_map')]); const bodies = {}, kits = {}, gears = {}, rings = {}, pools = {}, types = Object.keys(TYPES), all = [];
  const shop = { rig: new Rig(HUMAN), material: humanMaterial(ctx, atlas, lib.meta), sun: ctx.atmo?.key?.shadow?.camera, frame: -1, n: 0, seen: -1, far: FAR, crowd: new Uint16Array(FAR),
    kit: t => (kits[t] ??= kitOf(TYPES[t])), gear: n => (gears[n] ??= paintGear(lib, n)),
    body(t) { return (bodies[t] ??= [0, 1].map(l => assemble(lib, TYPES[t].parts, l, this.kit(t).map(([, name], i) => ({ g: this.gear(name)[l], bone: this.rig.n + i, name })).filter(q => !(l && q.name === 'fork'))))); },
    /** distance at which people change to the light mesh. Counts who was in front of the camera in the last picture: the fuller it was, the closer the switch */
    switchAt(p, cam) { const f = ctx.renderer.info?.frame ?? performance.now(), N = this.crowd; if (f !== this.seen) { this.seen = f; let k = 0, n = 0; while (k < FAR && (n += N[k]) <= FULL) k++; this.far += Math.max(-1, Math.min(0.15, Math.max(CLOSE, k) - this.far)); N.fill(0); } const d = cam.position.distanceTo(p), e = cam.matrixWorld?.elements; if (d < FAR && (!e || (p.x - cam.position.x) * e[8] + (p.y - cam.position.y) * e[9] + (p.z - cam.position.z) * e[10] < 1)) N[d | 0]++; return this.far; },
    /** new people enter the picture two per frame, so a full hut does not cost one long frame */
    gate() { const f = ctx.renderer.info?.frame ?? performance.now(); if (f !== this.frame) { this.frame = f; this.n = 0; } return this.n++ < 2; },
    /** one more free copy of a piece of gear, centred on its box */
    spare(name) { const r = (rings[name] ??= { list: [], i: 0 }), g = gears[name][0], c = g.boundingBox || (g.computeBoundingBox(), g.boundingBox); r.c ??= c.getCenter(new THREE.Vector3()); r.g ??= g.clone().translate(-r.c.x, -r.c.y, -r.c.z); const m = new THREE.Mesh(r.g, shop.material); m.castShadow = m.receiveShadow = true; m.visible = false; m.name = 'loose:' + name; r.list.push(m); return m; },
    loose(it) { const kind = PAINT[it.name].mesh, L = LOOSE[kind], r = (rings[it.name] ??= { list: [], i: 0 }); if (r.i >= r.list.length && r.list.length < 6) this.spare(it.name); const m = r.list[r.i++ % r.list.length]; ctx.scene.add(m); it.group.matrixWorld.decompose(m.position, m.quaternion, m.scale); m.position.add(_v.copy(r.c).multiply(m.scale).applyQuaternion(m.quaternion)); m.half = L.half.map((h, i) => h * m.scale.getComponent(i)); m.mass = L.mass; m.kind = kind; m.userData.half = m.half; m.visible = true; m.updateMatrixWorld(true); return m; } };
  const make = t => { const a = new Human(shop, t); a.root.visible = false; ctx.scene.add(a.root); all.push(a); return a; };
  // one of each is always there; guests and riders come in numbers
  for (const t of types) { pools[t] = []; for (let i = TYPES[t].seated ? 3 : /board|skier/.test(t) ? 2 : 1; i > 0; i--) pools[t].push(make(t)); await 0; }
  for (const t of types) { const a = pools[t][0]; for (const it of a.items) if (it.loose && (rings[it.name]?.list.length || 0) < a.items.filter(o => o.name === it.name).length) a.root.add(shop.spare(it.name)); } // waits, hidden, below its owner: whoever warms up that person warms this up too, so the first crash does not stutter
  return { types, all, material: shop.material,
    spawn(type, { seed = Math.random() * 1000 } = {}) { const P = pools[type]; if (!P) throw new Error('humans: no type ' + type); const a = P.pop() || make(type); a.free = false; a.reset(seed); if (!a.root.parent) ctx.scene.add(a.root); a.root.visible = true; const c = TYPES[type]; a.play(c.seated ? 'sitTalk' : type === 'waiter' ? 'carry' : START[a.home] || 'stand', { phase: hash(seed, 9) * 3 }); return a; },
    release(a) { if (!a || a.free) return; a.free = true; a.root.visible = false; a.clip = null; pools[a.type].push(a); },
  };
}
