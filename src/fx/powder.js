// Powder: everything snow does in the air. The recipes (what a rolling ball, a burst, a snow gun throws out) are at the bottom, the machinery is in
// atlas.js (baked puffs), puffs.js (soft powder), grains.js (crumbs, clods, chips, splinters), flakes.js (snowfall), light.js (powder shadows).
import * as THREE from 'three/webgpu';
import { once } from '../core/programs.js';
import { bakePuffAtlas, FAMILY } from './atlas.js'; import { PowderLight } from './light.js'; import { GroundMap } from './ground.js'; import { Puffs } from './puffs.js'; import { Grains } from './grains.js'; import { Flakes } from './flakes.js';

/** Optional: call it before the first frame is drawn. It only plugs the powder shadow into the flood light; when createPowder has to do that later, everything on screen is compiled again. */
export function preparePowder(ctx) { return (ctx.powderLight ||= new PowderLight(ctx)); }
export async function createPowder(ctx) {
  const light = preparePowder(ctx), atlas = bakePuffAtlas(ctx.renderer), ground = new GroundMap(), fx = new Powder(ctx, { atlas, light, ground, puffs: new Puffs(ctx, atlas, light, ground), grains: new Grains(ctx, ground), flakes: new Flakes(ctx) });
  once(() => { ctx.renderer.compute([fx.puffs.sim, fx.puffs.rank, fx.grains.sim]); light.render(); }); return fx; // everything runs once now, so the first burst finds its programs ready (the meshes are compiled with the next frame: each keeps one hidden instance)
}

const V = new THREE.Vector3(), F = new THREE.Vector3(), UP = [0, 1, 0], ON_MAP = [0, 0, 1e9], NEAR = (a, b) => Math.abs(a - b) <= 0.04 * Math.max(Math.abs(a), Math.abs(b), 0.05);
class Powder {
  constructor(ctx, parts) {
    Object.assign(this, parts); this.ctx = ctx; this.time = 0; this.wind = [0, 0, 0]; this.plumes = new Map(); this.eye = new THREE.Vector3(NaN, 0, 0); this.eyeVel = new THREE.Vector3(); this.focus = new THREE.Vector3(); this.meshes = [this.puffs.mesh, ...this.grains.meshes, this.flakes.mesh]; this._passes = []; this.calm = false; this.whiteout = -9; this.cover = 0; this.lift = 0; this.aim = new THREE.Vector3();
    this.last = new Float64Array(3); this.dist = 0; this.rolling = -1; this.acc = {}; this.under = [0, 0, 0]; this.base = [0, 0, 0]; this.recipes = {}; this.layers = { r: 0, v: 0, surface: '', list: [] }; this.contact = { plane: [0, 0, -1e5], x: 0, z: 0, age: 99, solid: false, map: false }; if (ctx.groundAt) this.setGround((x, z) => ctx.groundAt(x, z));
  }
  /** fn(x, z) -> height of the snow in metres. Powder and grains then follow the terrain, not just a plane */
  setGround(fn) { this.ground.set(fn); }
  /** what particles born at pos stand on. air: how far the emitter may hang above its ground */
  _plane(out, pos, normal, air = 0, solid = false) {
    const c = this.contact, x = pos[0], y = pos[1], z = pos[2]; const near = air && c.age < 1.5 && Math.hypot(x - c.x, z - c.z) < 16 && c.plane[0] * x + c.plane[1] * z + c.plane[2] < y + 0.3;
    if (near && c.solid) { put(out, c.plane); return out; } // the ball rolls on planks or ice right here: so does everything it breaks
    const G = this.ground, h = !solid && G.fn ? G.fn(x, z) - y : 9; if (h < 0.3 && (h > -0.3 - air || (air && (c.map || !near)))) { if (G.covers(x, z)) put(out, ON_MAP); else { out[0] = out[1] = 0; out[2] = h + y; } return out; } // (snow from a tree or a roof falls all the way down)
    if (near) { put(out, c.plane); return out; }
    const n = normal || UP, k = 1 / Math.max(n[1], 0.2); out[0] = -n[0] * k; out[1] = -n[2] * k; out[2] = y - air * 0.6 - out[0] * x - out[1] * z; return out;
  }

  /** every frame while the ball touches the ground. pos: contact point, vel: m/s, normal: ground normal, amount 0..1.5, surface: groomed | powder | ice | wood */
  roll({ pos, vel, radius: r, normal = UP, amount = 1, surface = 'groomed' }, dt) {
    const L = this.last, v = Math.hypot(vel[0], vel[1], vel[2]), jump = this.rolling < 0 || Math.hypot(pos[0] - L[0], pos[1] - L[1], pos[2] - L[2]) > 0.3 + v * 0.12; if (jump) { L[0] = pos[0]; L[1] = pos[1]; L[2] = pos[2]; } this.rolling = 2;
    const step = Math.hypot(pos[0] - L[0], pos[1] - L[1], pos[2] - L[2]), s0 = this.dist; this.dist = (s0 + step) % 4000; const C = this.contact, solid = surface === 'wood' || surface === 'ice', g = this._plane(this.under, pos, normal, 0, solid); this._plane(C.plane, pos, normal, 0, true); C.x = pos[0]; C.z = pos[2]; C.age = 0; C.solid = solid; C.map = g[2] === ON_MAP[2];
    if (v > 0.4 && amount > 0.02) {
      const Y = this.layers; if (!NEAR(Y.r, r) || !NEAR(Y.v, v) || Y.surface !== surface) { Y.r = r; Y.v = v; Y.surface = surface; const S = WAKE[surface] || WAKE.groomed, k = Math.min(1, v / 12), q = 0.36 + r * 0.42; Y.list = Object.keys(S).map(name => { const o = S[name](r, v, k, q); this.tune?.(name, o); return { id: name, back: 0, side: 0, across: 0, wave: 1, ...o, base: o.density ?? 1, p0: [0, 0, 0], p1: [0, 0, 0], vel: [0, 0, 0], path: [0, 0] }; }); } // recipes are only worked out again when something changed
      const W = this.wind, X = -vel[2] / v, Z = vel[0] / v, wind = W[0] * X + W[2] * Z, dens = solid ? 0.55 + 0.45 * Math.sqrt(amount) : Math.sqrt(amount); // X, Z: unit vector to the right of the track
      for (const o of Y.list) for (let i = o.side ? 0 : 1; i < 2; i++) { // layers with a side leave left and right of the contact patch, like a bow wave
        const id = i ? o.id : o.id + '-', a = (this.acc[id] || 0) + (dt * o.rate * dens) / (o.side ? 2 : 1), n = Math.floor(a); this.acc[id] = a - n; if (!n) continue;
        const sg = o.side ? i * 2 - 1 : 0, b = o.back / v, x = wind * o.across + sg * o.side * v, w = sg * r * 0.42, c = o.carry; o.p0[0] = L[0] - vel[0] * b + X * w; o.p0[1] = L[1] - vel[1] * b; o.p0[2] = L[2] - vel[2] * b + Z * w; o.p1[0] = pos[0] - vel[0] * b + X * w; o.p1[1] = pos[1] - vel[1] * b; o.p1[2] = pos[2] - vel[2] * b + Z * w;
        o.vel[0] = vel[0] * c + X * x; o.vel[1] = vel[1] * c; o.vel[2] = vel[2] * c + Z * x; o.dir = normal; o.path[0] = s0 / o.wave + i * 77; o.path[1] = (s0 + step) / o.wave + i * 77; o.ground = g; if (o.grain) this.grains.emit(o.grain, n, o); else { o.density = o.base * dens; this.puffs.emit('wake', n, o); }
      }
    }
    L[0] = pos[0]; L[1] = pos[1]; L[2] = pos[2];
  }

  /** one-off blast. radius: half size of what bursts (explosion: height of the snowman), speed: m/s, amount 0..3 (0.1 = a skier's edge, 1 = the ball hits a drift), kind: snow | cloud | ice | wood (with dust and snow) | splinter (pieces only) | explosion */
  burst({ pos, dir = UP, speed = 6, amount = 1, radius = 0.5, kind = 'snow' }) {
    if (kind === 'snow' && speed < 2.2 && dir[1] < 0) kind = 'cloud'; if (!BURST[kind]) kind = 'snow'; const K = (this.recipes[kind] ||= { R: -1, s: -1, list: [] });
    if (K.R !== radius || K.s !== speed) { K.R = radius; K.s = speed; K.list = Object.keys(BURST[kind]).map(id => { const o = BURST[kind][id](radius, speed); this.tune?.(id, o); return { ...o, base: o.density ?? 1, jets: o.lobes || 0, p0: [0, 0, 0], dir: [0, 1, 0], ground: this.base }; }); } // skiers ask for the same small spray again and again
    const m = Math.max(0, Math.min(amount, 3)), l = Math.hypot(dir[0], dir[1], dir[2]) || 1, C = this.ctx.camera.position, far = Math.hypot(pos[0] - C.x, pos[1] - C.y, pos[2] - C.z), lod = Math.min(1, 22 / Math.max(far, 1)), n = (m < 1 ? m : Math.pow(m, 0.65)) * lod; this._plane(this.base, pos, UP, 1.6 + radius); // far away fewer, denser puffs do
    for (const o of K.list) {
      if (o.grain && far > 45) continue; const k = o.count * n, c = Math.floor(k) + (Math.random() < k % 1 ? 1 : 0); if (!c) continue; if (o.jets) o.lobes = Math.min(o.jets, Math.max(2, Math.round(c / 3))); /* never a single cotton ball on its own */ put(o.p0, pos); o.p0[1] += o.raise || 0; o.dir[0] = dir[0] / l; o.dir[1] = dir[1] / l; o.dir[2] = dir[2] / l;
      if (o.grain) this.grains.emit(o.grain, c, o); else { o.density = o.base / Math.sqrt(lod); this.puffs.emit('burst', c, o); }
    }
  }

  /** continuous emitter with a name: { pos, dir, speed m/s, size: nozzle in metres, rate: puffs per second, dirt 0..1 }. null switches it off. pos and dir may be live arrays */
  plume(key, o) { if (!o) this.plumes.delete(key); else { const p = this.plumes.get(key); if (p) Object.assign(p, o); else this.plumes.set(key, { acc: Math.random(), ground: [0, 0, 0], ...o }); } }
  /** drifting flakes around the camera, 0..1 */
  snowfall(k) { this.flakes.set(k); }

  /** once per frame, after roll/burst, before rendering */
  update(dt, camera, { wind = this.wind } = {}) {
    this.time += dt; this.wind = wind; this.rolling--; this.contact.age += dt; if (!this.ground.fn && this.ctx.groundAt) this.setGround((x, z) => this.ctx.groundAt(x, z)); camera.getWorldDirection(F); const e = this.eye, c = camera.position; if (dt > 0) { if (c.distanceTo(e) < 1 + dt * 80) this.eyeVel.subVectors(c, e).divideScalar(dt); else this.eyeVel.set(0, 0, 0); e.copy(c); }
    this.focus.copy(c).addScaledVector(F.setY(0).normalize(), 8); this.focus.y -= 1; this.ground.update(this.focus.x, this.focus.z); this.light.update(this.focus);
    for (const p of this.plumes.values()) { if (V.set(p.pos[0], p.pos[1], p.pos[2]).distanceToSquared(c) > 120 * 120) continue; p.acc += dt * (p.rate ?? 30); const n = Math.floor(p.acc); p.acc -= n; if (!n) continue; if (p.recipe === undefined || p.key !== p.speed * 1e3 + p.size) { p.key = p.speed * 1e3 + p.size; p.recipe = PLUME(p.size, p.speed, p.dirt || 0); this.tune?.('plume', p.recipe); } const o = p.recipe; o.p0 = p.pos; o.dir = p.dir; o.ground = this._plane(p.ground, p.pos, UP, 4); this.puffs.emit('plume', n, o); }
    // The big cloud follows a camera that climbs out of it. When the scene is changed behind it (clear), its rest hangs in front of the new one: all of it in the very first frame, or the cut would flash through, and once more if the camera turns away from it in the next few
    const up = this.eyeVel.y, cut = this.cover > 0; if (cut || (this.time - this.whiteout < 1.5 && up > 0.8)) {
      const o = cut ? VEIL : LIFT, k = camera.matrixWorld.elements; camera.getWorldDirection(F); let n = 0; if (cut) { this.cover--; this.eyeVel.set(0, 0, 0); if (this.aim.dot(F) < 0.985) { this.aim.copy(F); n = 190; } } else { this.lift += dt * (this.time - this.whiteout < 0.7 ? 700 : 260) * Math.min(1, up / 4); n = Math.floor(this.lift); this.lift -= n; }
      for (let i = 0; i < 3; i++) { o.p0[i] = c.getComponent(i) + F.getComponent(i) * 5.2 - k[4 + i] * (cut ? 1.9 : 2.3); o.vel[i] = this.eyeVel.getComponent(i) * 0.92; o.dir[i] = k[4 + i]; } if (cut && this.ground.fn) o.p0[1] = Math.max(o.p0[1], this.ground.fn(o.p0[0], o.p0[2]) + 1.5); /* a camera that looks down would have it under the snow */ if (n) this.puffs.emit('wake', n, o); // (nothing rolls now: that ring is free)
    }
    const since = this.time - this.whiteout; this.light.thin.value = since < 3 ? Math.max(0.6, Math.min(1, 1.2 - 0.8 * since)) : Math.min(1, this.light.thin.value + dt * 0.6); this.light.carry.value = Math.max(0, this.light.carry.value - dt * 0.45); this.light.beam.value = 0.42 * Math.max(0, Math.min(1, (2.2 - this.time + this.whiteout) / 0.8)); this.puffs.update(dt, this.time, wind, camera, this.eyeVel); this.grains.update(dt, wind, this.eyeVel, c); this.flakes.update(dt, this.time, wind, camera, this.eyeVel); const P = this._passes; P.length = 0; if (this.puffs.busy) P.push(this.puffs.sim, this.puffs.rank); if (this.grains.busy) P.push(this.grains.sim); if (this.debug) this.debug(P); if (P.length) this.ctx.renderer.compute(P); if (this.puffs.busy || !this.calm) this.light.render(); this.calm = !this.puffs.busy; // the map has to be wiped once after the last puff
  }
  /** everything gone at once (new lap, cut) */
  clear() { this.cover = this.time - this.whiteout < 1.6 ? 6 : 0; if (this.cover) this.light.carry.value = 0.55; this.aim.set(0, 0, 0); this.whiteout = -9; this.puffs.clear(); this.grains.clear(); this.plumes.clear(); this.rolling = -1; this.contact.age = 99; }
}
const put = (o, a) => { o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; };

// --- recipes --------------------------------------------------------------------------------------------------------------------------------------------
// rate: per second, count: per burst, raise: starts higher than the burst, solid: so dense that it hides half of the sky from itself, carry: share of the ball's velocity, speed: along dir (roll: ground normal), across: drift with the side wind, scatter: random push, lobes: number of jets, aim: how closely they follow dir, 0 = all around
// age > 0: starts older, < 0: on its way but not to be seen yet, hold: waits up to this share of its life before it moves at all
// size: radius at birth and at the end, growth 1 spreads evenly / 3 billows at once, thin 2 = free expansion / 1.2 = keeps drawing in snow, rough 0..1 = torn, streak: motion streaks, flat: squashed towards the ground
// wave: length of a billow along the track, billow: how hard it rolls up, clump 0..1: dense and thin stretches along the track. grain: these are solid grains, rub: friction, sizePow: high = mostly small ones

// r ball radius, v speed, k 0..1 how fast, q size of the cloud (small balls raise nearly as much dust as big ones)
const DUST = {
  // boiling around the foot of the ball, travelling with it
  skirt: (r, v, k, q) => ({ rate: 90 * k, back: r * 0.2, radius: r * 0.75, spawnFlat: 0.2, carry: 0.82, across: 0.3, scatter: v * 0.04 + 0.2, speed: v * 0.02 + 0.1, life: [0.2, 0.5], drag: 3.2, sink: 0.2, size: [r * 0.32, r * 0.85 + 0.05], density: 0.36, scale: 0.3 + r * 0.6, tiles: FAMILY.veil, flat: 0.75, turb: 0.5, wave: q * 1.6, billow: v * 0.02, clump: 0.5, growth: 1.5, rough: 0.2 }),
  // pushed out to both sides, low and torn into streaks
  bow: (r, v, k, q) => ({ side: 0.19, rate: 130 * k, radius: r * 0.22, spawnFlat: 0.25, carry: 0.45, across: 0.35, scatter: v * 0.05 + 0.2, speed: v * 0.04 + 0.1, life: [0.4, 0.95], drag: 3.6, sink: 0.35, size: [0.04 + r * 0.14, q * 1.15], density: 0.88, scale: 0.2 + q * 0.8, tiles: FAMILY.lumps, flat: 0.7, turb: 0.5 + v * 0.02, wave: q * 1.3, billow: v * 0.05, clump: 1, growth: 1.4, rough: 0.7, streak: 2.8 }),
  // the curtain torn off behind the contact patch, rolling up in billows
  curtain: (r, v, k, q) => ({ rate: 130 * (0.3 + 0.7 * k), radius: r * 0.36, spawnFlat: 0.25, carry: 0.36, across: 0.35, scatter: v * 0.065 + 0.3, speed: v * 0.10 + 0.25, life: [0.55, 1.3], drag: 3.6, sink: 0.35, size: [0.05 + r * 0.16, q * 1.5], density: 0.98, scale: 0.2 + q, tiles: FAMILY.lumps, flat: 0.85, turb: 0.6 + v * 0.02, wave: q * 1.7, billow: v * 0.14 + 0.3, clump: 1, growth: 1.4, rough: 0.68, streak: 2.8 }),
  // the finest dust, left hanging over the track
  veil: (r, v, k, q) => ({ rate: 86 * k, radius: r * 0.7, spawnFlat: 0.2, carry: 0.2, across: 0.6, scatter: v * 0.16 + 0.5, speed: v * 0.075, life: [0.9, 1.9], drag: 3.0, sink: 0.3, size: [q * 0.5, q * 2.5], density: 0.60, scale: 0.6 + q, tiles: FAMILY.veil, flat: 0.55, turb: 0.8, wave: q * 3.2, billow: v * 0.06, clump: 0.9, growth: 1.5, rough: 0.5, streak: 3 }),
};
// on a packed piste there is little to stir up: it stays below the ball's belly and one can see the ground through it
const LOW = { ...DUST,
  skirt: (r, v, k, q) => ({ ...DUST.skirt(r, v, k, q), rate: 120 * k, radius: r * 0.95, density: 0.30, size: [r * 0.4, r * 0.9 + 0.05], flat: 0.8, clump: 0.2 }),
  bow: (r, v, k, q) => ({ ...DUST.bow(r, v, k, q), rate: 70 * k, density: 0.3, speed: v * 0.02 + 0.1, size: [0.03 + r * 0.12, q * 0.8], flat: 0.65 }),
  curtain: (r, v, k, q) => ({ ...DUST.curtain(r, v, k, q), rate: 60 * (0.3 + 0.7 * k), density: 0.26, scatter: v * 0.04 + 0.2, speed: v * 0.03 + 0.12, billow: v * 0.05 + 0.2, size: [0.05 + r * 0.2, q * 0.9], flat: 0.7, tiles: FAMILY.veil }),
  // the soft light band it draws over the snow behind it
  veil: (r, v, k, q) => ({ ...DUST.veil(r, v, k, q), rate: 190 * k, radius: r * 0.6, density: 0.50, scatter: v * 0.05 + 0.2, speed: v * 0.012, life: [0.35, 0.7], size: [q * 0.7, q * 2.4], flat: 0.85, clump: 0.3, growth: 0.9, streak: 1, rough: 0.2 }),
};
const crumbs = (r, v, k, o) => ({ grain: 'crumb', radius: r * 0.3, spawnFlat: 0.3, carry: 0.62, across: 0.2, scatter: v * 0.10 + 0.3, speed: v * 0.16 + 0.3, life: [0.5, 1.1], drag: 1.2, bounce: 0.18, rub: 0.55, size: [0.0035, 0.013 + r * 0.007], sizePow: 3, spin: 25, ...o });
const WAKE = {
  groomed: { ...LOW, crumbs: (r, v, k) => crumbs(r, v, k, { rate: 420 * k }), throwOut: (r, v, k) => crumbs(r, v, k, { rate: 260 * k, side: 0.14, carry: 0.5, speed: v * 0.12 + 0.3, size: [0.004, 0.017 + r * 0.008], sizePow: 2.5 }), clods: (r, v, k) => crumbs(r, v, k, { grain: 'clod', rate: 9 * k, drag: 0.3, size: [0.010, 0.022 + r * 0.022], life: [0.7, 1.6], spin: 14 }) },
  powder: { ...DUST, crumbs: (r, v, k) => crumbs(r, v, k, { rate: 520 * k }), throwOut: (r, v, k) => crumbs(r, v, k, { rate: 420 * k, side: 0.17, carry: 0.5, speed: v * 0.13 + 0.3 }), clods: (r, v, k) => crumbs(r, v, k, { grain: 'clod', rate: 22 * k, side: 0.1, drag: 0.3, size: [0.010, 0.022 + r * 0.026], life: [0.7, 1.6], spin: 12 }) },
  // ice gives nothing but chips that skitter along, and a breath of frost at the foot of the ball
  ice: {
    chips: (r, v, k) => crumbs(r, v, k, { grain: 'shard', rate: 190 * k, side: 0.12, carry: 0.55, speed: v * 0.07 + 0.3, life: [0.5, 1.3], drag: 0.3, bounce: 0.45, rub: 0.06, size: [0.005, 0.019 + r * 0.006], sizePow: 2.2, spin: 40 }),
    frost: (r, v, k, q) => ({ ...DUST.skirt(r, v, k, q), rate: 80 * k, carry: 0.92, density: 0.055, size: [r * 0.3, r * 0.75 + 0.05], life: [0.15, 0.32], flat: 0.45, clump: 0, billow: 0 }),
  },
  // wet snow: what sticks to the boards is drawn by the floor itself (smear in props/hut/mats.js), only a few crumbs come off the ball and stay where they fall, no dust at all
  wood: {
    crumbs: (r, v, k) => crumbs(r, v, k, { rate: v * 5, radius: r * 0.5, carry: 0.10, scatter: v * 0.03 + 0.35, speed: v * 0.03 + 0.4, life: [1.0, 1.9], drag: 0.6, bounce: 0.12, rub: 0.95, size: [0.004, 0.012 + r * 0.010], sizePow: 2.6, kind: 1, spin: 10 }),
    lumps: (r, v, k) => crumbs(r, v, k, { grain: 'clod', rate: v * 0.25, radius: r * 0.45, carry: 0.12, scatter: v * 0.02 + 0.3, speed: v * 0.03 + 0.4, life: [1.0, 1.9], drag: 0.3, bounce: 0.15, rub: 0.9, size: [0.010, 0.020 + r * 0.03], spin: 9 }),
  },
};

// bursts: R radius, s speed of the blast, m amount
const jet = (R, s, o) => ({ radius: R * 0.6, spawnFlat: 0.5, speed: s * 1.6, lobes: 10, life: [0.4, 0.9], drag: 3.2, sink: 2.4, size: [R * 0.08, R * 0.7], density: 1.4, scale: 0.4 + R * 0.5, tiles: FAMILY.lumps, flat: 0.97, turb: 0.7, growth: 1.25, rough: 0.55, streak: 1.1, ...o });
const haze = (R, s, o) => ({ radius: R, spawnFlat: 0.6, speed: s * 0.7, lobes: 10, life: [1.0, 2.2], drag: 3.0, sink: 0.4, size: [R * 0.6, R * 2.3 + 0.2], density: 0.7, thin: 1.4, scale: 0.8 + R, tiles: FAMILY.wisps, flat: 0.88, turb: 1.1, growth: 1.6, rough: 0.2, streak: 0.9, ...o });
const bits = (R, s, o) => ({ grain: 'crumbBurst', radius: R * 0.7, spawnFlat: 0.7, speed: s * 1.5, lobes: 30, life: [0.8, 1.9], drag: 1.0, bounce: 0.2, rub: 0.55, size: [0.004, 0.022], sizePow: 3, spin: 22, ...o });
const BURST = {
  // a snowman blown apart: a small dense dome that sits low on the rock and bulges over its edge, around it a few specks in a clear sky. No dust is thrown at the camera: the cloud reaches the lens by itself half a second later (LIFT, the finale says when). R is his height, the dust starts from half of that
  explosion: {
    core: (R, s) => ({ solid: true, count: 70, raise: R * -0.32, radius: R * 0.42, spawnFlat: 0.25, speed: s * 0.6, lobes: 20, aim: -0.25 /* a touch down and forwards, over the edge */, life: [0.6, 1.25], drag: 5.5, sink: 2.8, size: [R * 0.25, R * 0.46], density: 1.6, thin: 1.4, scale: 0.6 + R * 0.6, tiles: [2, 6], flat: 0.99, turb: 0.9, growth: 2.2, rough: 0.35, streak: 0.4 }),
    crumbs: (R, s) => bits(R * 0.5, s, { count: 110, lobes: 44, size: [0.004, 0.016] }), clods: (R, s) => bits(R * 0.5, s, { grain: 'clodBurst', count: 10, speed: s, drag: 0.25, size: [0.016, 0.02 + R * 0.01], life: [1.2, 2.6], spin: 12 }),
  },
  // what it loses over the edge of the rock, handful by handful: torn white threads that fall fast
  spill: { threads: (R, s) => ({ solid: true, count: 9, radius: R, spawnFlat: 0.6, speed: s, scatter: s * 0.35, life: [0.3, 0.7], drag: 1.4, sink: 10, size: [0.1, 0.3], density: 0.75, scale: 0.5, tiles: FAMILY.wisps, flat: 0.97, turb: 0.4, growth: 1, rough: 0.8, streak: 8 }) },


  // the ball ploughs through a drift, hits a person, lands after a jump, a skier's edge cuts in
  snow: {
    core: (R, s) => ({ count: 56, radius: R * 0.7, spawnFlat: 0.6, speed: s, lobes: 14, life: [0.5, 1.2], drag: 4.6, sink: 0.7, size: [R * 0.28, R * 1.3 + 0.1], density: 1.35, thin: 1.6, scale: 0.4 + R, tiles: [0, 8], flat: 0.92, turb: 0.9, growth: 2.0, rough: 0.25, streak: 0.8 }),
    jets: (R, s) => jet(R, s, { count: 44, tiles: [8, 8], rough: 0.4, density: 1.3 }), haze: (R, s) => haze(R, s, { count: 26 }),
    crumbs: (R, s) => bits(R, s, { count: 320 }), clods: (R, s) => bits(R, s, { grain: 'clodBurst', count: 24, speed: s * 1.1, drag: 0.25, size: [0.010, 0.022 + R * 0.026], life: [1.1, 2.4], spin: 12 }),
  },
  // big, soft, slow: snow sliding off a tree or a roof
  cloud: {
    // it lets go bit by bit (hold) and falls as a torn curtain: heavy lumps in front, streaks behind them, the finest dust stays in the air and drifts off
    lumps: (R, s) => ({ count: 46, hold: 0.45, radius: R, spawnFlat: 0.45, speed: s, scatter: 0.5, life: [0.6, 1.3], drag: 2.2, sink: 5.0, size: [R * 0.07 + 0.03, R * 0.42 + 0.05], density: 1.7, thin: 1.5, scale: 0.4 + R * 0.4, tiles: [4, 12], flat: 0.99, turb: 0.9, growth: 1.3, rough: 0.7, streak: 7 }),
    curtain: (R, s) => ({ count: 60, hold: 0.8, radius: R * 0.95, spawnFlat: 0.5, speed: s * 0.6, scatter: 0.4, life: [0.8, 1.7], drag: 2.6, sink: 2.8, size: [R * 0.12 + 0.04, R * 0.75 + 0.1], density: 0.85, thin: 1.4, scale: 0.5 + R * 0.5, tiles: [8, 8], flat: 0.99, turb: 1.2, growth: 1.3, rough: 0.6, streak: 9 }),
    haze: (R, s) => haze(R, s, { count: 34, hold: 0.5, radius: R * 0.9, speed: s * 0.4, scatter: 0.5, lobes: 0, sink: 0.9, life: [1.3, 3.0], size: [R * 0.35, R * 1.5 + 0.2], density: 0.42, thin: 1.3, tiles: [8, 8], rough: 0.45, streak: 3 }),
    crumbs: (R, s) => bits(R, s, { count: 170, radius: R * 0.9, speed: s, lobes: 0, scatter: 1.1, life: [0.9, 2.0], size: [0.004, 0.016], drag: 1.6 }), clods: (R, s) => bits(R, s, { grain: 'clodBurst', count: 10, radius: R * 0.8, speed: s, lobes: 0, scatter: 0.6, drag: 0.4, size: [0.012, 0.03 + R * 0.012], life: [1.0, 2.2], spin: 6 }),
  },
  ice: {
    chips: (R, s) => bits(R, s, { grain: 'shardBurst', count: 230, speed: s * 1.3, life: [0.9, 2.2], drag: 0.3, bounce: 0.45, rub: 0.06, size: [0.005, 0.034], sizePow: 2.4, spin: 34 }), crumbs: (R, s) => bits(R, s, { count: 90, size: [0.003, 0.012], rub: 0.1 }),
    frost: (R, s) => haze(R, s, { count: 26, spawnFlat: 0.2, life: [0.35, 0.9], lobes: 5, density: 0.2, sink: 0.9, size: [R * 0.3, R * 1.5 + 0.1], tiles: [8, 8], flat: 0.7, rough: 0.5 }),
  },
  splinter: { splinters: (R, s) => BURST.wood.splinters(R, s), crumbs: (R, s) => BURST.wood.crumbs(R, s) }, // furniture and doors: pieces only, no cloud
  wood: {
    splinters: (R, s) => bits(R, s, { grain: 'shardBurst', kind: 1, count: 150, speed: s * 1.25, life: [1.6, 3.2], drag: 0.5, bounce: 0.35, rub: 0.5, size: [0.025, 0.19], sizePow: 1.8, spin: 20 }), crumbs: (R, s) => bits(R, s, { count: 130 }),
    dust: (R, s) => haze(R, s, { count: 14, life: [0.5, 1.2], lobes: 5, density: 0.35, dirt: 0.45, size: [R * 0.4, R * 1.5 + 0.1] }), snow: (R, s) => jet(R, s, { count: 34, lobes: 6, speed: s * 1.3, size: [R * 0.16, R * 1.1], density: 0.6, thin: 1.5, tiles: [8, 8], rough: 0.5 }),
  },
};
// snow gun: a streaky jet that opens into torn, slowly sinking haze. Slow emitters (tracks of a groomer) only stir up dust, dirt > 0 makes smoke that rises
const PLUME = (z, s, dirt) => {
  if (dirt > 0.3) return { radius: z * 0.3, speed: s, scatter: s * 0.12 + 0.1, life: [0.8, 2.0], drag: 1.6, sink: -0.7, size: [z * 0.7, z * 5 + 0.25], density: 1.9, thin: 1.5, scale: 0.5 + z, tiles: [4, 12], flat: 0.99, turb: 0.7, growth: 1.3, rough: 0.2, streak: 1, dirt };
  const k = Math.min(1, s / 10); return { radius: z * (0.3 + k * 0.3), speed: s, scatter: s * 0.14 + 0.15 + k * 0.5, life: [1.6 - k * 0.5, 3.2 + k * 0.2], drag: 1.9 - k * 0.8, sink: 0.35 + k * 0.35, size: [z * 0.35, z * (3 - k * 0.7) + 0.35], density: 1.05 - k * 0.25, thin: 1.15, scale: 0.8 + z + k * 0.4, tiles: [8, 8], flat: 0.77 + k * 0.1, turb: 1.1 + k * 2.1, growth: 1.3, rough: 0.6 + k * 0.32, streak: 2.4 - k * 0.6, dirt }; // it hugs the slope and is torn to shreds before it gets far
};
// powder in front of the lower half of the picture, dir: up in the picture
const LIFT = { p0: [0, 0, 0], vel: [0, 0, 0], dir: [0, 1, 0], solid: true, radius: 3.5, spawnFlat: 0.48, speed: 3.1, scatter: 1.0, life: [0.5, 1.4], drag: 1.3, sink: 1.6, size: [0.7, 1.9], density: 1.3, thin: 1.4, scale: 1.4, tiles: [4, 12], flat: 0.98, turb: 2, growth: 1.5, rough: 0.35, streak: 4, ground: [0, 0, -1e5] };
// the same after a cut: there at once, then it tears and is gone within half a second
const VEIL = { ...LIFT, p0: [0, 0, 0], vel: [0, 0, 0], dir: [0, 1, 0], speed: 0.9, scatter: 1.6, life: [0.4, 0.95], sink: 2.6, size: [0.8, 1.9], density: 1.4, thin: 1.7, rough: 0.5, streak: 5, age: 0.2 };
