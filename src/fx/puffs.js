// The soft part of the powder: up to 1536 puffs born, moved, depth sorted, lit and drawn entirely on the GPU.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, instanceIndex, instancedArray, uniform, varyingProperty, texture, positionGeometry, cameraPosition, cameraViewMatrix, cameraProjectionMatrix, float, int, uint, vec2, vec3, vec4, sin, cos, exp, dot, cross, normalize, length, max, min, abs, floor, fract, mix, smoothstep, step, select, pow } from 'three/tsl';
import { sceneDepth } from '../core/glow.js';
import { TILES, TAU_MAX } from './atlas.js';
import { pcg, rnd, unit3, flow, discGeometry, Ring, Jobs, Alive, put3 } from './common.js';

const CAP = 1536, JV = 12, DEAD = -1e9, HIDDEN = 65536;
const sizeAt = (c, f, age) => mix(c.x, c.y, float(1).sub(pow(age.oneMinus().clamp(0, 1), f.x))); // f.x: 1 spreads evenly, 3 billows at once and then hangs. age < 0: on its way, not to be seen yet

export class Puffs {
  constructor(ctx, atlas, light, ground) {
    this.ctx = ctx; this.atlas = atlas; this.light = light; this.ground = ground; this.rings = { wake: new Ring(0, 576), burst: new Ring(576, 576), plume: new Ring(1152, 384) };
    // pos + age | velocity + 4096/life (integer) + height above ground / 4 m | size at birth, final size, density, seed | tile + flatness, drag, sink speed, eddy size | ground plane, turbulence | growth, raggedness, streak length, thinning * 8 (integer, + 64 = solid) + dirt
    this.A = instancedArray(CAP, 'vec4'); this.B = instancedArray(CAP, 'vec4'); this.C = instancedArray(CAP, 'vec4'); this.D = instancedArray(CAP, 'vec4'); this.E = instancedArray(CAP, 'vec4'); this.F = instancedArray(CAP, 'vec4'); this.order = instancedArray(CAP, 'uint'); this.S = instancedArray(CAP, 'vec4'); // S: where a puff is in the picture: x, y (tangents), radius * 2048 (integer) + optical depth / 16, distance
    this.A.value.array.fill(2);
    this.jobs = new Jobs(24, JV); this.alive = { wake: new Alive(), burst: new Alive(), plume: new Alive() }; this.busy = false;
    this.u = { frame: uniform(0, 'uint'), dt: uniform(1 / 60), time: uniform(0), wind: uniform(new THREE.Vector3()), eye: uniform(new THREE.Vector3()), fwd: uniform(new THREE.Vector3(0, 0, -1)), right: uniform(new THREE.Vector3(1, 0, 0)), up: uniform(new THREE.Vector3(0, 1, 0)), eyeVel: uniform(new THREE.Vector3()), shutter: uniform(0.03), density: uniform(1), cull: uniform(2.3), lo: uniform(0, 'uint'), hi: uniform(CAP, 'uint') }; // lo, hi: the part of the buffers that is in use
    this._simulate(); this._rank(); this._draw(); this._splat();
  }

  _simulate() {
    const { A, B, C, D, E, F, S, jobs, u, ground } = this;
    this.sim = Fn(() => {
      const i = instanceIndex; const a = A.element(i).toVar(), b = B.element(i).toVar(), c = C.element(i).toVar(), d = D.element(i).toVar(), e = E.element(i).toVar(), f = F.element(i).toVar(), h = u.dt.toVar(), live = a.w.lessThan(1).toVar();
      Loop({ start: int(0), end: jobs.count, type: 'int', condition: '<', name: 'job' }, ({ job }) => {
        const J = k => jobs.node.element(job.mul(JV).add(k)); const j0 = J(0).toVar(); const slot = i.sub(uint(j0.x)), size = uint(j0.w); const rel = slot.add(size).sub(uint(j0.z)).mod(size);
        If(i.greaterThanEqual(uint(j0.x)).and(slot.lessThan(size)).and(rel.lessThan(uint(j0.y))), () => {
          const j1 = J(1).toVar(), j2 = J(2).toVar(), j3 = J(3).toVar(), j4 = J(4).toVar(), j5 = J(5).toVar(), j6 = J(6).toVar(), j7 = J(7).toVar(), j8 = J(8).toVar(), j9 = J(9).toVar(); const s = pcg(i.add(pcg(u.frame.add(uint(job).mul(uint(977)))))).toVar(); const R = k => rnd(s, k);
          // where: along the path since the last frame, inside a flattened blob
          const t = R(1).toVar(); const off = unit3(R(3), R(4)).mul(R(5).pow(0.45)).mul(j1.w); const p = mix(j1.xyz, j2.xyz, t).add(off.mul(vec3(1, j2.w, 1))).toVar(), v = j3.xyz.toVar(), load = float(1).toVar();
          // how fast: a shared push plus either free scatter, or jets: snow leaves an impact in lobes, that is what makes the cauliflower outline
          If(j7.w.greaterThan(0.5), () => {
            const lobe = floor(R(6).mul(j7.w)).toVar(), l = pcg(uint(lobe).add(uint(j8.w))).toVar(); // spread evenly (a golden spiral, shaken a little), or now and then all of them would leave to one side and the cloud would be a box
            const w = normalize(unit3(lobe.add(rnd(l, 1)).div(j7.w), fract(lobe.mul(0.618034).add(rnd(pcg(uint(j8.w)), 5)).add(rnd(l, 2).mul(0.16)))).add(j4.xyz.mul(J(11).y))).toVar(); const fast = mix(float(0.4), float(1), rnd(l, 3)).mul(mix(float(0.3), float(1), R(7).sqrt()));
            v.addAssign(w.mul(fast).add(unit3(R(8), R(9)).mul(0.13)).mul(j4.w)); p.addAssign(w.mul(j1.w).mul(0.5)); load.assign(mix(float(1.15), float(0.5), fast.mul(fast))); // the fastest ones carry the least: no lonely cotton balls ahead of the cloud
          }).Else(() => { v.addAssign(j4.xyz.mul(j4.w).mul(mix(float(0.4), float(1), R(7)))); v.addAssign(unit3(R(8), R(9)).mul(j3.w).mul(R(10).sqrt())); });
          // billows: neighbours along the path get the same extra push and density, so the wake rolls up in lobes instead of leaving as an even tube
          const q = mix(j9.x, j9.y, t).toVar(), qi = floor(q), qf = fract(q), qs = qf.mul(qf).mul(qf.mul(-2).add(3)); const bill = k => mix(rnd(pcg(uint(qi.add(8192))), k), rnd(pcg(uint(qi.add(8193))), k), qs); const puff = bill(1).toVar();
          v.addAssign(vec3(bill(2).sub(0.5).mul(1.6), puff.mul(1.5).sub(0.45), bill(3).sub(0.5).mul(0.8)).mul(j9.z)); const heavy = mix(float(1), puff.mul(puff).mul(2.2).add(0.25), j9.w);
          const tile = floor(j7.x).add(floor(R(11).mul(fract(j7.x).mul(16).add(0.5)))), z = mix(float(0.7), float(1.35), R(12).mul(R(13)).mul(1.6).min(1)).toVar();
          const j11 = J(11).x.toVar(); a.assign(vec4(p, select(j11.lessThan(-5), j11.add(10).mul(R(16)).sub(2), j11.mul(R(16).mul(0.6).add(0.4))))); b.assign(vec4(v, floor(mix(j5.x, j5.y, R(2)).reciprocal().mul(4096)))); c.assign(vec4(j6.xy.mul(z), j6.z.mul(mix(float(0.55), float(1.45), R(14))).mul(heavy).mul(load), R(15))); d.assign(vec4(tile.add(j7.y.mul(0.9)), j5.z, j5.w, j6.w)); e.assign(vec4(j8.xyz, j7.z)); f.assign(J(10)); h.assign(u.dt.mul(t.oneMinus())); live.assign(true);
        });
      });
      a.w.addAssign(h.mul(floor(b.w)).div(4096)); If(a.w.greaterThanEqual(-2).and(a.w.lessThan(-1)), () => { a.w.assign(0); }); /* below -2 it waits where it is, then it lets go */ const seen = vec4(0, 0, 0, float(i).mul(-128).add(DEAD)).toVar(); // (each its own number: the ranks of the dead must differ as well)
      If(a.w.lessThan(1).and(a.w.greaterThan(-2)), () => {
        const size = sizeAt(c, f, a.w).toVar(); const g = ground.at(a.xyz, e.xyz).toVar(), up = a.y.sub(g.x).toVar(); b.w.assign(floor(b.w).add(up.mul(0.25).clamp(0, 0.98))); const calm = smoothstep(0, size.mul(1.3).add(0.05), up); // calm: eddies cannot blow through the ground
        const air = u.wind.mul(smoothstep(-0.1, 1.1, up).mul(0.92).add(0.08)) // wind shear: the foot of the wake stays on the track, its crest blows away
          .add(flow(a.xyz.div(d.w), u.time.div(d.w.sqrt())).mul(e.w).mul(vec3(1, calm, 1))).sub(vec3(0, d.z, 0)); b.xyz.addAssign(air.sub(b.xyz).mul(float(1).sub(exp(h.mul(d.y).negate())))); a.xyz.addAssign(b.xyz.mul(h));
        // powder flows over the ground like a heavy fluid: pushed out softly, it keeps sliding along the slope
        const pen = g.x.add(size.mul(fract(d.x)).mul(0.42)).sub(a.y).toVar(); If(pen.greaterThan(0), () => { a.y.addAssign(pen.mul(float(1).sub(exp(h.mul(-14))))); b.y.assign(max(b.y, b.x.mul(g.y).add(b.z.mul(g.z)))); });
        const rel = a.xyz.sub(u.eye).toVar(), z = dot(rel, u.fwd).toVar(), now = sizeAt(c, f, a.w).toVar(); const iz = max(z, 0.1).reciprocal().toVar(); const thick = this._density(c, f, a.w).mul(this._lens(c, now, length(rel))).mul(step(0.5, z)).mul(smoothstep(0.85, 0.5, a.w)); seen.assign(vec4(dot(rel, u.right).mul(iz), dot(rel, u.up).mul(iz), now.mul(iz).min(7).mul(2048).floor().add(thick.div(16).min(0.99)), z));
      });
      If(live, () => { A.element(i).assign(a); B.element(i).assign(b); C.element(i).assign(c); D.element(i).assign(d); E.element(i).assign(e); F.element(i).assign(f); }); S.element(i).assign(seen);
    })().compute(CAP, [64]);
  }

  /** Exact back to front order: every puff counts how many lie behind it. Quadratic, yet only a few microseconds on a GPU, and ties never flicker.
   *  On the way it adds up the powder in front of it at five points: what is hidden completely is not drawn (in a dense cloud that is more than half of them).
   *  Four others at a time and without branches: reading memory one by one is what would take long here. */
  _rank() {
    const { order, S, u } = this;
    this.rank = Fn(() => {
      const i = instanceIndex; If(i.greaterThanEqual(u.lo).and(i.lessThan(u.hi)), () => {
        const me = S.element(i).toVar(), k = me.w, rad = me.z.div(2048).toVar(), e = rad.mul(0.62).toVar(), rank = float(0).toVar(), t = vec4(0).toVar(), t5 = float(0).toVar(), one = vec4(1), nil = vec4(0);
        Loop({ start: u.lo, end: u.hi, type: 'uint', condition: '<', update: 4, name: 'j' }, ({ j }) => {
          const o = [0, 1, 2, 3].map(n => S.element(j.add(uint(n))).toVar()), four = c => vec4(o[0][c], o[1][c], o[2][c], o[3][c]).toVar(); const z = four('w'), K = vec4(k), J = vec4(float(j)).add(vec4(0, 1, 2, 3));
          rank.addAssign(dot(one.sub(step(z, K)).add(step(z, K).mul(step(K, z)).mul(one.sub(step(vec4(float(i)), J)))), one)); // farther away, or just as far and earlier in the list
          const x = vec4(me.x).sub(four('x')).toVar(), y = vec4(me.y).sub(four('y')).toVar(), q = four('z'), R = max(q.div(2048), vec4(1e-3)).toVar(), w = vec4(2).div(R.mul(R)).toVar(), tau = fract(q).mul(16).mul(one.sub(step(K, z))).toVar(); // thickness of a puff around its middle, a little less than what it really has
          const xx = x.mul(x).toVar(), yy = y.mul(y).toVar(), at = (a, b) => dot(max(one.sub(a.add(b).mul(w)), nil), tau), sq = v => v.mul(v);
          t.addAssign(vec4(at(sq(x.add(e)), yy), at(sq(x.sub(e)), yy), at(xx, sq(y.add(e))), at(xx, sq(y.sub(e))))); t5.addAssign(at(xx, yy));
        });
        const hidden = select(k.greaterThan(0).and(rad.greaterThan(0.03)).and(min(min(min(t.x, t.y), min(t.z, t.w)), t5).greaterThan(u.cull)), uint(HIDDEN), uint(0)), r = uint(rank).toVar();
        order.element(r).assign(i.add(r.mul(uint(0))).add(hidden)); // (r * 0: three r188 drops variables that are only used as the index of an assignment)
      });
    })().compute(CAP, [64]);
  }

  /** optical density of a puff over its life: the same snow in a growing volume (thinning 2 = free expansion, less = more snow keeps joining), a short fade-in, erosion at the end */
  _density(c, f, age) { const grow = c.x.div(sizeAt(c, f, age)); return c.z.mul(grow.pow(floor(f.w).mod(64).div(8))).mul(smoothstep(0, 0.07, age)).mul(smoothstep(1, 0.55, age)).mul(this.u.density); }

  /** what the lens sees of a puff (0..1): no puff may slap against it. Those that cover the whole view cost the most and show the least: most of them hand their snow over to a few that stay (chosen by seed, and slowly enough that none of them is seen to vanish).
   *  And whoever follows the ball closely looks through its dust, from afar the same dust is a solid white plume: the wake keeps its shadows but opens up in front of the camera */
  _lens(c, size, dist) { const cover = size.div(max(dist, 0.01)).toVar(), gone = smoothstep(0.35, 1.15, cover).mul(0.62).toVar(); const keep = smoothstep(0, 1, fract(c.w.mul(7.13)).sub(gone.mul(1.6)).div(0.6).add(1)).div(gone.mul(smoothstep(0, 0.5, gone)).mul(1.13).oneMinus()); return keep.mul(smoothstep(0.35, 1.3, dist.sub(size.mul(0.35)))).mul(smoothstep(2.2, 1.0, cover)).mul(smoothstep(2.0, 7.0, dist).mul(0.42).add(0.58)); }

  _draw() {
    const { ctx, A, B, C, D, F, order, u, light, atlas } = this; const L = light.Z;
    const vq = varyingProperty('vec4', 'pq'), vt = varyingProperty('vec2', 'pt'), vo = varyingProperty('vec4', 'po'), vz = varyingProperty('vec3', 'pz'), vk = varyingProperty('vec3', 'pk'), vb = varyingProperty('vec3', 'pb'), va = varyingProperty('vec3', 'pa'), vd = varyingProperty('vec3', 'pd'), wp = varyingProperty('vec3', 'pwp'), wn = varyingProperty('vec3', 'pwn'), sp = varyingProperty('vec3', 'psp'), sn = varyingProperty('vec3', 'psn');
    const m = this.material = new THREE.NodeMaterial(); m.name = 'powder'; m.transparent = true; m.depthTest = m.depthWrite = false; m.side = THREE.DoubleSide; m.blending = THREE.CustomBlending; m.blendSrc = m.blendSrcAlpha = THREE.OneFactor; m.blendDst = m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    m.vertexNode = Fn(() => {
      const id = order.element(instanceIndex).bitAnd(uint(HIDDEN - 1)); const a = A.element(id).toVar(), b = B.element(id).toVar(), c = C.element(id).toVar(), d = D.element(id).toVar(), k = F.element(id).toVar(); const clip = vec4(0, 0, 2, 1).toVar();
      const size = sizeAt(c, k, a.w).toVar(), to = cameraPosition.sub(a.xyz).toVar(), dist = length(to).toVar(); const f = to.div(max(dist, 0.01)).toVar();
      const dens = this._density(c, k, a.w).mul(this._lens(c, size, dist)).toVar();
      If(a.w.lessThan(1).and(dens.greaterThan(0.004)).and(order.element(instanceIndex).lessThan(uint(HIDDEN))), () => {
        const rx = normalize(cross(vec3(0, 1, 0), f)).toVar(), uy = cross(f, rx).toVar(); const q = positionGeometry.xy; const flat = mix(float(1), fract(d.x).div(0.9), abs(uy.y)); const o = vec2(q.x, q.y.mul(flat)).toVar();
        const vr = b.xyz.sub(u.eyeVel); const s = vec2(dot(vr, rx), dot(vr, uy)).mul(u.shutter).mul(k.z).div(size).toVar(), sl = length(s).toVar(); s.divAssign(max(sl, 1e-4)); o.addAssign(s.mul(dot(o, s)).mul(min(sl, 2.5))); // open shutter: drawn out along the path
        const p = a.xyz.add(rx.mul(o.x).add(uy.mul(o.y)).mul(size)).toVar(); const ph = c.w.mul(61).add(c.w.sub(0.5).mul(a.w).mul(1.4)).toVar(), cs = cos(ph).toVar(), sn_ = sin(ph).toVar(); const X = rx.mul(cs).sub(uy.mul(sn_)).toVar(), Y = rx.mul(sn_).add(uy.mul(cs)).toVar();
        const six = (dir, P, M) => { const l = vec3(dot(dir, X), dot(dir, Y), dot(dir, f)).toVar(); const w = l.mul(l).toVar(); P.assign(w.mul(step(0, l))); M.assign(w.mul(step(l, vec3(0)))); }; six(L, wp, wn); six(vec3(0, 1, 0), sp, sn);
        const vl = light.volume(p, size), tau = light.depth(p.add(L.mul(size.mul(0.35)))).mul(light.thin).toVar(); const ahead = max(dot(f.negate(), L), 0); const phase = ahead.mul(ahead).mul(ahead).mul(1.1).add(0.92); // ice crystals throw light forward: haze in front of a lamp glows
        vq.assign(vec4(q, k.y, fract(k.w))); vt.assign(vec2(q.x.mul(cs).sub(q.y.mul(sn_)), q.x.mul(sn_).add(q.y.mul(cs)))); const tile = floor(d.x); vo.assign(vec4(tile.mod(TILES), floor(tile.div(TILES)), c.w.mul(37), a.w)); const view = cameraViewMatrix.mul(vec4(p, 1)).toVar(); vz.assign(vec3(view.z.negate(), size, dens));
// Ice does not absorb: direct light dies off exponentially, but what has been scattered many times seeps through thick clouds (like 1 / (1 + k * depth), k measured from the footage: the far side of a big cloud is blue with a hint of warmth). That is why powder glows and never turns grey.
        // Skylight: dust that hugs the snow sees what the snow sees and has its colour, a tall cloud also gets the bright horizon from all sides and stands out pale. A really dense one is nearly a solid body: it hides half of the sky from itself
        const open = smoothstep(0.35, 2.0, fract(b.w).mul(4).add(p.y.sub(a.y))).toVar(), self = select(k.w.greaterThan(64), float(0.72), float(1)).toVar();
        vk.assign(vl.key.mul(exp(tau.mul(-0.75)).mul(phase).mul(0.54))); vb.assign(vl.key.mul(float(0.15).div(tau.mul(1.3).add(1))).add(vl.fill)); va.assign(vl.up.mul(0.88).add(vl.high.mul(open).mul(0.46)).mul(float(0.20).div(tau.mul(0.25).add(1)).add(0.80)).mul(self)); vd.assign(vl.down.mul(mix(float(0.49), float(0.86), open)).mul(self).add(vl.key.mul(float(0.13).div(tau.mul(0.9).add(1))))); /* the lit snow all around is a huge reflector */ clip.assign(cameraProjectionMatrix.mul(view));
      });
      return clip;
    })();
    m.fragmentNode = Fn(() => {
      const r2 = dot(vq.xy, vq.xy).toVar(); r2.greaterThan(1).discard(); const age = vo.w; const n = texture(ctx.detail.noise, vt.mul(0.23).add(vec2(vo.z, vo.z.mul(0.37))).add(age.mul(0.09))).toVar();
      const w = vt.add(n.xw.sub(0.5).mul(age.mul(0.30).add(0.06))).clamp(-0.98, 0.98); const at = vo.xy.add(w.mul(0.5).add(0.5)).div(TILES); const ta = texture(atlas.A, at).toVar(), tb = texture(atlas.B, at).toVar();
      const er = mix(age.mul(1.5).sub(0.5), float(0.8), vq.z.mul(age.oneMinus())).toVar(); const tau = ta.a.mul(ta.a).mul(TAU_MAX).mul(vz.z).mul(smoothstep(er.sub(0.24), er.add(0.24), tb.a.add(n.x.sub(0.5).mul(0.5)))).toVar();
      const half = max(r2.oneMinus(), 0.03).sqrt().mul(vz.y).mul(0.8), z = vz.x; tau.mulAssign(min(sceneDepth(ctx), z.add(half)).sub(max(z.sub(half), 0.15)).div(half.mul(2)).clamp(0, 1)); // only the part of the ball of air in front of the scene counts: no hard cuts
      const al = float(1).sub(exp(tau.negate())).toVar(); const kl = dot(wp, ta.rgb).add(dot(wn, tb.rgb)), ku = dot(sp, ta.rgb).add(dot(sn, tb.rgb)), kd = dot(sn, ta.rgb).add(dot(sp, tb.rgb)); const col = vk.mul(kl).add(vb).add(va.mul(ku.mul(0.36).add(0.63))).add(vd.mul(kd.mul(0.36).add(0.63))).mul(mix(vec3(1), vec3(0.13, 0.15, 0.18), vq.w)); return vec4(col.mul(al), al);
    })();
    const mesh = this.mesh = new THREE.Mesh(discGeometry(CAP), m); mesh.frustumCulled = false; mesh.name = 'powder'; mesh.renderOrder = 10; ctx.fxScene.add(mesh);
  }

  /** the same puffs seen from the lamp: sums of optical depth and its depth moments */
  _splat() {
    const { A, C, D, F, light, atlas } = this; const vt = varyingProperty('vec2', 'st'), vo = varyingProperty('vec4', 'so'), vz = varyingProperty('float', 'sz'); const m = new THREE.NodeMaterial(); m.name = 'powderSplat'; m.transparent = true; m.depthTest = m.depthWrite = false; m.side = THREE.DoubleSide; m.blending = THREE.CustomBlending; m.blendSrc = m.blendDst = m.blendSrcAlpha = m.blendDstAlpha = THREE.OneFactor;
    m.vertexNode = Fn(() => {
      const a = A.element(instanceIndex).toVar(), c = C.element(instanceIndex).toVar(), d = D.element(instanceIndex).toVar(), k = F.element(instanceIndex).toVar(), clip = vec4(0, 0, 2, 1).toVar(); const dens = this._density(c, k, a.w).toVar();
      If(a.w.lessThan(1).and(dens.greaterThan(0.01)), () => { const size = sizeAt(c, k, a.w), q = positionGeometry.xy, p = light.project(a.xyz).toVar(); const ph = c.w.mul(61).add(c.w.sub(0.5).mul(a.w).mul(1.4)).toVar(), cs = cos(ph), sn = sin(ph); const flat = mix(float(1), fract(d.x).div(0.9), light.Y.y);
        vt.assign(vec2(q.x.mul(cs).sub(q.y.mul(sn)), q.x.mul(sn).add(q.y.mul(cs)))); const tile = floor(d.x); vo.assign(vec4(tile.mod(TILES), floor(tile.div(TILES)), dens, a.w)); vz.assign(p.z); const o = p.xy.add(vec2(q.x, q.y.mul(flat)).mul(size).div(light.half)); clip.assign(vec4(o.x, o.y.negate(), 0.5, 1)); });
      return clip;
    })();
    m.fragmentNode = Fn(() => { const t = texture(atlas.A, vo.xy.add(vt.clamp(-0.98, 0.98).mul(0.5).add(0.5)).div(TILES)).a; const tau = t.mul(t).mul(TAU_MAX).mul(vo.z).mul(smoothstep(1, 0.7, vo.w)); return vec4(tau, tau.mul(vz), tau.mul(vz).mul(vz), 0); })();
    const mesh = new THREE.Mesh(discGeometry(CAP), m); mesh.frustumCulled = false; mesh.name = 'powderSplat'; light.scene.add(mesh);
  }

  /** order n puffs. ring: wake | burst | plume, o: see the recipes in powder.js */
  emit(ring, n, o) {
    const R = this.rings[ring]; n = Math.min(Math.floor(n), R.size >> 1); if (n < 1) return; const j = this.jobs.next(); if (!j) return; this.alive[ring].add(n, o.life[1] * (1 + (o.hold || Math.max(0, -(o.age || 0)))));
    j[0] = R.start; j[1] = n; j[2] = R.take(n); j[3] = R.size; put3(j, 4, o.p0); j[7] = o.radius || 0; put3(j, 8, o.p1 || o.p0); j[11] = o.spawnFlat ?? 1; put3(j, 12, o.vel || ZERO); j[15] = o.scatter || 0; put3(j, 16, o.dir || UP); j[19] = o.speed || 0;
    j[20] = o.life[0]; j[21] = o.life[1]; j[22] = o.drag ?? 5; j[23] = o.sink ?? 0.35; j[24] = o.size[0]; j[25] = o.size[1]; j[26] = o.density ?? 1; j[27] = o.scale ?? 1; j[28] = o.tiles[0] + (o.tiles[1] - 1) / 16; j[29] = o.flat ?? 0.99; j[30] = o.turb ?? 0.4; j[31] = o.lobes || 0;
    put3(j, 32, o.ground); j[35] = (Math.random() * 60000) | 0; j[36] = o.path?.[0] || 0; j[37] = o.path?.[1] || 0; j[38] = o.billow || 0; j[39] = o.clump || 0; j[40] = o.growth ?? 2; j[41] = o.rough ?? 0; j[42] = o.streak ?? 1; j[43] = Math.round((o.thin ?? 1.25) * 8) + (o.solid ? 64 : 0) + Math.min(o.dirt || 0, 0.99); j[44] = o.hold ? -10 - o.hold : o.age || 0; j[45] = o.aim ?? 1.1;
  }
  /** upload this frame's orders and uniforms */
  update(dt, time, wind, camera, eyeVel) {
    let n = 0, lo = CAP, hi = 0; for (const k in this.alive) { const R = this.rings[k], a = Math.min(this.alive[k].step(dt), R.size); if (a > 0) { n += a; lo = Math.min(lo, R.start); hi = Math.max(hi, R.start + R.size); } }
    this.busy = n > 0; this.mesh.geometry.instanceCount = Math.max(1, n); // sorted: the dead ones are at the end
    if (n) { this.u.lo.value = lo; this.u.hi.value = hi; }
    const u = this.u; this.jobs.upload(); u.frame.value = (u.frame.value + 1) % 1e9; u.dt.value = dt; u.time.value = time; u.shutter.value = 0.03 * Math.min(1, Math.max(0.2, dt * 96)); /* slow motion: shorter exposure */ u.wind.value.set(wind[0], wind[1], wind[2]); u.eye.value.copy(camera.position); camera.getWorldDirection(u.fwd.value); const m = camera.matrixWorld.elements; u.right.value.set(m[0], m[1], m[2]); u.up.value.set(m[4], m[5], m[6]); u.eyeVel.value.copy(eyeVel);
  }
  clear() { this.A.value.array.fill(2); this.A.value.needsUpdate = true; this.jobs.clear(); for (const k in this.alive) this.alive[k].clear(); }
}
const UP = [0, 1, 0], ZERO = [0, 0, 0];
