// Streams the endless run: owns track, terrain, light plan, trees, colliders, props and people of the current lap.
import * as THREE from 'three/webgpu';
import { gates } from './gates.js';
import { Track, Terrain } from '../core/stage.js';
import { TERRAIN_HALF_WIDTH } from '../terrain/terrain.js';
import { rng, smooth, clamp, lerp, noise2 } from '../core/math.js';
import { ColliderGrid, toWorld } from '../game/colliders.js';
const G = { y: 0, nx: 0, ny: 1, nz: 0, ice: false, kind: 'snow' }; const _n = new THREE.Vector3();

const ROCK = { boulderA: 0.85, boulderB: 1.15, boulderC: 1.35 }; // ball radius (m) from which a boulder of normal size gives way
export class World {
  guns = []; // running snow guns, for the sound
  constructor(ctx, assets) {
    this.ctx = ctx; this.A = assets; this.grid = new ColliderGrid(); this.sections = []; this.items = []; this.live = []; this.chunkJobs = []; this.jobs = []; this.chunkTrees = new Map(); this.overlays = []; this.npcs = null; this.surf = [0, 0, 0, 0]; this._o = [0, 0, 0, 0]; this._o2 = [0, 0, 0, 0]; this.t = 0; this.ballS = 0; this.lights = 0; this.i = 0; this.treeRight = 6; this.painted = -1e9;
    this.track = new Track(1); this.terrain = new Terrain({ scene: ctx.scene, material: ctx.snow, track: this.track, sectionHeight: (u, s, x, h) => this._height(u, s, x, h), sectionSurface: (u, s, x, o) => this._surface(u, s, x, o) }); this.terrain.onChunk.push((c, on) => this._chunk(c, on)); ctx.track = this.track; ctx.terrain = this.terrain; ctx.groundAt = (x, z) => this.terrain.heightAt(x, z);
    this.gfn = (x, z, y) => this.ground(x, z, y);
  }
  /** start a new lap with the given section objects */
  reset(seed, plan) {
    this.cur?.leave(this); this.clear(); const R = (this.R = rng(seed)); const t = this.track; const f = new Track(seed % 97); Object.assign(t, f); this.sections = plan; plan.forEach((sec, i) => { sec.R = rng(seed * 31 + i * 7 + 5); sec.index = i; sec.plan(sec.R); t.append(sec); }); t.append({ length: 700, slope: 0.18, width: 14, right: 18, left: -9 }); t.sections.pop();
    this.items = []; this.rows = []; for (const sec of plan) { sec.items.length = 0; sec.spawn(this, sec.R); gates(sec, this, sec.R); this.items.push(...sec.items); } this.items.sort((a, b) => a.s - a.ahead - (b.s - b.ahead)); this.next = 0; this.cur = plan[0]; this.gaps = []; // the key light turns while the ball is in an unlit scene; only two lit neighbours need a dark gap in between
    for (let i = plan.length - 1, k = plan[plan.length - 1].key; i >= 0; i--) { if (plan[i].flood > 0.3) k = plan[i].key; plan[i].use = k; } for (let i = 1; i < plan.length; i++) { const a = plan[i - 1], b = plan[i]; if (a.flood > 0.3 && b.flood >= 0.3 /* the finale has just that */ && (a.use[0] !== b.use[0] || a.use[1] !== b.use[1])) this.gaps.push(b.s0); }
    this.painted = -40; this.ballS = 0; this.last = plan[plan.length - 1]; this.setKey(plan[0].use, true); plan[0].enter(this);
  }
  clear() { this.ceiling = Infinity; this.turn = 0; if (this.A.forest?.lift) this.A.forest.lift.value = 1; for (const l of this.live) l.remove?.(); this.live.length = 0; this.npcs?.clear(); this.terrain.clear(); this.grid.clear(); this.overlays.length = 0; this.chunkJobs.length = 0; this.jobs.length = 0; this.lakeOf = null; for (const [id] of this.chunkTrees) this.A.forest?.removeChunk(id); this.chunkTrees.clear(); }
  /** the lamp cannot jump: it goes out for a moment, turns, and comes back */
  setKey(k, now) { this.key = k; if (now) { this.keyFade = 1; this.ctx.atmo.setKey(k[0], k[1]); this.keyIs = k; this.ctx.atmo.u.keyIntensity.value = this.key0 ??= this.ctx.atmo.u.keyIntensity.value; } }
  _turnKey(dt) { const w = this.key, c = this.keyIs; if (!w || !c) return; if (w[0] !== c[0] || w[1] !== c[1]) { this.keyFade = Math.max(0, this.keyFade - dt / 0.32); if (this.keyFade === 0) { this.ctx.atmo.setKey(w[0], w[1]); this.keyIs = w; } } else if (this.keyFade < 1) this.keyFade = Math.min(1, this.keyFade + dt / 0.5); else return; this.ctx.atmo.u.keyIntensity.value = this.key0 * this.keyFade; }

  // --- lookups -----------------------------------------------------------------------------------------------------
  secAt(s) { const a = this.sections; let i = clamp(this.i, 0, a.length - 1); while (i > 0 && s < a[i].s0) i--; while (i < a.length - 1 && s >= a[i].s1) i++; this.i = i; return a[i]; }
  _height(u, s, x, h) { // the outer slopes bend down like the shoulder of a mountain, so the rim of the built terrain stays out of sight
    if (u < -100) h -= ((-u - 100) / 72) ** 2 * 27; else if (u > 125) h -= ((u - 125) / 47) ** 2 * 13; const c = this.secAt(s); if (!c) return h; let y = c.height(u, s - c.s0, x, s, h);
    const p = this.sections[c.index - 1], e = s - c.s0; if (p && e < 9) { const X = this.track.cxAt(c.s0) + u, H = this.track.hill(u, c.s0, X); y += (p.height(u, p.length, X, c.s0, H) - c.height(u, 0, X, c.s0, H)) * (1 - smooth(0, 9, e)); } /* no step where two scenes meet */ return y; }
  _surface(u, s, x, o) { const c = this.secAt(s), w = this.track.wAt(s); if (!c) { o[0] = o[1] = o[3] = 0; o[2] = 1; return o; } c.surface(u, s - c.s0, x, s, w, o); const p = this.sections[c.index - 1], d = s - c.s0; if (p && d < 10) { const k = smooth(-1, 10, d); p.surface(u, p.length + d, x, s, w, this._o); for (let i = 0; i < 4; i++) o[i] = lerp(this._o[i], o[i], k); } return o; }
  _light(u, s, x, o) {
    const c = this.secAt(s), w = this.track.wAt(s); c.light(u, s - c.s0, x, s, w, o); const p = this.sections[c.index - 1], n = this.sections[c.index + 1], d = s - c.s0, e = c.s1 - s; const B = c.edge ?? 14, E = n?.edge ?? 14; /* edge: how many metres a scene's light takes to blend with the one before it */ if (p && d < B) { p.light(u, p.length + d, x, s, w, this._o2); const k = 0.5 + 0.5 * smooth(0, B, d); for (let i = 0; i < 4; i++) o[i] = lerp(this._o2[i], o[i], k); } else if (n && e < E) { n.light(u, -e, x, s, w, this._o2); const k = 0.5 * (1 - smooth(0, E, e)); for (let i = 0; i < 4; i++) o[i] = lerp(o[i], this._o2[i], k); }
    for (const g of this.gaps) { const a = s - g; if (a > -45 && a < 75) o[0] *= 1 - smooth(-45, -18, a) * (1 - smooth(40, 75, a)); } return o;
  }
  /** what the ball, debris and people stand on. y: current height of the object (roofs only count from above) */
  ground(x, z, y = 1e9) {
    const T = this.terrain; T.normalAt(x, z, _n, 0.3); G.y = T.heightAt(x, z); G.nx = _n.x; G.ny = _n.y; G.nz = _n.z; G.ice = false; G.kind = 'snow'; for (const o of this.overlays) { const v = o.test(x, z, y, G); if (v) break; } return G;
  }
  /** snow surface under the ball: [groomed, chopped, powder, bare] */
  /** how deep the loose snow of a fresh patch lies here (m) */
  softAt(x, z) { const c = this.cur, s = -z; if (!c || s < c.s0 || s >= c.s1) return 0; const q = s - c.s0, u = x - this.track.cxAt(s); for (const f of c.features) if (f.type === 'island' && q > f.q0 && q < f.q1) { const a = f.add(u, q); if (a > 0) return a; } return 0; }
  surfaceAt(x, z) { const s = -z; return this._surface(x - this.track.cxAt(s), s, x, this.surf); }
  xAt(s, u = 0) { return this.track.cxAt(s) + u; }
  yAt(x, s) { return this.terrain.heightAt(x, -s); }

  // --- content -----------------------------------------------------------------------------------------------------
  /** register something that needs cleaning up once the ball has passed (o.s) */
  keep(o) { this.live.push(o); return o; }
  addColliders(list = [], x, y, z, yaw = 0, scale = 1, extra = {}) { const out = list.map(c => this.grid.add(toWorld(c, x, y, z, yaw, scale, extra))); this.keep({ s: -z + (extra.keep || 0), remove: () => out.forEach(c => this.grid.remove(c)) }); return out; }
  /** put a prop from piste / village / rocks on the snow. returns the module handle, already registered for removal and collisions */
  prop(mod, kind, u, q, sec, { yaw = 0, scale = 1, seed = 1, sink = 0, y = null, keep = 0, tag, smash = ROCK[kind] && ROCK[kind] * scale } = {}) {
    const M = this.A[mod]; if (!M) return null; const s = sec.s0 + q, x = this.xAt(s, u), Y = (y ?? this.yAt(x, s)) - sink; const h = M.place(kind, x, Y, -s, { yaw, scale, seed }); if (!h) return null; h.x = x; h.y = Y; h.z = -s; h.yaw = yaw; h.scale = scale; h.kind = kind; h.mod = mod; h.alive = true;
    if (kind === 'snowGun') this.guns.push(h); const cs = (h.colliders || []).map(c => this.grid.add(toWorld(c, x, Y, -s, yaw, scale, { prop: h, ...(tag ? { tag } : {}), ...(smash !== undefined ? { smash } : {}) }))); h.cols = cs; this.keep({ s: s + keep, remove: () => { cs.forEach(c => this.grid.remove(c)); if (h.alive) { h.alive = false; h.remove(); } } }); return h;
  }
  _chunk(c, on) {
    if (!on) { if (this.chunkTrees.has(c.i)) { this.A.forest?.removeChunk(c.i); const t = this.chunkTrees.get(c.i); t.cols.forEach(k => this.grid.remove(k)); this.chunkTrees.delete(c.i); } this.chunkJobs = this.chunkJobs.filter(j => j.i !== c.i); return; }
    if (this.sections.length) this.chunkJobs.push({ i: c.i, s0: c.s0, gen: this._trees(c) });
  }
  *_trees(c) {
    const F = this.A.forest; if (!F) return; const r = rng(c.i * 97 + 11 + (this.track.seed | 0) * 13), out = [], cols = []; const kinds = this.kinds || (this.kinds = classify(F.kinds)); const CELL = 3.1, W = Math.min(TERRAIN_HALF_WIDTH - 4, 168); let n = 0;
    const plant = (x, ss, sc, k, near) => { const K = F.kinds[k]; out.push(x, this.terrain.heightAt(x, -ss) - 0.12 * sc, -ss, sc, r() * 6.283, k); if (near) cols.push(this.grid.add({ type: 'cyl', tag: 'trunk', x, y: this.terrain.heightAt(x, -ss) + 3, z: -ss, r: Math.max(0.09, K.trunkR * sc), hh: 3.2, ext: K.trunkR * sc, smash: K.smash ?? Infinity, live: true, tree: [c.i, out.length / 6 - 1], crownR: K.crownR * sc, crownBase: (K.crownBase ?? 1) * sc })); };
    for (const sec of this.sections) if (sec.fixed && sec.s1 > c.s0 && sec.s0 < c.s0 + 40) for (const f of sec.fixed) { const s = sec.s0 + f.q; if (s >= c.s0 && s < c.s0 + 40) plant(this.xAt(s, f.u), s, f.scale ?? 1, r.pick(kinds[f.kind] || kinds.mature), true); } // trees that are part of the course
    for (let q = 0; q < 40; q += CELL) { const s = c.s0 + q + 0.01, X = this.track.cxAt(s), w = this.track.wAt(s); const sec = this.secAt(s);
      for (let u = -W; u < W; u += CELL) { const far = Math.abs(u) > 70 ? 1.45 : 1; if (far > 1 && r() < 0.42) { continue; } const uu = u + r.range(0, CELL), ss = s + r.range(0, CELL * 0.96); const x = X + uu; const d = sec.tree(uu, ss - sec.s0, x, ss, w); if (d <= 0 || r() > d) continue; const k = sec.treeKind(uu, ss - sec.s0, r, w, kinds, x, ss); plant(x, ss, r.range(0.78, 1.22) * far ** 0.5 * sec.treeSize(uu, ss - sec.s0, w, x, ss), k, Math.abs(uu) < Math.max(34, w + 25)); if ((++n & 63) === 0) yield; }
      yield; }
    const rows = Float32Array.from(out); F.setChunk(c.i, rows); this.chunkTrees.set(c.i, { cols, rows });
  }
  /** the lake mirrors the trees that really stand on its shore */
  mirrorTrees(a, b) {
    const L = this.A.lake, F = this.A.forest; if (!L?.trees || !F) return; const out = [];
    for (const [i, t] of this.chunkTrees) if (i * 40 < b && i * 40 + 40 > a) for (let k = 0; k < t.rows.length; k += 6) { const s = -t.rows[k + 2]; if (s > a && s < b && Math.abs(t.rows[k] - this.track.cxAt(s)) < 78) for (let j = 0; j < 6; j++) out.push(t.rows[k + j]); }
    if (out.length) L.trees(out, 6, F.kinds.map(k => k.height));
  }
  /** all time-sliced streaming work. budget in ms */
  stream(s, budget = 2) {
    const t0 = performance.now(), left = () => budget - (performance.now() - t0), J = this.jobs; this.terrain.update(s, J.length ? budget * 0.6 : budget); // one clock for everything
    while (J.length && left() > 0) if (J[0].next().done) J.shift(); // long jobs in small steps
    while (this.painted < s + 470 && (left() > 0 || this.painted < s + 60)) { const a = this.painted, b = a + 20; const o = this._o3 || (this._o3 = [0, 0, 0, 0]); this.ctx.lf.paint(a, b, (x, q) => this._light(x - this.track.cxAt(q), q, x, o)); this.painted = b; }
    while (this.chunkJobs.length && performance.now() - t0 < budget) { const j = this.chunkJobs[0]; if (j.gen.next().done) this.chunkJobs.shift(); }
    while (this.next < this.items.length && performance.now() - t0 < budget + 0.5) { const it = this.items[this.next]; if (it.s - it.ahead > s) break; if (it.s + 5 > this._built()) break; this.next++; const t1 = performance.now(); if (it.fn(this) === false) { this.next--; break; } this.trace?.push([+(performance.now() - t1).toFixed(1), this.secAt(it.s).name, Math.round(it.s - this.secAt(it.s).s0)]); }
    return performance.now() - t0;
  }
  _built() { let m = -1; for (const [i, c] of this.terrain.chunks) if (c.ready && i > m) m = i; return (m + 1) * 40; }
  get busy() { return this.terrain.job || this.chunkJobs.length > 0 || this._built() < this.ballS + 420; }
  update(dt, ball) {
    this.t += dt; this._turnKey(dt); const s = (this.ballS = -ball.pos.z); const sec = this.secAt(s); if (sec !== this.cur) { const p = this.cur; p?.leave(this); this.cur = sec; this.turn = p && !sec.film && p.flood > 0.3 && sec.flood < 0.3 ? sec.s0 + 26 : 0; if (!this.turn) this.setKey(sec.use); sec.enter(this); this.onSection?.(sec); } if (this.turn && s > this.turn) { this.turn = 0; this.setKey(sec.use); } // the lamp behind us still lies on the first metres: it turns where it is dark
    let pull = 0, px = 0; for (const c of this.sections) if (s > c.s0 - 440 && s < c.s1 + 60) { if (ball.bias) ball.bias.k = 0; c.update(dt, this, ball, s - c.s0); if (ball.bias && ball.bias.k > pull) { pull = ball.bias.k; px = ball.bias.x; } } if (ball.bias) { ball.bias.k = pull; ball.bias.x = px; } // several scenes are awake at once, the strongest pull counts
    for (let i = this.live.length - 1; i >= 0; i--) { const l = this.live[i]; if (l.update) l.update(dt, ball); if (l.s < s - 34) { l.remove?.(); this.live[i] = this.live[this.live.length - 1]; this.live.pop(); } }
  }
}
function classify(kinds) { const mature = [], young = [], stand = [], other = []; kinds.forEach((k, i) => { const n = k.name || ''; if (/stump|log|bush/i.test(n)) other.push(i); else if (/stand|bare/i.test(n)) stand.push(i); else if (/young|sapling|small/i.test(n) || k.height < 5) young.push(i); else mature.push(i); }); return { mature: mature.length ? mature : [0], young: young.length ? young : mature, stand: stand.length ? stand : mature, other }; }
