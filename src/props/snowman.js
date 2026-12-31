// The snowman on the summit: three hand-rolled balls, carrot, coal eyes, a twig for the smile, hazel arms, sometimes an old hat or a scarf. Comes apart into the very snow it was made of.
// Meshes are baked by tools/sculpt/rocks_snowman.mjs. Front = -Z.
import * as THREE from 'three/webgpu';
import { texture, uv, vec2, vec3, float, attribute, mix, smoothstep, step, abs, fract, sin, max, pow, dot, normalize, normalMap, normalWorldGeometry, positionGeometry, positionWorld, positionView, normalGeometry, cameraPosition, length } from 'three/tsl';
import { snowPropMaterial, triWeights, triSample, SNOW_ALBEDO } from '../core/materials.js';

const pk = () => attribute('pack', 'vec4'); // openness, -, kind (0 coal, .2 carrot, .4 twig, .6 felt, .8 knit, 1 snow), -
/** clean snow, rolled and smoothed by hand: in the film the three balls are as smooth as the one that comes flying */
function bodyMaterial(ctx) {
  const m = snowPropMaterial(ctx, { scale: 0.55, clump: 0.2, soft: 0.16, wrap: 0.28, glint: 0.22, name: 'snowman:snow' }); Object.assign(m._lm, { matte: true, bounce: 0.35, wrap: 0.1, gain: 5.2, tint: [0.96, 1.16, 2.9] }); /* up there he catches the low sun long before the slope does: a bright crescent on his right, blue shade next to it. So little of the light that comes from all sides, in the shade he has the colour of the snow he stands on */ m.userData.lampShare = float(0.12); m.userData.skyShare = vec3(1.65, 1.33, 1.25); const P = positionGeometry, w = triWeights(normalGeometry, 4).toVar(), N = ctx.detail.noise, k = pk(); const a = triSample(N, P, w, 0.55).a, b = triSample(N, P.add(1.7), w, 0.19).a, big = triSample(N, P, w, 2.1).r; const low = smoothstep(1.5, 0.1, P.y).mul(0.5).add(0.5);
  const speck = smoothstep(0.80, 0.87, a.mul(0.42).add(b.mul(0.5)).add(big.mul(0.16))).mul(low), grime = smoothstep(0.45, 0.8, big).mul(0.02).mul(low); m.colorNode = mix(m.colorNode.mul(0.86).mul(vec3(1).sub(vec3(0.55, 0.75, 1.0).mul(grime))), vec3(0.10, 0.065, 0.032), speck.mul(0.2)); const pit = smoothstep(0.62, 0.30, triSample(ctx.detail.snowClump, P, w, 0.23).z).mul(smoothstep(9, 2, length(positionView))); m.aoNode = pow(k.x, float(1.35)).mul(0.88).add(0.12).mul(float(1).sub(pit.mul(0.15))); return m;
}
/** everything that was stuck into it, one material */
function bitsMaterial(ctx) {
  const m = new THREE.MeshStandardNodeMaterial(); m.name = 'snowman:bits'; m.metalness = 0; const N = ctx.detail.noise, k = pk(), q = uv(), P = positionGeometry, c0 = attribute('color', 'vec3'), base = c0.mul(c0), is = v => step(abs(k.z.sub(v)), 0.09); const coal = is(0), carrot = is(0.2), twig = is(0.4), felt = is(0.6), knit = is(0.8), white = is(1); const near = smoothstep(7, 1.6, length(positionView));
  const n1 = texture(N, P.xy.add(P.z.mul(0.7)).mul(2.6)).a, n2 = texture(N, vec2(q.x.mul(0.9), q.y.mul(6))).a, n3 = texture(N, P.zy.mul(7.1).add(P.x)).a;
  // stitches: every column is a chain of small V shapes. u = metres along the scarf, v = metres across
  const st = (du, dv) => { const x = fract(q.y.add(dv).div(0.0125)).sub(0.5), y = fract(q.x.add(du).div(0.0105).add(abs(x).mul(1.15))).sub(0.5); return float(1).sub(y.mul(y).mul(4)).max(0).mul(smoothstep(0.0, 0.16, abs(x))).mul(smoothstep(0.5, 0.40, abs(x))); }; const h = st(0, 0).toVar(), e = 0.0012, kx = st(e, 0).sub(h), ky = st(0, e).sub(h);
  // bark: stretched ridges; carrot: fine rings
  const bark = (du, dv) => texture(N, vec2(q.x.add(du).mul(1.6), q.y.add(dv).mul(9))).a, b0 = bark(0, 0), bx = bark(0.004, 0).sub(b0), by = bark(0, 0.004).sub(b0); const f = (du, dv) => texture(N, P.xy.add(P.zx.mul(0.8)).add(vec2(du, dv)).mul(9)).a, f0 = f(0, 0);
  const t = vec2(kx, ky).mul(-1.5).mul(knit).mul(near).add(vec2(bx, by).mul(-2.2).mul(twig)).add(vec2(f(0.004, 0).sub(f0), f(0, 0.004).sub(f0)).mul(-1.1).mul(felt.add(coal.mul(1.6)).add(carrot.mul(0.25))));
  m.normalNode = normalMap(vec3(t, float(1).sub(dot(t, t)).max(0.12).sqrt()).mul(0.5).add(0.5)); const V = normalize(cameraPosition.sub(positionWorld)), rim = pow(float(1).sub(max(dot(V, normalWorldGeometry), 0)), 3);
  let col = base.mul(mix(vec3(1), vec3(n1.mul(0.7).add(0.65)), felt.add(twig).add(coal))).mul(mix(float(1), n2.mul(0.5).add(0.75), carrot)); col = col.mul(mix(float(1), h.mul(0.75).add(0.38), knit.mul(near))).mul(mix(float(1), n3.mul(0.4).add(0.8), knit)); col = col.add(rim.mul(felt.add(knit)).mul(base).mul(1.1)); // fibres that stand off catch light
  const dust = smoothstep(0.66, 0.86, normalWorldGeometry.y.mul(0.68).add(n1.mul(0.34)).add(n3.mul(0.18))).mul(felt.mul(0.95).add(knit.mul(0.8)).add(twig.mul(0.08)).add(carrot.mul(0.1)).add(coal.mul(0.2))).toVar();
  m.colorNode = mix(col, vec3(...SNOW_ALBEDO), max(dust, white)); m.roughnessNode = mix(coal.mul(n3.mul(0.5).add(0.22)).add(carrot.mul(n2.mul(0.25).add(0.34))).add(twig.mul(0.82)).add(felt.add(knit).mul(0.95)).add(white.mul(0.85)), float(0.85), dust); m.aoNode = pow(k.x, float(1.2)).mul(mix(float(1), h.mul(0.5).add(0.5), knit.mul(near))); return m;
}

export async function createSnowmen(ctx) {
  const root = new THREE.Group(); root.name = 'snowmen'; ctx.scene.add(root); const F = await ctx.loadMeshes('rocks_snowman'), { bits, chunks, coals } = F.meta, snow = bodyMaterial(ctx), stuff = bitsMaterial(ctx), free = [], HEIGHT = 2.08, RADIUS = 0.72;
  for (const [n, g] of Object.entries(F)) { const s = F.meta['s' + n]; if (s && g.boundingSphere) g.boundingSphere.set(new THREE.Vector3(s[0], s[1], s[2]), s[3]); } const COALS = coals.map((_, i) => i);
  const make = () => {
    const g = new THREE.Group(); g.name = 'snowman'; const mesh = (geo, mat, name, c = [0, 0, 0]) => { const m = new THREE.Mesh(F[geo], mat); m.name = 'snowman:' + name; m.castShadow = m.receiveShadow = true; m.userData.home = c; g.add(m); return m; };
    const o = { group: g, body: mesh('body', snow, 'body'), coal: mesh('coal', stuff, 'coal'), carrot: mesh('carrot', stuff, 'carrot', bits.carrot.c), armL: mesh('armL', stuff, 'armL', bits.armL.c), armR: mesh('armR', stuff, 'armR', bits.armR.c), hat: mesh('hat', stuff, 'hat', bits.hat.c), scarf: mesh('scarf', stuff, 'scarf', bits.scarf.c) }; o.chunks = chunks.map((c, i) => mesh('chunk' + i, snow, 'chunk', c.c)); o.lumps = COALS.map(i => mesh('lump', stuff, 'lump', coals[i])); return o;
  };
  const reset = o => { for (const m of [o.body, o.coal, o.carrot, o.armL, o.armR, o.hat, o.scarf, ...o.chunks, ...o.lumps]) { if (m.parent !== o.group) o.group.add(m); m.position.set(...m.userData.home); m.quaternion.identity(); m.scale.setScalar(1); m.matrixAutoUpdate = true; } for (const m of [...o.chunks, ...o.lumps]) m.visible = false; o.body.visible = o.coal.visible = o.carrot.visible = o.armL.visible = o.armR.visible = true; };
  free.push(make()); const V = new THREE.Vector3(), rnd = (a, b) => a + (b - a) * Math.random();
  /** seed picks the outfit: 0 bare, 1 hat, 2 scarf, 3 both (seed % 4) */
  const place = (x, y, z, { yaw = 0, scale = 1, seed = 0 } = {}) => {
    const o = free.pop() || make(), g = o.group, variant = ((Math.round(seed) % 4) + 4) % 4; let on = true, whole = true; reset(o); o.hat.visible = (variant & 1) === 1; o.scarf.visible = (variant & 2) === 2; g.position.set(x, y, z); g.rotation.set(0, yaw, 0); g.scale.setScalar(scale); g.visible = true; root.add(g); g.updateMatrixWorld(true);
    return {
      group: g, variant, pos: new THREE.Vector3(x, y + 1.05 * scale, z), radius: RADIUS * scale, height: HEIGHT * scale, colliders: [[0.5, 0.68], [1.15, 0.5], [1.7, 0.37]].map(([cy, r]) => ({ type: 'sphere', c: [0, cy, 0], r, tag: 'furniture' })),
      /** dir = velocity given to the parts in m/s, power scales how hard they burst apart. The caller moves object.position / quaternion in world space and calls end() (or hides the object) when a part is done */
      explode(dir = [0, 5, -8], power = 1) {
        if (!whole) return []; whole = false; const d = Array.isArray(dir) ? dir : [dir.x, dir.y, dir.z], out = []; o.body.visible = o.coal.visible = false; g.updateMatrixWorld(true); const C = V.set(0, 0.95, 0).applyMatrix4(g.matrixWorld).clone();
        const part = (m, half, mass, k, own = null, clear = null) => { m.visible = true; m.updateMatrixWorld(true); root.attach(m); if (clear) m.position.add(clear); const p = m.position, r = [p.x - C.x, p.y - C.y, p.z - C.z], l = Math.hypot(...r) || 1, b = (3.2 + 2.2 * Math.random()) * power * k; const f = rnd(0.55, 1.1); out.push({ object: m, pos: [p.x, p.y, p.z], vel: own || [d[0] * f + (r[0] / l) * b + rnd(-1, 1), d[1] * rnd(0.6, 1.15) + (r[1] / l) * b * 0.8, d[2] * f + (r[2] / l) * b + rnd(-1, 1)], radius: ((half[0] + half[1] + half[2]) / 3) * scale, half: half.map(v => Math.max(0.02, v * 0.72 * scale)), mass: mass * scale ** 3, end: () => { m.visible = false; } }); };
        o.chunks.forEach((m, i) => { const h = chunks[i].half, b = rnd(1.5, 3.5) * power, a = rnd(0, 6.283); part(m, h, 1.5 + h[0] * h[1] * h[2] * 900, 1, [Math.cos(a) * b, d[1] * rnd(-0.6, -0.2), d[2] * rnd(0.1, 0.4) + Math.sin(a) * b]); }); /* low, so that they stay inside the cloud: above it one sees nothing but the ball */
        // what was stuck into it does not go with the snow: it flies out to the sides and back towards the camera, each piece another way, so that it shows beside the cloud. The arms start clear of the cloud, one sees no jump behind it, and hang in the air a moment longer
        const back = -Math.sign(d[2]) || 1, w = Math.random() < 0.5 ? -1 : 1, out1 = (s, x, y, z) => [s * x * rnd(0.85, 1.2) * power, y * rnd(0.85, 1.2), back * z * rnd(0.7, 1.3)], side = m => Math.sign(m.getWorldPosition(new THREE.Vector3()).x - C.x) || 1, arm = m => { const s = side(m); part(m, bits[m === o.armL ? 'armL' : 'armR'].half, 1.5, 1, out1(s, 2.2, 1.3, 1), new THREE.Vector3(s * 0.25, -0.28, back * 0.15).multiplyScalar(scale)); };
        arm(o.armL); arm(o.armR); part(o.carrot, bits.carrot.half, 1.2, 1, out1(w, 1.6, -4, 1.4)); if (variant & 1) part(o.hat, bits.hat.half, 1, 1, out1(-w, 5.4, 5.2, 1.2)); if (variant & 2) { part(o.scarf, bits.scarf.half, 1.2, 1, out1(w, 3.6, 4.6, -1.5)); o.scarf.scale.z *= 0.22; } /* knocked flat, up and away: as the round loop it was around the neck it would fly along like a stiff hoop */ o.lumps.forEach((m, i) => part(m, [0.034, 0.03, 0.03], 0.6, 1, out1(i & 1 ? 1 : -1, 2.5 + (i * 1.3) % 4, 2 + (i * 1.9) % 4.5, (i * 0.9) % 3)));
        return out; // the cloud is the caller's business (burst 'explosion')
      },
      remove() { if (!on) return; on = false; reset(o); g.visible = false; root.remove(g); free.push(o); },
    };
  };
  return { place, size: [1.5, HEIGHT, 1.5] };
}
