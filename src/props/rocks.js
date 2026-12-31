// Dark alpine rock that sticks out of the snow: the ledge under the snowman, boulders, scree.
// Shapes, openness and edge wear are baked by tools/sculpt/rocks.mjs. Rock and snow are separate meshes: the snow uses the terrain's own shading, so a cap runs into the slope without a seam.
import * as THREE from 'three/webgpu';
import { texture, vec2, vec3, float, attribute, mix, smoothstep, dot, pow, abs, select, log2, dFdx, dFdy, positionGeometry, normalGeometry, positionWorld, positionView, normalWorldGeometry, length } from 'three/tsl';
import { snowPropMaterial, triWeights, triSample, perturb, SNOW_ALBEDO } from '../core/materials.js';
import { InstancePool } from '../core/instances.js';

const pk = () => attribute('pack', 'vec4'); // openness, bare (1 = the wind leaves only little snow on it), edge wear (0.5 = flat, above = worn edge, below = crack), snow close by
/** wet gneiss: photographed rock in box projection, tinted by its layering, darker and shiny where meltwater runs down */
function rockMaterial(ctx) {
  const T = ctx.photo('rock'), N = ctx.detail.noise, m = new THREE.MeshStandardNodeMaterial(); m.name = 'rocks:rock'; m.metalness = 0; const P = positionGeometry, k = pk(), w = triWeights(normalGeometry, 6).toVar(), near = smoothstep(16, 2, length(positionView)).toVar();
  // relief and normal come from the same three reads; plain noise and the finest grain only need the plane the surface faces most: one read, mip level from the pixel's footprint so that it stays right where planes change
  const q = P.div(1.9), A = texture(T.n, q.zy).toVar(), B = texture(T.n, q.xz).toVar(), C = texture(T.n, q.xy).toVar(), h = A.z.mul(w.x).add(B.z.mul(w.y)).add(C.z.mul(w.z)).toVar(), g = (() => { const s = t => t.xy.mul(2).sub(1).mul(-1.25), a = s(A), b = s(B), c = s(C); return vec3(0, a.y, a.x).mul(w.x).add(vec3(b.x, 0, b.y).mul(w.y)).add(vec3(c.x, c.y, 0).mul(w.z)); })();
  const cx = w.x.greaterThan(w.y).and(w.x.greaterThan(w.z)).toVar(), cy = w.y.greaterThan(w.z).toVar(), D = select(cx, P.zy, select(cy, P.xz, P.xy)).toVar(), foot = log2(length(dFdx(P)).mul(length(dFdy(P))).sqrt().max(1e-5)).toVar(), one = (t, px, size, o = 0) => texture(t, D.add(o).div(size)).level(foot.add(Math.log2(px / size)).max(0)), noise = (size, o) => one(N, 512, size, o); // px = width of the image, not read from the texture: photos are still a 4 px placeholder here
  const fine = (() => { const t = one(T.n, 1024, 0.47, 1.7).xy.mul(2).sub(1).mul(-0.5).toVar(); return select(cx, vec3(0, t.y, t.x), select(cy, vec3(t.x, 0, t.y), vec3(t.x, t.y, 0))); })();
  const c = triSample(T.c, P, w, 1.9).rgb.div(vec3(0.232, 0.145, 0.084)).toVar(), L = dot(c, vec3(0.3, 0.5, 0.2)), t = pow(mix(vec3(L), c, 0.2), vec3(1.35));
  // layers: pale and dark bands a hand wide, a few rusty ones
  const s = dot(P, vec3(0.36, 0.90, 0.24)).add(texture(N, P.xz.mul(0.11)).r.mul(0.35)), band = texture(N, vec2(s.mul(0.55), P.x.mul(0.03))).a, band2 = texture(N, vec2(s.mul(1.9), P.z.mul(0.05).add(0.4))).a; const big = noise(5.3).r;
  const base = mix(vec3(0.0205, 0.0265, 0.0405), vec3(0.064, 0.071, 0.095), smoothstep(0.3, 0.72, band.mul(0.6).add(band2.mul(0.4)))).mul(mix(vec3(1), vec3(1.35, 1.0, 0.72), smoothstep(0.62, 0.8, big))).toVar();
  const wear = k.z.sub(0.5), steep = float(1).sub(abs(normalWorldGeometry.y)); const run = texture(N, vec2(P.x.add(P.z.mul(0.7)).mul(0.62), P.y.mul(0.05).add(P.x.mul(0.02)))).a.mul(0.7).add(big.mul(0.4)); const wet = smoothstep(0.50, 0.66, run).mul(smoothstep(0.25, 0.7, steep)).toVar();
  // lichen: grey-green crusts and small rusty dots, only where it can dry
  const l1 = noise(1.35), l2 = noise(0.42, 3.1).toVar(); const lich = smoothstep(0.52, 0.66, l1.r.mul(0.55).add(l2.b.mul(0.5))).mul(smoothstep(0.4, 0.8, k.x)).mul(wet.oneMinus()).toVar();
  let col = base.mul(t).mul(wear.mul(1.5).add(1).clamp(0.35, 1.7)); col = mix(col, mix(vec3(0.088, 0.088, 0.086), vec3(0.12, 0.066, 0.026), smoothstep(0.68, 0.80, l2.a)).mul(L.mul(0.5).add(0.5)), lich.mul(0.62)); col = col.mul(mix(float(1), float(0.55), wet));
  // blown snow in the grain of upward faces
  const n = texture(N, P.xz.mul(0.8).add(P.y.mul(0.13))).a.mul(0.55).add(texture(N, P.xy.mul(2.3)).a.mul(0.35)); const snow = smoothstep(0.60, 0.80, normalWorldGeometry.y.mul(0.62).add(n.mul(0.62)).sub(h.sub(0.5).mul(0.35)).sub(k.y.mul(0.17))).mul(smoothstep(0.35, 0.7, k.x)).max(smoothstep(0.42, 0.62, k.w.mul(0.95).add(n.sub(0.45).mul(0.9)).sub(h.sub(0.5).mul(0.3)))).toVar();
  m.colorNode = mix(col, vec3(...SNOW_ALBEDO), snow.mul(0.92)); m.roughnessNode = mix(mix(float(0.78).sub(h.mul(0.12)), float(0.24).add(l2.a.mul(0.16)), wet), float(0.85), snow);
  m.normalNode = perturb(g.add(fine.mul(near)).mul(snow.mul(0.6).oneMinus())); m.aoNode = pow(k.x, float(1.35)).mul(h.mul(0.75).add(0.46).clamp(0.45, 1)).mul(wear.min(0).mul(1.4).add(1).clamp(0.3, 1)); return m;
}
function snowMaterial(ctx) { const m = snowPropMaterial(ctx, { scale: 1.1, clump: 0.14, soft: 0.34, glint: smoothstep(0.35, 0.8, normalWorldGeometry.y).mul(0.6), name: 'rocks:snow' }); /* the glints are laid out on xz and would run down a steep face as streaks */ m.aoNode = pk().x.mul(0.86).add(0.14); return m; }
const box = (c, h, o = {}) => ({ type: 'box', c, h, tag: 'rock', ...o });
/** ledge: the dark face under the snowman, y = 0 is the ground he stands on. Its colliders stay behind the slanted face and below the snow, only what the explosion throws about meets them. boulders and scree stand on the snow. colliders are in local metres */
const KINDS = {
  ledge: { size: [8.6, 6.3, 3.9], single: true, colliders: [box([-0.6, -0.75, -1.0], [3.9, 0.6, 1.2]), box([-0.5, -2.15, -0.7], [4.0, 0.75, 1.5]), box([-0.8, -4.2, -0.3], [3.4, 1.3, 1.9])] },
  boulderA: { size: [1.3, 0.8, 1.05], max: 40, colliders: [box([0, 0.2, 0], [0.65, 0.35, 0.39], { yaw: -0.13 })] },
  boulderB: { size: [2.0, 1.3, 1.7], max: 40, colliders: [box([0, 0.55, 0.08], [0.76, 0.3, 0.59], { yaw: -0.31 }), box([0.13, 0.02, 0.05], [1.08, 0.25, 0.67], { yaw: -0.25 })] },
  boulderC: { size: [3.2, 2.1, 2.6], max: 24, colliders: [box([-0.71, 0.85, -0.25], [0.76, 0.88, 1.14], { yaw: -0.17 }), box([0.73, 0.5, 0.3], [0.68, 0.64, 1.07], { yaw: 0.77 })] },
  scree: { size: [3.2, 0.4, 2.6], max: 20, colliders: [] },
};
export async function createRocks(ctx) {
  const root = new THREE.Group(); root.name = 'rocks'; ctx.scene.add(root); const F = await ctx.loadMeshes('rocks'), mats = { rock: rockMaterial(ctx), snow: snowMaterial(ctx) }; const kinds = {}, sets = {};
  for (const [n, K] of Object.entries(KINDS)) {
    kinds[n] = { size: K.size, colliders: K.colliders }; const parts = Object.keys(mats).map(q => { const g = F[`${n}_${q}`], s = F.meta[`s${n}_${q}`]; if (g && s) g.boundingSphere.set(new THREE.Vector3(s[0], s[1], s[2]), s[3]); return [q, g]; }).filter(q => q[1]);
    if (K.single) { const make = () => { const g = new THREE.Group(); g.name = 'rocks:' + n; g.visible = false; for (const [q, geo] of parts) { const m = new THREE.Mesh(geo, mats[q]); m.name = `${n}:${q}`; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; g.add(m); } root.add(g); return g; }; sets[n] = { make, free: [make()] }; }
    else sets[n] = { live: 0, pools: parts.map(([q, geo]) => { const p = new InstancePool(geo, mats[q], K.max, { name: `rocks:${n}:${q}`, parent: root, castShadow: q === 'rock' && n !== 'scree' }); p.mesh.visible = false; /* flat drifts and hand-sized stones are thinner than the shadow bias and would only flicker */ return p; }) };
  }
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), N = new THREE.Vector3(), T = new THREE.Quaternion();
  const place = (kind, x, y, z, { yaw = 0, scale = 1 } = {}) => {
    const s = sets[kind]; if (!s) return null; let on = true; const colliders = kinds[kind].colliders; Q.setFromAxisAngle(UP, yaw); if (!s.make && ctx.groundAt) { const g = ctx.groundAt, e = 0.8 * scale; N.set(g(x - e, z) - g(x + e, z), 2 * e, g(x, z - e) - g(x, z + e)).normalize(); if (N.y > 0.8) Q.premultiply(T.setFromUnitVectors(UP, N)); } /* stones lie in the slope, so their drifts meet it all around */ M.compose(V.set(x, y, z), Q, S.setScalar(scale));
    if (s.make) { const g = s.free.pop() || s.make(); g.position.set(x, y, z); g.rotation.set(0, yaw, 0); g.scale.setScalar(scale); g.visible = true; g.updateMatrixWorld(true); return { group: g, colliders, remove() { if (!on) return; on = false; g.visible = false; s.free.push(g); } }; }
    const ids = s.pools.map(p => p.alloc(M)); s.live++; for (const p of s.pools) p.mesh.visible = true;
    return { colliders, remove() { if (!on) return; on = false; s.pools.forEach((p, i) => p.free(ids[i])); if (--s.live === 0) for (const p of s.pools) p.mesh.visible = false; } };
  };
  return { kinds, place };
}
