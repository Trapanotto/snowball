// Mountain backdrop. Nothing here is painted: an eroded landscape (tools/sculpt/mountains.mjs) is planted with about two million real spruces and
// photographed once at start-up into three supersampled panoramas, which are then shown on displaced shells around the camera.
// So silhouettes, clearing edges and tree lines are made of actual trees, there is nothing left to alias, and a frame costs three texture reads.
//   far : the massif across the valley 4..13 km     mid : our hills 1.5..3.9 km     near : steep slopes 0.43..1.5 km
import * as THREE from 'three/webgpu';
import { Fn, uniform, texture, attribute, vec2, vec3, vec4, float, uint, mix, smoothstep, sin, cos, log, pow, exp, max, min, abs, length, normalize, dot, step, select, fract, floor, varying, hash, instanceIndex, positionGeometry, normalGeometry, positionLocal, frontFacing, uv, cameraViewMatrix, cameraProjectionMatrix, instancedBufferAttribute, viewport, screenSize, If, Discard } from 'three/tsl';
import { clamp, lerp, smooth, rng } from '../core/math.js';
import { once } from '../core/programs.js';
import { get } from '../core/meshio.js';

const RAD = Math.PI / 180, tand = e => Math.tan(e * RAD), CLEAR = 0.4;
// radiance of the three ingredients, measured on the reference: snow under blue-hour sky, spruce forest, in-scattered air (low / towards the crest)
export const LOOK = { snow: [0.104, 0.245, 0.462], forest: [0.0011, 0.0068, 0.031], air: [0.0012, 0.079, 0.39], airHigh: [0.044, 0.182, 0.425] };

// ---- data ---------------------------------------------------------------------------------------------------------------
async function loadMaps() {
  const res = await get(`${import.meta.env?.BASE_URL ?? './'}mesh/mountains.bin`);
  const raw = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()), hl = new DataView(raw.buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + hl))), out = { meta: head.meta };
  for (const [name, m] of Object.entries(head.maps)) {
    const { W, H } = m, n = W * H, b = raw.subarray(4 + hl + m.off), wide = m.bits > 8, q = new Int32Array(n), a = new Float32Array(n), k = (m.hi - m.lo) / (2 ** m.bits - 1);
    for (let j = 0, c = 0; j < H; j++) for (let i = 0; i < W; i++, c++) { const z = wide ? b[c] | (b[n + c] << 8) : b[c], e = z & 1 ? -((z + 1) >> 1) : z >> 1; q[c] = e + (i && j ? q[c - 1] + q[c - W] - q[c - W - 1] : i ? q[c - 1] : j ? q[c - W] : 0); a[c] = m.lo + q[c] * k; }
    out[name] = { W, H, data: a };
  }
  return out;
}
/** polar map: CPU sampling + the two textures the bake reads (height, gradient along azimuth and radius, sky view | forest code) */
class Terrain {
  constructor(maps, name, log) {
    const g = maps.meta[name], h = maps[name + 'H'], f = maps[name + 'F'], s = maps[name + 'S']; Object.assign(this, g, { log, W: h.W, H: h.H, h: h.data, wrap: g.a1 - g.a0 > 359 }); this.span = log ? Math.log(g.r1 / g.r0) : g.r1 - g.r0;
    const { W, H } = this, px = new Uint16Array(W * H * 4), F = THREE.DataUtils.toHalfFloat, sx = s.W / W, sy = s.H / H, da = ((g.a1 - g.a0) * RAD) / W;
    for (let j = 0; j < H; j++) { const r = this.rad(j), rj = this.rad(Math.min(H - 1, j + 1)) - this.rad(Math.max(0, j - 1)); for (let i = 0; i < W; i++) { const o = j * W + i, l = this.wrap ? (i + W - 1) % W : Math.max(0, i - 1), q = this.wrap ? (i + 1) % W : Math.min(W - 1, i + 1); const z = this.h[o]; px[o * 4] = F(z); px[o * 4 + 1] = F((this.h[j * W + q] - this.h[j * W + l]) / (2 * da * r)); px[o * 4 + 2] = F((this.h[Math.min(H - 1, j + 1) * W + i] - this.h[Math.max(0, j - 1) * W + i]) / rj); px[o * 4 + 3] = F(s.data[Math.min(s.H - 1, (j * sy) | 0) * s.W + Math.min(s.W - 1, (i * sx) | 0)]); } }
    const mk = (d, w, hh, fmt, type, mips) => { const t = new THREE.DataTexture(d, w, hh, fmt, type); t.wrapS = this.wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; t.generateMipmaps = !!mips; t.needsUpdate = true; return t; };
    this.tex = mk(px, W, H, THREE.RGBAFormat, THREE.HalfFloatType); const fb = new Uint8Array(f.W * f.H); for (let i = 0; i < fb.length; i++) fb[i] = Math.round(f.data[i]) * 17; this.forest = mk(fb, f.W, f.H, THREE.RedFormat, THREE.UnsignedByteType, true);
  }
  rad(j) { return this.log ? this.r0 * Math.exp(((j + 0.5) / this.H) * this.span) : this.r0 + ((j + 0.5) / this.H) * this.span; }
  height(a, r) { const { W, H, h } = this; let x = ((a - this.a0) / (this.a1 - this.a0)) * W - 0.5; const y = clamp(((this.log ? Math.log(r / this.r0) : r - this.r0) / this.span) * H - 0.5, 0, H - 1.001); if (!this.wrap) x = clamp(x, 0, W - 1.001); const i = Math.floor(x), j = Math.floor(y), t = x - i, u = y - j, i0 = ((i % W) + W) % W, i1 = (i0 + 1) % W; return lerp(lerp(h[j * W + i0], h[j * W + i1], t), lerp(h[(j + 1) * W + i0], h[(j + 1) * W + i1], t), u); }
}

// ---- trees for the camera ---------------------------------------------------------------------------------------------------
/** spruce of height 1: whorls of drooping, ragged branches. attribute shade = (snow load, light reaching it) */
function spruce(tiers, spikes, seed, R = 0.15) {
  const r = rng(seed), pos = [], nor = [], shd = []; const tri = (...v) => { for (const [x, y, z, s, a] of v) { pos.push(x, y, z); const l = Math.hypot(x, z) || 1; nor.push((x / l) * 0.62, 0.78, (z / l) * 0.62); shd.push(s, a); } };
  for (let k = 0; k < tiers; k++) {
    const t = k / tiers, y0 = 0.05 + 0.95 * t, rad = R * Math.pow(1 - t * 0.965, 0.92) * (1 + 0.22 * (r() - 0.5)), rise = (1.05 / tiers) * (1.7 - 0.5 * t), a0 = r() * 6.28, top = [0, Math.min(1, y0 + rise), 0, 0.25, 0.3 + 0.65 * t]; const rim = [];
    for (let i = 0; i < spikes; i++) { const tip = 0.74 + 0.5 * r(), a = a0 + ((i + 0.35 * (r() - 0.5)) / spikes) * 6.283, b = a + 3.1416 / spikes, d = rad * tip, e = rad * (0.42 + 0.2 * r()); const load = r() < 0.22 ? 0.1 : 0.45 + 0.55 * r(); rim.push([Math.cos(a) * d, y0 - rad * (0.28 + 0.35 * r()), Math.sin(a) * d, load, 0.55 + 0.45 * t + 0.12 * r()], [Math.cos(b) * e, y0 + rad * 0.12, Math.sin(b) * e, load * 0.5, 0.2 + 0.4 * t]); }
    for (let i = 0; i < rim.length; i++) tri(top, rim[(i + 1) % rim.length], rim[i]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('shade', new THREE.Float32BufferAttribute(shd, 2)); return g;
}
const grid = (nx, ny) => { const p = new Float32Array((nx + 1) * (ny + 1) * 3), ix = new Uint32Array(nx * ny * 6); let o = 0; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { p[o++] = i / nx; p[o++] = j / ny; o++; } o = 0; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; ix.set([a, a + 1, b + 1, a, b + 1, b], o); o += 6; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g; };

// ---- the bake -----------------------------------------------------------------------------------------------------------------
// Texel layout: r = light on snow, g = light on foliage and rock, b = share of air in front of it, a = coverage. All premultiplied, so filtering and mips stay exact.
class Baker {
  constructor(ctx, grid) {
    this.renderer = ctx.renderer; this.grid = grid; const detail = ctx.detail; const u = this.u = { map: uniform(new THREE.Vector4()), log: uniform(0), proj: uniform(new THREE.Vector2(1, 1)), view: uniform(new THREE.Vector2()), rr: uniform(new THREE.Vector2()), tile: uniform(new THREE.Vector4()), haze: uniform(new THREE.Vector4()), far: uniform(0), treeH: uniform(24), crown: uniform(0.2), texel: uniform(0.001) };
    const H = (this.H = texture(new THREE.DataTexture(new Uint8Array(4), 1, 1))), FO = (this.F = texture(new THREE.DataTexture(new Uint8Array(4), 1, 1)));
    const muv = (a, r) => vec2(a.sub(u.map.x).mul(u.map.y), mix(r.sub(u.map.z), log(max(r, 1).div(u.map.z)), u.log).mul(u.map.w));
    const smp = q => H.sample(q).level(0), dens = q => FO.sample(q).level(0).r.mul(15).sub(1).div(14); // 0 open .. 1 dense
    // cubic B-spline height from 4 bilinear reads: no facets on the snow fields
    const smoothH = Fn(([q]) => { const sz = vec2(H.size(0)); const p = q.mul(sz).sub(0.5), i = floor(p), f = p.sub(i); const w = k => { const o = f.oneMinus(); return k === 0 ? o.mul(o).mul(o).div(6) : k === 1 ? f.mul(f).mul(f.mul(3).sub(6)).add(4).div(6) : k === 2 ? o.mul(o).mul(o.mul(3).sub(6)).add(4).div(6) : f.mul(f).mul(f).div(6); }; const w0 = w(0), w1 = w(1), w2 = w(2), w3 = w(3), a = w0.add(w1), b = w2.add(w3); const c0 = i.sub(0.5).add(w1.div(a)).div(sz), c1 = i.add(1.5).add(w3.div(b)).div(sz); return smp(vec2(c0.x, c0.y)).x.mul(a.x).mul(a.y).add(smp(vec2(c1.x, c0.y)).x.mul(b.x).mul(a.y)).add(smp(vec2(c0.x, c1.y)).x.mul(a.x).mul(b.y)).add(smp(vec2(c1.x, c1.y)).x.mul(b.x).mul(b.y)); });
    const pu = a => { const t = a.mul(u.proj.x); return t.mul(u.proj.y.sub(t.mul(t).mul(u.proj.y.sub(1)))).mul(0.5).add(0.5); };
    const clip = (a, h, r) => vec4(pu(a).sub(u.tile.z).div(u.tile.w).mul(2).sub(1), h.div(r).sub(u.view.x).mul(u.view.y).mul(2).sub(1), r.sub(u.rr.x.mul(0.96)).div(u.rr.y.mul(1.05).sub(u.rr.x.mul(0.96))), 1);
    const noise = (p, c = 'r') => texture(detail.noise, p)[c];
    // air: grows with distance and, on the massif, towards the crest where thin cloud hangs; mist pools in the valley
    const air = (h, r, w) => { const band = noise(vec2(w.x.div(5200), h.div(900))).sub(0.5); const farA = u.haze.x.add(smoothstep(-350, 1050, h.add(band.mul(500))).mul(u.haze.y)).add(exp(h.add(470).div(-70).min(0)).mul(noise(w.div(2900)).mul(1.6).sub(0.45).clamp(0, 1)).mul(u.haze.z)); const nearA = exp(r.mul(u.haze.w).negate()).oneMinus(); return mix(nearA, farA, u.far).clamp(0, 0.96); };
    const world = (a, r) => { const t = a.mul(RAD); return vec2(sin(t).mul(r), cos(t).mul(r).negate()); };
    const glow = -0.33; // azimuth of the last light (radians): slopes turned towards it are a little brighter
    const skyLight = (nl, ny, nr, a) => { const t = a.mul(RAD).sub(glow).negate(); return ny.mul(0.62).add(0.38).add(nl.mul(sin(t)).add(nr.mul(cos(t))).mul(0.30)); };

    // ground: snow, forest floor, rock
    const tm = (this.ground = new THREE.NodeMaterial()); tm.name = 'bake:ground'; tm.side = THREE.DoubleSide; const ga = mix(u.tile.x, u.tile.y, positionGeometry.x), gr = u.rr.x.mul(pow(u.rr.y.div(u.rr.x), positionGeometry.y)); const gh = smoothH(muv(ga, gr)); const vP = varying(vec3(ga, gr, gh), 'vPolar');
    tm.vertexNode = clip(ga, gh, gr);
    tm.fragmentNode = Fn(() => {
      const a = vP.x, r = vP.y, h = vP.z, q = muv(a, r), w = world(a, r).toVar(), m = smp(q).toVar(), far = u.far; const d0 = dens(q).max(0).toVar(), d1 = FO.sample(q).level(2.5).r.mul(15).sub(1).div(14).clamp(0, 1);
      const nn = (t, s) => texture(t, w.div(s)).xy.mul(2).sub(1); const bump = mix(nn(detail.snowSmooth, 160).mul(0.10).add(nn(detail.snowSmooth, 47).mul(0.05)), nn(detail.snowSmooth, 900).mul(0.34).add(nn(detail.snowSmooth, 330).mul(0.20)), far);
      const g = m.yz.negate().add(bump).toVar(); const n = normalize(vec3(g.x, 1, g.y)); const E = skyLight(n.x, n.y, n.z, a).mul(m.w).toVar();
      // rock: steep ribs, and short wind-scoured dashes on the crest (there the ground behind drops away); a continuous band would read as an outline from afar
      const rk = noise(w.div(410), 'g').mul(0.5).add(noise(w.div(130), 'r').mul(0.5)), alp = smoothstep(800, 960, h); const up = max(smoothH(muv(a, r.add(70))), smoothH(muv(a, r.add(170)))).sub(h); const crest = smoothstep(44, 6, up.add(noise(w.div(210)).sub(0.5).mul(80))).mul(smoothstep(0.46, 0.56, noise(w.div(1500)).mul(0.6).add(noise(w.div(420), 'g').mul(0.4))));
      const bare = smoothstep(0.385, 0.44, noise(w.div(1500)).mul(0.6).add(noise(w.div(420), 'g').mul(0.4))); // steep faces hold their snow except in patches: the summit stays bright with a few short dark dashes (f_28.00)
      const rock = max(smoothstep(0.835, 0.74, n.y.add(rk.sub(0.42).mul(0.5))).mul(bare), crest).mul(alp).mul(far).mul(0.85);
      const tone = noise(w.div(mix(float(90), float(700), far))).sub(0.5).mul(0.14).add(1); const shadow = d1.mul(0.26).oneMinus().mul(d0.mul(0.93).oneMinus()); const lit = E.mul(tone).mul(shadow); const T = air(h, r, w).toVar(), k = T.oneMinus(); return vec4(lit.mul(rock.oneMinus()).mul(k), lit.mul(rock).mul(1.6).mul(k), T, 1);
    })();

    // trees: every instance finds its own place from hashed grid cells, looks up the land-use map and decides whether it exists
    const fm = (this.tree = new THREE.NodeMaterial()); fm.name = 'bake:trees'; fm.side = THREE.DoubleSide; const ob = k => uniform(new THREE.Vector4()).onObjectUpdate(({ object }, self) => { self.value.copy(object.userData[k]); }); const c = ob('cell'), b = ob('band'); // cell: first column, columns, dAz (deg), dR | band: r0, seed, keep scale, size
    const ic = instanceIndex.mod(uint(c.y)), jc = instanceIndex.div(uint(c.y)); const gi = float(ic).add(c.x), id = uint(gi.add(8192)).mul(uint(4096)).add(jc).add(uint(b.y).mul(uint(16777))); const rn = k => hash(id.add(uint(k * 7919 * 13))); const s = attribute('shade', 'vec2');
    const vS = varying(vec4(0), 'vTree'), vR = varying(vec2(0), 'vTreeR'), vN = varying(vec3(0), 'vTreeN');
    fm.vertexNode = Fn(() => {
      const a = gi.add(rn(1)).mul(c.z).toVar(), r = b.x.add(float(jc).add(rn(2)).mul(c.w)).toVar(); const q = muv(a, r).toVar(), D = dens(q).toVar(), m = smp(q).toVar(); const edge = FO.sample(q).level(3).r.mul(15).sub(1).div(14).clamp(0, 1);
      const alive = step(rn(3), D.mul(1.06).mul(r.div(b.z))).mul(step(0.02, D)).mul(step(u.rr.x, r)).mul(step(r, u.rr.y)); const w = world(a, r).toVar(); const stand = noise(w.div(620)).toVar(); // stands of different age
      const big = rn(4).mul(rn(4)).mul(0.75).add(0.62).mul(stand.sub(0.5).mul(0.7).add(1)).mul(mix(mix(float(0.62), float(0.26), u.far), float(1), smoothstep(0.25, 0.85, edge.min(D)))) /* across the valley only bushes stand at the rim of a meadow: full grown trees would nibble the thin strokes into blobs */; const H0 = u.treeH.mul(big).mul(b.w).mul(alive).toVar(); const fat = rn(5).mul(0.5).add(0.8);
      const yaw = rn(6).mul(6.283), cy = cos(yaw), sy = sin(yaw), p = positionGeometry; const x = p.x.mul(cy).sub(p.z.mul(sy)).mul(fat), z = p.x.mul(sy).add(p.z.mul(cy)).mul(fat); const lean = rn(7).sub(0.5).mul(0.07).mul(p.y);
      const lx = x.add(lean).mul(H0), lz = z.mul(H0), ly = p.y.mul(H0), R2 = r.add(lz); const nx = normalGeometry.x.mul(cy).sub(normalGeometry.z.mul(sy)), nz = normalGeometry.x.mul(sy).add(normalGeometry.z.mul(cy)); const h0 = smoothH(q).sub(0.8);
      // light sinks into the canopy; margins and single trees are lit further down
      const deep = mix(float(0.55), float(0.07), smoothstep(0.35, 0.95, edge)); const canopy = mix(deep, float(1), smoothstep(0.12, 0.92, p.y)); const snowy = smoothstep(0.32, 0.68, noise(w.div(mix(float(820), float(1500), u.far)).add(0.3))).mul(0.95).add(rn(8).mul(0.75)).mul(smoothstep(-500, 900, h0).mul(0.6).add(0.6));
      const relief = m.w.mul(m.w).mul(skyLight(m.y.negate().mul(2.6), float(0.7), m.z.negate().mul(2.6), a)).mul(noise(w.div(310), 'g').mul(0.7).add(0.62)).clamp(0.08, 1.8); vS.assign(vec4(s.x.mul(snowy).clamp(0, 1), s.y.mul(canopy).mul(relief), rn(9).mul(0.7).add(0.65), 0)); vR.assign(vec2(h0.add(ly), r)); vN.assign(vec3(nx, normalGeometry.y, nz)); const cp = clip(a.add(lx.div(r).div(RAD)), h0.add(ly), R2); return mix(vec4(-3, -3, 0, 1), cp, step(0.01, alive));
    })();
    fm.fragmentNode = Fn(() => { const a = u.tile.x, n = normalize(vN); const E = skyLight(n.x, n.y, n.z, a).mul(vS.y).mul(select(frontFacing, float(1), float(0.35))); const sn = vS.x.mul(select(frontFacing, float(1), float(0.1))).mul(u.crown); const T = air(vR.x, vR.y, vec2(a.mul(150), vR.y)), k = T.oneMinus(); return vec4(E.mul(sn).mul(k), E.mul(sn.oneMinus()).mul(vS.z).mul(k), T, 1); })();
    this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.quad = new THREE.QuadMesh();
  }
  /** L: { map: Terrain, half (deg), curve, W, H, v0, v1, r0, r1, bands: [{ r0, r1, area, geo, size }], haze, treeH, tiles } */
  bake(L) {
    const { u, renderer: R, scene } = this, M = L.map, SS = 2, TW = L.W / L.tiles; 
    const ms = new THREE.RenderTarget(TW * SS, L.H * SS, { samples: 4, type: THREE.UnsignedByteType, generateMipmaps: false }); ms.texture.minFilter = ms.texture.magFilter = THREE.LinearFilter;
    const out = new THREE.RenderTarget(L.W, L.H, { depthBuffer: false, type: THREE.UnsignedByteType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); const t = out.texture; t.name = 'panorama:' + L.name; t.wrapS = M.wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.colorSpace = THREE.NoColorSpace;
    const copy = new THREE.NodeMaterial(); copy.name = 'bake:panorama'; copy.depthTest = copy.depthWrite = false; copy.fragmentNode = texture(ms.texture, uv());
    const ground = new THREE.Mesh(this.grid, this.ground); ground.frustumCulled = false;
    const meshes = L.bands.map((b, i) => { const m = new THREE.Mesh(b.geo, this.tree), S = Math.sqrt(b.area); m.frustumCulled = false; m.dA = S / b.r1 / RAD; m.nr = Math.ceil((b.r1 - b.r0) / S); m.userData.cell = new THREE.Vector4(0, 1, m.dA, (b.r1 - b.r0) / m.nr); m.userData.band = new THREE.Vector4(b.r0, i + 1, b.r1, b.size ?? 1); return m; });
    const inv = x => { let lo = -L.half, hi = L.half; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2, q = m / L.half; if (q * (L.curve - q * q * (L.curve - 1)) * 0.5 + 0.5 < x) lo = m; else hi = m; } return (lo + hi) / 2; };
    const prev = R.getRenderTarget(), ac = R.autoClear, cc = R.getClearColor(new THREE.Color()), ca = R.getClearAlpha(); let trees = 0;
    once(() => { trees = 0; u.map.value.set(M.a0, 1 / (M.a1 - M.a0), M.r0, 1 / M.span); u.log.value = M.log ? 1 : 0; u.far.value = M.log ? 0 : 1; u.proj.value.set(1 / L.half, L.curve); u.view.value.set(L.v0, 1 / (L.v1 - L.v0)); u.rr.value.set(L.r0, L.r1); u.haze.value.set(...L.haze); u.treeH.value = L.treeH; u.crown.value = L.crown; this.H.value = M.tex; this.F.value = M.forest; this.quad.material = copy; scene.clear(); scene.add(ground, ...meshes);
    for (let i = 0; i < L.tiles; i++) {
      const a0 = inv(i / L.tiles), a1 = inv((i + 1) / L.tiles); u.tile.value.set(a0, a1, i / L.tiles, 1 / L.tiles);
      for (const m of meshes) { const c0 = Math.floor((a0 - 0.5) / m.dA), n = Math.ceil((a1 - a0 + 1) / m.dA); m.userData.cell.x = c0; m.userData.cell.y = n; m.count = n * m.nr; trees += m.count; }
      R.setClearColor(0x000000, 0); R.autoClear = true; R.setRenderTarget(ms); R.render(scene, this.cam); R.autoClear = false; R.setRenderTarget(out); out.viewport.set(i * TW, 0, TW, L.H); this.quad.render(R);
    }
    R.setRenderTarget(prev); R.autoClear = ac; R.setClearColor(cc, ca); }, () => { ms.dispose(); copy.dispose(); L.cells = trees; }); return t;
  }
}

// ---- display shell ---------------------------------------------------------------------------------------------------------------
/** Displaced shell: every vertex sits at the true distance of what the panorama shows there, so parallax inside a layer is right too.
 *  Two parts: the solid body (no alpha test, the GPU can sort it out for free) and a narrow band along the crest where tree tips are cut out. */
function shell(L, cols, rows) {
  const M = L.map, a0 = -L.half, C = [], N = 220; const pu = a => { const t = a / L.half; return t * (L.curve - t * t * (L.curve - 1)) * 0.5 + 0.5; };
  for (let c = 0; c <= cols; c++) { const a = a0 + (2 * L.half * c) / cols, te = [], rs = []; let m = -9, top = -9; for (let k = 0; k <= N; k++) { const r = M.log ? L.r0 * Math.pow(L.r1 / L.r0, k / N) : lerp(L.r0, L.r1, k / N), h = M.height(a, r), e = h / r; top = Math.max(top, (h + (h > 850 && !M.log ? 14 : L.treeH * 1.7)) / r); if (e > m) { m = e; te.push(e); rs.push(r); } } C.push({ a, te, rs, crest: m, top }); }
  const near = (c, k, f) => { let v = C[c][k]; for (let d = -2; d <= 2; d++) { let i = c + d; if (M.wrap) i = (i + cols) % cols; else i = clamp(i, 0, cols); v = f(v, C[i][k]); } return v; };
  const at = (q, e) => { const { te, rs } = q; if (e <= te[0]) return rs[0]; for (let i = 1; i < te.length; i++) if (e <= te[i]) return lerp(rs[i - 1], rs[i], (e - te[i - 1]) / (te[i] - te[i - 1] || 1)); return rs[rs.length - 1]; };
  const rowsE = [], R = []; for (let c = 0; c <= cols; c++) { const g = near(c, 'crest', Math.min) - 0.0022, t = Math.min(L.v1, near(c, 'top', Math.max) + 0.001), e = []; e.push(-0.62); for (let k = 1; k <= rows; k++) e.push(lerp(L.v0, g, (k - 1) / (rows - 1))); e.push(lerp(g, t, 0.5), t); rowsE.push(e); R.push(e.map((v, k) => (k > rows ? C[c].rs[C[c].rs.length - 1] : at(C[c], v)))); }
  for (let p = 0; p < 2; p++) { const S = R.map(r => r.slice()); for (let c = 0; c <= cols; c++) for (let k = 0; k < rows + 3; k++) { const l = M.wrap ? (c + cols - 1) % cols : Math.max(0, c - 1), q = M.wrap ? (c + 1) % cols : Math.min(cols, c + 1); R[c][k] = Math.exp((Math.log(S[l][k]) + Math.log(S[q][k]) + 2 * Math.log(S[c][k]) + Math.log(S[c][Math.max(0, k - 1)]) + Math.log(S[c][Math.min(rows + 2, k + 1)])) / 6); } } if (M.wrap) R[cols] = R[0];
  const n = (cols + 1) * (rows + 3), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uvs = new Float32Array(n * 2), el = new Float32Array(n), body = [], edge = [];
  for (let c = 0; c <= cols; c++) for (let k = 0; k < rows + 3; k++) { const v = c * (rows + 3) + k, r = R[c][k], a = C[c].a * RAD; pos[v * 3] = Math.sin(a) * r; pos[v * 3 + 1] = rowsE[c][k] * r; pos[v * 3 + 2] = -Math.cos(a) * r; nor[v * 3] = -Math.sin(a); nor[v * 3 + 2] = Math.cos(a); uvs[v * 2] = pu(C[c].a); uvs[v * 2 + 1] = 0; el[v] = rowsE[c][k]; if (c < cols && k < rows + 2) { const q = v + rows + 3; (k < rows ? body : edge).push(v, q, q + 1, v, q + 1, v + 1); } }
  const mk = ix => { const g = new THREE.BufferGeometry(); g.setAttribute('position', P); g.setAttribute('normal', NO); g.setAttribute('uv', U); g.setAttribute('elev', E); g.setIndex(new THREE.BufferAttribute(new Uint32Array(ix), 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2e4); return g; }; const P = new THREE.BufferAttribute(pos, 3), NO = new THREE.BufferAttribute(nor, 3), U = new THREE.BufferAttribute(uvs, 2), E = new THREE.BufferAttribute(el, 1); return [mk(body), mk(edge)];
}

/** Skyline by azimuth for things that mirror the surroundings: u = atan2(x, -z) / 2 pi + 0.5, r = tan(elevation) of our own hills with their trees, g = of the massif (-1 where there is none) */
function skyline(near, far) {
  const N = 512, d = new Uint16Array(N * 2), F = THREE.DataUtils.toHalfFloat; for (let i = 0; i < N; i++) { const a = ((i + 0.5) / N - 0.5) * 360; let e = -1, f = -1; for (let k = 0; k <= 70; k++) { const r = 425 * Math.pow(3300 / 425, k / 70); e = Math.max(e, (near.height(a, r) + 15) / r); } if (Math.abs(a) < 83) for (let k = 0; k <= 60; k++) { const r = 4010 + (12400 - 4010) * (k / 60); f = Math.max(f, far.height(a, r) / r); } d[i * 2] = F(e); d[i * 2 + 1] = F(f); }
  const t = new THREE.DataTexture(d, N, 1, THREE.RGFormat, THREE.HalfFloatType); t.wrapS = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.name = 'mountains:skyline'; t.needsUpdate = true; return t;
}

export async function createMountains(ctx, opts = {}) {
  const t0 = performance.now(); const maps = await loadMaps(), far = new Terrain(maps, 'far', false), near = new Terrain(maps, 'near', true); const t1 = performance.now();
  const lod = [spruce(9, 7, 3), spruce(6, 6, 5, 0.16), spruce(4, 4, 7, 0.17), spruce(2, 4, 9, 0.17), spruce(2, 3, 9, 0.2)]; const bands = (r0, r1, area, geo, k = 1.24) => { const o = []; for (let r = r0; r < r1; r *= k) o.push({ r0: r, r1: Math.min(r1, r * k), area, geo }); return o; };
  const g = grid(560, 420), q = opts.quality ?? 1, W = v => Math.round((v * q) / 256) * 256;
  const layers = [
    { name: 'near', map: near, half: 180, curve: 1.32, W: W(8192), H: 1152, tiles: 8, v0: tand(-16.5), v1: tand(24.5), r0: 425, r1: 1500, treeH: 25, bands: [...bands(425, 880, 36, lod[0]), ...bands(880, 1500, 42, lod[1])], crown: 0.24, haze: [0, 0, 0, 1 / 20000], scale: 1, cols: 480, rows: 26 },
    { name: 'mid', map: near, half: 180, curve: 1.32, W: W(8192), H: 832, tiles: 8, v0: tand(-15), v1: tand(15), r0: 1250, r1: 3300, treeH: 25, bands: [...bands(1250, 2100, 50, lod[2]), ...bands(2100, 3300, 72, lod[3])], crown: 0.26, haze: [0, 0, 0, 1 / 15000], scale: 1.06, cols: 480, rows: 20 },
    { name: 'far', map: far, half: 84, curve: 1, W: W(6144), H: 640, tiles: 6, v0: tand(-7.8), v1: tand(8.9), r0: 4010, r1: 12500, treeH: 24, bands: [...bands(4010, 6400, 92, lod[3], 1.3), ...bands(6400, 8000, 125, lod[3], 1.3), ...bands(8000, 10200, 165, lod[4], 1.3)], crown: 0.17, haze: [0.25, 0.31, 0.24, 0], scale: 0.71, cols: 360, rows: 26 },
  ];
  const baker = new Baker(ctx, g), group = new THREE.Group(); group.name = 'mountains'; group.matrixAutoUpdate = true;
  const u = { snow: uniform(new THREE.Vector3(...LOOK.snow)), forest: uniform(new THREE.Vector3(...LOOK.forest)), air: uniform(new THREE.Vector3(...LOOK.air)), airHigh: uniform(new THREE.Vector3(...LOOK.airHigh)), haze: uniform(0), gain: uniform(1), lights: uniform(1) }, sky = ctx.atmo?.u?.skyGain ?? float(1);
  for (const L of layers) {
    const low = uniform(L.v0), span = uniform(L.v1 - L.v0), hz = uniform({ near: 0.10, mid: 0.24, far: 0.62 }[L.name]), high = uniform(L.name === 'far' ? 1 : 0), crisp = uniform(L.name === 'far' ? 1 : 0), clear = (L.clear = uniform(new THREE.Vector3(1, 1, 1))); // numbers instead of constants: that way all layers share one program
    // everything that only depends on direction is worked out per vertex; a pixel costs one texture read and three multiply-adds
    const tex = (L.tex = baker.bake(L)); const mat = cut => { const m = new THREE.MeshBasicNodeMaterial(); m.name = `mountains:${L.name}${cut ? ':crest' : ''}`; m.fog = false; m.lights = false; m.side = THREE.DoubleSide; const e = positionLocal.y.div(length(positionLocal.xz)), v = float(1).sub(e.sub(low).div(span)); const t = texture(tex, vec2(uv().x, v.min(0.9985))).bias(-0.45).toVar();
      const eV = attribute('elev', 'float'), d = normalize(positionGeometry), skyC = ctx.atmo?.skyColor ? mix(u.airHigh, ctx.atmo.skyColor(vec3(d.x, d.y.max(0.035), d.z)).div(sky), high) : u.airHigh, extra = u.haze.mul(hz), k = extra.oneMinus().mul(u.gain).mul(sky);
      const airV = varying(mix(u.air, skyC, smoothstep(tand(4.4), tand(6.6), eV).mul(high)).mul(k), 'mAir'), addV = varying(vec3(skyC).mul(extra).mul(u.gain).mul(sky), 'mAdd'), sV = u.snow.mul(k).mul(clear), fV = u.forest.mul(k), topV = varying(mix(float(0.92), float(0.62), smoothstep(tand(5.0), tand(6.2), eV)), 'mTop');
      const snow = mix(t.r, smoothstep(0.08, 0.6, t.r).mul(topV), crisp); // across the valley the fields are thin bright strokes and the rocks of the crest dark: the photograph alone blurs both
      const c = sV.mul(snow).add(fV.mul(t.g)).add(airV.mul(t.b)).add(fV.mul(0.2).add(airV.mul(0.012)).mul(t.a.oneMinus())); m.colorNode = vec4((cut ? c.div(t.a.max(0.35)) : c).add(addV), t.a); if (cut) m.alphaTest = 0.5; return m; };
    const [body, edge] = shell(L, L.cols, L.rows); L.mesh = new THREE.Group(); L.mesh.name = L.name; [[body, mat(false)], [edge, mat(true)]].forEach(([geo, m], i) => { const o = new THREE.Mesh(geo, m); o.frustumCulled = false; o.renderOrder = 4 + layers.indexOf(L) * 2 + i; o.name = `mountains:${L.name}:${i}`; L.mesh.add(o); }); L.mesh.scale.setScalar(L.scale); group.add(L.mesh);
  }
  // Village lights: tiny soft points, one draw call. They test the depth at their centre, so a hill or a tree in the foreground hides them.
  const pts = maps.meta.lights, LA = new THREE.InstancedBufferAttribute(new Float32Array(pts.length * 4), 4), LB = new THREE.InstancedBufferAttribute(new Float32Array(pts.length * 4), 4); u.off = uniform(new THREE.Vector3()); u.tip = uniform(new THREE.Vector2(1, 0)); u.time = uniform(0);
  pts.forEach(([a, d, h, pw, rnd, nr], i) => { const t = a * RAD, k = nr ? layers[1].scale : layers[2].scale; LA.setXYZW(i, Math.sin(t) * d, h, -Math.cos(t) * d, k); LB.setXYZW(i, 0.62 + 0.2 * rnd, 0.22 + 0.34 * rnd * rnd, pw, rnd); });
  const lm = new THREE.NodeMaterial(); lm.name = 'mountains:lights'; lm.transparent = true; lm.depthTest = lm.depthWrite = false; lm.blending = THREE.CustomBlending; lm.blendSrc = THREE.OneFactor; lm.blendDst = THREE.OneFactor; lm.blendSrcAlpha = THREE.ZeroFactor; lm.blendDstAlpha = THREE.OneFactor;
  { const A = instancedBufferAttribute(LA, 'vec4'), B = instancedBufferAttribute(LB, 'vec4'), q = varying(positionGeometry.xy.mul(2)), rl = A.xyz.sub(u.off).mul(A.w), rel = vec3(rl.x, rl.y.mul(u.tip.x).add(rl.z.mul(u.tip.y)), rl.z.mul(u.tip.x).sub(rl.y.mul(u.tip.y))), v = cameraViewMatrix.mul(vec4(rel, 0)).xyz, velT = ctx.gfx?.scenePass ? ctx.gfx.scenePass.getTexture('velocity') : null;
    const seen = varying(Fn(() => { if (!velT) return float(1); const c = cameraProjectionMatrix.mul(vec4(v, 1)).toVar(), s = c.xy.div(max(c.w, 0.01)).mul(vec2(0.5, -0.5)).add(0.5).toVar(); let sum = float(0); for (const [x, y] of [[0, 0], [0.7, 0.5], [-0.7, 0.5], [0, -0.9]]) sum = sum.add(step(v.z.negate().mul(0.9), texture(velT, s.add(vec2(x, y).mul(0.0016)).clamp(0.002, 0.998), 0).z)); return sum.div(4).mul(step(1, v.z.negate())); })());
    const col = varying(vec4(1, B.x, B.y, B.z.mul(sin(u.time.mul(B.w.mul(2.5).add(1.4)).add(B.w.mul(40))).mul(0.12).add(0.9))));
    lm.vertexNode = cameraProjectionMatrix.mul(vec4(v.xy.add(positionGeometry.xy.mul(2).mul(length(v)).mul(0.0085)), v.z, 1)); lm.fragmentNode = Fn(() => { const r = length(q); const g = exp(r.mul(r).mul(-34)).mul(1.5).add(exp(r.mul(-7)).mul(0.10)).mul(smoothstep(1, 0.6, r)); return vec4(col.rgb.mul(col.a).mul(g).mul(seen).mul(u.lights), 0); })(); }
  const lights = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), lm); lights.count = pts.length; lights.frustumCulled = false; lights.name = 'mountains:lights'; lights.renderOrder = 1; (ctx.fxScene ?? ctx.scene).add(lights);
  ctx.scene.add(group); const t2 = performance.now(); if (opts.timing) { await ctx.renderer.backend.device.queue.onSubmittedWorkDone(); console.log(`gpu bake done after ${(performance.now() - t1).toFixed(0)} ms, instances ${layers.map(l => l.name + ' ' + (l.cells / 1e6).toFixed(2) + 'M').join(', ')}`); } console.log(`mountains: decode ${(t1 - t0).toFixed(0)} ms, bake ${(t2 - t1).toFixed(0)} ms`);
  // The shells ride with the camera. Sideways and vertical moves leak in as true parallax and fade out again, so an endless descent never leaves the stage.
  const off = new THREE.Vector3(), last = new THREE.Vector3(NaN, 0, 0);
  const own = { tip: 0, clear: CLEAR }, now = { ...own }; /* a scene may ask for these every frame: tip is added to sink, clear: how bright the clearings on the near hills are (1 = as in the first picture of the film; everywhere else they have to stay in the background) */
  /* sink: tips the whole range down in front of the camera (rad), for scenes that need open sky ahead */ const update = (camera, sink = 0) => {
    const c = camera.position, dt = Math.min(ctx.dt || 1 / 60, 0.1), cut = Number.isNaN(last.x) || Math.abs(c.x - last.x) > 25 || Math.abs(c.y - last.y) > 12 || Math.abs(c.z - last.z) > 40, ease = cut ? 1 : 1 - Math.exp(-dt * 1.2); for (const n in now) now[n] += (own[n] - now[n]) * ease; own.tip = 0; own.clear = CLEAR; sink += now.tip; for (const L of layers) if (L.name !== 'far') L.clear.value.set(now.clear ** 1.5, now.clear ** 1.15, now.clear ** 0.85); /* dimmed snow turns bluer, not grey */
    u.tip.value.set(Math.cos(sink), Math.sin(sink)); for (const L of layers) L.mesh.rotation.x = -sink; if (cut) off.set(0, 0, 0); else { off.x += c.x - last.x; off.y += c.y - last.y; off.z += c.z - last.z; } last.copy(c); off.x = clamp(off.x * Math.exp(-dt / 14), -90, 90); off.y = clamp(off.y * Math.exp(-dt / 2.5), -14, 14); off.z = clamp(off.z * Math.exp(-dt / 2.5), -60, 60); u.off.value.copy(off); u.time.value = (ctx.time ?? 0) % 1000; for (const L of layers) L.mesh.position.set(c.x - off.x * L.scale, c.y - off.y * L.scale, c.z - off.z * L.scale); };
  return (ctx.mountains = { group, update, own, lights, layers, uniforms: u, horizon: skyline(near, far) }); // the lake reads ctx.mountains.horizon
}
