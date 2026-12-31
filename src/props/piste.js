// Everything that stands along a ski run: flood poles, snow guns, markers, nets, air fences, signs, crates, bales, park features, the chairlift, benches, bins.
// Meshes come from tools/sculpt/groomer_piste.mjs. Each part is one instanced draw call; metal, wood, straw and printed signs share machineMaterial() of the groomer.
import * as THREE from 'three/webgpu';
import { attribute, texture, vec2, vec3, vec4, float, mix, smoothstep, step, abs, max, min, dot, normalize, length, dFdx, dFdy, fwidth, fract, floor, sign, select, positionGeometry, normalGeometry, positionWorld, positionView, normalWorldGeometry, cameraViewMatrix, screenCoordinate, frameId, hash } from 'three/tsl';
import { machineMaterial, makeGains } from './groomer.js';
import { SnowMaterial, ballOcclusion } from '../terrain/snow.js';
import { perturb, triWeights, triSample, triGradient, SNOW_ALBEDO } from '../core/materials.js';
import { photo } from '../core/meshio.js';
import { rng, lerp } from '../core/math.js';

const inst = () => attribute('inst', 'vec4'); // per instance: seed 0..1, variant, lamp on, spare (snow at the feet: seed, slope along x, slope along z)

// ---- printed and drawn textures ------------------------------------------------------------------------------------------------------------
const canvasTexture = (w, h, draw, name, space = THREE.NoColorSpace) => { const k = document.createElement('canvas'); k.width = w; k.height = h; draw(k.getContext('2d'), w, h); const t = new THREE.CanvasTexture(k); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = space; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.name = name; return t; };
/** sign prints, r = white, g = black. Top row: run markers with ring and number. Below: two warning pictures, arrow outline, plain numbers */
const drawPrints = x => {
  x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 512); const num = (n, cx, cy, s, col) => { x.fillStyle = col; x.font = `700 ${s}px "Helvetica Neue", Arial, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, cx, cy + s * 0.04); }; const N = ['4', '7', '9', '2'];
  N.forEach((n, i) => { const cx = 128 + i * 256; x.strokeStyle = '#f00'; x.lineWidth = 11; x.beginPath(); x.arc(cx, 128, 112, 0, 6.3); x.stroke(); num(n, cx, 128, 150, '#f00'); num(n, 576 + i * 128, 448, 96, '#f00'); });
  const G = '#0f0'; for (const cx of [128, 384]) { x.strokeStyle = G; x.lineWidth = 17; x.lineJoin = 'round'; x.beginPath(); x.moveTo(cx - 100, 474); x.lineTo(cx + 100, 474); x.lineTo(cx, 300); x.closePath(); x.stroke(); }
  x.fillStyle = G; x.beginPath(); x.moveTo(116, 360); x.lineTo(140, 360); x.lineTo(134, 426); x.lineTo(122, 426); x.fill(); x.beginPath(); x.arc(128, 445, 11, 0, 6.3); x.fill();
  x.beginPath(); x.roundRect(346, 428, 74, 24, 12); x.fill(); x.fillRect(352, 414, 58, 12); x.beginPath(); x.moveTo(364, 414); x.lineTo(370, 384); x.lineTo(396, 384); x.lineTo(402, 414); x.fill(); x.fillRect(332, 420, 7, 34); x.fillRect(336, 434, 14, 6); x.fillRect(420, 432, 14, 7); x.clearRect(374, 389, 18, 16); x.fillStyle = '#000'; x.fillRect(374, 389, 18, 16); // groomer from the side
  x.strokeStyle = '#f00'; x.lineWidth = 7; x.beginPath(); x.moveTo(533, 267); x.lineTo(924, 267); x.lineTo(1006, 320); x.lineTo(924, 373); x.lineTo(533, 373); x.closePath(); x.stroke();
};
/** straw: thousands of stalks, dark at the bottom of the pile, bright and sharp on top. Tiles */
const drawStraw = (x, S) => {
  const R = rng(5); x.fillStyle = '#2b2110'; x.fillRect(0, 0, S, S); x.lineCap = 'butt'; const n = 6200;
  for (let i = 0; i < n; i++) {
    const k = i / n, px = R() * S, py = R() * S, a = (R() < 0.72 ? (R() - 0.5) * 0.9 : R() * 3.14), l = 40 + R() * R() * 230, w = 2.2 + R() * 4.2, dx = Math.cos(a) * l, dy = Math.sin(a) * l, b = (R() - 0.5) * 0.12, v = (0.34 + 0.66 * Math.pow(k, 0.8)) * (0.78 + 0.34 * R()), h = R(); const c = [lerp(214, 236, h) * v, lerp(172, 206, h) * v, lerp(96, 146, h) * v].map(Math.round);
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { const X = px + ox, Y = py + oy; if (Math.max(X, X + dx) < -8 || Math.min(X, X + dx) > S + 8 || Math.max(Y, Y + dy) < -8 || Math.min(Y, Y + dy) > S + 8) continue; const go = (o, st, lw) => { x.strokeStyle = st; x.lineWidth = lw; x.beginPath(); x.moveTo(X, Y + o); x.quadraticCurveTo(X + dx / 2 - dy * b, Y + dy / 2 + dx * b + o, X + dx, Y + dy + o); x.stroke(); }; go(w * 0.55, 'rgba(20,12,4,0.55)', w); go(0, `rgb(${c})`, w); if (k > 0.4) go(-w * 0.22, `rgba(255,240,196,${0.16 + 0.2 * R()})`, w * 0.3); }
  }
};

// ---- skins for machineMaterial: decals 5..7 --------------------------------------------------------------------------------------------------
/** 5 = sawn boards (c4 = metres along / 4, across, random, tone), 7 = straw */
const woodSkin = (ctx, straw) => s => {
  const w = photo('barnwood'), across = s.c4.y, id = s.c4.z.toVar('wId'), along = s.c4.x.mul(4), seed = inst().x; const row = floor(id.mul(13).add(seed.mul(13))), q = vec2(along.div(1.9).add(id.mul(17.3)).add(seed.mul(3.1)), row.add(0.5).add(across.mul(0.86).add(0.07)).div(13)).toVar('wq'); // the photo shows 13 planks per tile: every board gets one of them
  const wn = texture(w.n, q).toVar('wn'), wc = texture(w.c, q).rgb, st = texture(straw, s.Q.div(0.66)).toVar('wst'), isW = s.is(5), isS = s.is(7); const nn = wn.xy.mul(2).sub(1), sl = dot(st.rgb, vec3(0.35, 0.5, 0.15));
  return {
    color: c => {
      const L = dot(wc, vec3(0.3, 0.6, 0.1)), warm = vec3(1.50, 0.98, 0.70), wood = mix(wc, vec3(L), 0.45).mul(warm).mul(hash(floor(id.mul(255).add(0.5))).mul(0.5).add(1.35)).mul(s.c4.w); const rim = smoothstep(0.0, 0.05, min(across, across.oneMinus())); // edges of a board are dirty and soaked
      c.assign(mix(c, wood.mul(rim.mul(0.45).add(0.55)).mul(s.n1.r.mul(0.5).add(0.75)), isW)); c.assign(mix(c, st.rgb.mul(s.c4.rgb).mul(s.c4.rgb).mul(vec3(1.18, 0.86, 0.58)).mul(s.n1.r.mul(0.4).add(0.80)), isS)); s.rough.assign(mix(s.rough, float(0.74), max(isW, isS)));
    },
    dh: vec2(dot(nn, vec2(dFdx(along), dFdx(across).mul(0.12))), dot(nn, vec2(dFdy(along), dFdy(across).mul(0.12)))).mul(-1.1).mul(isW).add(vec2(dFdx(sl), dFdy(sl)).mul(0.011).mul(isS).mul(smoothstep(0.006, 0.0015, s.px)))
  };
};
/** two-tone fabrics and panels, crisp because they are cut in the shader: 5 = pylon mat, 6 = air fence, 7 = side of the slide box */
const metalSkin = () => s => ({ dh: null, color: c => {
  const y = positionGeometry.y, blue = vec3(0.012, 0.060, 0.270), pale = vec3(0.60, 0.60, 0.575), d = fwidth(y).max(0.0008), cut = h => smoothstep(d.negate(), d, y.sub(h)); c.assign(mix(c, mix(blue, pale, cut(1.22)), s.is(5)));
  const seam = smoothstep(0.012, 0.009, abs(y.sub(0.79))).add(smoothstep(0.007, 0.005, abs(y.sub(0.25)))).min(1); c.assign(mix(c, mix(mix(vec3(0.72, 0.082, 0.007), pale, cut(0.79)), vec3(0.016), seam), s.is(6)));
  const q = positionGeometry.z.add(y.mul(0.9)).div(0.86), st = fract(q), f = fwidth(q).max(0.001); c.assign(mix(c, mix(blue, pale, smoothstep(f.negate(), f, abs(st.sub(0.5)).sub(0.31))), s.is(7)));
} });
/** 5 = run marker, 6 = warning triangle, 7 = arrow boards. Colour and number follow the variant of the instance */
const signSkin = (ctx, prints) => s => {
  const v = inst().y, P = positionGeometry, f = sign(normalGeometry.z), flat = step(0.8, abs(normalGeometry.z)); const cell = (u, w, x, y, W, H) => texture(prints, vec2(u.mul(W).add(x).div(1024), float(1).sub(w.oneMinus().mul(H).add(y).div(512)))).rg; const n = v.mod(4);
  const rq = vec2(P.x.mul(f), P.y.sub(2.32)).div(0.67).add(0.5), tq = vec2(P.x.mul(f), P.y.sub(2.255)).div(0.90).add(0.5); const up = step(2.2, P.y), dir = up.mul(2).sub(1), yb = mix(float(2.02), float(2.38), up), aq = vec2(P.x.mul(dir).div(1.10).add(0.5), P.y.sub(yb).div(0.275).add(0.5)), nq = vec2(P.x.add(dir.mul(0.34)).mul(f).div(0.215).add(0.5), P.y.sub(yb).div(0.215).add(0.5)), inN = step(0, min(nq.x, nq.x.oneMinus()));
  const a = cell(rq.x, rq.y, n.mul(256), 0, 256, 256).toVar('sA'), b = cell(tq.x, tq.y, v.mod(2).mul(256), float(256), 256, 256).toVar('sB'), c1 = cell(aq.x, aq.y, float(512), float(256), 512, 128).toVar('sC'), c2 = cell(nq.x.clamp(0.01, 0.99), nq.y.clamp(0.01, 0.99), n.mul(128).add(512), float(384), 128, 128).toVar('sD');
  const hue = v.mod(3), run = select(hue.lessThan(0.5), vec3(0.010, 0.062, 0.30), select(hue.lessThan(1.5), vec3(0.50, 0.016, 0.007), vec3(0.014, 0.014, 0.017))), film = vec3(0.70, 0.70, 0.68);
  return { color: c => { const w = s.is(5).mul(a.x).add(s.is(7).mul(max(c1.x, c2.x.mul(inN)))); const ground = mix(run, vec3(0.66, 0.36, 0.012), s.is(6)), k = max(s.is(5), max(s.is(6), s.is(7))); const face = mix(mix(ground, film, w), vec3(0.012), b.y.mul(s.is(6))); c.assign(mix(c, mix(vec3(0.42, 0.42, 0.42), face, flat), k)); }, dh: null };
};

/** ordered noise that changes every frame: whatever is dropped with it comes out as smooth coverage after the temporal upscaler */
const dither = () => fract(fract(dot(screenCoordinate.xy.add(float(frameId.mod(64)).mul(5.588238)), vec2(0.06711056, 0.00583715))).mul(52.9829189));

// ---- net ---------------------------------------------------------------------------------------------------------------------------------------
/** Knotted safety net. The twine is drawn with its true coverage per pixel and dithered over time, so it stays a net close up and turns into an even orange veil far away */
function netMaterial(ctx) {
  const m = new THREE.MeshStandardNodeMaterial(); m.name = 'pisteNet'; m.side = THREE.DoubleSide; const uvm = attribute('uv', 'vec2'), sn = attribute('sn', 'vec4'), seed = inst().x; const n1 = texture(ctx.detail.noise, uvm.div(1.9).add(seed.mul(7.1))).toVar('nn1'), n2 = texture(ctx.detail.noise, uvm.div(0.37).add(seed.mul(3.7))).toVar('nn2');
  const q0 = uvm.add(vec2(n1.r, n1.g).sub(0.5).mul(0.045)), p = vec2(q0.x.add(q0.y.mul(1.04)), q0.x.sub(q0.y.mul(1.04))).div(0.068).toVar('np'), px = fwidth(p).max(0.002).toVar('npx'); // diamonds of about 48 mm
  const cling = smoothstep(0.62, 0.92, n2.r.mul(0.55).add(n1.g.mul(0.40)).add(sn.x.mul(0.50)).add(sn.y.mul(0.08))).toVar('ncl'), w = mix(float(0.054), float(0.088), cling).add(sn.x.mul(cling).mul(0.05)).mul(smoothstep(0.25, 1.4, max(px.x, px.y)).mul(0.75).add(1)); // half width of the twine in cells; snow bridges it near the ground, far away it is kept a little stronger so the fence still reads
  const line = (x, d) => { const W = w.mul(2), a = x.add(d.mul(0.5)).add(w), b = x.sub(d.mul(0.5)).add(w); return floor(a).mul(W).add(min(fract(a), W)).sub(floor(b).mul(W).add(min(fract(b), W))).div(d).clamp(0, 1); }; // box filtered line
  const f = abs(fract(p.add(0.5)).sub(0.5)), knot = smoothstep(0.17, 0.12, length(f)).mul(smoothstep(0.5, 0.2, max(px.x, px.y))); const cov = max(float(1).sub(line(p.x, px.x).oneMinus().mul(line(p.y, px.y).oneMinus())), knot).toVar('ncov');
  m.maskNode = cov.greaterThan(dither().mul(0.94).add(0.03)); m.maskShadowNode = hash(floor(uvm.x.mul(90)).add(floor(uvm.y.mul(90)).mul(311))).lessThan(0.34);
  const twine = vec3(0.90, 0.19, 0.010).mul(n1.r.mul(0.5).add(0.70)); m.colorNode = mix(twine, vec3(...SNOW_ALBEDO).mul(0.95), cling.mul(0.92)); m.roughnessNode = mix(float(0.62), float(0.85), cling); m.metalnessNode = float(0);
  const g = fract(p.add(0.5)).sub(0.5).div(w.mul(1.4)).clamp(-1, 1), near = smoothstep(0.35, 0.06, max(px.x, px.y)); m.normalNode = perturb(vec3(g.x.add(g.y), g.x.sub(g.y), 0).mul(-0.55).mul(near)); m.aoNode = float(0.9).sub(sn.x.mul(0.25)); return m;
}

// ---- snow heaped around the feet: same albedo, light response and world-space grain as the slope, so there is no seam --------------------------------
function feetMaterial(ctx) {
  const m = new SnowMaterial({ wrap: 0.16 }); m.name = 'pisteFeet'; const { snowSmooth, snowClump, noise } = ctx.detail, P = positionWorld, d = length(positionView), q = P.xz, g2 = inst().yz, foot = smoothstep(0.075, 0.005, positionGeometry.y).toVar('ff'), N = normalize(mix(normalize(normalWorldGeometry), normalize(vec3(g2.x.negate(), 1, g2.y.negate())), foot.mul(0.9))); const near = smoothstep(16, 2, d), mid = smoothstep(60, 10, d), heap = smoothstep(0.0, 0.07, positionGeometry.y); // the rim takes the light of the slope it runs into
  const w = triWeights(normalWorldGeometry, 4).toVar('fw'), c1 = triSample(snowClump, P, w, 1.55).z, g = triGradient(snowSmooth, P, w, 2.3, 0.22).add(triGradient(snowClump, P, w, 1.55).mul(heap.mul(0.42).add(0.12)).mul(mid)).add(triGradient(snowClump, P.add(0.21), w, 0.43).mul(heap.mul(0.42).add(0.10)).mul(near));
  m.normalNode = normalize(cameraViewMatrix.mul(vec4(normalize(N.sub(g)), 0)).xyz); const tone = texture(noise, q.div(31)).r.mul(0.6).add(texture(noise, q.div(6.3)).a.mul(0.4)).sub(0.5); m.colorNode = vec3(...SNOW_ALBEDO).mul(tone.mul(0.07).add(1)); m.roughnessNode = mix(float(0.66), float(0.8), heap);
  m.maskNode = smoothstep(0.004, 0.034, positionGeometry.y.add(texture(noise, q.div(0.9)).r.sub(0.5).mul(0.03))).greaterThan(dither().mul(0.96).add(0.02)); // melts into the slope
  m.aoNode = mix(attribute('m4', 'vec4').x, float(1), foot).mul(c1.sub(0.5).mul(heap.mul(0.6)).add(1).clamp(0.6, 1.1)).mul(ballOcclusion(P, normalWorldGeometry)); return m;
}

// ---- instancing --------------------------------------------------------------------------------------------------------------------------------------------
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0).setPosition(0, -1e4, 0);
/** One draw call. Slots never move (three finds last frame's matrix by slot), the lowest free one is taken first so the drawn range stays short; an empty pool is not drawn at all */
class Pool {
  constructor(parent, name, geometry, material, max, shadow) {
    this.data = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); geometry.setAttribute('inst', this.data); const m = this.mesh = new THREE.InstancedMesh(geometry, material, max); m.name = 'piste:' + name; m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < max; i++) m.setMatrixAt(i, HIDE); m.count = 0; m.visible = false; this.taken = new Uint8Array(max); this.max = max; this.live = 0; parent.add(m);
  }
  alloc(matrix, seed, variant, lit) { const i = this.taken.indexOf(0); if (i < 0) return -1; this.taken[i] = 1; this.live++; this.data.setXYZW(i, seed, variant, lit, 0); this.data.needsUpdate = true; this.set(i, matrix); this._range(); return i; }
  set(i, matrix) { this.mesh.setMatrixAt(i, matrix); this.mesh.instanceMatrix.needsUpdate = true; }
  free(i) { this.taken[i] = 0; this.live--; this.set(i, HIDE); this._range(); }
  _range() { let n = this.max; while (n > 0 && !this.taken[n - 1]) n--; this.mesh.count = n; this.mesh.visible = n > 0; }
}

// ---- the catalogue ------------------------------------------------------------------------------------------------------------------------------------------
const box = (c, h, tag, smash) => ({ type: 'box', c, h, tag, smash }), cyl = (c, r, hh, tag, smash) => ({ type: 'cyl', c, r, hh, tag, smash });
/** along the slope: long low things get a chain of boxes that follows the ground */
const chain = (z0, z1, n, y, hx, hy, tag, smash) => ({ slope }) => Array.from({ length: n }, (_, i) => { const z = lerp(z0, z1, (i + 0.5) / n); return box([0, y + slope * z, z], [hx, hy, Math.abs(z1 - z0) / n / 2], tag, smash); });
// max: pool size. fit: how it meets the slope: up = plumb, shear = plumb posts, foot follows the snow, tilt = lies on it, along = only follows it lengthwise. feet: heaped snow [part, x, z, size, height]
// smash: ball radius from which it gives way. half, mass: rigid body when the ball takes it along
const KINDS = {
  floodPole: { max: 14, parts: ['floodPole'], fit: 'up', lean: 0.006, feet: [['mound2', 0, 0, 0.85, 1]], cols: [cyl([0, 3, 0], 0.13, 3, 'post')] },
  snowGun: { max: 6, parts: ['snowGun'], fit: 'up', lean: 0, feet: [['mound2', 0, 0, 1.15, 1], ['mound', 0.6, 0.1, 0.7, 0.8], ['mound', -1.98, 1.12, 0.8, 1]], cols: [cyl([0, 1.05, 0], 0.27, 1.05, 'post'), box([0.6, 0.9, 0.1], [0.25, 0.9, 0.17], 'wall'), cyl([-1.98, 0.42, 1.12], 0.17, 0.42, 'post')] },
  marker: { max: 200, parts: ['marker'], fit: 'up', lean: 0.055, sink: 0.10, feet: [['tuft', 0, 0, 0.24, 0.55]], cols: [cyl([0, 0.95, 0], 0.03, 0.95, 'post', 0.2)], half: [0.03, 1.02, 0.03], mass: 1.6 },
  net: { max: 72, parts: ['netPosts', 'net'], fit: 'shear', reach: 1.5, lean: 0, feet: [['drift', 0, 0, 1.0, 0.9]], cols: [box([0, 0.62, 0.05], [1.5, 0.62, 0.08], 'fence', 0.5)], half: [1.5, 0.93, 0.07], mass: 8 },
  banner: { max: 20, parts: ['banner'], fit: 'shear', reach: 1.5, lean: 0, feet: [['drift', 0, -0.16, 0.95, 0.8]], cols: [box([0, 0.55, 0], [1.58, 0.55, 0.27], 'fence', 0.7)], half: [1.58, 0.55, 0.27], mass: 13 },
  signRound: { max: 14, parts: ['signRound'], fit: 'up', lean: 0.03, feet: [['mound', 0, 0, 0.55, 0.9]], cols: [cyl([0, 1.3, 0], 0.15, 1.3, 'post', 0.36)], half: [0.33, 1.33, 0.12], mass: 8 },
  signTriangle: { max: 14, parts: ['signTriangle'], fit: 'up', lean: 0.03, feet: [['mound', 0, 0, 0.55, 0.9]], cols: [cyl([0, 1.3, 0], 0.15, 1.3, 'post', 0.36)], half: [0.40, 1.33, 0.12], mass: 8 },
  signArrow: { max: 14, parts: ['signArrow'], fit: 'up', lean: 0.03, feet: [['mound', 0, 0, 0.55, 0.9]], cols: [cyl([0, 1.3, 0], 0.15, 1.3, 'post', 0.36)], half: [0.52, 1.33, 0.12], mass: 8.5 },
  crate: { max: 48, parts: ['crate'], fit: 'tilt', reach: 0.5, sink: 0.05, feet: [['mound2', 0.06, 0.08, 0.80, 0.52]], cols: [box([0, 0.36, 0], [0.46, 0.36, 0.37], 'furniture', 0.42)], half: [0.46, 0.36, 0.37], mass: 11 },
  bale: { max: 48, parts: ['bale'], fit: 'tilt', reach: 0.5, sink: 0.05, feet: [['mound2', -0.05, 0.06, 0.95, 0.52]], cols: [box([0, 0.32, 0], [0.60, 0.32, 0.31], 'furniture', 0.5)], half: [0.60, 0.32, 0.31], mass: 14 },
  rail: { max: 10, parts: ['rail'], fit: 'along', reach: 2.6, feet: [['mound', 0, 2.95, 0.75, 0.8], ['tuft', 0, 1.9, 0.5, 0.5], ['tuft', 0, 0, 0.5, 0.5], ['tuft', 0, -1.9, 0.5, 0.5]], cols: chain(2.5, -3.0, 5, 0.36, 0.14, 0.22, 'furniture', 0.95) },
  box: { max: 10, parts: ['box'], fit: 'along', reach: 2.4, feet: [['runin', 0, 0, 1, 1], ['drift', 0, -2.55, 0.5, 0.7]], cols: chain(2.0, -2.6, 4, 0.20, 0.33, 0.20, 'furniture') },
  liftPylon: { max: 8, parts: ['liftPylon'], fit: 'up', lean: 0, feet: [['mound2', 0, 0, 1.45, 1.1]], cols: [cyl([0, 1.2, 0], 0.60, 1.2, 'post'), cyl([0, 7, 0], 0.36, 5, 'post')] },
  chair: { max: 32, parts: ['chair'], fit: 'up', lean: 0, hang: true, feet: [], cols: [box([0, -2.75, 0.05], [1.12, 0.45, 0.42], 'furniture')] },
  bench: { max: 28, parts: ['bench'], fit: 'up', lean: 0.012, sink: 0.05, feet: [['drift', 0, -0.05, 0.60, 0.55]], cols: [box([0, 0.25, 0], [0.83, 0.25, 0.25], 'furniture', 0.42), box([0, 0.68, 0.27], [0.83, 0.20, 0.06], 'furniture', 0.42)], half: [0.83, 0.45, 0.28], mass: 14 },
  trashBin: { max: 16, parts: ['trashBin'], fit: 'up', lean: 0.02, sink: 0.04, feet: [['mound', 0, 0, 0.62, 0.75]], cols: [cyl([0, 0.55, 0], 0.28, 0.55, 'furniture', 0.34)], half: [0.27, 0.55, 0.27], mass: 9 }
};
const SIGNS = ['signRound', 'signTriangle', 'signArrow'], SKIN = { signRound: 'sign', signTriangle: 'sign', signArrow: 'sign', crate: 'wood', bale: 'wood', bench: 'wood', trashBin: 'wood', net: 'net', tuft: 'feet', runin: 'feet', mound: 'feet', mound2: 'feet', drift: 'feet' }, NO_SHADOW = new Set(['tuft', 'mound', 'mound2', 'drift', 'runin']);
const FEET_MAX = { tuft: 230, runin: 10, mound: 90, mound2: 130, drift: 130 };

export async function createPiste(ctx) {
  const g = await ctx.loadMeshes('groomer_piste'), meta = g.meta, root = new THREE.Group(); root.name = 'piste'; root.matrixAutoUpdate = false; ctx.scene.add(root); const gains = makeGains(); gains.array[8] = 7; gains.array[6] = 1.2;
  const prints = canvasTexture(1024, 512, drawPrints, 'signPrints'), straw = canvasTexture(1024, 1024, drawStraw, 'straw', THREE.SRGBColorSpace), seed = inst().x;
  const mats = { metal: machineMaterial(ctx, { gains, seed, gate: inst().z, skin: metalSkin(), name: 'pisteMetal' }), wood: machineMaterial(ctx, { gains, seed, skin: woodSkin(ctx, straw), name: 'pisteWood' }), sign: machineMaterial(ctx, { gains, seed, skin: signSkin(ctx, prints), name: 'pisteSign' }), net: netMaterial(ctx), feet: feetMaterial(ctx) };
  const pools = {}; const pool = (name, max) => (pools[name] = new Pool(root, name, g[name], mats[SKIN[name] || 'metal'], max, !NO_SHADOW.has(name))); for (const K of Object.values(KINDS)) for (const p of K.parts) pool(p, K.max); for (const p in FEET_MAX) pool(p, FEET_MAX[p]);

  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), E = new THREE.Euler(), S = new THREE.Vector3(), E3 = new THREE.Vector3(); let count = 0;
  /** rotation that meets a slope rising by gx, gz per metre in world x and z */
  const stand = (out, fit, yaw, gx, gz) => {
    const C = Math.cos(yaw), s = Math.sin(yaw), sx = gx * C - gz * s, sz = gx * s + gz * C; X.set(C, 0, -s); Y.set(0, 1, 0); Z.set(s, 0, C);
    if (fit === 'shear') X.y = sx; else if (fit === 'along') { Z.y = sz; Z.normalize(); Y.crossVectors(Z, X); } else if (fit === 'tilt') { Z.y = sz; Z.normalize(); X.y = sx; Y.crossVectors(Z, X).normalize(); X.crossVectors(Y, Z); } return out.makeBasis(X, Y, Z);
  };
  class Prop {
    constructor(kind) { this.kind = kind; this.slots = []; this.feet = []; this.colliders = []; this.size = 1; this.light = null; this.gun = null; }
    /** moves the prop itself, e.g. when the ball has knocked it over: matrix of its ground point. The snow at its foot stays where it is */
    setMatrix(m) { M2.copy(m).scale(S.setScalar(this.size)); for (const [p, i] of this.slots) p.set(i, M2); if (this.light) this.off(); }
    off() { this.light?.glows.forEach(h => h.remove()); if (this.light?.lamp) ctx.lamps.remove(this.light.lamp); this.light = null; if (this.gun) ctx.fx?.plume?.(this.gun, null); this.gun = null; }
    remove() { this.off(); for (const [p, i] of this.slots) p.free(i); for (const [p, i] of this.feet) p.free(i); this.slots.length = this.feet.length = 0; }
  }
  /** Puts a prop on the snow. y = ground height under it (chair: height of the rope it hangs from). Returns null when its pool is empty.
   *  turn: how far the lamps of a floodPole swing from yaw towards the uphill side, radians.
   *  Handle: { kind, colliders, dynamic?: { half, mass }, setMatrix(m4), remove() } */
  function place(kind, x, y, z, { yaw = 0, scale = 1, seed = 1, lit = true, snow = true, turn = 0.65 } = {}) {
    const key = kind === 'sign' ? SIGNS[Math.abs(Math.round(seed)) % 3] : kind, K = KINDS[key]; if (!K) return null; if (K.parts.some(p => pools[p].live >= pools[p].max)) return null;
    const R = rng(Math.abs(Math.round(seed * 31)) + key.length * 977 + 5), h = new Prop(kind), e = (K.reach || 0.7) * scale; h.size = scale; let gx = 0, gz = 0; const G = ctx.groundAt; const onSnow = !K.hang && G && Math.abs(G(x, z) - y) < 1.2; if (onSnow) { gx = (G(x + e, z) - G(x - e, z)) / (2 * e); gz = (G(x, z + e) - G(x, z - e)) / (2 * e); }
    if (onSnow && K.fit === 'shear') { const C = Math.cos(yaw) * e, s = -Math.sin(yaw) * e, a = G(x - C, z - s), b = G(x + C, z + s), k = (b - a) / (2 * e); y += (a + b) / 2 - G(x, z); gx = k * Math.cos(yaw); gz = -k * Math.sin(yaw); } // ends exactly on the snow, so neighbouring segments meet
    if (key === 'floodPole' && gx * gx + gz * gz > 1e-4) { const q = Math.atan2(-gx, -gz) - yaw, d = Math.atan2(Math.sin(q), Math.cos(q)); yaw += Math.sign(d) * Math.min(Math.abs(d), turn); } // the cluster looks a little uphill, towards whoever comes down
    stand(M, K.fit, yaw, gx, gz); if (K.lean) M.multiply(M2.makeRotationFromEuler(E.set((R() - 0.5) * 2 * K.lean, 0, (R() - 0.5) * 2 * K.lean))); M.scale(S.setScalar(scale)); M.setPosition(x, y - (K.sink || 0) * scale * (0.7 + 0.6 * R()), z); const id = R(), variant = Math.floor(R() * 12);
    for (const p of K.parts) h.slots.push([pools[p], pools[p].alloc(M, id, variant, lit ? 1 : 0)]);
    if (key === 'floodPole') { const c = X.fromArray(meta.lamp).applyMatrix4(M), d = Z.set(0, -0.66, -0.75).transformDirection(M); h.light = { glows: [], lamp: null }; if (lit) { for (const k of [-0.45, 0.45]) { const q = E3.set(meta.lamp[0] + k, meta.lamp[1], meta.lamp[2]).applyMatrix4(M); h.light.glows.push(ctx.glows.add([q.x, q.y, q.z], [1, 0.60, 0.23], 3.7, 0.72)); } h.light.lamp = ctx.lamps.add({ pos: c.clone().addScaledVector(d, 1.6 * scale), color: [1, 0.74, 0.40], power: 34, range: 36, dir: d.clone(), cone: -0.3 }); } }
    if (key === 'snowGun' && lit) { h.gun = 'gun' + count++; const p = X.fromArray(meta.muzzle).applyMatrix4(M).toArray(), d = Z.fromArray(meta.aim).transformDirection(M).toArray(); ctx.fx?.plume?.(h.gun, { pos: p, dir: d, speed: 10, size: 1.2, rate: 26, dirt: 0.24 }); } // few puffs with a touch of dirt: torn, beige haze in the flood light as in the clip
    if (snow && onSnow) { const C = Math.cos(yaw), s = Math.sin(yaw); for (const [p, lx, lz, r, hy] of K.feet) { const wx = x + (lx * C + lz * s) * scale, wz = z + (-lx * s + lz * C) * scale, exact = p === 'runin', k = r * scale * (exact ? 1 : 0.9 + 0.2 * R()), spin = exact ? yaw : p === 'drift' ? yaw + (R() < 0.5 ? Math.PI : 0) : R() * 6.283; if (pools[p].live >= pools[p].max) continue; stand(M, exact ? K.fit : 'tilt', spin, gx, gz).scale(S.set(k, k * hy * (exact ? 1 : 0.8 + 0.4 * R()), k)); M.setPosition(wx, G(wx, wz) + 0.004, wz); h.feet.push([pools[p], pools[p].alloc(M, R(), gx, gz)]); } }
    const C = Math.cos(yaw), s = Math.sin(yaw); h.colliders = typeof K.cols === 'function' ? K.cols({ slope: gx * s + gz * C }) : K.cols; if (K.half) h.dynamic = { half: K.half.map(v => v * scale), mass: K.mass * scale ** 3 }; return h;
  }

  /** Rope through the given points (e.g. meta.cable of every pylon), hanging a little between them. Returns { object, at(i, t) -> { pos, yaw }, remove() }: at() gives the spot for a chair on span i, t 0..1 */
  function liftCable(points, { sag = 0.014, radius = 0.024 } = {}) {
    const P = points.map(p => (p.isVector3 ? p.clone() : new THREE.Vector3(...p))), at = (i, t) => { const a = P[i], b = P[i + 1], v = a.clone().lerp(b, t); v.y -= 4 * t * (1 - t) * a.distanceTo(b) * sag; return { pos: v, yaw: Math.atan2(a.x - b.x, a.z - b.z) }; };
    const line = []; for (let i = 0; i + 1 < P.length; i++) { const n = Math.max(6, Math.ceil(P[i].distanceTo(P[i + 1]) / 4)); for (let k = i ? 1 : 0; k <= n; k++) line.push(at(i, k / n).pos); } const n = line.length, m = 5, pos = new Float32Array(n * m * 3), nor = new Float32Array(n * m * 3), c4 = new Uint8Array(n * m * 4), m4 = new Uint8Array(n * m * 4), k4 = new Uint8Array(n * m * 4), ix = [], o = line[0].clone();
    for (let i = 0; i < n; i++) { X.subVectors(line[Math.min(i + 1, n - 1)], line[Math.max(i - 1, 0)]).normalize(); Z.set(0, 1, 0).cross(X).normalize(); Y.crossVectors(X, Z); for (let j = 0; j < m; j++) { const a = (j / m) * 6.2832 + 0.94, u = Math.cos(a), v = Math.sin(a), k = i * m + j; for (let q = 0; q < 3; q++) { const d = Z.getComponent(q) * u + Y.getComponent(q) * v; nor[k * 3 + q] = d; pos[k * 3 + q] = line[i].getComponent(q) - o.getComponent(q) + d * radius; } c4.set([96, 96, 98, 120], k * 4); m4.set([240, 150, 60, 0], k * 4); k4.set([120, 0, 0, 0], k * 4); if (i + 1 < n) { const b = i * m + ((j + 1) % m); ix.push(k, b, k + m, b, b + m, k + m); } } }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); for (const [k, a] of [['c4', c4], ['m4', m4], ['k4', k4]]) geo.setAttribute(k, new THREE.BufferAttribute(a, 4, true)); geo.setIndex(ix); geo.setAttribute('inst', new THREE.InstancedBufferAttribute(new Float32Array([0.37, 0, 1, 0]), 4));
    const mesh = new THREE.InstancedMesh(geo, mats.metal, 1); mesh.name = 'piste:cable'; mesh.castShadow = false; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.setMatrixAt(0, M.makeTranslation(o.x, o.y, o.z)); root.add(mesh); return { object: mesh, at, remove() { root.remove(mesh); geo.dispose(); mesh.dispose(); } }; // instanced like everything else: no extra pipeline
  }
  return { kinds: ['floodPole', 'snowGun', 'marker', 'net', 'banner', 'sign', ...SIGNS, 'crate', 'bale', 'rail', 'box', 'liftPylon', 'chair', 'bench', 'trashBin'], place, liftCable, group: root, meta, pools };
}
