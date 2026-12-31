// Forest materials and light. Vertex attributes say what a surface is (snow, needles, wood), so whole trees are one draw.
// All levels of detail share one light model: near boughs use it per pixel with the real shadow map, everything from ~45 m on per vertex.
import * as THREE from 'three/webgpu';
import { Fn, attribute, texture, uniform, varying, varyingProperty, vec2, vec3, vec4, float, mix, smoothstep, clamp, dot, normalize, length, abs, max, min, pow, fract, floor, log2, exp2, sin, cos, step, fwidth, context, screenCoordinate, select, If, Loop, int, diffuseColor, normalView, normalWorld, normalLocal, normalViewGeometry, normalWorldGeometry, positionWorld, positionView, positionViewDirection, positionGeometry, cameraViewMatrix, cameraPosition, frontFacing, normalMap, cameraWorldMatrix, velocity, overrideNodes, positionLocal } from 'three/tsl';
import { COL } from '../../env/atmosphere.js'; import { softShadow, shadowTexels, litTexel } from '../../env/softshadow.js'; import { photo } from '../../core/meshio.js'; import { worldVelocity, rigidVelocity } from '../../core/view.js'; import { REACH } from './mesh.js';

const aN = attribute('nrm', 'vec4'), aD = attribute('dat', 'vec4'), aU = attribute('uvw', 'vec2'), surf = () => varying(vec4(aD.y, aD.z, aN.w, aU.x)); // tone, v, matter, metres along the bough
export const NEEDLE_COL = [0.013, 0.036, 0.062], WOOD_COL = [0.066, 0.054, 0.046], SNOW_COL = [0.895, 0.905, 0.915];
/** the evening air between the trees: a trace of blue that lies over everything dark */
export const AIR = [0.0003, 0.0023, 0.0068];

/** sky light reaching a surface: needles stand in each other's shade, snow lies on top of them */
export const skyAO = (ao, snow) => mix(ao.mul(0.38).add(0.10), mix(ao, float(1), 0.26), snow); // even the depth of a crown is dark blue, never black. Snow inside the crown lies in the dark, too
const h11 = x => fract(sin(x.mul(91.3458)).mul(47453.5453));

/** The scene's ambient cube map is smooth enough to be a parabola in the normal's height plus a slope towards the afterglow: fitted once, cheap everywhere */
function fitSky() {
  const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mx = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t), gl = Math.hypot(0.35, 1), G = [-0.35 / gl, 0, -1 / gl];
  const L = d => { if (d[1] < 0) return COL.ground.map(v => v * (1 - 0.28 * ss(0, 0.8, -d[1]))); const e = d[1]; let c = mx(COL.horizon, COL.low, ss(0, 0.13, e)); c = mx(c, COL.upper, ss(0.10, 0.42, e)); c = mx(c, COL.zenith, ss(0.36, 0.95, e)); const h = Math.hypot(d[0], d[2]) || 1, g = Math.max(0, (d[0] * G[0] + d[2] * G[2]) / h) ** 3; return c.map(v => v * (g * 0.30 * ss(0.7, 0, e) + 0.92)); };
  const fib = n => Array.from({ length: n }, (_, i) => { const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996; return [Math.cos(a) * r, y, Math.sin(a) * r]; }); const W = fib(700), rad = W.map(L), N = fib(60); const A = Array.from({ length: 4 }, () => [0, 0, 0, 0]), R = Array.from({ length: 4 }, () => [0, 0, 0]);
  for (const n of N) { const E = [0, 0, 0]; let w = 0; W.forEach((d, i) => { const c = n[0] * d[0] + n[1] * d[1] + n[2] * d[2]; if (c > 0) { w += c; for (let j = 0; j < 3; j++) E[j] += rad[i][j] * c; } }); const b = [1, n[1], n[1] * n[1], n[0] * G[0] + n[2] * G[2]]; for (let i = 0; i < 4; i++) { for (let j = 0; j < 4; j++) A[i][j] += b[i] * b[j]; for (let j = 0; j < 3; j++) R[i][j] += b[i] * E[j] / w; } }
  for (let i = 0; i < 4; i++) { const p = A[i][i]; for (let j = 0; j < 4; j++) A[i][j] /= p; for (let j = 0; j < 3; j++) R[i][j] /= p; for (let k = 0; k < 4; k++) if (k !== i) { const f = A[k][i]; for (let j = 0; j < 4; j++) A[k][j] -= f * A[i][j]; for (let j = 0; j < 3; j++) R[k][j] -= f * R[i][j]; } }
  return { k: R, G };
}

/** light functions; every `l` is a texel of the light plan (flood / 2, tint, sky, warm) */
export function makeLight(ctx) {
  const { atmo, lf } = ctx, U = atmo.u, F = fitSky(), V = c => vec3(...c), dir = uniform(atmo._dir), { P: LP, C: LC, D: LD } = atmo.lamps, slots = atmo.lamps.slots, lift = uniform(1), pad = uniform(new THREE.Vector3(1, 1, 1)); // lift: more sky for the trees in the depth of a forest, where the eye opens wide, pad: how much the snow on their boughs stands out from the needles (set by the scene)
  const plan = p => texture(lf.tex, vec2(p.x.div(lf.xr).add(0.5), p.z.negate().div(lf.sr)), 0), tint = l => mix(V(COL.amber), V(COL.neutral), l.y), key = l => tint(l).mul(l.x).mul(2).mul(U.keyIntensity);
  const lamps = Fn(([p, n]) => { const s = vec3(0).toVar(); for (let i = 0; i < slots; i++) { const P = LP.element(i), D = LD.element(i), C = LC.element(i); const d = P.xyz.sub(p), l2 = dot(d, d), l = l2.sqrt(), L = d.div(l.max(0.01)), w = l.mul(P.w), f = max(w.mul(w).mul(w).oneMinus(), 0); const spot = mix(float(1), smoothstep(D.w, D.w.add(0.22), dot(L.negate(), D.xyz).add(D.w.add(1).mul(0.0001))), step(-0.999, D.w)); s.addAssign(C.rgb.mul(f.mul(f)).mul(spot).mul(dot(n, L).mul(0.6).add(0.4).max(0)).div(l2.add(0.35))); } return s; });
  /** irradiance / PI from sky, ground bounce, warm fill and lamps */
  const ambient = (p, n, l) => { const y = n.y, s = V(F.k[0]).add(V(F.k[1]).mul(y)).add(V(F.k[2]).mul(y.mul(y))).add(V(F.k[3]).mul(dot(n, V(F.G)))); return s.mul(vec3(1.75, 1.16, 1.0)).mul(U.ambient).mul(l.z).mul(mix(lift, float(1), smoothstep(0.45, 0.9, l.z))).add(V(COL.warmFill).mul(l.w).mul(y.mul(0.16).add(0.9))).add(tint(l).mul(l.x).mul(y.mul(-0.5).add(0.5)).mul(0.17)).add(lamps(p, n)); };
  const snowDir = ndl => { const w = ndl.add(0.26).div(1.26).clamp(0, 1), irr = w.mul(w).mul(0.35).add(w.mul(0.65)), bleed = smoothstep(-0.25, 0.22, ndl).mul(smoothstep(0.65, 0.1, ndl)).mul(0.16); return vec3(irr).add(bleed.mul(vec3(1, 0.62, 0.35))); }; // like the ground snow
  const leafDir = ndl => vec3(ndl.mul(0.60).add(0.40).clamp(0, 1)); // a cloud of small cylinders: light creeps around
  /** share of the key light that gets through the tree itself to point p of its crown. a: foot of the trunk */
  const crown = (p, a) => { const r = p.xz.sub(a.xz); return smoothstep(-0.5, 0.65, dot(r, dir.xz).div(length(r).max(0.6))).mul(0.80).add(0.10); }, deep = ao => ao.mul(0.65).add(0.35);
  return { atmo, lift, pad, focal: uniform(new THREE.Vector2(1, 1)), plan, tint, key, dir, ambient, snowDir, leafDir, lamps, crown, deep };
}

/** which side of a trunk the wind has plastered with snow. n: world normal */
export const windward = n => n.x.mul(-0.55).add(n.z.mul(0.84));
/** Where the snow lies on coarse blades: a ridge along the bough and fingers down its side branches, box filtered so that thin lines fade instead of flicker.
 *  q matter, u metres along the bough, s seed of the tree, load amount of snow (negative: ridge only), wind: how much a trunk faces the wind. strands: draw the hanging twigs of a blade as light and dark strands. -> vec4(snow share, brightness of the needles, wood share, snow blown onto wood) */
export const matterMask = (ctx, q, u, s, load, front, wind = float(0), strands = false) => Fn(() => {
  const wood = smoothstep(-0.72, -0.88, q), n = texture(ctx.detail.noise, vec2(u.mul(wood.mul(0.28).add(0.64)).add(s.mul(5.3)), s.mul(3.7).add(q.mul(0.12)).add(wood.mul(wind).mul(0.28)))), w = float(0.5).sub(q).div(1.1), dw = fwidth(w).max(0.004);
  const am = abs(load), rw = am.mul(smoothstep(0.44, 0.66, n.r).mul(0.24).add(smoothstep(0.34, 0.46, n.r).mul(0.03))), /* it breaks where the snow has slid down: a line without gaps looks drawn */ ridge = min(w.add(dw.mul(0.5)), rw).sub(max(w.sub(dw.mul(0.5)), rw.negate())).div(dw).clamp(0, 1);
  const x = u.mul(6.4).add(n.g.mul(5)).add(s.mul(23)), h = h11(floor(x).add(floor(s.mul(97)))), h2 = h11(floor(x).mul(1.7).add(2.3)), dx = fwidth(x), reach = h.mul(1.45).sub(0.40).mul(load).clamp(0.001, 0.95), half = w.div(reach).oneMinus().clamp(0, 1).sqrt().mul(h2.mul(0.26).add(0.17));
  const finger = mix(clamp(half.sub(abs(fract(x).sub(h2.mul(0.3).add(0.35)))).div(dx.max(0.02)).add(0.5), 0, 1).mul(step(w, reach)), load.mul(1.0).sub(w).div(load.mul(1.45).max(0.01)).clamp(0, 1).mul(0.24), smoothstep(0.4, 1.1, dx));
  const snow = max(max(ridge, finger.mul(select(front, float(1), float(0.12)))), step(0.75, q)); // from below mostly the ridge shows
  let tone = n.b.mul(0.9).add(0.55); if (strands) { const x2 = u.mul(17).add(n.g.mul(4)).add(h2.mul(0.4)), twig = smoothstep(0.15, 0.85, abs(fract(x2).sub(0.5)).mul(2)), px = fwidth(u).mul(17); tone = tone.mul(twig.sub(0.5).mul(1.7).mul(smoothstep(0.05, 0.40, w)).mul(smoothstep(0.80, 0.30, px)).add(1).mul(smoothstep(0.60, 1.0, w).mul(0.65).oneMinus()).mul(1.12).sub(1).mul(step(1e-4, u)).add(1)); }
  return vec4(snow, tone, wood, smoothstep(0.66, 0.86, wind.mul(0.34).add(n.r.mul(0.85))));
})();

/** Tile based GPUs write every number a vertex hands on to memory, and a forest has two million of them. So whatever follows from the view position and the view normal is worked out per pixel:
 *  world position, world normal, direction to the eye, screen motion. moved: movement since the last frame (metres), null for things at rest */
const lean = (L, moved, extra = {}) => overrideNodes([
  [velocity, () => (moved ? rigidVelocity(moved) : worldVelocity(positionView.xy.mul(L.focal).div(positionView.z.negate().max(0.01)), positionView.z.negate()))],
  [positionWorld, () => cameraWorldMatrix.mul(vec4(positionView, 1)).xyz], [normalWorldGeometry, () => normalize(cameraWorldMatrix.mul(vec4(normalViewGeometry, 0)).xyz)], [positionViewDirection, () => normalize(positionView.negate())],
], context(extra));

class ForestLight extends THREE.LightingModel {
  constructor(o) { super(); this.o = o; }
  direct({ lightDirection, lightColor, reflectedLight }) {
    const { snow, ao, gloss, sun, L } = this.o, ndl = dot(normalView, lightDirection), col = lightColor.mul(L.deep(ao)).mul(abs(sun)).toVar();
    reflectedLight.directDiffuse.addAssign(col.mul(mix(L.leafDir(ndl), L.snowDir(ndl), snow)).mul(diffuseColor.rgb).mul(1 / Math.PI));
    if (gloss) reflectedLight.directSpecular.addAssign(col.mul(pow(dot(normalView, normalize(lightDirection.add(positionViewDirection))).clamp(0, 1), 18)).mul(gloss).mul(snow.oneMinus()));
  }
  indirect({ context }) { const { ambientOcclusion, irradiance, reflectedLight } = context; const E = irradiance.mul(diffuseColor.rgb).mul(1 / Math.PI).mul(ambientOcclusion); reflectedLight.indirectDiffuse.addAssign(this.o.pad ? E.mul(this.o.pad) : E); }
}
class Ambient extends THREE.LightingNode { constructor(n) { super(); this.n = n; } setup(b) { b.context.irradiance.addAssign(this.n.mul(Math.PI)); } }
/** Shadow lookup for the forest: none at all where no flood light arrives (most of the forest) or for trees that shade themselves by rule (sun < 0), else five taps in a turning disc. The scene's own filter needs 22 */
const forestShadow = (atmo, sun) => { const { camera: c, mapSize: S } = atmo.key.shadow, R = 0.14 * S.x / (c.right - c.left), N = 5; return Fn(({ depthTexture, shadowCoord }, b) => { const map = shadowTexels(depthTexture, b.renderer), size = vec2(S.x, S.y), base = shadowCoord.xy.mul(size), lit = float(1).toVar(); If(sun.greaterThan(0.004), () => { const a0 = fract(float(52.9829189).mul(fract(dot(screenCoordinate.xy.add(softShadow.frame.mul(5.588238)), vec2(0.06711056, 0.00583715))))).mul(6.2831853).toVar(), acc = float(0).toVar(); for (let i = 0; i < N; i++) { const a = a0.add(i * 2.39996), r = Math.sqrt((i + 0.5) / N) * R; acc.addAssign(litTexel(map, base.add(vec2(cos(a), sin(a)).mul(r)), size, shadowCoord.z)); } lit.assign(acc.div(N)); }); return lit; }); };
/** lit by the scene's key light (with shadows) but with the forest's own response and ambient term (per vertex; relief = how much more or less sky a bump sees). o: { snow, ao, L, plan (vertex stage), sun (share of the key light that arrives here, shadow map aside; negative: do not look into the map), moved, gloss, relief, pad (colour factor on the ambient light) } */
export class ForestMaterial extends THREE.MeshStandardNodeMaterial {
  constructor(o) { super(); this.fo = o; this.side = THREE.DoubleSide; this.emissiveNode = vec3(...AIR); this.name = o.name; this.normalNode = normalViewGeometry; this.contextNode = lean(o.L, o.moved, { shadowFilter: forestShadow(o.L.atmo, o.sun) }); }
  setupEnvironment() { const o = this.fo, e = varying(o.L.ambient(positionLocal, normalLocal, o.plan)); return new Ambient(o.relief ? e.mul(normalWorld.y.sub(normalWorldGeometry.y).mul(o.relief).add(1)) : e); }
  setupLightingModel() { return new ForestLight(this.fo); }
}
export const needleTone = (tone, v) => vec3(...NEEDLE_COL).mul(mix(float(0.62), float(1.35), tone)).mul(v.mul(0.5).add(0.8));

/** close up: single needles cut out of the ribbons of needles0() and needles1(). in: nodes filled by the vertex stage */
export function needleMaterial(ctx, L, { position, plan, sun, moved, ao }) {
  const d = varying(aD), uv = varying(aU);
  const S = Fn(() => { // needles thinner than a pixel would dissolve into noise: with distance 2, 4, 8 of them merge into one thicker needle, so the picture stays stable and the coverage the same
    const v = abs(d.z.mul(2).sub(1)), seed = d.w.add(step(0.5, d.z).mul(0.37)), sweep = v.mul(REACH * 0.80), u0 = uv.x.sub(sweep), r0 = uv.y.sub(0.1).add(sweep), px = fwidth(u0).max(1e-5), lv = floor(log2(px.mul(1.9 / 0.0027)).add(seed.mul(0.9)).clamp(0, 4)), q = u0.div(exp2(lv).mul(0.0027)).add(seed.mul(517)), id = floor(q), h = h11(id.add(seed.mul(31.7))), h2 = h11(id.mul(1.37).add(4.1));
    const f = abs(fract(q).sub(0.5).add(h2.sub(0.5).mul(0.3))), tip = h.mul(0.34).add(0.66).mul(smoothstep(-0.004, 0.012, r0).mul(0.45).add(0.55)), hw = smoothstep(tip, tip.mul(0.45), v).mul(0.19).add(0.11).mul(step(v, tip)), fw = px.div(exp2(lv).mul(0.0027)).max(0.02);
    const cov = clamp(hw.sub(f).div(fw).add(0.5), 0, 1).mul(step(0, r0)).mul(step(0, u0)).toVar(), stem = step(v, 0.10).mul(step(0, uv.y.sub(0.1))); cov.assign(max(cov, stem));
    return vec4(cov, h, stem, v);
  })().toVar();
  const m = new ForestMaterial({ snow: float(0), ao, L, plan, sun, moved, gloss: 0.05, name: 'forestNeedles' });
  const base = vec3(...NEEDLE_COL).mul(mix(float(0.62), float(1.35), d.y)).mul(S.y.mul(0.7).add(0.65)), lit = mix(base, vec3(0.024, 0.054, 0.076), smoothstep(0.45, 1.0, S.w).mul(0.5));
  // rime and crystals caught by the needles that look up
  const fr = texture(ctx.detail.noise, vec2(uv.x.mul(2.3).add(d.w.mul(7)), d.w.mul(13).add(d.y))).a, frost = smoothstep(0.58, 0.80, fr.add(normalWorldGeometry.y.mul(0.26)).add(S.y.sub(0.5).mul(0.25))).mul(0.40); const c = mix(lit, vec3(0.80, 0.82, 0.84), frost);
  m.colorNode = Fn(() => { S.x.lessThan(0.5).discard(); return mix(c, vec3(0.085, 0.052, 0.032), S.z); })(); m.aoNode = skyAO(ao, frost.mul(0.5).add(0.12)); m.positionNode = position; return m;
}
/** settled snow has a relief: projected from the side that faces the surface, two lookups blended, no stretching on the flanks. on: where there is snow. -> { n normal, cav albedo factor } */
function relief(ctx, on) {
  const P = positionGeometry, k = on.mul(smoothstep(14, 2, length(positionView))), wt = smoothstep(0.35, 0.75, abs(normalWorldGeometry.y)), side = vec2(P.x.add(P.z), P.y);
  const rel = p => texture(ctx.detail.snowClump, p.div(0.37)).xyz.mul(0.55).add(texture(ctx.detail.snowSmooth, p.div(0.16).add(0.3)).xyz.mul(0.45)), a = rel(P.xz), b = rel(side), g = a.xy.mul(2).sub(1).mul(wt), h = b.xy.mul(2).sub(1).mul(wt.oneMinus());
  return { n: normalize(normalViewGeometry.sub(cameraViewMatrix.mul(vec4(g.x.add(h.x.mul(0.6)), h.y, g.y.add(h.x.mul(0.6)), 0)).xyz.mul(k.mul(-0.42)))), cav: mix(b.z, a.z, wt).sub(0.5).mul(0.30).mul(k).add(1) };
}
/** opaque: tufts, coarse blades, snow and thin wood in one. detail: relief on the snow at close range */
export function tuftMaterial(ctx, L, { position, plan, sun, moved, ao, seed, load, detail = true, name }) {
  const d = surf(), q = d.z, u = d.w, M = matterMask(ctx, q, u, seed, load, frontFacing, detail ? undefined : windward(normalWorldGeometry), true).toVar(), wood = M.z, snow = detail ? M.x : max(M.x, wood.mul(M.w).mul(smoothstep(0.2, 0.5, ao)).mul(0.4)); let cav = float(1); const m = new ForestMaterial({ snow, ao, L, plan, sun, moved, gloss: 0.03, relief: detail ? 0.6 : 0, pad: mix(vec3(1), L.pad, snow.mul(wood.oneMinus())), name });
  if (detail) { const s = relief(ctx, smoothstep(0.7, 0.9, q)); m.normalNode = s.n; cav = s.cav; }
  m.colorNode = mix(mix(needleTone(d.x, d.y).mul(M.y), vec3(...WOOD_COL), wood), vec3(...SNOW_COL).mul(cav), snow); m.aoNode = skyAO(ao, max(snow, wood.mul(0.6))).mul(cav); m.positionNode = position; return m;
}
/** whole trees far away: light comes from the vertex stage as two colours (needles, snow), the pixel only decides which one it is. v: { needle, snow, q, u, seed, load } varyings */
export function farMaterial(ctx, L, { position, v }) {
  const m = new THREE.NodeMaterial(); m.name = 'forestFar'; m.side = THREE.DoubleSide; m.fog = true; m.lights = false; m.contextNode = lean(L, null); m.normalNode = normalViewGeometry; m.positionNode = position; const M = matterMask(ctx, v.q, v.u, v.seed, v.load, frontFacing).toVar(); m.colorNode = mix(v.needle.mul(M.y), v.snow, M.x).add(vec3(...AIR)); return m;
}

/** trunks: photographed bark, snow blown onto the weather side; stumps and logs bring their own snow (matter 1) and cut wood (matter 0) */
export function barkMaterial(ctx, L, { position, plan, sun, moved, ao, seed }) {
  const p = photo('bark'), q0 = varying(aU), q = q0.div(1.15), wind = windward(normalWorldGeometry), nz = texture(ctx.detail.noise, vec2(q0.x.mul(1.1).add(seed), q0.y.mul(0.35))), nf = texture(ctx.detail.noise, vec2(q0.x.mul(3.1).sub(seed), q0.y.mul(1.3))), sm = smoothstep(0.97, 1.08, wind.mul(0.40).add(nz.r.mul(0.62)).add(nf.r.mul(0.30)).add(nf.a.sub(0.5).mul(0.20)).add(smoothstep(0.9, 0.0, q0.y.sub(0.7)).mul(0.14))).mul(smoothstep(0.24, 0.6, ao)).mul(0.5).toVar(); // traces only: the trunks of a forest stay dark
  const c = texture(p.c, q).rgb, t = texture(p.n, q).xy.mul(2).sub(1), rao = texture(p.r, q).r; const m = new ForestMaterial({ snow: sm, ao: ao.mul(rao), L, plan, sun, moved, gloss: 0, relief: 0.5, name: 'forestBark' }); const g = dot(c, vec3(0.2126, 0.7152, 0.0722));
  const mv = varying(vec2(aN.w, aD.y)), mt = mv.x, old = smoothstep(0.7, 0.9, mv.y), cap = smoothstep(0.55, 0.75, mt), cut = smoothstep(-0.6, -0.2, mt).mul(cap.oneMinus()), rel = relief(ctx, cap), rings = fract(length(q0).mul(46).add(nz.g.mul(0.8))).sub(0.5).abs().mul(0.5).add(0.72), sn = max(sm.mul(cut.oneMinus()), cap).toVar();
  m.fo.snow = sn; m.fo.ao = mix(ao.mul(rao), ao, cap); m.normalNode = normalize(mix(normalMap(vec3(t, float(1).sub(dot(t, t)).max(0.05).sqrt()).mul(0.5).add(0.5), vec2(1.3)), rel.n, max(cap, cut))); m.colorNode = mix(mix(mix(c, vec3(g), old.mul(0.35).add(0.35)).mul(vec3(0.92, 0.90, 0.90)).mul(old.mul(1.2).add(1)), vec3(0.30, 0.20, 0.115).mul(rings), cut), vec3(...SNOW_COL).mul(rel.cav), sn); m.aoNode = m.fo.ao; m.positionNode = position; return m;
}
