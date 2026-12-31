// Fur, GPU side. Every frame a compute pass combs the coat: it skins each lock once (not once per vertex), drops what faces away or lies outside the picture, thins the coat with distance,
// lets the hair swing behind the movement of the body, and writes a draw list. The vertex shader then bends camera-facing ribbons from those records. Opaque triangles only.
import * as THREE from 'three/webgpu';
import { Fn, If, Return, exp2, uniform, uniformArray, storage, instancedArray, instanceIndex, vertexIndex, atomicAdd, atomicStore, unpack4xU8, unpack4xI8, pack4xU8, pack4xI8, uintBitsToFloat, floatBitsToUint, texture, positionGeometry, positionPrevious, positionView, positionWorld, normalWorld, materialEnvRotation, luminance, packHalf2x16, unpackHalf2x16, normalLocal, normalGeometry, varyingProperty, property, vertexStage, cameraViewMatrix, uv, float, uint, vec2, vec3, vec4, uvec4, ivec4, mix, smoothstep, dot, cross, normalize, length, min, max, abs, sin, cos, fract, floor, fwidth, clamp, select, velocity, mrt, context } from 'three/tsl';
import { HairLitMaterial, overhead, occlusion, bottom, ownWay, softTaps } from './material.js';
import { SPIKE, BLADE, LOCK, STEPS, levelOf } from './fur.js';
import { clamp as cl } from '../../core/math.js';

const F8 = x => vec4(unpack4xU8(x)).div(255), S8 = x => vec4(unpack4xI8(x)).div(127), packU = v => pack4xU8(uvec4(v.clamp(0, 1).mul(255).add(0.5))), packS = v => pack4xI8(ivec4(v.clamp(-1, 1).mul(127).round()));

/** the three ribbon shapes, one small shared mesh. position = (along, across, class), normal = random amounts (along shared by the row, along own, across), uv.x = 1 for the loose tips */
function ribbons() {
  const p = [], j = [], u = [], ix = []; const v = (t, x, k, a = 0, b = 0, c = 0, tip = 0) => { p.push(t, x, k); j.push(a, b, c); u.push(tip, 0); return p.length / 3 - 1; }; const range = []; const start = () => ix.length;
  let s = start(); { const a = v(0, -0.42, SPIKE), b = v(0, 0.42, SPIKE), c = v(1, 0, SPIKE, 0, 0, 0.3); ix.push(a, b, c); } range.push([s, ix.length - s]);
  s = start(); { const a = v(0, -0.5, BLADE), b = v(0, 0.5, BLADE), c = v(0.44, -0.40, BLADE, 0.14, 0, 0.10), d = v(0.44, 0.40, BLADE, 0.14, 0, 0.10), e = v(1, 0, BLADE, 0, 0, 0.5); ix.push(a, b, d, a, d, c, c, d, e); } range.push([s, ix.length - s]);
  s = start(); { const a = v(0, -0.44, LOCK), b = v(0, 0.44, LOCK), c = v(0.28, -0.48, LOCK, 0.06), d = v(0.28, 0.48, LOCK, 0.06), q = [-0.46, -0.17, 0.17, 0.46].map((x, i) => v(0.50, x, LOCK, 0.14, 0, i % 3 ? 0.14 : 0)), t = [[0.80, -0.36, 0.20], [0.97, 0, 0.05], [0.80, 0.36, 0.20]].map(([h, x, o]) => v(h, x, LOCK, 0, o, 0.26, 1)); ix.push(a, b, d, a, d, c, c, q[1], q[0], c, q[2], q[1], c, d, q[2], d, q[3], q[2], q[0], q[1], t[0], q[1], q[2], t[1], q[2], q[3], t[2]); } range.push([s, ix.length - s]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(j, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(ix), 1)); return { g, range };
}

/** actor: gives skeleton and root. fur: result of growFur. u: shared look uniforms (material.js) */
export function makeHair(ctx, actor, fur, u) {
  const N = fur.n, rig = actor.rig, B = rig.n, { renderer } = ctx, size = actor.body.scale.x; /* the coat was grown on the sculpt: hair gets longer and wider with the drawn body */ const ro = (arr, type) => storage(new THREE.StorageBufferAttribute(arr, 4), type, N).toReadOnly();
  const place = ro(fur.place, 'vec4'), shape = ro(fur.shape, 'uvec4'), look = ro(fur.look, 'uvec4');
  const recA = new THREE.StorageBufferAttribute(N * 5, 4, Uint32Array), listA = new THREE.StorageBufferAttribute(N * 3, 1, Uint32Array), swing = instancedArray(N, 'vec4'), speed = instancedArray(N, 'vec4'); const rec = storage(recA, 'uvec4', N * 5), list = storage(listA, 'uint', N * 3), recR = storage(recA, 'uvec4', N * 5).toReadOnly(), listR = storage(listA, 'uint', N * 3).toReadOnly();
  const { g, range } = ribbons(); const args = new THREE.IndirectStorageBufferAttribute(new Uint32Array(range.flatMap(([s, c]) => [c, 0, s, 0, 0])), 1); g.setIndirect(args, [0, 20, 40]); const draw = storage(args, 'uint', 15).toAtomic();
  const rows = Array.from({ length: B * 6 }, () => new THREE.Vector4()), bones = uniformArray(rows, 'vec4'); // 3 rows of every bone now, then 3 rows of every bone in the previous frame, relative to the actor's root so large world coordinates lose nothing
  const U = { count: uniform(N, 'uint'), eye: uniform(new THREE.Vector3()), vp: uniform(new THREE.Matrix4()), pix: uniform(0.001), px: uniform(4.6), tick: uniform(0, 'uint'), dt: uniform(1 / 60), step: uniform(new THREE.Vector3()), root: uniform(new THREE.Vector3()), turn: uniform(new THREE.Matrix4()), time: uniform(0), stiff: uniform(620), drag: uniform(15), fresh: uniform(1), split: uniform(6) };

  // --- comb ------------------------------------------------------------------------------------------------------------------------
  const clear = Fn(() => { atomicStore(draw.element(instanceIndex.mul(5).add(1)), uint(0)); })().compute(3);
  const comb = Fn(builder => {
    builder.camera ||= ctx.camera; // three asks the replaced world normal for its type, which looks at the camera; compute shaders have none
    const i = instanceIndex; If(i.greaterThanEqual(U.count), () => { Return(); });
    const s0 = place.element(i).toVar(), s1 = shape.element(i).toVar(), s2 = look.element(i).toVar(); const bi = unpack4xU8(s2.y).mul(uint(3)).toVar(), bw = F8(s2.z).toVar(); const row = o => bones.element(bi.x.add(uint(o))).mul(bw.x).add(bones.element(bi.y.add(uint(o))).mul(bw.y)).add(bones.element(bi.z.add(uint(o))).mul(bw.z)).add(bones.element(bi.w.add(uint(o))).mul(bw.w));
    const X = row(0).toVar(), Y = row(1).toVar(), Z = row(2).toVar(), p = vec4(s0.xyz, 1).toVar(), P0 = vec3(dot(X, p), dot(Y, p), dot(Z, p)).toVar(); const turn = v => vec3(dot(X.xyz, v), dot(Y.xyz, v), dot(Z.xyz, v));
    const nw = S8(s1.x).toVar(), n = normalize(turn(nw.xyz)).toVar(), q3 = F8(s1.w).toVar(), long = q3.w; // width, occlusion, grizzle, long
    const V = U.eye.sub(P0).toVar(), dist = length(V).toVar(); If(dot(n, V).lessThan(dist.mul(mix(float(-0.20), float(-0.42), long))), () => { Return(); });
    const kc = s2.w.shiftRight(24).toVar(), w0 = kc.shiftRight(2).toFloat().mul(size / 8000).toVar(), foot = min(dist.mul(U.pix).mul(U.px), 0.030).toVar(), last = exp2(s1.z.shiftRight(24).toFloat().div(STEPS).sub(10)).mul(size).toVar(); If(foot.greaterThan(last), () => { Return(); }); // with distance fewer and wider locks do
    const c = U.vp.mul(vec4(P0, 1)).toVar(); If(c.w.lessThan(0.02).or(abs(c.x).greaterThan(c.w.add(0.22))).or(abs(c.y).greaterThan(c.w.add(0.22))), () => { Return(); });
    const back = vec3(dot(row(B * 3), p), dot(row(B * 3 + 1), p), dot(row(B * 3 + 2), p)).sub(P0).toVar(); // to where the root was one frame ago
    // resting shape: a quadratic curve that leaves the skin at one angle and lies down along the body
    const dw = S8(s1.y), al = unpack4xU8(s1.y).w.toFloat().mul(1.4 / 255), d = normalize(turn(dw.xyz)).toVar(), k = turn(S8(s1.z).xyz.mul(0.045)).toVar(), q4 = F8(s2.w).toVar(), sway = fract(q4.x.mul(37.7)).sub(0.5).mul(2), be = q4.z.sub(0.5).mul(1.4); const L = s0.w.mul(size).toVar();
    const a = d.mul(cos(al)).add(n.mul(sin(al))).toVar(), e = d.mul(cos(be)).add(n.mul(sin(be))).sub(vec3(0, long.mul(0.16), 0)).toVar();
    const P1 = P0.add(a.mul(L).add(k.mul(0.35)).mul(0.5)).toVar(), P2 = P0.add(a.add(e).mul(L.mul(0.5))).add(k).add(cross(n, d).mul(sway.mul(0.10).mul(L).mul(long))).toVar();
    // swing: the tip is a damped spring dragged along by the root, plus a breath of wind
    const o = swing.element(i).toVar(), v = speed.element(i).toVar(), move = back.negate().add(U.step).toVar(), vt = move.div(U.dt).toVar();
    If(U.fresh.greaterThan(0.5).or(length(move).greaterThan(0.6)), () => { o.assign(vec4(0)); v.assign(vec4(vt, 0)); }).Else(() => {
      o.xyz.addAssign(v.xyz.sub(vt).mul(U.dt)); const gust = sin(U.time.mul(2.1).add(P0.x.mul(3.1)).add(P0.z.mul(4.3))).mul(0.6).add(sin(U.time.mul(7.3).add(q4.y.mul(6.3)).add(P0.z.mul(9)))).mul(u.wind).mul(1.1);
      v.xyz.addAssign(o.xyz.mul(U.stiff.negate()).sub(v.xyz.sub(vt).mul(U.drag)).add(vec3(gust, gust.mul(0.3), gust.mul(0.5))).mul(U.dt)); const m = length(o.xyz).max(1e-5), lim = L.mul(0.85); o.xyz.mulAssign(min(float(1), lim.div(m))); });
    swing.element(i).assign(o); speed.element(i).assign(v); const off = o.xyz.mul(long.mul(0.85).add(0.15)).toVar(); { const h = dot(P2.add(off).sub(P0), n); off.addAssign(n.mul(max(L.mul(0.12).sub(h), 0))); } P2.addAssign(off); P1.addAssign(off.mul(0.30));
    // clump volume: normals at the rim of a clump lean outwards
    const pull = dot(k, k).sqrt().max(1e-5), ns = normalize(n.sub(k.mul(min(pull.mul(22), 0.62).div(pull)))).toVar();
    // snow in the coat lies in patches on what is the top of the standing animal (it sticks there when the bear rears) and thins out into frosted tips; after a tumble it is on the flanks too. The thin dark coat of the legs sheds it, and the short hair of the face holds little
    const R = s0.xyz, up = smoothstep(0.10, 0.80, nw.y.add(u.snow.sub(0.30).max(0))).toVar(), dark = smoothstep(0.30, 0.14, F8(s2.x).x).toVar(), noise = (f, y, ch) => texture(ctx.detail.noise, R.xz.mul(f).add(R.y.mul(y)), 0)[ch].sub(0.5); const patch = noise(0.6, 0.37, 'r').mul(3.0).add(noise(1.3, 0.83, 'a').mul(1.5)).add(0.5), cover = patch.sub(float(1.12).add(dark.mul(0.45)).sub(u.snow.mul(up).mul(1.45))).mul(2.4).clamp(0, 1).mul(1.45).sub(fract(q4.x.mul(7.31)).mul(0.45)).mul(smoothstep(0.02, 0.25, up));
    const snow = max(cover.clamp(0, 1).mul(0.75).add(0.25).mul(smoothstep(0, 0.06, cover)), smoothstep(0.972, 1, fract(q4.x.mul(91.7).add(q4.y.mul(13.3)))).mul(up).mul(dark.oneMinus()).mul(min(u.snow.mul(1.3), 0.24))).mul(smoothstep(0.012, 0.036, s0.w).mul(0.9).add(0.1));
    const fade = smoothstep(1, 1.25, last.div(foot)), wd = min(q3.x.mul(0.016 * size).mul(max(1, foot.div(w0))), L.mul(mix(float(0.42), float(0.30), long))).mul(fade).toVar(), calm = w0.div(foot).clamp(0.25, 1).toVar(); const kind = kc.bitAnd(uint(3)).toVar(), px = wd.div(dist.mul(U.pix)).toVar(); If(kind.equal(uint(LOCK)).and(px.lessThan(U.split)), () => { kind.assign(uint(BLADE)); }); If(kind.equal(uint(BLADE)).and(px.lessThan(1.3)), () => { kind.assign(uint(SPIKE)); wd.mulAssign(1.25); }); // split ends and bends only where they can be seen
    // light that changes slowly is gathered once per lock, by the scene's own nodes: sky, lamps, light plan and the flood light without its shadow. A quarter of the locks takes its turn every frame, those that come back into view at once
    const r = i.mul(uint(5)).toVar(), lit = rec.element(r.add(4)), age = U.tick.sub(lit.w.shiftRight(24)).bitAnd(uint(255));
    If(U.fresh.greaterThan(0.5).or(age.greaterThan(uint(4))).or(i.add(U.tick).bitAnd(uint(3)).equal(uint(0))), () => {
      const here = [[positionWorld, P0.add(U.root)], [normalWorld, ns], [materialEnvRotation, U.turn]]; const sky = max(ctx.scene.environmentNode.overrideNodes(here).context({ getUV: () => ns, getTextureLevel: () => float(1) }), 0).toVar(), lamp = vec3(ctx.atmo.key.colorNode).overrideNodes(here).toVar();
      const amb = mix(sky, vec3(luminance(sky)), u.adaptSky).mul(overhead(ns.y)).toVar(), key = mix(lamp, vec3(luminance(lamp)), u.adaptKey).toVar(), tint = sky.mul(vec3(0.62, 0.86, 1.0)).add(lamp.mul(0.2)).div(amb.add(key.mul(0.2)).max(1e-4)).toVar(); // snow in the fur has the full colour of the light, like the snow around
      rec.element(r.add(4)).assign(uvec4(packHalf2x16(amb.xy), packHalf2x16(vec2(amb.z, key.x)), packHalf2x16(key.yz), packU(vec4(tint.mul(0.4), 0)).bitOr(U.tick.shiftLeft(24)))); });
    rec.element(r).assign(uvec4(floatBitsToUint(P0), s2.x)); rec.element(r.add(1)).assign(uvec4(floatBitsToUint(P1), packU(vec4(wd.div(0.05), q3.yzw)))); rec.element(r.add(2)).assign(uvec4(floatBitsToUint(P2), packS(vec4(ns, nw.w)))); rec.element(r.add(3)).assign(uvec4(floatBitsToUint(back), packU(vec4(q4.xy, snow, calm))));
    const slot = atomicAdd(draw.element(kind.mul(uint(5)).add(1)), uint(1)); list.element(kind.mul(uint(N)).add(slot)).assign(i);
  })().compute(N); comb.setName('bear comb');

  // --- ribbons ---------------------------------------------------------------------------------------------------------------------
  const hT = property('vec3', 'hairT'), vCol = varyingProperty('vec3', 'vHairCol'), vA = varyingProperty('vec4', 'vHairA'), vB = varyingProperty('vec2', 'vHairB'), vSnow = varyingProperty('vec3', 'vHairSnow'), vKey = varyingProperty('vec3', 'vHairKey'), ambV = property('vec3', 'hairAmb'), sheenV = property('float', 'hairSheen'); const tipV = property('float', 'hairTip'), aoV = property('float', 'hairAO');
  const bend = Fn(() => {
    const tp = positionGeometry, jit = normalGeometry, kind = uint(tp.z.add(0.5)), id = listR.element(kind.mul(uint(N)).add(instanceIndex)).mul(uint(5)).toVar(); const a = recR.element(id).toVar(), b = recR.element(id.add(1)).toVar(), c = recR.element(id.add(2)).toVar(), e = recR.element(id.add(3)).toVar(), l = recR.element(id.add(4)).toVar();
    const P0 = uintBitsToFloat(a.xyz).toVar(), P1 = uintBitsToFloat(b.xyz).toVar(), P2 = uintBitsToFloat(c.xyz).toVar(), tone = F8(a.w).toVar(), m = F8(b.w).toVar(), nr = S8(c.w).toVar(), q = F8(e.w).toVar(); const rnd = q.x.mul(255);
    const h1 = fract(sin(rnd.mul(1.731).add(0.37)).mul(4375.85)), h2 = fract(sin(rnd.mul(0.913).add(float(vertexIndex).mul(2.399))).mul(4375.85)), h3 = fract(sin(rnd.mul(2.117).add(float(vertexIndex).mul(5.171))).mul(4375.85));
    const t = tp.x.add(jit.x.mul(h1.sub(0.5))).add(jit.y.mul(h2)).toVar(), x = tp.y.mul(mix(float(1), h1.mul(0.75).add(0.45), uv().x)).add(jit.z.mul(h3.sub(0.5))).toVar();
    const P = mix(mix(P0, P1, t), mix(P1, P2, t), t).toVar(), T = normalize(mix(P1.sub(P0), P2.sub(P1), t)).toVar(); const V = normalize(U.eye.sub(P)), N0 = normalize(nr.xyz).toVar();
    // a wisp is round: turn the ribbon halfway to the camera, keep some of its own roll
    const sv = normalize(cross(T, V)).toVar(), sn = normalize(cross(T, N0)).toVar(); const flip = select(dot(sn, sv).lessThan(0), float(-1), float(1)); const side = normalize(sv.add(sn.mul(flip).mul(0.55)).add(N0.mul(nr.w.mul(0.45)))).toVar(); P.addAssign(side.mul(x.mul(m.x).mul(0.05)));
    const own = ownWay(m.w, q.w).toVar(), nt = dot(N0, T).toVar();
    const Ns = normalize(N0.sub(T.mul(nt.mul(0.72).mul(own))).add(side.mul(x.mul(0.36).mul(own)))).toVar(); normalLocal.assign(Ns); hT.assign(cameraViewMatrix.mul(vec4(T.sub(N0.mul(nt.mul(own.oneMinus()))), 0)).xyz); positionPrevious.assign(P.add(uintBitsToFloat(e.xyz)));
    // colour along the hair: dark roots deep in the coat, bleached tips
    const c0 = tone.xyz.mul(tone.xyz).toVar(), long = m.w; const low = bottom(long, q.w), rise = smoothstep(0.0, 0.85, t).toVar(), tip = mix(low.tip, q.w.mul(0.13).add(0.87), rise).toVar(); tipV.assign(tip); sheenV.assign(long.mul(0.5).add(0.12)); aoV.assign(occlusion(m.y.mul(m.y.mul(0.3).add(0.7)), u));
    vCol.assign(c0.mul(tone.w.sub(0.5).mul(q.w.mul(0.85)).add(1)).mul(mix(low.color, mix(float(1.12), float(1.05), own), rise)).mul(u.bright)); // a lock that stands for several has their mean colour
    vA.assign(vec4(t, x.add(0.5), rnd, m.x.mul(0.05).mul(min(u.lines, length(U.eye.sub(P0)).mul(U.pix).mul(1.9).reciprocal())))); vB.assign(vec2(m.z.mul(u.tipGain), q.z)); const l1 = unpackHalf2x16(l.y); ambV.assign(vec3(unpackHalf2x16(l.x), l1.x)); vKey.assign(vec3(l1.y, unpackHalf2x16(l.z))); vSnow.assign(F8(l.w).xyz.mul(vec3(2.0, 2.075, 2.15)).mul(q.z.mul(0.25).add(0.75))); return P;
  });
  const mat = new HairLitMaterial({ T: normalize(hT), tip: tipV, ao: aoV, u, vertex: true, sky: ambV, key: vKey, sheen: sheenV }); mat.envNode = vec3(0); mat.name = 'bearFur'; mat.side = THREE.DoubleSide; mat.fog = false; mat.positionNode = bend();
  { // single hairs are painted onto the ribbon, never finer than two pixels: with distance they become strands
    const t = vA.x, x = vA.y.mul(vA.w), cell = floor(x), f = fract(x), h = fract(sin(cell.mul(12.9898).add(vA.z.mul(7.233))).mul(4375.5453)), sharp = smoothstep(1.1, 0.35, fwidth(x)); const line = h.sub(0.5).mul(0.85).add(1).mul(float(1.12).sub(abs(f.sub(0.5)).mul(2).pow(3).mul(0.62)));
    const c = vCol.mul(mix(float(0.98), line, sharp)).toVar(); const k = smoothstep(h.mul(0.35).add(0.38), 1.0, t).mul(vB.x); const s = vB.y, at = fract(vA.z.mul(0.618)).mul(0.5).add(0.38), w = min(s, 0.24).mul(1.3);
    const crumb = smoothstep(w, w.mul(0.5), abs(t.sub(at)).mul(2).add(abs(vA.y.sub(0.5)).mul(0.4))).mul(smoothstep(0.02, 0.10, s)), lie = s.sub(0.25).div(0.75), edge = float(1.08).sub(lie.mul(1.0)), frost = smoothstep(edge.sub(0.14), edge.add(0.14), t.add(h.sub(0.5).mul(0.34))).mul(smoothstep(0.0, 0.08, lie)), flake = max(crumb.mul(0.9), frost);
    mat.colorNode = mix(mix(c, c.mul(vec3(1.75, 1.85, 1.95)).add(vec3(0.030, 0.021, 0.013)), k), vSnow.mul(h.mul(0.12).add(0.90)), flake); }
  mat.aoNode = vertexStage(aoV); mat.normalNode = vertexStage(cameraViewMatrix.mul(vec4(normalLocal, 0)).xyz).normalize(); mat.roughnessNode = float(0.9);
  mat.mrtNode = mrt({ velocity: vec4(vertexStage(velocity), vertexStage(positionView.z.negate()), 1) }); mat.contextNode = context({ ao: null, shadowFilter: softTaps }); // the coat has its own occlusion and is too restless to show a finer shadow edge
  const mesh = new THREE.Mesh(g, mat); mesh.name = 'bear:hair'; mesh.castShadow = false; mesh.receiveShadow = true; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.75 * size, 0), 1.9 * size); actor.root.add(mesh);
  mesh.matrixAutoUpdate = false; mesh.updateMatrixWorld = function () { const e = actor.root.matrixWorld.elements; this.matrixWorld.makeTranslation(e[12], e[13], e[14]); }; // the records are in world axes, only the origin follows the actor

  // --- per frame ---------------------------------------------------------------------------------------------------------------------
  const last = new THREE.Vector3(), _m = new THREE.Matrix4(); let frame = -1, first = true;
  /** runs right before the hair is drawn, so camera and skeleton are the ones of this picture no matter in which order the game updates things */
  mesh.onBeforeRender = (r, scene, camera) => {
    const e = actor.root.matrixWorld.elements, ox = e[12], oy = e[13], oz = e[14]; const now = ctx.gfx.frame;
    if (now !== frame) { // once per picture
      for (let i = 0; i < B * 3; i++) rows[B * 3 + i].copy(rows[i]);
      for (let i = 0; i < B; i++) { const m = actor.list[i].matrixWorld.elements, a = rig.at[i]; for (let k = 0; k < 3; k++) rows[i * 3 + k].set(m[k], m[4 + k], m[8 + k], m[12 + k] - (k ? (k === 1 ? oy : oz) : ox) - (m[k] * a.x + m[4 + k] * a.y + m[8 + k] * a.z)); }
      if (first || now - frame > 3) { for (let i = 0; i < B * 3; i++) rows[B * 3 + i].copy(rows[i]); last.set(ox, oy, oz); U.fresh.value = 1; } else U.fresh.value = 0; first = false; frame = now; U.tick.value = (U.tick.value + 1) & 255; // was hidden: start calm
      U.step.value.set(ox - last.x, oy - last.y, oz - last.z); last.set(ox, oy, oz); U.root.value.copy(last); U.dt.value = cl(ctx.dt || 1 / 60, 1 / 240, 1 / 30); U.time.value = (U.time.value + U.dt.value) % 1000;
    }
    U.eye.value.setFromMatrixPosition(camera.matrixWorld); U.eye.value.x -= ox; U.eye.value.y -= oy; U.eye.value.z -= oz; _m.makeTranslation(ox, oy, oz); U.vp.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(_m);
    const H = r.getRenderTarget()?.height || 1080; U.pix.value = 2 / (camera.projectionMatrix.elements[5] * H); const near = Math.max(0.3, Math.hypot(U.eye.value.x, U.eye.value.y - 0.7, U.eye.value.z) - 1.2); u.grain.value = U.pix.value * U.px.value; U.count.value = fur.from[levelOf(Math.min(near * u.grain.value, 0.030) / size)]; renderer.compute([clear, comb]);
  };
  const hair = { mesh, material: mat, comb, U, N, bytes: N * (48 + 80 + 12 + 32) }; return hair;
}
