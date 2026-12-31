// The red snow groomer: baked machine (tools/sculpt/groomer.mjs) with running tracks, lights, beacons, lit cab and driver.
// Also home of machineMaterial(): painted metal, rubber, plastic, glass lamps and lying snow in ONE pipeline, driven by vertex channels. piste.js uses it too.
import * as THREE from 'three/webgpu';
import { Fn, attribute, texture, uniform, uniformArray, vec2, vec3, vec4, float, int, mix, smoothstep, step, abs, max, min, pow, dot, normalize, length, dFdx, dFdy, fract, floor, sin, cos, atan, sign, select, varying, clamp, reflect, exp, cross, faceDirection,
  positionGeometry, normalGeometry, positionLocal, positionPrevious, normalLocal, positionView, positionWorld, normalView, normalViewGeometry, normalWorldGeometry, positionViewDirection, cameraPosition, cameraViewMatrix, diffuseContribution, instanceIndex, hash } from 'three/tsl';
import { perturb, SNOW_ALBEDO } from '../core/materials.js';
import { bakeNormal, pfbm, pnoise, pworley } from '../core/gputex.js';
import { fxMaterial } from '../core/glow.js';
import { COL } from '../env/atmosphere.js';
import { rng, damp, clamp as clampN, lerp as lerpN, smooth, noise2 } from '../core/math.js';

// ---- wear map: r = scratches, g = chips and spatter, b = run-off streaks (v = up). Drawn once, tiles --------------------------------
let wearTex = null;
export function wearMap() {
  if (wearTex) return wearTex; const S = 1024, k = document.createElement('canvas'); k.width = k.height = S; const x = k.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, S, S); x.globalCompositeOperation = 'lighter'; x.lineCap = 'round'; const R = rng(77); const wrap = f => { for (const i of [-S, 0, S]) for (const j of [-S, 0, S]) { x.save(); x.translate(i, j); f(); x.restore(); } };
  for (let i = 0; i < 420; i++) { const px = R() * S, py = R() * S, a = R() < 0.55 ? (R() - 0.5) * 0.7 : R() * 3.14, l = 12 + Math.pow(R(), 3) * 330, b = (R() - 0.5) * 24, v = Math.floor(60 + 195 * R() * R()), w = 0.6 + R() * R() * 2.2, q = (R() - 0.5) * 0.4; const dx = Math.cos(a) * l, dy = Math.sin(a) * l; wrap(() => { x.strokeStyle = `rgb(${v},0,0)`; x.lineWidth = w; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + dx / 2 - dy * 0.05 + b * 0.3, py + dy / 2 + dx * 0.05 + b * 0.3, px + dx, py + dy + b * q); x.stroke(); }); }
  for (let i = 0; i < 900; i++) { const px = R() * S, py = R() * S, r = 0.8 + Math.pow(R(), 5) * 13, v = Math.floor(90 + 165 * R()); const P = Array.from({ length: 7 }, (_, j) => { const a = (j / 7) * 6.283, d = r * (0.55 + 0.7 * R()); return [px + Math.cos(a) * d * 1.3, py + Math.sin(a) * d]; }); wrap(() => { x.fillStyle = `rgb(0,${v},0)`; x.beginPath(); P.forEach((p, j) => (j ? x.lineTo(...p) : x.moveTo(...p))); x.fill(); }); }
  for (let i = 0; i < 260; i++) { const px = R() * S, py = R() * S, l = 40 + R() * R() * 420, w = 1.5 + R() * R() * 10, v = Math.floor(30 + 120 * R()); wrap(() => { const g = x.createLinearGradient(0, py, 0, py + l); g.addColorStop(0, `rgb(0,0,${v})`); g.addColorStop(0.25, `rgb(0,0,${Math.floor(v * 0.75)})`); g.addColorStop(1, 'rgb(0,0,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(px - w / 2, py); x.quadraticCurveTo(px - w * 0.4, py + l * 0.6, px - w * 0.12, py + l); x.lineTo(px + w * 0.12, py + l); x.quadraticCurveTo(px + w * 0.4, py + l * 0.6, px + w / 2, py); x.fill(); }); }
  const t = (wearTex = new THREE.CanvasTexture(k)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.name = 'wear'; return t;
}
/** side livery: neutral white sweep and the fleet number. r = white, g = dark */
let liveryTex = null;
function livery() {
  if (liveryTex) return liveryTex; const w = 1024, h = 768, k = document.createElement('canvas'); k.width = w; k.height = h; const x = k.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, w, h); const px = 1024 / 2.4; const X = z => (z + 2.1) * px, Y = y => (2.95 - y) * px; // side view: z -2.1..0.3, y 2.95..1.15
  x.fillStyle = '#f00'; const band = (P) => { x.beginPath(); P.forEach((p, i) => (i ? x.lineTo(X(p[0]), Y(p[1])) : x.moveTo(X(p[0]), Y(p[1])))); x.fill(); }; for (const [o, t] of [[0, 0.050], [0.075, 0.022]]) { x.beginPath(); x.moveTo(X(-1.35), Y(1.335 - o)); x.bezierCurveTo(X(-0.75), Y(1.36 - o), X(-0.35 + o), Y(1.50 - o), X(-0.10 + o), Y(1.83 - o)); x.lineTo(X(-0.10 + o + t * 0.8), Y(1.83 - o - t * 0.2)); x.bezierCurveTo(X(-0.33 + o), Y(1.47 - o - t * 0.7), X(-0.75), Y(1.36 - o - t), X(-1.35), Y(1.335 - o - t * 0.6)); x.fill(); }
  x.font = `700 ${0.20 * px}px "Helvetica Neue", Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.save(); x.translate(X(-0.075), Y(2.22)); x.fillText('07', 0, 0); x.restore(); x.fillRect(X(-0.17), Y(2.075), 0.19 * px, 0.012 * px);
  x.fillStyle = '#0f0'; x.beginPath(); x.moveTo(X(-1.02), Y(1.235)); x.lineTo(X(-0.94), Y(1.235)); x.lineTo(X(-0.98), Y(1.305)); x.fill();
  const t = (liveryTex = new THREE.CanvasTexture(k)); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.name = 'livery'; return t;
}

/** Snow that was blown on, melted and froze again: patches whose edges crumble into grains. xy = relief of the crumbs, z = height (used as threshold), w = streaks brushed along v */
let cakeTex = null;
export function snowCake(ctx) {
  if (cakeTex) return cakeTex; const grains = (p, n, k) => smoothstep(0.52, 0.08, pworley(p.mul(n), float(n))).mul(k);
  const height = p => { const w = vec2(pfbm(p.mul(5).add(0.31), 5, 4), pfbm(p.mul(5).add(0.77), 5, 4)).mul(0.07), q = p.add(w); return pfbm(q.mul(3), 3, 6, 0.56).mul(1.0).add(grains(q, 17, 0.15).mul(smoothstep(-0.2, 0.35, pnoise(p.mul(9), float(9))))).add(grains(p, 43, 0.12)).add(grains(p, 109, 0.09)).add(pfbm(p.mul(60), 60, 2).mul(0.10)).sub(0.09).clamp(-1, 1); };
  const streak = p => pnoise(vec2(p.x.mul(24), p.y.mul(3)), vec2(24, 3)).mul(0.5).add(pnoise(vec2(p.x.mul(70), p.y.mul(6)), vec2(70, 6)).mul(0.35)).mul(0.6).add(0.5);
  return (cakeTex = bakeNormal(ctx.renderer, 1024, height, 0.045, streak, 'snowCake'));
}

/** snow parts of a machine get the soft wrapped diffuse of the terrain, everything else stays plain GGX */
class MachineLighting extends THREE.PhysicalLightingModel {
  constructor(k) { super(); this.k = k; }
  direct(input, builder) { super.direct(input, builder); const ndl = dot(normalView, input.lightDirection); const wrap = ndl.add(0.24).div(1.24).clamp(0, 1).sub(ndl.clamp(0, 1)); input.reflectedLight.directDiffuse.addAssign(input.lightColor.mul(wrap).mul(vec3(1, 0.86, 0.74)).mul(diffuseContribution).mul(this.k).mul(1 / Math.PI)); }
}
class MachineNodeMaterial extends THREE.MeshStandardNodeMaterial { constructor(k) { super(); this._k = k; } setupLightingModel() { return new MachineLighting(this._k); } }

/** perturb() of the kit plus relief that is only known as a screen derivative (textures laid along each board) */
const bend = Fn(([g, e]) => { const px = dFdx(positionView), py = dFdy(positionView), n = normalViewGeometry, r1 = cross(py, n), r2 = cross(n, px), det = dot(px, r1).mul(faceDirection); const hx = dot(g, dFdx(positionGeometry)).add(e.x), hy = dot(g, dFdy(positionGeometry)).add(e.y); return normalize(abs(det).mul(n).sub(sign(det).mul(hx.mul(r1).add(hy.mul(r2))))); });

/** Picture in the door mirrors: the lit run behind the machine, the dark treeline and the evening sky, spread by the convex glass (big one above, wide-angle one below) */
function mirrorView(ctx) {
  const p = positionGeometry, y = p.y.sub(2.34), big = step(-0.071, y), o = vec2(abs(p.x).sub(1.63).mul(sign(p.x)).div(0.10), y.sub(mix(float(-0.128), float(0.062), big)).div(mix(float(0.05), float(0.128), big))), k = mix(float(0.34), float(0.17), big);
  const n = normalize(normalWorldGeometry), N = normalize(n.add(normalize(vec3(n.z, 0, n.x.negate())).mul(o.x.mul(k))).add(vec3(0, o.y.mul(k), 0))), R = reflect(normalize(positionWorld.sub(cameraPosition)), N), az = atan(R.x, R.z);
  const lf = ctx.atmo.lfNode, snow = vec3(0.034, 0.148, 0.362).mul(lf.b).mul(0.85).add(mix(vec3(...COL.amber), vec3(...COL.neutral), lf.g).mul(lf.r).mul(0.36)), ridge = sin(az.mul(19).add(1)).mul(0.5).add(sin(az.mul(47)).mul(0.3)).add(sin(az.mul(113)).mul(0.2)).mul(0.035).add(0.15);
  return mix(mix(snow, vec3(0.004, 0.010, 0.022), smoothstep(0.02, 0.05, R.y)), ctx.atmo.skyColor(vec3(R.x, max(R.y, 0.02), R.z)), smoothstep(-0.02, 0.02, R.y.sub(ridge))).mul(vec3(0.60, 0.65, 0.65));
}

/** Lamp channels (k4.b): 1 cab interior (lights its own albedo), 2 head and work lamps, 3 beacons, 4 tail lamps, 5 rear work lamps, 6 screens, 7 side markers, 8 flood lamps of piste.js */
export const GAIN = { interior: 1, head: 2, beacon: 3, tail: 4, rear: 5, screen: 6, side: 7, flood: 8 };
/** One material for everything mechanical. Geometry attributes: c4 (sqrt colour, roughness) m4 (ao, snow, grime, wear) k4 (metal, glow, channel, decal).
 *  gains: uniformArray(16) of lamp radiances. beam: uniform vec2, direction of the spinning beacons. seed: node that shifts the wear per instance. occl: extra ambient occlusion node. belt: rubber belts carry grooves.
 *  gate: node 0..1 that dims the lamps of an instance. skin: s => ({ color(c), dh }) paints decals 5..7 (wood, straw, printed signs of piste.js) under the snow, dh = screen derivative of its relief in metres. melt: the foot of pushed-up snow takes the light of the ground it runs into, so no edge shows. dusting: strength of the thin white film between the snow patches */
export function machineMaterial(ctx, { gains, beam = null, seed = null, occl = null, sides = false, belt = false, gate = null, skin = null, melt = false, dusting = 1, name = 'machine' } = {}) {
  const c4 = attribute('c4', 'vec4'), m4 = attribute('m4', 'vec4'), k4 = attribute('k4', 'vec4'); const noise = ctx.detail.noise, clump = ctx.detail.snowClump, wear = wearMap(), cakeT = snowCake(ctx);
  const N = normalize(normalGeometry).toVar('mN'), A = abs(N).toVar('mA'), P0 = seed ? positionGeometry.add(vec3(seed.mul(3.7), seed.mul(1.9), seed.mul(5.3))) : positionGeometry; const P = P0.toVar('mP'), gx = dFdx(positionGeometry).toVar('mgx'), gy = dFdy(positionGeometry).toVar('mgy');
  const X = A.x.greaterThan(max(A.y, A.z)), Y = A.y.greaterThan(A.z); const pick = v => select(X, v.zy, select(Y, v.xz, v.xy)); const Q = pick(P).toVar('mQ'), Qx = pick(gx).toVar('mQx'), Qy = pick(gy).toVar('mQy'); // dominant-axis projection: one fetch per layer
  const tap = (t, s, o = 0) => texture(t, Q.div(s).add(o)).grad(Qx.div(s), Qy.div(s)); const lift = g => select(X, vec3(0, g.y, g.x), select(Y, vec3(g.x, 0, g.y), vec3(g.x, g.y, 0)));
  const n1 = tap(noise, 2.9).toVar('mn1'), n2 = tap(noise, 0.47, 0.31).toVar('mn2'), w1 = tap(wear, 1.35).toVar('mw1'); const sc = tap(clump, 0.55).toVar('msc'), ck = tap(cakeT, 0.83, 0.17).toVar('mck');
  const dist = length(positionView), near = smoothstep(14, 2.5, dist); const px = length(gx).add(length(gy)).toVar('mpx'); const curv = length(dFdx(normalGeometry)).add(length(dFdy(normalGeometry))).div(px.add(1e-5)); const edge = smoothstep(45, 120, curv).mul(smoothstep(0.03, 0.006, px)).toVar('medge');
  const up = normalWorldGeometry.y, ao0 = m4.x; const pure = smoothstep(0.93, 0.98, m4.y).toVar('mpure');
  // Lying and blown-on snow. Level: how much the place collects (bake), more where it faces up or is sheltered. The relief of the cake texture decides where it starts to stick,
  // so patches crumble at their edges; below the threshold a thin dusting remains in the pores.
  const level = m4.y.mul(1.18).add(max(up, 0).mul(0.42)).add(min(up, 0).mul(0.25)).add(ao0.oneMinus().mul(0.14)).add(n1.r.sub(0.5).mul(0.75)).sub(0.80), relief = ck.z.sub(0.5).mul(1.5).add(sc.z.sub(0.5).mul(0.12)); const dry = level.add(relief).toVar('mdry'), has = smoothstep(0.02, 0.1, m4.y);
  const thick = max(pure, smoothstep(0.0, 0.09, dry).mul(has)).toVar('mthick'), film = smoothstep(-0.62, 0.02, dry.add(ck.w.sub(0.5).mul(0.3))).pow(2).mul(m4.y.mul(1.1).min(0.75)).mul(has).mul(thick.oneMinus()).mul(dusting).toVar('mfilm'), lip = smoothstep(-0.10, -0.01, dry).mul(smoothstep(0.10, 0.02, dry)).mul(has).mul(pure.oneMinus()).toVar('mlip');
  const base = c4.rgb.mul(c4.rgb).toVar('mbase'); const rough = c4.a.toVar('mrough'), metal = k4.x.toVar('mmetal');
  const deco = k4.w.mul(8).add(0.5).floor().toVar('mdeco'); const is = i => step(abs(deco.sub(i)), 0.5);
  const sk = skin ? skin({ c4, m4, P, Q, Qx, Qy, N, A, X, Y, px, near, n1, n2, w1, rough, metal, is, thick, film }) : null;
  const col = Fn(() => {
    const c = base.toVar(); if (sk) sk.color(c);
    if (sides) { const z = positionGeometry.z, y = positionGeometry.y, uv = z => vec2(z.add(2.1).div(2.4), float(1).sub(float(2.95).sub(y).div(1.8))), read = mix(z, float(-0.15).sub(z), step(0, positionGeometry.x).mul(step(2, y))); // the fleet number is turned round on the right-hand side, so it can be read there too
      const L = texture(livery(), uv(read)).grad(dFdx(uv(z)), dFdy(uv(z))).rg.mul(is(1)).mul(smoothstep(0.55, 0.75, A.x)); c.assign(mix(c, vec3(0.62, 0.62, 0.60), L.r)); c.assign(mix(c, vec3(0.72, 0.46, 0.02), L.g)); }
    const hz = step(0.5, fract(positionGeometry.x.add(positionGeometry.y).div(0.142))); c.assign(mix(c, mix(vec3(0.66, 0.66, 0.64), vec3(0.50, 0.012, 0.008), hz), is(2)));
    const cq = Q.div(0.034), cc = fract(cq).sub(0.5), odd = step(0.5, fract(floor(cq.x).add(floor(cq.y)).mul(0.5))); const bar = smoothstep(0.13, 0.07, abs(mix(cc.x, cc.y, odd))).mul(smoothstep(0.44, 0.34, abs(mix(cc.y, cc.x, odd)))); c.mulAssign(mix(float(1), bar.mul(0.34).add(0.80), is(3).mul(near)));
    const hq = fract(Q.div(0.022)).sub(0.5); c.mulAssign(mix(float(1), smoothstep(0.30, 0.40, length(hq)).mul(0.85).add(0.15), is(4).mul(smoothstep(0.016, 0.005, px))));
    if (belt) { const f = abs(fract(positionGeometry.x.div(0.040)).sub(0.5)); c.mulAssign(mix(float(1), smoothstep(0.06, 0.14, f).mul(0.65).add(0.35), is(8).mul(near))); }
    c.mulAssign(n1.r.sub(0.5).mul(0.22).add(1)); // sun-bleached and rubbed patches
    const w = m4.w.mul(2).min(1), ground = m4.w.sub(0.5).mul(2).max(0); // see the paint shop in the bake
    c.assign(mix(c, c.mul(0.72).add(vec3(0.050)), w1.r.mul(w).mul(0.7))); // clear-coat scratches
    const bare = mix(vec3(0.055, 0.032, 0.022), vec3(0.30, 0.29, 0.275), smoothstep(0.55, 0.8, edge.mul(n2.b.add(0.4)))); const chip = smoothstep(0.52, 0.66, edge.mul(0.62).add(n2.r.mul(0.55)).add(w1.g.mul(0.35)).sub(0.12)).mul(w); c.assign(mix(c, bare, chip)); rough.assign(mix(rough, float(0.5), chip)); metal.assign(mix(metal, float(0.75), chip.mul(edge)));
    const rub = smoothstep(0.44, 0.66, ground.mul(0.74).add(n2.r.mul(0.34)).add(w1.r.mul(0.22)).add(n1.a.mul(0.12)).sub(0.10)).mul(step(0.01, ground)); c.assign(mix(c, vec3(0.20, 0.185, 0.17).mul(w1.r.mul(0.7).add(0.72)), rub)); rough.assign(mix(rough, float(0.42), rub)); metal.assign(mix(metal, float(0.85), rub));
    const g = m4.z.mul(n1.g.mul(0.8).add(n2.r.mul(0.35)).add(w1.b.mul(0.8)).add(ao0.oneMinus().mul(0.6)).sub(0.12)).clamp(0, 1).toVar(); c.assign(mix(c, c.mul(0.34).add(vec3(0.0125, 0.0125, 0.0130)), g.mul(0.8))); rough.assign(mix(rough, float(0.68), g.mul(0.7))); metal.mulAssign(g.mul(0.5).oneMinus()); rough.addAssign(n1.a.sub(0.5).mul(0.14).add(w1.r.mul(0.12)));
    c.mulAssign(mix(vec3(1.04, 0.92, 1.28), vec3(1), smoothstep(0.03, 0.12, max(c.r, max(c.g, c.b))).mul(metal.oneMinus()))); // black rubber and steel turn olive between the amber flood light and the blue sky: pull them back to neutral
    const white = vec3(...SNOW_ALBEDO).mul(sc.z.sub(0.5).mul(0.12).add(1)); c.mulAssign(lip.mul(0.35).oneMinus()); c.assign(mix(c, white.mul(0.80), film)); rough.assign(mix(rough, float(0.8), max(film, thick))); c.assign(mix(c, white, thick)); metal.mulAssign(max(film, thick).oneMinus()); return c;
  })().toVar('mcol');
  const m = new MachineNodeMaterial(thick); m.name = name; m.colorNode = col; m.roughnessNode = rough.clamp(0.06, 1); m.metalnessNode = metal;
  // relief: clumps on real snow, crumbs where it only sticks, orange peel and slightly oil-canned sheets on paint
  const g1 = sc.xy.mul(2).sub(1), g2 = tap(clump, 0.17, 0.4).xy.mul(2).sub(1), gc = ck.xy.mul(2).sub(1), oil = tap(ctx.detail.snowSmooth, 1.9).xy.mul(2).sub(1); const grad = g1.mul(-0.42).add(g2.mul(near.mul(-0.26))).mul(pure).add(gc.mul(-0.40).mul(max(thick.mul(pure.oneMinus()).mul(0.75), lip))).add(gc.mul(-0.10).mul(film)).add(n2.xy.sub(0.5).mul(0.03).sub(oil.mul(0.030)).mul(thick.oneMinus())); m.normalNode = sk?.dh ? bend(lift(grad), sk.dh.mul(thick.oneMinus())) : perturb(lift(grad));
  let ao = ao0.mul(mix(float(1), sc.z.mul(0.7).add(0.65).min(1), pure)); if (occl) ao = ao.mul(occl); if (melt) { const foot = smoothstep(0.13, 0.0, positionGeometry.y).mul(pure).toVar('mfoot'); ao = mix(ao, float(1), foot); m.normalNode = normalize(mix(m.normalNode, cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz, foot.mul(0.92))); } m.aoNode = ao;
  const ch = int(k4.z.mul(16).add(0.5)), glow = k4.y; const face = dot(normalViewGeometry, positionViewDirection).clamp(0, 1).toVar('mface'), facing = smoothstep(0.05, 0.75, face).mul(0.85).add(0.15), on = i => step(abs(k4.z.mul(16).sub(i)), 0.5);
  let lampE = base.mul(glow.mul(glow)).mul(gains.element(ch)).mul(mix(vec3(1), vec3(1, 0.66, 0.33), on(1))).mul(mix(float(1), facing, on(2).add(on(8)))).mul(mix(float(1), pow(sin(Q.x.mul(285)).mul(sin(Q.y.mul(285))).mul(0.5).add(0.5), 3).mul(2.6).add(0.35), on(4).mul(smoothstep(0.011, 0.003, px)))); // tail lamps have prismatic lenses
  if (beam) { const a = dot(normalize(N.xz.add(1e-4)), beam.mul(sign(positionGeometry.x))).mul(0.5).add(0.5), hot = pow(face, 6).mul(gains.element(int(9)).mul(step(positionGeometry.x, 0)).add(gains.element(int(10)).mul(step(0, positionGeometry.x)))); lampE = mix(lampE, base.mul(pow(a, 5).mul(1.3).add(0.30)).mul(gains.element(int(3))).add(vec3(1, 0.62, 0.17).mul(hot)), on(3)); } // amber dome with the white-hot reflector inside
  if (gate) lampE = lampE.mul(gate);
  m.emissiveNode = select(k4.z.lessThan(0.03), vec3(0), lampE.mul(thick.mul(pure.oneMinus()).oneMinus())); /* snow on a lamp hides it, lumps of snow in lamp light carry a glow of their own */ if (sides) m.emissiveNode = m.emissiveNode.add(mirrorView(ctx).mul(is(5)).mul(max(thick, film).oneMinus()));
  return m;
}
export const makeGains = () => { const g = uniformArray(new Array(16).fill(0), 'float'); return g; };

// ---- running tracks: every vertex of a link is placed on the loop in the vertex shader, belts bend, bars stay rigid -----------------------
function trackNodes(meta, phase, prev) {
  const n = meta.path.length, lut = uniformArray([...meta.path, meta.path[0]].map(q => new THREE.Vector4(...q)), 'vec4'), L = meta.length, links = meta.links; const at = Fn(([s]) => { const q = fract(s.div(L)).mul(n), i = int(floor(q)), f = fract(q); const v = mix(lut.element(i), lut.element(i.add(1)), f); return vec4(v.xy, normalize(v.zw)); });
  const id = float(instanceIndex), side = select(id.lessThan(links), float(-1), float(1)), k = id.mod(links); const rnd = varying(hash(id.add(3.1)), 'tRnd'); const flex = step(0.9, attribute('k4', 'vec4').w), snow = step(abs(attribute('k4', 'vec4').w.sub(0.5)), 0.1);
  const put = ph => { const g = positionGeometry; const wob = hash(id.mul(1.7).add(9)); const s = k.div(links).mul(L).add(select(side.lessThan(0), ph.x, ph.y)); const c = at(s.add(g.z.mul(flex))); const full = smoothstep(0.62, 0.9, hash(id.mul(7.3).add(floor(g.x.mul(5))))); /* snow is left in every third pocket only, the others fold away: a black belt with light bars */ const y = g.y.mul(mix(float(1), full.mul(1.35), snow)), z = g.z.mul(flex.oneMinus()).mul(mix(float(1), full, snow)); const nz = c.w, ny = c.z.negate(); const sag = sin(s.mul(9)).mul(0.004).mul(wob); return { p: vec3(side.mul(meta.tx).sub(g.x), c.y.add(ny.mul(y)).add(c.w.mul(z)).add(sag), c.x.add(nz.mul(y)).add(c.z.mul(z))), c, ny, nz }; };
  const position = Fn((_, builder) => // (link space -> loop is a mirror, so x is mirrored too and faces keep looking outwards)
    { const a = put(phase); if (builder.needsPreviousData()) positionPrevious.assign(put(prev).p); const g = normalGeometry; normalLocal.assign(vec3(g.x.negate(), a.ny.mul(g.y).add(a.c.w.mul(g.z)), a.nz.mul(g.y).add(a.c.z.mul(g.z)))); return a.p; })();
  // the guards cover the inner half of the loop: the outer half and both ends are open to the sky
  const q = positionLocal, out = abs(q.x).sub(meta.tx).div(meta.tw), end = max(q.z.negate().sub(2.1), q.z.sub(2.05)); const occl = clamp(smoothstep(-0.55, 0.30, out).mul(0.80).add(0.12).add(smoothstep(0, 0.5, end).mul(0.55)), 0, 1).mul(smoothstep(-0.05, 0.4, q.y).mul(0.35).add(0.65));
  return { position, rnd, occl };
}

/** Window panes live in the soft layer: sky, treeline and flood light mirrored with a proper Fresnel falloff, plus what the weather leaves on the glass:
 *  a dusting outside the two wiper fans, a small ridge where the blades turn, snow in the lower rubber. c4 = distance to the frame / 0.25, pane / 8, place along the pane, height */
function glassMaterial(ctx, frost) {
  const N = normalize(normalWorldGeometry), V = normalize(positionWorld.sub(cameraPosition)), R = reflect(V, N), c4 = attribute('c4', 'vec4'), rim = c4.x, id = c4.y.mul(8), front = step(id, 0.5), rear = step(2.5, id), side = front.add(rear).oneMinus(), q = vec2(c4.z.sub(0.5).mul(4).add(side.mul(2.2)), c4.w.mul(1.6).add(1.4)).toVar('gq');
  const F = float(0.05).add(float(0.95).mul(pow(float(1).sub(abs(dot(N, V))), 5))); const lf = ctx.atmo.lfNode, L = uniform(ctx.atmo._dir), key = mix(vec3(...COL.amber), vec3(...COL.neutral), lf.g).mul(lf.r);
  const n = texture(ctx.detail.noise, q.div(1.7)), ck = texture(snowCake(ctx), q.div(0.71)); const tree = smoothstep(0.03, 0.12, R.y.add(texture(ctx.detail.noise, vec2(R.x.div(abs(R.z).add(0.3)).mul(0.6), 0.37)).r.mul(0.26)).sub(0.30));
  const env = mix(mix(vec3(0.10, 0.17, 0.31), vec3(0.003, 0.008, 0.018), smoothstep(-0.24, -0.02, R.y)), ctx.atmo.skyColor(vec3(R.x, max(R.y, 0.02), R.z)), tree).add(key.mul(pow(max(dot(R, L), 0), 700).mul(90).add(pow(max(dot(R, L), 0), 24).mul(0.35))));
  const fan = x => { const d = q.sub(vec2(x, 1.44)), r = length(d), a = atan(d.x.mul(Math.sign(x)), d.y); const inA = smoothstep(-1.30, -1.26, a).mul(smoothstep(0.50, 0.46, a)), k = smoothstep(1.075, 1.055, r).mul(smoothstep(0.17, 0.20, r)).mul(inA); const turn = smoothstep(0.045, 0.0, abs(r.sub(1.085))).mul(inA).add(smoothstep(0.05, 0.0, abs(a.sub(0.50))).mul(smoothstep(1.1, 1.05, r)).mul(smoothstep(0.2, 0.5, r))); return { k, turn, arcs: k.mul(smoothstep(0.55, 0.80, texture(ctx.detail.noise, vec2(r.mul(1.3), a.mul(0.05))).a)) }; }; const f1 = fan(0.62), f2 = fan(-0.62), wiped = max(f1.k, f2.k);
  const grit = ck.z.sub(0.5).mul(1.1).add(n.r.sub(0.5).mul(0.9)); const low = smoothstep(0.30, 0.0, q.y.sub(mix(float(1.47), float(2.03), rear)).add(ck.z.sub(0.5).mul(0.10)).add(smoothstep(1.7, 2.6, abs(q.x)).mul(side).mul(-0.45)));
  const dust = front.mul(smoothstep(-0.30, 0.42, grit.add(rim.oneMinus().mul(0.22))).mul(0.44).add(max(f1.turn, f2.turn).mul(smoothstep(-0.25, 0.15, grit)).mul(0.5)).mul(wiped.oneMinus()).add(max(f1.arcs, f2.arcs).mul(0.055)))
    .add(side.mul(smoothstep(-0.05, 0.5, grit.add(rim.oneMinus().mul(0.35))).mul(0.15).add(0.012))).add(rear.mul(smoothstep(-0.35, 0.45, grit.add(rim.oneMinus().mul(0.2))).mul(0.14).add(0.012)));
  const ledge = smoothstep(0.62, 0.95, low.add(grit.mul(0.35))).mul(smoothstep(0.9, 0.2, rim)); const fr = max(dust, ledge.mul(0.92)).mul(frost).clamp(0, 0.95).toVar('gfr');
  const tint = front.mul(0.17).add(side.mul(0.78)).add(rear.mul(0.88)), a = tint.add(F.mul(0.6)).clamp(0, 0.94), light = vec3(0.034, 0.148, 0.362).mul(lf.b).mul(0.85).add(key.mul(1.55).mul(dot(N, L).add(0.12).div(1.12).max(0))).add(ctx.atmo.lamps.node().mul(0.8)); // what falls on the dusting
  const alpha = float(1).sub(a.oneMinus().mul(fr.oneMinus())).toVar('ga'); const m = fxMaterial(ctx, { color: env.mul(F.mul(1.9).add(0.006)).mul(fr.oneMinus()).add(light.mul(0.85).mul(fr)).div(alpha.max(0.02)), alpha, soft: 0.02, nearFade: 0.2, name: 'groomerGlass' }); m.side = THREE.FrontSide; return m;
}

const SHADOW_LAYER = 11; // seen by the lamp only, see actors/bear.js
const SLIM = 0.91, PARK = -4000; // hidden machines wait far below the mountain until their pipelines exist
export async function createGroomer(ctx, { file = 'groomer', shadow = true } = {}) {
  const g = await ctx.loadMeshes(file), meta = g.meta; const gains = makeGains(), beam = uniform(new THREE.Vector2(1, 0)), phase = uniform(new THREE.Vector2()), prev = uniform(new THREE.Vector2()), frost = uniform(1);
  const group = new THREE.Group(); group.name = 'groomer'; group.rotation.order = 'YXZ'; const near = new THREE.Group(); group.add(near); const sphere = new THREE.Sphere(new THREE.Vector3(0, 1.4, 0), 6.2);
  const mat = machineMaterial(ctx, { gains, beam, sides: true, dusting: 0.55, name: 'groomer' }), T = trackNodes(meta, phase, prev), trackMat = machineMaterial(ctx, { gains, seed: T.rnd, occl: T.occl, belt: true, name: 'groomerTrack' }); trackMat.positionNode = T.position; const wheelMat = machineMaterial(ctx, { gains, occl: float(0.45), name: 'groomerWheel' }), bladeMat = machineMaterial(ctx, { gains, melt: true, name: 'groomerBlade' });
  const add = (geo, m, parent = near) => { const o = new THREE.Mesh(geo, m); o.castShadow = false; o.receiveShadow = true; parent.add(o); return o; };
  const body = add(g.body, mat), cabin = add(g.cabin, mat), head = add(g.head, mat), blade = add(g.blade, bladeMat), tiller = add(g.tiller, mat); body.name = 'groomerBody';
  let caster; { // the lamp sees plain boxes in place of the machine: no light falls through between belts and wheels, and it is far cheaper than two hundred belt links. [centre, half size]
    const P = [], N = [], I = []; for (const [c, h] of [[[2.3, 3.6, 6.3], [2.5, 0.05, 1.1]], [[0, 0.66, -0.02], [2.2, 0.62, 2.8]], [[0, 0.74, -3.85], [2.15, 0.66, 0.3]], [[0, 0.52, 3.5], [2, 0.48, 0.62]], [[0, 2.05, -0.92], [1.12, 0.98, 1.14]]]) { const b = new THREE.BoxGeometry(h[0] * 2, h[1] * 2, h[2] * 2).translate(...c), n = P.length / 3; P.push(...b.attributes.position.array); N.push(...b.attributes.normal.array); for (const i of b.index.array) I.push(n + i); } // a flap above the snow behind the machine comes first, the cab last, see squat()
    const q = new THREE.BufferGeometry(), n = P.length / 3; for (const [k, a] of Object.entries(g.body.attributes)) q.setAttribute(k, new THREE.BufferAttribute(k === 'position' ? new Float32Array(P) : k === 'normal' && a.array instanceof Float32Array ? new Float32Array(N) : new a.array.constructor(n * a.itemSize), a.itemSize, a.normalized)); q.setIndex(new THREE.BufferAttribute(new Uint32Array(I), 1)); // same attributes as the body, so it shares its pipeline
    const s = caster = add(q, mat); s.castShadow = shadow; s.receiveShadow = false; s.name = 'groomerShadow'; s.layers.set(SHADOW_LAYER); ctx.atmo.key.shadow.camera.layers.enable(SHADOW_LAYER);
  }
  const track = add(g.link, trackMat); track.count = meta.links * 2; g.link.boundingSphere = sphere; track.name = 'groomerTrack';
  const nW = (meta.wheels.length + 1) * 2, wheels = new THREE.InstancedMesh(g.wheel, wheelMat, nW), sprockets = new THREE.InstancedMesh(g.sprocket, wheelMat, 2); for (const o of [wheels, sprockets]) { o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.receiveShadow = true; o.castShadow = false; o.boundingSphere = sphere; near.add(o); }
  const far = add(g.far, mat, group); far.visible = false; const glass = new THREE.Mesh(g.glass, glassMaterial(ctx, frost)); glass.matrixAutoUpdate = false; glass.renderOrder = 5; ctx.fxScene.add(glass); glass.name = 'groomerGlass'; ctx.scene.add(group);

  // --- lights ---------------------------------------------------------------------------------------------------------------------
  const V = (...a) => new THREE.Vector3(...a); const fwd = V(), tmp = V(), eye = V(); const anchors = { head: V(0, 4.4, -1.1), beacon: V(0, 5.40, 0.20), blade: V(-0.9, 1.7, -2.7), over: V(-3, 4.6, 2.5) }, LOW = V(-0.16, -0.56, -0.81), WIDE = V(0.05, -0.5, -0.86); // one lamp stands for both beacons and one for all head lights: higher than the real ones, or the snow close to them would burn out. The head light sits over the cab: whatever rolls past the blade is caught by it from behind, all at once
  const lampDefs = { head: { pos: V(), color: [1, 0.95, 0.80], power: 22, range: 26, dir: V(0, 0, -1), cone: 0.54 }, beacon: { pos: V(), color: [1, 0.43, 0.06], power: 3, range: 13, dir: V(0, 0, -1) } }; let lampsOn = null;
  const glowDefs = [ // local position, colour, size, power, facing: 1 front, -1 rear, 0 all round
    [-0.65, 1.30, -2.19, [1, 0.90, 0.68], 1.15, 1.15, 1], [0.65, 1.30, -2.19, [1, 0.90, 0.68], 1.15, 1.15, 1], [-0.56, 3.055, -1.80, [1, 0.92, 0.72], 1.35, 1.35, 1], [0.56, 3.055, -1.80, [1, 0.92, 0.72], 1.35, 1.35, 1],
    [meta.beacons[0][0], 3.09, meta.beacons[0][2], [1, 0.37, 0.05], 1.25, 1.45, 0], [meta.beacons[1][0], 3.09, meta.beacons[1][2], [1, 0.37, 0.05], 1.25, 1.45, 0], [-0.66, 1.81, 0.33, [1, 0.03, 0.02], 0.55, 0.42, -1], [0.66, 1.81, 0.33, [1, 0.03, 0.02], 0.55, 0.42, -1],
    [-0.62, 2.97, 0.16, [1, 0.92, 0.72], 1.35, 1.35, -1, 1], [0.62, 2.97, 0.16, [1, 0.92, 0.72], 1.35, 1.35, -1, 1] ].map(d => ({ p: V(d[0], d[1], d[2]), c: d[3], s: d[4], w: d[5], f: d[6], away: d[7], h: null })); const wp = [0, 0, 0];
  const register = on => { if (on && !lampsOn) { lampsOn = Object.values(lampDefs).map(d => ctx.lamps.add(d)); for (const q of glowDefs) q.h = ctx.glows.add([0, -1e4, 0], q.c, q.s, 0); } else if (!on && lampsOn) { lampsOn.forEach(l => ctx.lamps.remove(l)); lampsOn = null; for (const q of glowDefs) { q.h?.remove(); q.h = null; } } };
  let lightsOn = 1, light = 1, t = 0, angle = 0, travelL = 0, travelR = 0, shown = true, frame0 = ctx.gfx?.frame ?? 0, warm = true, idle = 0; const M4 = new THREE.Matrix4(), QX = new THREE.Quaternion(), XA = V(1, 0, 0), YP = new THREE.Quaternion(0, 1, 0, 0), ONE = V(1, 1, 1), pv = V(), pivotB = V(0, 0.58, -2.2), pivotT = V(0, 0.64, 2.5), pivotH = V(0, 2.28, -0.50);
  const swing = (o, piv, rx, rz, dy) => { o.rotation.set(rx, 0, rz); o.position.copy(piv).applyEuler(o.rotation).multiplyScalar(-1).add(piv); o.position.y += dy; };
  const syncLights = () => {
    fwd.set(0, 0, -1).applyQuaternion(group.quaternion); const L = lampDefs; const hi = api.high; L.head.pos.lerpVectors(anchors.head, anchors.over, hi).applyMatrix4(group.matrixWorld); L.head.dir.lerpVectors(LOW, WIDE, hi).normalize().applyQuaternion(group.quaternion); L.beacon.pos.lerpVectors(anchors.beacon, anchors.blade, api.glow).applyMatrix4(group.matrixWorld);
    const flash = i => { const a = Math.cos(angle + (i ? Math.PI * 0.62 : 0)); return 0.42 + 1.05 * Math.pow(Math.max(0, a * 0.5 + 0.5), 7); }; const f0 = flash(0), f1 = flash(1); if (lampsOn) { const a = lampsOn[0]; a.power = (22 + 12 * hi) * light * api.beam; a.cone = 0.54 - 0.4 * hi; a.range = 26 + 8 * hi; a.color[2] = 0.8 - 0.36 * hi; const b = lampsOn[1], w = api.glow; b.power = lerpN((0.3 + 1.1 * (f0 + f1) * 0.5), 4.6, w) * light; b.range = lerpN(13, 4.4, w); b.cone = lerpN(-1.3, 0.3, w); b.dir.set(0.12, -0.12, -0.98).applyQuaternion(group.quaternion); b.color[1] = lerpN(0.43, 0.84, w); b.color[2] = lerpN(0.06, 0.58, w); /* a glimmer: more of it turns the blue shade beside the machine lilac */ } eye.copy(ctx.camera.position); const eyeD = eye.distanceTo(group.position);
    glowDefs.forEach((q, i) => { tmp.copy(q.p).applyMatrix4(group.matrixWorld); wp[0] = tmp.x; wp[1] = tmp.y; wp[2] = tmp.z; let w = q.w * light; if (q.f) { tmp.sub(eye).normalize(); w *= smooth(0.02, 0.5, -tmp.dot(fwd) * q.f); if (q.away) w *= smooth(26, 62, eyeD); /* work lamps over the rear window: a warm spark far down the hill, close by they would only dazzle */ } else w *= i & 1 ? f1 : f0; q.h?.set(wp, w); });
    const G = gains.array; G[1] = 1.0 * light; G[2] = 11 * light; G[3] = 2.2 * light; G[9] = 6 * f0 * f0 * light; G[10] = 6 * f1 * f1 * light; G[4] = 6 * light; G[5] = 6 * light; G[6] = 0.9 * light; G[7] = 1.4 * light;
  };
  blade.scale.x = SLIM; tiller.scale.x = 0.975; // hardly wider than the belts: the ball passes close by
  const wheelsUpdate = () => { let i = 0; for (const [s, tr] of [[-1, travelL], [1, travelR]]) { for (const [z, y] of [...meta.wheels, meta.idler]) { QX.setFromAxisAngle(XA, -tr / meta.wr + z * 2.1); if (s < 0) QX.multiply(YP); wheels.setMatrixAt(i++, M4.compose(pv.set(s * meta.tx, y, z), QX, ONE)); } QX.setFromAxisAngle(XA, -tr / (meta.wr + 0.03)); if (s < 0) QX.multiply(YP); sprockets.setMatrixAt(s < 0 ? 0 : 1, M4.compose(pv.set(s * meta.tx, meta.sprocket[1], meta.sprocket[0]), QX, ONE)); } wheels.instanceMatrix.needsUpdate = sprockets.instanceMatrix.needsUpdate = true; };
  // powder thrown up by the blade ends and the tiller. The emitters are plain objects the fx module keeps by key
  const jets = [[-2.18, 0.25, -3.75, -0.55, 0.45, -0.7, 0.8], [2.18, 0.25, -3.75, 0.55, 0.45, -0.7, 0.8], [-1.5, 0.30, 4.3, 0, 0.35, 1, 0.8], [1.5, 0.30, 4.3, 0, 0.35, 1, 0.8]].map((j, i) => ({ key: 'groomer' + i, l: V(j[0], j[1], j[2]), d: V(j[3], j[4], j[5]).normalize(), o: { pos: [0, 0, 0], dir: [0, 1, 0], speed: 1.2, size: 0.36 * j[6], rate: 3.2 * j[6] } })); let dusty = false;
  const dust = (on, k) => { if (!ctx.fx?.plume) return; if (on) for (const j of jets) { tmp.copy(j.l).applyMatrix4(group.matrixWorld).toArray(j.o.pos); fwd.copy(j.d).applyQuaternion(group.quaternion).toArray(j.o.dir); j.o.speed = 0.8 + 1.2 * k; ctx.fx.plume(j.key, j.o); } else if (dusty) for (const j of jets) ctx.fx.plume(j.key, null); dusty = on; };
  const api = {
    group, size: { w: 5.1, l: 9.3, h: 3.25 }, visible: true, /** share of the head light that reaches the snow */ beam: 1, /** 0..1: all lamps of the cab together from high up, an even light on everything beside and in front of the blade (for a camera that passes close by) */ high: 0, /** 0..1: the lamp of the beacons works as head light on the back of the blade, which then glows (film) */ glow: 0,
    /** plain boxes in local space (yaw follows the machine) */
    colliders: [
      { type: 'box', c: [0, 0.72, -3.85], h: [2.2, 0.70, 0.42], tag: 'vehicle' }, { type: 'box', c: [-1.44, 0.60, -0.02], h: [0.76, 0.60, 2.80], tag: 'vehicle' }, { type: 'box', c: [1.44, 0.60, -0.02], h: [0.76, 0.60, 2.80], tag: 'vehicle' },
      { type: 'box', c: [0, 0.80, 0], h: [0.70, 0.45, 2.55], tag: 'vehicle' }, { type: 'box', c: [0, 2.05, -0.92], h: [1.18, 0.95, 1.18], tag: 'vehicle' }, { type: 'box', c: [0, 1.45, 1.45], h: [1.03, 0.35, 1.15], tag: 'vehicle' }, { type: 'box', c: [0, 0.52, 3.55], h: [2.2, 0.52, 0.62], tag: 'vehicle' } ],
    /** ground point under the centre. yaw 0 = front towards -Z, PI = driving up towards the camera */
    place(x, y, z, yaw = 0, pitch = 0, roll = 0) { group.position.set(x, y, z); group.rotation.set(pitch, yaw, roll); group.updateMatrixWorld(true); glass.matrix.copy(group.matrixWorld); glass.matrixWorldNeedsUpdate = true; },
    show(b) { shown = api.visible = b; if (b) { group.visible = true; warm = false; register(true); } else { register(false); dust(false, 0); if (!warm) group.visible = false; glass.visible = false; } },
    setLights(on) { lightsOn = on ? 1 : 0; },
    /** the shadow of the machine without the cab and only k times as high: at full size it would swallow a ball that rolls right beside it. Instead the snow right behind the machine lies in the shade (film) */
    squat(k) { caster.geometry.setDrawRange(k < 1 ? 0 : 36, k < 1 ? 144 : Infinity); caster.scale.y = k; tiller.scale.y = k < 1 ? 0.62 : 1; blade.scale.y = k < 1 ? 1.15 : 1; },
    /** speed in m/s along its own forward axis, turn = difference between the tracks in m/s */
    update(dt, { speed = 0, turn = 0 } = {}) {
      if (!shown) { if (warm && (ctx.gfx?.frame ?? 0) - frame0 > 3) { warm = false; group.visible = false; } return; }
      t += dt; light = damp(light, lightsOn, 9, dt); angle += dt * 7.4; beam.value.set(Math.cos(angle), Math.sin(angle)); prev.value.copy(phase.value); const L = meta.length; travelL += (speed - turn) * dt; travelR += (speed + turn) * dt; phase.value.set(travelL, travelR); if (Math.abs(travelL) > 5e3) { travelL %= L; travelR %= L; prev.value.set(travelL - (speed - turn) * dt, travelR - (speed + turn) * dt); phase.value.set(travelL, travelR); }
      const e = Math.min(1, Math.abs(speed) / 5); idle = damp(idle, e, 3, dt); const shake = 0.0016 * Math.sin(t * 71) * (0.5 + idle); body.position.y = cabin.position.y = shake + 0.006 * idle * noise2(t * 3.1, 2); cabin.rotation.x = body.rotation.x = 0.0025 * idle * noise2(t * 2.3, 8);
      swing(blade, pivotB, 0.010 * noise2(t * 0.55, 1.5) + 0.006 * Math.sin(t * 0.9), 0.006 * noise2(t * 0.4, 7), 0.004 * noise2(t * 2.7, 4) * idle); swing(tiller, pivotT, 0.006 * noise2(t * 0.8, 11), 0.005 * noise2(t * 0.5, 13), 0.003 * noise2(t * 3.3, 5) * idle);
      const look = 0.30 * noise2(t * 0.35, 21) + 0.1 * noise2(t * 1.1, 3); head.rotation.set(0.05 * noise2(t * 1.7, 9) + 0.03 * idle * Math.sin(t * 5.3), look, 0.04 * noise2(t * 0.9, 17)); head.position.copy(pivotH).applyEuler(head.rotation).multiplyScalar(-1).add(pivotH); head.position.y += 0.006 * idle * noise2(t * 4.1, 6) + shake;
      const d = ctx.camera.position.distanceTo(group.position), isFar = d > 62; near.visible = !isFar; far.visible = isFar; glass.visible = !isFar; group.updateMatrixWorld(); glass.matrix.copy(group.matrixWorld); glass.matrixWorldNeedsUpdate = true; if (!isFar) wheelsUpdate(); if (!lampsOn) register(true); syncLights();
      dust(!isFar && idle > 0.15, idle);
    },
    dispose() { shown = api.visible = false; register(false); dust(false, 0); ctx.scene.remove(group); ctx.fxScene.remove(glass); }
  };
  wheelsUpdate(); api.place(0, PARK, 0); near.visible = far.visible = true; group.traverse(o => { if (o.isMesh) o.frustumCulled = false; }); register(false); syncLights();
  const cull = () => group.traverse(o => { if (o.isMesh) o.frustumCulled = true; }); const place0 = api.place; api.place = (...a) => { if (warm) { warm = false; } cull(); api.place = place0; place0(...a); }; shown = api.visible = false; warm = true; return api;
}
