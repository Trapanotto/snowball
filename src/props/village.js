// Old alpine village: barns, huts, farmhouses and the clutter around them.
// Shapes, ambient occlusion and lamp light are baked by tools/sculpt/village*.mjs, so a wall glows around its lamp at any distance; ctx.lamps only light the snow, the ball and people nearby.
import * as THREE from 'three/webgpu';
import { Fn, texture, uv, vec2, vec3, vec4, float, attribute, uniform, varying, mix, smoothstep, step, sin, cos, exp, fract, abs, max, min, select, sign, normalMap, normalWorldGeometry, positionWorld, positionGeometry, normalize, length, dot, pow, cameraPosition, cameraViewMatrix, cameraProjectionMatrix, modelWorldMatrix, specularColor, specularColorBlended, specularF90 } from 'three/tsl';
import { snowPropMaterial, SNOW_ALBEDO } from '../core/materials.js';
import { fxMaterial } from '../core/glow.js';
import { InstancePool } from '../core/instances.js';

const LAMP = [1.0, 0.5, 0.16], GLOW_MAX = 4;
const pk = () => attribute('pack', 'vec4'); // ambient openness, sqrt lamp light, surface kind, snow dust (windows: id)
/** 0 = nobody at home (placed with a negative seed): no lamp, no light behind the windows */
const lit = uniform(1).onObjectUpdate(({ object }) => (object.userData.dark ? 0 : 1));
/** lamp light that was ray traced into the vertices (sqrt encoded), as the film shows it: deep orange, never burnt out on the wall, and a last glimmer of it picks out the boards all over the gable. Snow only takes the light of the lamp next to it */
const baked = (wood = 1) => { const g = pk().y, e = g.mul(g).mul(GLOW_MAX), near = e.mul(0.13).div(e.add(0.4)), wide = smoothstep(0.02, 0.1, g).mul(smoothstep(1.8, 2.8, positionGeometry.y)).mul(0.16); return mix(vec3(0.82, 0.235, 0.012), vec3(0.9, 0.40, 0.03), smoothstep(0.5, 2.4, e)).mul(wood ? near.add(wide) : near.mul(0.5)).mul(lit); };
const hash = x => fract(sin(x.mul(12.9898)).mul(43758.5453));

/** One material for everything solid: photographed planks (one per modelled board), field stone, plaster, iron. pack.z: 0 wood, 0.5 plain, 0.75 plaster, 1 stone */
function solidMaterial(ctx) {
  const W = ctx.photo('barnwood'), R = ctx.photo('rock'), S = ctx.photo('plaster'), m = new THREE.MeshStandardNodeMaterial(); m.name = 'village:solid'; m.metalness = 0; const k = pk(), q = uv();
  const stone = step(0.87, k.z), wood = step(k.z, 0.25), plaster = step(0.62, k.z).mul(stone.oneMinus()), base = attribute('color', 'vec3'); const alb = base.mul(base); const hole = step(max(alb.r, alb.g), 0.009).mul(step(0.25, k.z)); // black liners behind logs and boards
 
  const wc = texture(W.c, q).rgb.div(vec3(0.121, 0.0746, 0.0449)), wn = texture(W.n, q), rc = texture(R.c, q).rgb.div(vec3(0.232, 0.145, 0.084)), rn = texture(R.n, q), pc = texture(S.c, q).rgb.div(vec3(0.2056, 0.1675, 0.0975)), pn = texture(S.n, q);
  // sun-burnt wood: nearly black, the worn colour of the board only shows in long streaks along the grain (13 planks per tile, so v * 26 = two streaks per board)
  const s1 = texture(ctx.detail.noise, vec2(q.x.mul(0.21), q.y.mul(9.3))).r, s2 = texture(ctx.detail.noise, vec2(q.x.mul(0.33).add(0.4), q.y.mul(27))).a; const worn = mix(smoothstep(0.40, 0.62, s1.mul(0.5).add(s2.mul(0.34)).add(wn.z.mul(0.16))), float(0.56), smoothstep(0.12, 0.3, alb.g)).toVar(); // fresh pale wood has no burnt skin
  const wt = pow(wc, vec3(1.3)).mul(mix(vec3(0.19, 0.155, 0.16), vec3(1.30, 1.06, 0.98), worn));
  const rt = mix(vec3(dot(rc, vec3(0.3, 0.5, 0.2))), rc, 0.35), pt = mix(vec3(dot(pc, vec3(0.3, 0.5, 0.2))), pc, 0.25).mul(0.55).add(0.45); const c = alb.mul(mix(mix(mix(vec3(1), wt, wood), rt, stone), pt, plaster)).toVar();
  // rime and blown snow: sits on ledges and in the rough grain
  const P = positionWorld, up2 = normalWorldGeometry.y.mul(normalWorldGeometry.y), side = vec2(P.x.add(P.z), P.y.mul(1.0)); const n = mix(texture(ctx.detail.noise, side.mul(0.9)).a, texture(ctx.detail.noise, P.xz.mul(0.9)).a, up2).mul(0.6).add(texture(ctx.detail.noise, side.mul(0.23)).r.mul(0.4));
  const snow = smoothstep(0.66, 0.84, normalWorldGeometry.y.max(0).mul(0.8).add(k.w.mul(0.4)).add(n.sub(0.5).mul(0.9))).mul(smoothstep(0.2, 0.5, k.x)).toVar(); // only where the sky is in view
  m.colorNode = mix(c, vec3(...SNOW_ALBEDO), snow); const h = mix(mix(wn.z, rn.z, stone), pn.z, plaster), rough = wood.add(stone).add(plaster);
  m.roughnessNode = mix(mix(float(0.55), float(0.9).sub(h.mul(0.12)), rough), float(0.85), snow);
  const t = mix(mix(wn.xy, rn.xy, stone), pn.xy, plaster).mul(2).sub(1).mul(rough); m.normalNode = normalMap(vec3(t, float(1).sub(dot(t, t)).max(0.05).sqrt()).mul(0.5).add(0.5), vec2(mix(float(1.5), float(1.1), stone.add(plaster))));
  m.aoNode = pow(k.x, float(1.75)).mul(smoothstep(0.1, 0.55, h).mul(0.45).add(0.6)); m.emissiveNode = m.colorNode.mul(baked());
  // rough old wood hardly mirrors the sky: with the usual 4 % a black board looks grey as soon as the exposure is opened up
  const spec = mix(mix(float(1), float(0.45), stone.add(plaster)), float(0.18), wood).mul(hole.oneMinus()).max(snow); m.setupSpecular = () => { specularColor.assign(vec3(0.04).mul(spec)); specularColorBlended.assign(vec3(0.04).mul(spec)); specularF90.assign(spec); };
  return m;
}
/** pack.z: 0 caps and ledges, 1 roof blanket (both carry ray traced lamp light), 0.5 banked on the ground: lit by ctx.lamps at run time like the terrain around it */
function roofSnowMaterial(ctx, furrow) {
  const k = pk(), up = normalWorldGeometry.y, m = snowPropMaterial(ctx, { scale: 1.2, clump: 0.12, soft: 0.34, glint: smoothstep(0.35, 0.8, up).mul(0.6), name: 'village:snow' }); m.aoNode = k.x.mul(0.84).add(0.16);
  // where the ball has rolled along the ridge the blanket is cracked open on both sides of its track, in one line on the left and two on the right. furrow: x at the front end and at the ball, z from the ball to where the cracks have run
  const P = positionGeometry, N = ctx.detail.noise, own = uniform(0).onObjectUpdate(({ object }) => (object.userData.ridge ? 1 : 0)), n1 = texture(N, vec2(P.z.mul(0.19), 0.37)).a.sub(0.5), n2 = texture(N, vec2(P.z.mul(0.83), 0.71)).a.sub(0.5), n3 = texture(N, vec2(P.x.mul(1.7), P.z.mul(0.31))).a.sub(0.5); /* long brush strokes along the track */
  const d = P.x.sub(mix(furrow.y, furrow.x, smoothstep(furrow.w, 6.5, P.z))).add(n1.mul(0.035)).toVar(), run = smoothstep(furrow.w, furrow.w.add(9), P.z);
  /** one crack: a thin dark core, straight as a ruler and here and there almost closed, crumbled snow on one side of it in strokes, and the soft hollow it lies in */
  const line = (at, w, side, open) => { const e = d.sub(at), l = e.mul(side), core = smoothstep(float(w).mul(n2.mul(1.8).add(open)).max(0.003).add(0.008), 0.003, abs(e)), rub = smoothstep(0.12, 0.0, l).mul(step(0, l)).mul(smoothstep(-0.04, 0.16, n3.add(n2.mul(0.4)))); return core.max(rub.mul(0.7)).max(smoothstep(0.2, 0.0, abs(e)).mul(0.2)); };
  const on = own.mul(step(0.75, k.z)).mul(smoothstep(furrow.w, furrow.w.add(0.3), P.z)).mul(smoothstep(furrow.z, furrow.z.sub(0.4), P.z)), crack = line(mix(float(-0.21), float(-0.10), run), 0.024, -1, 1.05).max(line(0.27, 0.011, 1, 0.75)).max(line(mix(float(0.31), float(0.45), run).add(n1.mul(0.05)), 0.018, -1, 1)).mul(on).toVar();
  m.colorNode = m.colorNode.mul(mix(vec3(1), vec3(0.03, 0.10, 0.22), crack)); m.aoNode = m.aoNode.mul(crack.mul(-0.4).add(1));
  m.emissiveNode = vec3(...SNOW_ALBEDO).mul(baked(0)).mul(mix(float(1), smoothstep(0.55, -0.1, up), step(0.75, k.z)));
  m.envNode = ctx.scene.environmentNode.sub(ctx.atmo.lamps.node().mul(step(0.25, k.z).mul(step(k.z, 0.75)).oneMinus())); return m; // unshadowed lamps would graze every bump of the eaves from below
}

/** Everything that shines. pack.z: 0 icicle, 0.5 bulb, 1 window pane (color = lit, half width, half height; uv = metres from the centre + 1; pack.w = id) */
function glossMaterial(ctx) {
  const m = new THREE.MeshStandardNodeMaterial(); m.name = 'village:gloss'; m.metalness = 0; const k = pk(), c = attribute('color', 'vec3'), win = step(0.75, k.z), hot = step(0.25, k.z).mul(win.oneMinus()), N = ctx.detail.noise;
  const p = uv().sub(1), hw = c.y, hh = c.z, V = normalize(cameraPosition.sub(positionWorld)), n = normalWorldGeometry, U = normalize(vec3(n.z, 0, n.x.negate()).add(vec3(1e-4, 0, 0)));
  const o = modelWorldMatrix.element(3), id = hash(k.w.mul(7.31).add(o.x.mul(0.137)).add(o.z.mul(0.0713))).toVar(), id2 = hash(id.mul(5.7).add(2.1)).toVar(), id3 = hash(id2.mul(9.1).add(0.7));
  const vn = dot(V, n).max(0.1), d = vec2(dot(V, U), V.y).negate().div(vn).toVar(); // how far the line of sight drifts sideways per metre of depth
  // curtains right behind the pane: drapes, half lace or closed
  const q = p.add(d.mul(0.05)).toVar(), y = q.y.div(hh), ax = abs(q.x), fold = texture(N, vec2(q.x.mul(1.9).add(id.mul(9)), q.y.mul(0.05).add(id2))).a, folds = sin(q.x.mul(58).add(fold.mul(9))).mul(0.5).add(0.5).mul(0.6).add(fold.mul(0.4)).toVar();
  const drape = smoothstep(-0.012, 0.012, ax.add(folds.mul(0.02)).sub(hw.mul(mix(float(0.10), float(0.66), smoothstep(0.85, -0.2, y)).add(sin(y.mul(3.0)).mul(0.03))))).max(smoothstep(0.70, 0.73, y.add(folds.mul(0.06))));
  const lace = smoothstep(0.05, 0.0, y.add(abs(sin(q.x.mul(26))).mul(0.10))).max(smoothstep(0.7, 0.76, y.add(abs(sin(q.x.mul(26))).mul(0.06)))); const curtain = select(id2.lessThan(0.45), drape, select(id2.lessThan(0.8), lace, float(1))).toVar();
  // the room behind: box 3.4 x 2.4 x 3.2 m with one shaded lamp under the ceiling
  const wx = float(1.7), tx = sign(d.x).mul(wx).sub(p.x).div(select(abs(d.x).lessThan(1e-3), float(1e-3), d.x)), ty = select(d.y.greaterThan(0), float(1.05), float(-1.35)).sub(p.y).div(select(abs(d.y).lessThan(1e-3), float(1e-3), d.y)), t = min(min(max(tx, 0.01), max(ty, 0.01)), 3.2).toVar();
  const H = vec3(p.add(d.mul(t)), t).toVar(), L = vec3(id3.sub(0.5).mul(1.1), 0.34, 2.1), e = H.sub(L), E = float(1).div(dot(e, e).add(0.3)); const back = step(3.19, t), ceil = step(1.04, H.y), cx = id.sub(0.5).mul(1.8), stuff = step(abs(H.x.sub(cx)), 0.46).mul(step(H.y, id3.mul(0.5))).mul(0.8).max(step(abs(H.x.sub(cx).add(select(cx.greaterThan(0), float(1.0), float(-1.0)))), 0.24).mul(step(abs(H.y.sub(0.28)), 0.17)).mul(0.6)).mul(back);
  const wall = mix(vec3(0.50, 0.29, 0.13), vec3(0.62, 0.5, 0.34), ceil).mul(stuff.mul(0.72).oneMinus()).mul(texture(N, vec2(H.x.add(H.z).mul(1.1), H.y.mul(0.13))).a.mul(0.6).add(0.65)).mul(mix(float(0.62), float(1), smoothstep(0.0, 0.09, abs(fract(H.x.add(H.z).mul(5.5)).sub(0.5)))).max(ceil)); const bulb = smoothstep(0.17, 0.05, length(p.add(d.mul(2.1)).sub(L.xy).mul(vec2(1, 1.3))));
  const room = wall.mul(E.mul(2.6)).mul(vec3(1.0, 0.66, 0.34)).add(vec3(3.4, 2.1, 0.95).mul(bulb));
  const eC = vec3(q, 0.05).sub(L), cloth = vec3(1.0, 0.70, 0.40).mul(folds.mul(0.62).add(0.5)).mul(float(3.1).div(dot(eC, eC).add(0.9)));
  const on = step(id3.mul(0.6), c.x.sub(0.25)).mul(id.mul(0.5).add(0.65)).mul(c.x.min(1)); const edge = smoothstep(0.0, 0.035, hw.sub(abs(p.x))).mul(smoothstep(0.0, 0.035, hh.sub(abs(p.y))));
  const glow = mix(room, cloth, curtain.mul(0.9)).mul(on).mul(edge.mul(0.6).add(0.4));
  const frost = smoothstep(0.62, 0.95, texture(N, p.mul(1.3).add(id)).a.mul(0.5).add(max(abs(p.x).div(hw), abs(p.y).div(hh)).mul(0.55))).mul(0.55); const paneC = mix(mix(vec3(0.006, 0.007, 0.009), vec3(0.34, 0.33, 0.31).mul(folds.mul(0.5).add(0.5)).mul(lit.mul(0.75).add(0.25)), curtain), vec3(0.75, 0.8, 0.85), frost);
  m.colorNode = mix(mix(c, vec3(step(k.w, 0.9).mul(0.8)), hot), paneC, win); m.roughnessNode = mix(mix(float(0.09), float(0.5), hot), mix(float(0.05), float(0.5), frost), win); m.aoNode = k.x.mul(0.6).add(0.4);
  const globe = mix(vec3(0.7, 0.13, 0.0), vec3(0.86, 0.5, 0.0), smoothstep(0.2, 0.65, abs(dot(V, n)))); // pack.w = 1: a lamp as the film sees it, burnt out in the middle, amber towards the rim
  m.emissiveNode = mix(mix(c.mul(baked()), mix(c.mul(9), globe, step(0.9, k.w)).mul(lit), hot), glow.mul(frost.mul(0.5).oneMinus()).mul(lit).add(paneC.mul(baked())), win); return m;
}
/** thin wood smoke: 16 soft puffs per chimney, animated in the vertex shader */
function smokeMesh(ctx, time) {
  const n = 16, P = new Float32Array(n * 12), A = new Float32Array(n * 8), I = []; for (let i = 0; i < n; i++) { [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach((c, j) => { P.set([c[0], c[1], 0], i * 12 + j * 3); A.set([i / n, (i * 0.618034) % 1], i * 8 + j * 2); }); I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('puff', new THREE.BufferAttribute(A, 2)); g.setIndex(I);
  const q = attribute('puff', 'vec2'), age = fract(q.x.add(time.div(11))), r = q.y, up = pow(age, 0.85); const w = modelWorldMatrix.element(3).xyz.add(vec3(up.mul(up).mul(3.6).add(sin(age.mul(9).add(r.mul(6)).add(time.mul(0.3))).mul(0.35).mul(age)), up.mul(6.5), up.mul(up).mul(-1.6).add(cos(age.mul(7).add(r.mul(9))).mul(0.3).mul(age))));
  const v = varying(cameraViewMatrix.mul(vec4(w, 1)).xyz), size = mix(float(0.16), float(1.5), pow(age, 0.8)), a = r.mul(6.28).add(age.mul(1.5)), c = cos(a), s = sin(a), k = positionGeometry.xy; const corner = vec2(k.x.mul(c).sub(k.y.mul(s)), k.x.mul(s).add(k.y.mul(c))).mul(size);
  const f = varying(vec4(k, age, r)); const rr = length(f.xy), tex = texture(ctx.detail.noise, f.xy.mul(0.17).add(vec2(f.w.mul(3.7), f.w.mul(1.9)))).r; const alpha = smoothstep(1.0, 0.15, rr.add(tex.sub(0.5).mul(1.1))).mul(smoothstep(0.0, 0.08, f.z)).mul(pow(f.z.oneMinus(), 1.5)).mul(0.34);
  const m = fxMaterial(ctx, { color: mix(vec3(0.20, 0.24, 0.30), vec3(0.075, 0.165, 0.33), smoothstep(0, 0.35, f.z)), alpha, soft: 0.6, vertexNode: cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(w, 1)).xyz.add(vec3(corner, 0)), 1)), viewDepth: v.z.negate(), name: 'village:smoke' }); const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5; return mesh;
}

// --- small additions to the baked meshes, in the same vertex format, so they need neither a draw call nor a program of their own -----------------------
function append(g, pos, nor, uvs, color, pack, idx) {
  const n = g.attributes.position.count, k = pos.length / 3, add = (name, f) => { const a = g.attributes[name], o = new a.array.constructor(a.array.length + k * a.itemSize); o.set(a.array); for (let i = 0; i < k; i++) for (let j = 0; j < a.itemSize; j++) o[(n + i) * a.itemSize + j] = f(i, j); g.setAttribute(name, new THREE.BufferAttribute(o, a.itemSize, a.normalized)); };
  add('position', (i, j) => pos[i * 3 + j]); add('normal', (i, j) => nor[i * 3 + j]); add('uv', (i, j) => uvs[i * 2 + j] ?? 0); add('color', (i, j) => color[j]); add('pack', (i, j) => pack[j]); const I = g.index.array, o = new (n + k > 65535 ? Uint32Array : I.constructor)(I.length + idx.length); o.set(I); idx.forEach((v, i) => { o[I.length + i] = v + n; }); g.setIndex(new THREE.BufferAttribute(o, 1)); g.computeBoundingBox();
}
/** glass globes over the lamps of the barn: [x, y, z] */
function globes(g, at, rx, ry, seg) {
  const P = [], N = [], U = [], I = [], rows = seg / 2; for (const [x, y, z] of at) { const b = P.length / 3; for (let i = 0; i <= rows; i++) for (let j = 0; j <= seg; j++) { const a = (i / rows) * Math.PI, t = (j / seg) * Math.PI * 2, n = [Math.sin(a) * Math.cos(t), Math.cos(a), Math.sin(a) * Math.sin(t)], l = Math.hypot(n[0] / rx, n[1] / ry, n[2] / rx); P.push(x + n[0] * rx, y + n[1] * ry, z + n[2] * rx); N.push(n[0] / rx / l, n[1] / ry / l, n[2] / rx / l); U.push(0, 0); if (i < rows && j < seg) { const q = b + i * (seg + 1) + j; I.push(q, q + 1, q + seg + 1, q + 1, q + seg + 2, q + seg + 1); } } }
  append(g, P, N, U, [255, 255, 255, 255], [255, 0, 128, 255], I);
}
/** the peak of the barge boards at the back gable, all that looks out of the drift behind the barn */
function peak(g, R) {
  const P = [], N = [], U = [], I = [], k = (R.ridgeY - R.eaveY) / R.halfW, l = Math.hypot(1, k), z0 = R.z0 + 0.02, z1 = z0 + 0.06, y = R.ridgeY + 0.3; for (const s of [-1, 1]) { const q = [[0, y], [s * 1.3, y - 1.3 * k], [s * 1.3, y - 0.14 - 1.3 * k], [0, y - 0.14]], face = (v, n) => { const b = P.length / 3; for (const c of v) { P.push(...c); N.push(...n); U.push(c[0] * 0.5, c[1] * 0.077); } const a = v[0], e = v[1], f = v[2], ux = e[0] - a[0], uy = e[1] - a[1], uz = e[2] - a[2], vx = f[0] - a[0], vy = f[1] - a[1], vz = f[2] - a[2]; const d = (uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2]; I.push(...(d > 0 ? [b, b + 1, b + 2, b, b + 2, b + 3] : [b, b + 2, b + 1, b, b + 3, b + 2])); };
    face(q.map(([x, h]) => [x, h, z1]), [0, 0, 1]); face([[...q[0], z0], [...q[1], z0], [...q[1], z1], [...q[0], z1]], [(s * k) / l, 1 / l, 0]); }
  append(g, P, N, U, [52, 38, 33, 255], [235, 0, 0, 40], I);
}

// --- what stands where: colliders in local metres. Never `smash` on part of a house, the game takes the whole prop away -----------------------------
const box = (c, h, tag = 'wall', o = {}) => ({ type: 'box', c, h, tag, ...o });
/** walls up to just below the roof snow, then two steps into the gable, so that the ball never touches them from above */
const house = (wx, zf, R, base) => { const sl = (R.ridgeY - R.eaveY) / R.halfW, at = y => (R.ridgeY - 0.3 - y) / sl, y0 = R.ridgeY - sl * wx - 0.3, y1 = y0 + (R.ridgeY - y0) * 0.45, y2 = y0 + (R.ridgeY - y0) * 0.75; return [box([0, y0 / 2 - 0.2, 0], [wx, y0 / 2 + 0.2, zf]), box([0, (y0 + y1) / 2, 0], [at(y1), (y1 - y0) / 2, zf]), box([0, (y1 + y2) / 2, 0], [at(y2), (y2 - y1) / 2, zf]), ...(base || [])]; };
const HOUSES = {
  barn: { size: [11.2, 6.0, 13.0], lod: 80, halo: 0.62, col: R => house(4.35, 5.42, R, [box([2.67, 0.52, 5.6], [1.27, 0.56, 0.2], 'furniture'), box([4.62, 0.75, 3.05], [0.26, 0.75, 1.72], 'furniture')]) },
  barnSmall: { size: [7.6, 4.6, 8.9], lod: 60, glow: 0.8, col: R => house(2.85, 3.5, R, [box([0, 2.12, 3.95], [2.85, 0.22, 0.45]), box([-3.05, 0.6, -0.6], [0.24, 0.6, 1.65], 'furniture')]) },
  hayHut: { size: [6.2, 4.2, 5.7], lod: 55, glow: 0.8, col: R => house(2.3, 2.12, R) },
  farmhouse: { size: [12.3, 8.95, 13.0], lod: 75, glow: 1.0, col: R => house(4.7, 5.1, R, [box([0, 3.2, 5.6], [4.85, 0.5, 0.56]), box([4.9, 0.65, -2.9], [0.24, 0.65, 1.75], 'furniture')]) },
  kiosk: { size: [4.6, 3.35, 3.5], lod: 50, glow: 1.5, col: R => house(1.66, 1.22, R, [box([0, 1.05, 1.32], [1.25, 0.06, 0.18], 'furniture')]) },
};
const cyl = (c, r, hh, tag = 'post', o = {}) => ({ type: 'cyl', c, r, hh, tag, ...o });
/** small things. dynamic: half extents and mass for the debris solver, such a prop can be moved with handle.setMatrix(worldMatrix). fence is instanced, the rest are pooled groups */
const SMALL = {
  fence: { size: [3.3, 1.25, 0.3], variants: 3, col: [box([0, 0.55, 0], [1.6, 0.55, 0.09], 'fence', { smash: 0.34 })], dynamic: { half: [1.6, 0.55, 0.1], mass: 24 } },
  woodpile: { size: [2.7, 1.45, 0.75], col: [box([0, 0.62, 0], [1.33, 0.64, 0.36], 'furniture', { smash: 1.15 })] },
  sled: { size: [0.42, 0.38, 1.2], col: [box([0, 0.17, 0], [0.2, 0.17, 0.58], 'furniture', { smash: 0.15 })], dynamic: { half: [0.21, 0.18, 0.6], mass: 6 } },
  trough: { size: [2.1, 1.5, 1.0], col: [box([0, 0.3, 0], [1.05, 0.32, 0.33], 'furniture'), cyl([-0.62, 0.7, -0.47], 0.11, 0.75)] },
  shrine: { size: [0.85, 2.15, 0.6], glow: 0.22, col: [cyl([0, 0.65, 0], 0.11, 0.65), box([0, 1.65, 0], [0.3, 0.38, 0.22], 'post')] },
  signpost: { size: [1.5, 2.6, 0.3], col: [cyl([0, 1.2, 0], 0.08, 1.25, 'post', { smash: 0.42 })], dynamic: { half: [0.4, 1.25, 0.1], mass: 17 } },
  lampPost: { size: [0.5, 3.8, 0.9], glow: 0.8, col: [cyl([0, 1.8, 0], 0.11, 1.9)] },
};
const ALIAS = { boathouse: 'kiosk', haystack: 'hayHut', chalet: 'farmhouse' };

/** The hamlet behind the lake in frame 23.00, seen from +Z at 45 to 60 m: [kind, x, z, { yaw, scale, sink }] around the foot of the barn gable. The two at the back stand on rising ground (rise) */
export const HAMLET = [['barn', 0, 0, { yaw: 0.06 }], ['barnSmall', -9.9, -3.2, { yaw: 1.62, scale: 1.12 }], ['barnSmall', -10.6, -14.5, { yaw: 0.05, scale: 1.22, rise: 1.6 }], ['boathouse', -17.3, 3.6, { yaw: 0.3, scale: 1.15 }], ['hayHut', 13.5, -17, { yaw: -0.5, rise: 2.4 }]];

export async function createVillage(ctx) {
  let furrow; const root = new THREE.Group(); root.name = 'village'; ctx.scene.add(root); const mats = { solid: solidMaterial(ctx), snow: roofSnowMaterial(ctx, (furrow = uniform(new THREE.Vector4(0, 0, -99, 99)))), gloss: glossMaterial(ctx) }, time = uniform(0); const kinds = {}, H = {}, live = new Set();
  const names = Object.keys(HOUSES), [bits, ...files] = await Promise.all(['props', ...names].map(n => ctx.loadMeshes('village_' + n)));
  // --- houses: pooled groups of plain meshes in two levels of detail
  const make = K => {
    const g = new THREE.Group(); g.name = 'village:' + K.name; g.visible = false; g.userData.lods = [[], []]; for (const [key, mat] of [['solid', 'solid'], ['snow', 'snow'], ['gloss', 'gloss'], ['solid1', 'solid'], ['snow1', 'snow'], ['gloss1', 'gloss']]) { const geo = K.file[key]; if (!geo) continue; const m = new THREE.Mesh(geo, mats[mat]); m.name = `${K.name}:${key}`; m.castShadow = mat !== 'gloss'; m.receiveShadow = true; m.matrixAutoUpdate = false; m.visible = false; m.userData.ridge = K.name === 'barn'; g.add(m); g.userData.lods[key.endsWith('1') ? 1 : 0].push(m); }
    if (!K.file.gloss1 && K.file.gloss && K.file.meta.lamps?.length) for (const m of g.children) if (m.name.endsWith(':gloss')) g.userData.lods[1].push(m); g.userData.lod = -1; root.add(g); return g;
  };
  { const f = files[names.indexOf('barn')], at = f.meta.lamps.map(l => l.p); globes(f.gloss, at, 0.172, 0.16, 12); globes(f.gloss1, at, 0.172, 0.16, 8); /* wide enough to hide the enamel dish */ peak(f.solid, f.meta.roof); peak(f.solid1, f.meta.roof); }
  names.forEach((n, i) => { const file = files[i], K = { name: n, file, ...HOUSES[n], free: [] }; for (const [k, s] of Object.entries(file.meta)) if (k[0] === 's' && file[k.slice(1)]) file[k.slice(1)].boundingSphere.set(new THREE.Vector3(s[0], s[1], s[2]), s[3]); H[n] = K; const roof = file.meta.roof; kinds[n] = { size: K.size, roof, lod: K.lod, colliders: K.col(roof) }; for (let j = 0; j < (n === 'barn' ? 1 : 2); j++) K.free.push(make(K)); });
  for (const [a, b] of Object.entries(ALIAS)) if (H[b]) { H[a] = H[b]; if (a === 'boathouse') kinds[a] = kinds[b]; }
  const smokes = []; const smoke = () => { let s = smokes.find(q => !q.visible); if (!s) { s = smokeMesh(ctx, time); s.visible = false; ctx.fxScene.add(s); smokes.push(s); } return s; }; smoke();
  // --- small props
  const sph = (g, a) => { if (g && a) g.boundingSphere.set(new THREE.Vector3(a[0], a[1], a[2]), a[3]); return g; }, pools = [];
  for (const [n, K] of Object.entries(SMALL)) { kinds[n] = { size: K.size, colliders: K.col, ...(K.dynamic ? { dynamic: K.dynamic } : {}) }; const parts = v => ['solid', 'snow', 'gloss'].map(q => [q, sph(bits[`${n}${v}_${q}`], bits.meta[`s${n}${v}_${q}`])]).filter(q => q[1]); if (K.variants) K.pools = Array.from({ length: K.variants }, (_, v) => parts(v).map(([q, g]) => { const o = new InstancePool(g, mats[q], 40, { name: `village:${n}${v}:${q}`, parent: root }); o.mesh.visible = false; o.live = 0; pools.push(o); return o; })); else { K.parts = parts(''); K.free = []; K.lamps = bits.meta[n]?.lamps || []; } }
  const makeSmall = (n, K) => { const g = new THREE.Group(); g.name = 'village:' + n; g.visible = false; for (const [q, geo] of K.parts) { const m = new THREE.Mesh(geo, mats[q]); m.name = `${n}:${q}`; m.castShadow = q !== 'gloss'; m.receiveShadow = true; m.matrixAutoUpdate = false; g.add(m); } root.add(g); return g; };
  for (const [n, K] of Object.entries(SMALL)) if (K.free) K.free.push(makeSmall(n, K));
  const V = new THREE.Vector3(), Qt = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), Sc = new THREE.Vector3(), M = new THREE.Matrix4();
  const lampsOf = (list, mat, K, scale) => { const off = []; for (const l of list || []) { if (l.power <= 0) continue; const p = new THREE.Vector3(...l.p).applyMatrix4(mat), hot = l.power / 1.5, h = K.halo ? ctx.glows.add(p, [1, 0.2, 0], K.halo * scale, 0.35) : ctx.glows.add(p, [1, 0.55, 0.2], (K.glow || 0.8) * scale, Math.min(1.6, Math.max(0.5, hot))), q = ctx.lamps.add({ pos: p, color: LAMP, power: (K.halo ? 0.1 : 0.8) * hot, range: l.range * 0.87 * scale }); off.push(() => { h.remove(); ctx.lamps.remove(q); }); } return off; };
  const placeSmall = (kind, K, x, y, z, yaw, scale, seed) => {
    let on = true; const info = kinds[kind], base = new THREE.Matrix4().compose(V.set(x, y, z), Qt.setFromAxisAngle(UP, yaw), Sc.setScalar(scale)), size = new THREE.Matrix4().makeScale(scale, scale, scale); const h = { colliders: info.colliders, dynamic: info.dynamic && { half: info.dynamic.half.map(v => v * scale), mass: info.dynamic.mass * scale ** 3 } };
    if (K.pools) { const set = K.pools[(Math.abs(Math.round(seed * 7 + x * 3 + z)) >>> 0) % K.pools.length], ids = set.map(p => { const i = p.alloc(base); if (i >= 0) { p.live++; p.mesh.visible = true; } return i; }); h.setMatrix = m => { if (!on) return; M.multiplyMatrices(m, size); set.forEach((p, i) => p.set(ids[i], M)); }; h.remove = () => { if (!on) return; on = false; set.forEach((p, i) => { if (ids[i] < 0) return; p.free(ids[i]); if (--p.live === 0) p.mesh.visible = false; }); }; return h; }
    const g = K.free.pop() || makeSmall(kind, K); g.matrixAutoUpdate = false; const put = m => { g.matrix.copy(m); g.matrix.decompose(g.position, g.quaternion, g.scale); g.matrixWorldNeedsUpdate = true; }; put(base); g.visible = true; g.updateMatrixWorld(true); const off = lampsOf(K.lamps, g.matrixWorld, K, scale); h.group = g; h.setMatrix = m => { if (on) put(M.multiplyMatrices(m, size)); }; h.remove = () => { if (!on) return; on = false; off.forEach(f => f()); g.visible = false; K.free.push(g); }; return h;
  };
  const place = (kind, x, y, z, { yaw = 0, scale = 1, seed = 1 } = {}) => {
    if (SMALL[kind]) return placeSmall(kind, SMALL[kind], x, y, z, yaw, scale, seed); const K = H[kind]; if (!K) return null; const g = K.free.pop() || make(K), info = kinds[K.name], dark = seed < 0; for (const m of g.children) m.userData.dark = dark; g.position.set(x, y, z); g.rotation.set(0, yaw, 0); g.scale.setScalar(scale); g.visible = true; g.userData.lod = -1; g.updateMatrixWorld(true); live.add(g); const off = dark ? [] : lampsOf(K.file.meta.lamps, g.matrixWorld, K, scale);
    if (K.name === 'barn') furrow.value.set(0, 0, -99, 99); const sp = K.file.meta.spots?.smoke; if (sp && !dark) { const s = smoke(); s.position.set(...sp).applyMatrix4(g.matrixWorld); s.visible = true; s.updateMatrixWorld(true); off.push(() => { s.visible = false; }); }
    const R = info.roof, C = Math.cos(yaw), S = Math.sin(yaw); let on = true;
    return { group: g, colliders: info.colliders, roof: R, /** the ball rolls over the roof at x, z in metres of the house: from the spot where it came down the cracks shoot on to the front edge */ roll(x, z, dt) { const f = furrow.value; if (f.w > 50) f.set(x, x, z + 0.5, z); f.y = x; f.w = Math.min(f.w, z); f.z = Math.min(R.z1 + 0.5, f.z + 40 * dt); }, /** height of the roof snow in world space, null beside the roof */ roofAt(wx, wz) { const dx = (wx - x) / scale, dz = (wz - z) / scale, lx = dx * C - dz * S, lz = dx * S + dz * C; return Math.abs(lx) > R.halfW || lz < R.z0 || lz > R.z1 ? null : y + scale * (R.ridgeY - ((R.ridgeY - R.eaveY) * Math.abs(lx)) / R.halfW); }, remove() { if (!on) return; on = false; off.forEach(f => f()); g.visible = false; live.delete(g); K.free.push(g); } };
  };
  // self-driven once per frame: level of detail and smoke clock. A mesh that the prewarmer shows (frustumCulled off) is left alone.
  let frame = -1; const base = root.updateMatrixWorld; root.updateMatrixWorld = function (force) { if (ctx.gfx.frame !== frame) { frame = ctx.gfx.frame; time.value = ctx.time; ctx.camera.getWorldPosition(V); for (const g of live) { const d = g.userData, far = H[g.name.slice(8)].lod * g.scale.x, r = V.distanceTo(g.position), l = r > (d.lod === 1 ? far - 4 : far) ? 1 : 0; if (l !== d.lod) { d.lod = l; for (const m of d.lods[1 - l]) m.visible = false; for (const m of d.lods[l]) m.visible = true; } } } base.call(this, force); };
  return { kinds, place };
}
