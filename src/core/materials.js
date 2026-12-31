// Shared material kit: photo PBR surfaces, snow on props, snow caps, procedural bump that works on static, instanced and skinned meshes alike.
import * as THREE from 'three/webgpu';
import { Fn, texture, uv, vec2, vec3, vec4, float, attribute, mix, smoothstep, abs, pow, sign, dot, cross, normalize, length, dFdx, dFdy, positionGeometry, normalGeometry, positionWorld, positionView, normalViewGeometry, normalWorldGeometry, faceDirection, normalMap } from 'three/tsl';
import { SnowMaterial } from '../terrain/snow.js';
import { photo } from './meshio.js';

export const SNOW_ALBEDO = [0.895, 0.905, 0.915];
const num = v => (typeof v === 'number' ? float(v) : v), col = v => (Array.isArray(v) ? vec3(...v) : v);

/** View-space normal bent by a height gradient given in rest (geometry) space. Correct for moving, instanced and skinned meshes: only needs screen derivatives. */
export const perturb = Fn(([g]) => {
  const px = dFdx(positionView), py = dFdy(positionView), n = normalViewGeometry; const r1 = cross(py, n), r2 = cross(n, px); const det = dot(px, r1).mul(faceDirection);
  const hx = dot(g, dFdx(positionGeometry)), hy = dot(g, dFdy(positionGeometry)); return normalize(abs(det).mul(n).sub(sign(det).mul(hx.mul(r1).add(hy.mul(r2)))));
});
/** blend weights for box projection */
export const triWeights = (n, k = 5) => { const w = pow(abs(n), vec3(k)); return w.div(w.x.add(w.y).add(w.z)); };
/** box projected lookup; returns the weighted texel. P in metres, size = metres per tile */
export const triSample = (tex, P, w, size = 1) => { const q = P.div(size); return texture(tex, q.zy).mul(w.x).add(texture(tex, q.xz).mul(w.y)).add(texture(tex, q.xy).mul(w.z)); };
/** box projected height gradient (rest space) of a texture whose .xy holds a tangent normal in 0..1 */
export const triGradient = (tex, P, w, size = 1, amp = 1) => { const q = P.div(size); const s = c => texture(tex, c).xy.mul(2).sub(1).mul(-amp); const a = s(q.zy), b = s(q.xz), c = s(q.xy); return vec3(0, a.y, a.x).mul(w.x).add(vec3(b.x, 0, b.y).mul(w.y)).add(vec3(c.x, c.y, 0).mul(w.z)); };

/** Photo textured PBR material.
 *  tex: barnwood | pine | floor | deck | bark | plaster | rock | leather.  size: metres per texture tile.
 *  mode 'uv': mesh uv must be in METRES with u along the planks (see geo.js).  mode 'tri': box projection in rest space, no uv needed.
 *  tint / lift: colour multiplier and exponent-free brightness; desat 0..1; vertexColor: multiply attribute `color` (vec3); ao: use attribute `ao` (float) */
export function photoMaterial(ctx, { tex, size = 2, mode = 'uv', swap = false, tint = [1, 1, 1], desat = 0, contrast = 1, rough = 1, roughAdd = 0, normal = 1, ao = false, vertexColor = false, snow = 0, name } = {}) {
  const p = photo(tex), m = new THREE.MeshStandardNodeMaterial(); m.name = name || 'photo:' + tex; m.metalness = 0; let c, r;
  if (mode === 'uv') { const q0 = uv().div(size), q = swap ? q0.yx : q0; c = texture(p.c, q).rgb; r = texture(p.r, q); const t = texture(p.n, q).xy.mul(2).sub(1); const xy = swap ? t.yx : t; m.normalNode = normalMap(vec3(xy, float(1).sub(dot(xy, xy)).max(0.05).sqrt()).mul(0.5).add(0.5), vec2(normal)); }
  else { const w = triWeights(normalGeometry); c = triSample(p.c, positionGeometry, w, size).rgb; r = triSample(p.r, positionGeometry, w, size); m.normalNode = perturb(triGradient(p.n, positionGeometry, w, size, normal)); }
  const L = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(c, vec3(L), desat); if (contrast !== 1) c = pow(c.div(0.18), vec3(contrast)).mul(0.18); c = c.mul(col(tint)); if (vertexColor) c = c.mul(attribute('color', 'vec3'));
  m.colorNode = c; m.roughnessNode = r.g.mul(rough).add(roughAdd).clamp(0.08, 1); m.aoNode = ao ? r.r.mul(attribute('ao', 'float')) : r.r; if (snow) addSnow(ctx, m, { amount: snow }); return m;
}

/** Snow dusting / caps on upward faces of any material that already has colorNode etc. amount 0..1.5 */
export function addSnow(ctx, m, { amount = 1, lo = 0.42, hi = 0.72, noise = 0.55, scale = 0.8, space = 'world' } = {}) {
  const P = space === 'world' ? positionWorld : positionGeometry; const n = texture(ctx.detail.noise, P.xz.add(P.y.mul(0.31)).div(scale * 4)).r.mul(0.65).add(texture(ctx.detail.noise, P.xz.sub(P.y.mul(0.23)).div(scale)).a.mul(0.35)).sub(0.5);
  const k = smoothstep(lo, hi, normalWorldGeometry.y.add(n.mul(noise))).mul(amount).clamp(0, 1).toVar(); m.colorNode = mix(m.colorNode || col([m.color.r, m.color.g, m.color.b]), vec3(...SNOW_ALBEDO), k); m.roughnessNode = mix(m.roughnessNode || float(m.roughness), float(0.82), k); if (m.metalnessNode || m.metalness) m.metalnessNode = mix(m.metalnessNode || float(m.metalness), float(0), k);
  if (m.normalNode) m.normalNode = normalize(mix(m.normalNode, normalViewGeometry, k.mul(0.75))); return m;
}

/** Real snow lying on or forming a prop (roof slab, cap, snowman, clod). Uses attribute `ao` when ao = true.
 *  clump: chopped lumps 0..1, soft: gentle drifts 0..1, scale: size of the detail (1 = metres-sized objects, 0.3 = small caps) */
export function snowPropMaterial(ctx, { scale = 1, clump = 0.35, soft = 0.3, ao = false, wrap = 0.3, glint = 0.6, tint = [1, 1, 1], name = 'snowProp' } = {}) {
  const m = new SnowMaterial({ wrap, glint }); m.name = name; const P = positionGeometry, w = triWeights(normalGeometry, 4).toVar(), d = ctx.detail; const near = smoothstep(22, 3, length(positionView));
  const g = triGradient(d.snowSmooth, P, w, 1.9 * scale, soft).add(triGradient(d.snowClump, P, w, 1.05 * scale, clump).mul(1)).add(triGradient(d.snowClump, P.add(0.37), w, 0.31 * scale, clump * 0.45 + 0.07).mul(near));
  m.normalNode = perturb(g); const cav = triSample(d.snowClump, P, w, 1.05 * scale).z.sub(0.5); m.colorNode = vec3(...SNOW_ALBEDO).mul(col(tint)).mul(cav.mul(0.16 * clump).add(1)); m.roughnessNode = float(0.8);
  const c = cav.mul(clump).add(1).clamp(0.6, 1.08); m.aoNode = ao ? c.mul(attribute('ao', 'float')) : c; return m;
}

/** Plain material for sculpted / hard-surface meshes: vertex attributes `color` (vec3) and `ao`, optional procedural bump (rest-space gradient node). */
export function paintedMaterial(ctx, { rough = 0.6, metal = 0, clearcoat = 0, vertexColor = true, ao = true, color = [1, 1, 1], grad = null, name = 'painted' } = {}) {
  const m = clearcoat ? new THREE.MeshPhysicalNodeMaterial() : new THREE.MeshStandardNodeMaterial(); m.name = name; m.colorNode = vertexColor ? attribute('color', 'vec3').mul(col(color)) : col(color); m.roughnessNode = num(rough); m.metalnessNode = num(metal); if (clearcoat) { m.clearcoat = clearcoat; m.clearcoatRoughness = 0.12; } if (ao) m.aoNode = attribute('ao', 'float'); if (grad) m.normalNode = perturb(grad); return m;
}
/** Self-lit surface (lamps, windows). radiance is linear and scene referred: 1 = as bright as sunlit snow, lamps 4..20 bloom nicely */
export function emissiveMaterial({ radiance = [6, 3.2, 1.0], name = 'emissive' } = {}) { const m = new THREE.MeshBasicNodeMaterial(); m.name = name; m.fog = false; m.colorNode = col(radiance); return m; }
