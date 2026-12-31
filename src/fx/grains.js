// The solid part of the powder: crumbs, clods, ice chips and splinters. Simulated on the GPU: they fly, bounce, slide, come to rest and melt away.
// Slow ones are opaque instanced meshes. What crosses the picture quickly is no solid thing for a camera but a translucent smear, so it is drawn in the soft layer instead.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, instanceIndex, instancedArray, uniform, positionGeometry, normalGeometry, normalLocal, positionPrevious, positionWorld, normalWorld, cameraPosition, cameraViewMatrix, cameraProjectionMatrix, vec2, pow, varyingProperty, float, int, uint, vec3, vec4, sin, cos, exp, dot, cross, normalize, length, max, min, abs, fract, mix, smoothstep, step, select } from 'three/tsl';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { sceneDepth } from '../core/glow.js'; import { SnowMaterial } from '../terrain/snow.js'; import { SNOW_ALBEDO, snowPropMaterial } from '../core/materials.js'; import { rng } from '../core/math.js';
import { COL } from '../env/atmosphere.js'; import { pcg, rnd, unit3, Ring, Jobs, Span, put3 } from './common.js';

const KINDS = ['crumb', 'clod', 'shard'], BURSTS = KINDS.map(k => k + 'Burst'); const JV = 9; const POOL = { crumb: [0, 6656], clod: [6656, 640], shard: [7296, 896] }, CAP = 8192;
/** irregular lump: a sphere of `detail` subdivisions pushed in and out */
function lump(detail, amp, seed) {
  const g = new THREE.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal'); const m = mergeVertices(g, 1e-4), p = m.attributes.position, r = rng(seed); const W = Array.from({ length: 9 }, () => [r.range(-1, 1), r.range(-1, 1), r.range(-1, 1), r() * 6.28, r.range(1.5, 4.5)]);
  for (let i = 0; i < p.count; i++) { let h = 1; for (const [x, y, z, o, f] of W) h += Math.sin((p.getX(i) * x + p.getY(i) * y + p.getZ(i) * z) * f + o) * amp * 0.42; h += (r() - 0.5) * amp * 0.7; p.setXYZ(i, p.getX(i) * h, p.getY(i) * h, p.getZ(i) * h); }
  m.computeVertexNormals(); return m;
}
/** thin six-sided plate, pointed along z: as it is a chip of ice, stretched it is a splinter */
function plate(seed) {
  const r = rng(seed), a = [], n = 6, rim = [], V = []; for (let i = 0; i < n; i++) { const t = (i / n) * 6.283 + r.range(-0.25, 0.25), k = r.range(0.62, 1) * (i % 3 === 0 ? 1.15 : 0.8); rim.push([Math.sin(t) * k, Math.cos(t) * k]); }
  for (const [y, s, o] of [[0.13, 0.72, 0.1], [-0.13, 0.8, -0.08]]) V.push(rim.map(q => [q[0] * s + o, y, q[1] * s])); V.push(rim.map(q => [q[0], r.range(-0.05, 0.05), q[1]])); const tri = (x, y, z) => a.push(...x, ...y, ...z); const [T, B, M] = V;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (i > 0 && j > 0) { tri(T[0], T[i], T[j]); tri(B[0], B[j], B[i]); } tri(T[i], M[i], M[j]); tri(T[i], M[j], T[j]); tri(B[i], M[j], M[i]); tri(B[i], B[j], M[j]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); g.computeVertexNormals(); return g;
}
const instanced = (g, count) => { const o = new THREE.InstancedBufferGeometry(); o.setAttribute('position', g.attributes.position); o.setAttribute('normal', g.attributes.normal); if (g.index) o.setIndex(g.index); o.instanceCount = count; o.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); return o; };

export class Grains {
  constructor(ctx, ground) {
    this.ctx = ctx; this.ground = ground; const P = POOL; // rolling and bursting never overwrite each other's grains
    this.rings = { crumb: new Ring(P.crumb[0], 3072), crumbBurst: new Ring(P.crumb[0] + 3072, P.crumb[1] - 3072), clod: new Ring(P.clod[0], 224), clodBurst: new Ring(P.clod[0] + 224, P.clod[1] - 224), shard: new Ring(P.shard[0], 384), shardBurst: new Ring(P.shard[0] + 384, P.shard[1] - 384) };
    // pos + age | velocity + 1/life | previous pos + size | angle, spin, seed, kind | ground plane, packed drag / bounce / friction
    this.A = instancedArray(CAP, 'vec4'); this.B = instancedArray(CAP, 'vec4'); this.C = instancedArray(CAP, 'vec4'); this.D = instancedArray(CAP, 'vec4'); this.E = instancedArray(CAP, 'vec4'); this.A.value.array.fill(2); this.jobs = new Jobs(24, JV); this.alive = Object.fromEntries(Object.entries(this.rings).map(([k, r]) => [k, new Span(r)]));
    this.u = { frame: uniform(0, 'uint'), dt: uniform(1 / 60), wind: uniform(new THREE.Vector3()), eyeVel: uniform(new THREE.Vector3()), eye: uniform(new THREE.Vector3()), /* (cameraPosition is the lamp while shadows are drawn) */ shutter: uniform(0.0103) }; this._simulate(); this._meshes();
  }

  _simulate() {
    const { A, B, C, D, E, jobs, u, ground } = this;
    this.sim = Fn(() => {
      const i = instanceIndex; const a = A.element(i).toVar(), b = vec4(0).toVar(), c = vec4(0).toVar(), d = vec4(0).toVar(), e = vec4(0).toVar(), h = u.dt.toVar(), born = float(0).toVar();
      Loop({ start: int(0), end: jobs.count, type: 'int', condition: '<', name: 'job' }, ({ job }) => {
        const J = k => jobs.node.element(job.mul(JV).add(k)); const j0 = J(0).toVar(); const slot = i.sub(uint(j0.x)), size = uint(j0.w); const rel = slot.add(size).sub(uint(j0.z)).mod(size);
        If(i.greaterThanEqual(uint(j0.x)).and(slot.lessThan(size)).and(rel.lessThan(uint(j0.y))), () => {
          const j1 = J(1).toVar(), j2 = J(2).toVar(), j3 = J(3).toVar(), j4 = J(4).toVar(), j5 = J(5).toVar(), j6 = J(6).toVar(), j7 = J(7).toVar(), j8 = J(8).toVar(); const s = pcg(i.add(pcg(u.frame.add(uint(job).mul(uint(613)))))).toVar(); const R = k => rnd(s, k);
          const t = R(1).toVar(); const p = mix(j1.xyz, j2.xyz, t).add(unit3(R(3), R(4)).mul(R(5).pow(0.4)).mul(j1.w).mul(vec3(1, j2.w, 1))).toVar(), v = j3.xyz.mul(mix(float(0.55), float(1.15), R(15))).toVar();
          // small grains are light: they leave fastest. Jets as in the puffs, so grains and dust belong together
          If(j7.w.greaterThan(0.5), () => { const l = pcg(uint(R(6).mul(j7.w)).add(uint(j8.w))).toVar(); const w = normalize(unit3(rnd(l, 1), rnd(l, 2)).add(j4.xyz.mul(1.1))).toVar(); v.addAssign(w.mul(mix(float(0.4), float(1), rnd(l, 3))).mul(mix(float(0.25), float(1.15), R(7))).add(unit3(R(8), R(9)).mul(0.22)).mul(j4.w)); p.addAssign(w.mul(j1.w).mul(0.5)); })
            .Else(() => { v.addAssign(j4.xyz.mul(j4.w).mul(mix(float(0.25), float(1), R(7)))); v.addAssign(unit3(R(8), R(9)).mul(j3.w).mul(R(10).sqrt())); });
          const z = mix(j6.x, j6.y, R(12).pow(j8.x)); a.assign(vec4(p, 0)); b.assign(vec4(v, mix(j5.x, j5.y, R(2)).reciprocal())); c.assign(vec4(p.sub(v.mul(u.dt.mul(t))), z)); d.assign(vec4(R(13).mul(6.28), mix(float(-1), float(1), R(14)).mul(j8.y), R(16), j6.w)); e.assign(vec4(j7.xyz, 0)); e.w.assign(j5.z.min(15).mul(16).floor().add(j5.w.mul(0.99)).add(j6.z.mul(0.99).mul(64).floor().mul(256))); h.assign(u.dt.mul(t.oneMinus())); born.assign(1);
        });
      });
      If(a.w.lessThan(1), () => {
        If(born.lessThan(0.5), () => { b.assign(B.element(i)); c.assign(C.element(i)); d.assign(D.element(i)); e.assign(E.element(i)); c.xyz.assign(a.xyz); });
        const fr = e.w.div(256).floor().toVar(), dg = e.w.sub(fr.mul(256)).toVar(); const drag = dg.floor().div(16), bounce = fract(dg), rub = fr.div(64);
        b.y.subAssign(h.mul(9.81)); b.xyz.addAssign(u.wind.mul(0.5).sub(b.xyz).mul(float(1).sub(exp(h.mul(drag).negate())))); a.xyz.addAssign(b.xyz.mul(h)); d.x.addAssign(d.y.mul(h)); a.w.addAssign(h.mul(b.w));
        const g = ground.at(a.xyz, e.xyz).toVar(); const pen = g.x.add(c.w.mul(0.45)).sub(a.y).toVar();
        If(pen.greaterThan(0), () => {
          const n = normalize(vec3(g.y.negate(), 1, g.z.negate())).toVar(), vn = dot(b.xyz, n).toVar(); a.y.addAssign(min(pen, 0.5)); const hard = smoothstep(0.35, 1.2, vn.negate()); const vt = b.xyz.sub(n.mul(vn)).toVar(); // hard hits lose speed at once, resting contact rubs it off
          vt.mulAssign(hard.mul(rub).mul(0.55).oneMinus().mul(exp(h.mul(rub).mul(-20)))); b.xyz.assign(vt.add(n.mul(max(vn.negate(), 0).mul(bounce).mul(hard)))); const roll = length(vt).div(max(c.w, 0.01)).min(45); d.y.assign(mix(d.y.sign().mul(roll), d.y, hard.mul(0.6)));
        });
        A.element(i).assign(a); B.element(i).assign(b); C.element(i).assign(c); D.element(i).assign(d); If(born.greaterThan(0.5), () => { E.element(i).assign(e); });
      }).Else(() => { If(A.element(i).w.lessThan(1), () => { A.element(i).assign(vec4(0, -1e4, 0, 2)); }); });
    })().compute(CAP, [64]);
  }

  _meshes() {
    const { ctx, A, B, C, D, u } = this; const seed = varyingProperty('float', 'gSeed'), kind = varyingProperty('float', 'gKind');
    const rot = (v, k, c, s) => v.mul(c).add(cross(k, v).mul(s)).add(k.mul(dot(k, v)).mul(c.oneMinus()));
    /** vertex program: size and proportions from the seed, tumbling, position of the frame before for motion blur */
    const place = (slot, start, shape, far, near, solid) => Fn(() => {
      const i = slot; const a = A.element(i).toVar(), c = C.element(i).toVar(), d = D.element(i).toVar(); const s = d.z, f = k => fract(s.mul(k).add(k * 0.371)); const p = vec3(0, -1e4, 0).toVar(); seed.assign(s); kind.assign(d.w); const n = vec3(0, 1, 0).toVar(), q = vec3(0, -1e4, 0).toVar(); const dist = length(a.xyz.sub(u.eye));
      If(a.w.lessThan(1).and(dist.lessThan(float(far).mul(c.w))).and(solid ? true : this._path(a, B.element(i), c).w.lessThan(1.2)), () => {
        const k = unit3(f(17.31), f(43.7)).toVar(), cs = cos(d.x).toVar(), sn = sin(d.x).toVar(); const scl = shape(f, d.w).mul(c.w).mul(smoothstep(1, 0.88, a.w)).mul(smoothstep(near[0], near[1], dist.sub(c.w.mul(near[2])))).max(1e-4).toVar(); const wet = start === POOL.crumb[0] ? d.w.mul(smoothstep(0.06, 0.2, a.w)) : float(0); const o = rot(positionGeometry.mul(scl), k, cs, sn).mul(vec3(wet.mul(0.35).add(1), wet.mul(-0.62).add(1), wet.mul(0.35).add(1))).toVar(); // wet snow flattens where it lands
        // motion blur takes 13 samples along the path: grains thinner than one step would come out as a comb, so they are drawn out by that much
        const vr = B.element(i).xyz.sub(u.eyeVel).toVar(), vl = length(vr).max(0.01); o.addAssign(vr.mul(dot(o, vr).div(vl.mul(vl)).mul(vl.mul(0.0007).div(c.w).min(4))));
        n.assign(normalize(rot(normalGeometry.div(scl), k, cs, sn))); p.assign(a.xyz.add(o)); q.assign(c.xyz.add(o));
      });
      normalLocal.assign(n); positionPrevious.assign(q); return p;
    })();
    const add = (geo, m, [start, count], shape, far, near, shadow, solid) => {
      // the living stretches of both rings of a pool, one after the other: draws only what flies. span: tail and length of the rolling ring, tail of the burst ring
      const span = uniform(new THREE.Vector3()), split = this.rings[KINDS[this.spans.length]].size, i = instanceIndex, n = uint(span.y), rolling = i.lessThan(n), slot = select(rolling, i.add(uint(span.x)).mod(uint(split)), i.sub(n).add(uint(span.z)).mod(uint(count - split)).add(uint(split))).add(uint(start)).toVar(); this.spans.push(span.value);
      m.positionNode = place(slot, start, shape, far, near, solid); if (shadow) { const k = ctx.atmo.key.shadow, b = -k.bias * (k.camera.far - k.camera.near); m.castShadowPositionNode = place(slot, start, shape, far, near, solid).add(ctx.powderLight.Z.mul(b)).add(vec3(0, k.normalBias, 0)); } /* things this small would lose their whole shadow to the bias of the shadow map */ this.smears.push(solid ? null : this._smear(slot, count, far, near)); const o = new THREE.Mesh(instanced(geo, count), m); o.name = m.name; o.frustumCulled = false; o.matrixAutoUpdate = false; o.castShadow = shadow; o.receiveShadow = true; m.userData.staticAO = true; ctx.scene.add(o); return o; };
    // Snow this small is translucent and flies above a brightly lit slope, a huge reflector: light reaches its shade side as well, without it grains look like dirt and clods like stones
    const lf = ctx.lf.at(positionWorld), through = mix(vec3(...COL.amber), vec3(...COL.neutral), lf.g).mul(lf.r).mul(ctx.atmo.u.keyIntensity).mul(2 * 0.9 / Math.PI);
    const crumb = new SnowMaterial({ wrap: 0.6, glint: 0.9 }); crumb.name = 'powder:crumbs'; crumb.colorNode = vec3(...SNOW_ALBEDO); crumb.roughnessNode = float(0.75); const away = float(0.15).sub(dot(normalWorld, ctx.powderLight.Z).mul(0.11)), glow = float(1).sub(exp(ctx.powderLight.depth(positionWorld).mul(-0.7))).mul(0.3).add(away).toVar(); crumb.emissiveNode = through.mul(glow); // away: only the side turned away from the lamp needs help. glow: within bright powder light comes from everywhere
    const clod = snowPropMaterial(ctx, { scale: 0.16, clump: 0.22, soft: 0.35, wrap: 0.5, name: 'powder:clods' }); clod.emissiveNode = through.mul(glow);
    const shard = new THREE.MeshStandardNodeMaterial(); shard.name = 'powder:shards'; shard.metalness = 0; const wood = mix(vec3(0.50, 0.33, 0.17), vec3(0.17, 0.085, 0.04), step(0.6, seed)).mul(fract(seed.mul(91.7)).mul(0.5).add(0.75)); shard.colorNode = mix(vec3(0.62, 0.76, 0.88), wood, kind); shard.roughnessNode = mix(float(0.12), float(0.85), kind);
    const half = normalize(ctx.powderLight.Z.add(normalize(cameraPosition.sub(positionWorld)))); shard.emissiveNode = through.mul(max(dot(normalWorld, half), 0).pow(36).mul(3.5).add(0.09)).mul(kind.oneMinus()); // facets catch the lamp now and then: that is all one sees of ice chips
    this.spans = []; this.smears = []; this.meshes = [
      add(lump(0, 0.42, 5), crumb, POOL.crumb, f => vec3(mix(0.7, 1.35, f(91.1)), mix(0.55, 1.05, f(53.9)), mix(0.7, 1.35, f(29.3))), 2600, [0.35, 0.9, 30], false, false), // crumbs smaller than about a pixel are not drawn, and nothing big may fly right past the lens (near: gone at, full size at, and that much farther away per metre of size): a real one would only be a pale smear there
      add(lump(2, 0.30, 9), clod, POOL.clod, f => vec3(mix(0.75, 1.3, f(91.1)), mix(0.55, 1.0, f(53.9)), mix(0.7, 1.25, f(29.3))), 2200, [0.8, 2.1, 6], true, false),
      add(plate(3), shard, POOL.shard, (f, k) => mix(vec3(mix(0.6, 1.2, f(91.1)), mix(0.5, 1.3, f(53.9)), 1), vec3(mix(0.05, 0.14, f(91.1)), mix(0.12, 0.35, f(53.9)), mix(0.7, 1.5, f(29.3))), k), 2600, [0.5, 1.4, 3], false, true),
    ]; this.meshes.push(...this.smears.filter(Boolean));
  }

  /** movement across the picture during the exposure: direction, and length in radii of the grain */
  _path(a, b, c) { const d = normalize(a.xyz.sub(this.u.eye)).toVar(), v = b.xyz.sub(this.u.eyeVel).toVar(), w = v.sub(d.mul(dot(v, d))).toVar(), l = length(w).toVar(); return vec4(w.div(max(l, 1e-4)), l.mul(this.u.shutter).div(max(c.w, 1e-4))); }

  /** grains in the soft layer: the coverage of a lump that is swept along its path while the shutter is open. It is no smooth ball and it tumbles, so its smear thins out towards the rims and the ends */
  _smear(slot, count, far, near) {
    const { ctx, A, B, C, D } = this, light = ctx.powderLight; const vq = varyingProperty('vec4', 'mq'), vc = varyingProperty('vec4', 'mc'), vz = varyingProperty('vec2', 'mz'); const m = new THREE.NodeMaterial(); m.name = 'powder:smears'; m.transparent = true; m.depthTest = m.depthWrite = false; m.side = THREE.DoubleSide; m.blending = THREE.CustomBlending; m.blendSrc = m.blendSrcAlpha = THREE.OneFactor; m.blendDst = m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    m.vertexNode = Fn(() => {
      const a = A.element(slot).toVar(), b = B.element(slot).toVar(), c = C.element(slot).toVar(), clip = vec4(0, 0, 2, 1).toVar(); const path = this._path(a, b, c).toVar(), to = a.xyz.sub(this.u.eye).toVar(), dist = length(to).toVar();
      If(a.w.lessThan(1).and(path.w.greaterThanEqual(1.2)).and(dist.lessThan(float(far).mul(c.w))), () => {
        const d = to.div(max(dist, 0.01)).toVar(), R = c.w.mul(0.95).mul(smoothstep(1, 0.88, a.w)).mul(smoothstep(near[0], near[1], dist.sub(c.w.mul(near[2])))).max(1e-4).toVar(), W = max(R, dist.mul(0.0013)).toVar(), l = path.w.mul(c.w).min(dist.mul(0.22)).toVar(), h = l.mul(0.5).add(W).toVar(); // never thinner than a pixel, dimmer instead
        const g = positionGeometry.xy, p = a.xyz.add(path.xyz.mul(g.x).mul(h)).add(normalize(cross(d, path.xyz)).mul(g.y).mul(W)).toVar(); vq.assign(vec4(g.x.mul(h).div(W), g.y, l.div(W), D.element(slot).z.mul(97)));
        const L = light.Z, V = light.volume(a.xyz, float(0.15)), tau = light.depth(a.xyz.add(L.mul(0.12))).toVar(), full = dot(L, d).negate().mul(0.5).add(0.5); const sun = V.key.mul(exp(tau.mul(-0.8))).toVar(); // a lump seen from the lit side is bright, against the light only its rim is; what shines through it and comes back from the slope fills up the rest
        vc.assign(vec4(sun.mul(pow(full, float(1.3)).mul(0.62).add(0.24)).add(V.key.mul(float(1).sub(exp(tau.mul(-0.7))).mul(0.3))).add(V.up.mul(0.85)).add(V.down.mul(0.5)).add(V.fill), R.div(W).mul(l.mul(0.5).add(R).div(h)).mul(exp(tau.mul(-0.5)).mul(0.9).add(0.1)))); // grains inside a cloud stay hidden in it
        const view = cameraViewMatrix.mul(vec4(p, 1)).toVar(); vz.assign(vec2(view.z.negate(), W)); clip.assign(cameraProjectionMatrix.mul(view));
      });
      return clip;
    })();
    m.fragmentNode = Fn(() => {
      const y = vq.y, s = vq.w, rough = sin(y.mul(4.3).add(s)).mul(0.16).add(sin(y.mul(9.1).add(s.mul(1.7))).mul(0.07)).add(0.9), c = max(y.mul(y).oneMinus(), 0).mul(rough).toVar(), l = max(vq.z, 0.02).toVar(); // c: half the chord of the lump at this height
      const cover = min(l.mul(0.5), vq.x.add(c)).sub(max(l.mul(-0.5), vq.x.sub(c))).max(0).div(l).min(1); const end = vq.x.div(l.mul(0.5).add(1)); const al = cover.mul(vc.w).mul(end.mul(end).oneMinus().max(0).pow(0.7)).mul(smoothstep(0, vz.y.mul(2).add(0.01), sceneDepth(ctx).sub(vz.x).add(vz.y))).toVar(); return vec4(vc.rgb.mul(al), al);
    })();
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = count; const o = new THREE.Mesh(g, m); o.name = m.name; o.frustumCulled = false; o.renderOrder = 11; ctx.fxScene.add(o); return o;
  }

  /** order n grains. ring: crumb | clod | shard (+ 'Burst'), o: see the recipes in powder.js */
  emit(ring, n, o) {
    const R = this.rings[ring]; n = Math.min(Math.floor(n), R.size >> 1); if (n < 1) return; const j = this.jobs.next(); if (!j) return; this.alive[ring].add(n, o.life[1]);
    j[0] = R.start; j[1] = n; j[2] = R.take(n); j[3] = R.size; put3(j, 4, o.p0); j[7] = o.radius || 0; put3(j, 8, o.p1 || o.p0); j[11] = o.spawnFlat ?? 1; put3(j, 12, o.vel || ZERO); j[15] = o.scatter || 0; put3(j, 16, o.dir || UP); j[19] = o.speed || 0;
    j[20] = o.life[0]; j[21] = o.life[1]; j[22] = o.drag ?? 0.8; j[23] = o.bounce ?? 0.2; j[24] = o.size[0]; j[25] = o.size[1]; j[26] = o.rub ?? 0.5; j[27] = o.kind || 0; put3(j, 28, o.ground); j[31] = o.lobes || 0; j[32] = o.sizePow ?? 3; j[33] = o.spin ?? 14; j[34] = 0; j[35] = (Math.random() * 60000) | 0;
  }
  update(dt, wind, eyeVel, eye) {
    const u = this.u; let busy = this.jobs.n > 0;
    for (let i = 0; i < 3; i++) { const a = this.alive[KINDS[i]], b = this.alive[BURSTS[i]], n = a.step(dt), m = b.step(dt); this.spans[i].set(a.tail, n, b.tail); this.meshes[i].geometry.instanceCount = Math.max(1, n + m); if (this.smears[i]) this.smears[i].geometry.instanceCount = Math.max(1, n + m); if (n + m > 0) busy = true; } this.busy = busy; // one hidden instance always stays: its program is ready
    this.jobs.upload(); u.frame.value = (u.frame.value + 1) % 1e9; u.dt.value = dt; u.wind.value.set(wind[0], wind[1], wind[2]); u.eyeVel.value.copy(eyeVel); u.eye.value.copy(eye); if (dt > 0) u.shutter.value = 0.62 * Math.min(1 / 60, 1.6 * dt); // the exposure of the picture's motion blur
  }
  clear() { this.A.value.array.fill(2); this.A.value.needsUpdate = true; this.jobs.clear(); for (const k in this.alive) this.alive[k].clear(); }
}
const UP = [0, 1, 0], ZERO = [0, 0, 0];
