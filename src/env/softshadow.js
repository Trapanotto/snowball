// Shadows that start crisp at the contact and get softer with distance, like behind real flood lights (lamps are not points).
// Few samples per pixel in a pattern that changes every frame; the temporal upscaler averages them.
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, texture, vec2, ivec2, float, int, screenCoordinate, uniform, fract, dot, sin, cos, clamp, abs, step, dFdx, dFdy, mix, smoothstep } from 'three/tsl';
export const softShadow = { frame: uniform(0), spread: uniform(0.027) }; // spread = tangent of half the lamp's apparent size
const GOLDEN = 2.39996323, flats = new WeakMap();
/** The shadow map as an ordinary picture of numbers: node.load(ivec2).r is the depth. Every KIND of texture in a graphics program (2D, depth, cube) costs the driver a fixed 0.1 s to translate, however little it is used, and every lit surface reads this one */
export function shadowTexels(depthTexture, renderer) {
  let t = flats.get(depthTexture); if (t) return t;
  renderer.initRenderTarget(depthTexture.renderTarget); // the map must exist before anything can be bound to it
  const flat = new THREE.ExternalTexture(renderer.backend.get(depthTexture).texture); flat.name = 'shadow depth'; flat.type = THREE.UnsignedShortType; flat.normalized = true; /* three's way to say "read texel by texel only", which is what depth allows */ flat.minFilter = flat.magFilter = THREE.NearestFilter; flat.generateMipmaps = false; flat.needsUpdate = true;
  t = texture(flat); flats.set(depthTexture, t); return t;
}
/** 1 = lit, 0 = in shadow for the texel at p (in texels), seen from depth z. A p that is shaken by half a texel gives the same soft edge on average as the graphics card's own filter */
export const litTexel = (map, p, size, z) => step(z, map.load(ivec2(clamp(p, vec2(0), size.sub(1)))).r);
/** gate: share of flood light at this point; where next to none arrives nobody sees a shadow, and looking for one costs more than a millisecond per picture */
export function makeSoftShadow(shadow, gate = null) {
  const c = shadow.camera, W = shadow.mapSize.x, H = shadow.mapSize.y, perMetre = W / (c.right - c.left), range = c.far - c.near; const S = vec2(W, H);
  // a function with loops adds 2 KB to a program, written out it was 17 KB
  const taps = (map, N, M) => Fn(([at, tilt, turn]) => {
    const disc = (i, count) => { const k = float(i), a = turn.add(k.mul(GOLDEN)); return vec2(cos(a), sin(a)).mul(k.add(0.5).div(count).sqrt()); }, plane = o => dot(tilt, o); // o in metres
    const z = at.z, base = at.xy.mul(S).toVar(); const sum = float(0).toVar(), hits = float(0).toVar(), lit = float(1).toVar();
    Loop({ start: int(0), end: int(N), type: 'int', condition: '<', name: 'i' }, ({ i }) => { // how far away is what stands in the light? looked for in a disc as wide as the widest half shade. near things count more, else a far hill would blur the ball's own shadow away
      const odd = float(i.bitAnd(int(1))), o = disc(i, N).mul(mix(float(i.bitAnd(int(2))).mul(0.5 * (0.24 - 0.07)).add(0.07), float(0.65), odd)).toVar() /* the inner ones are close enough to find a ball of a hand's width */, q = ivec2(clamp(base.add(o.mul(perMetre)), vec2(0), S.sub(1)));
      const g = z.add(plane(o)).sub(map.load(q).r).mul(range).toVar(); const w = g.greaterThan(odd.mul(0.4 - 0.07).add(0.07)).select(float(1).div(g.mul(g).add(0.05)), float(0)).toVar(); sum.addAssign(g.mul(w)); hits.addAssign(w);
    });
    If(hits.greaterThan(0), () => {
      const r = clamp(sum.div(hits).mul(softShadow.spread).mul(perMetre), 1.3, 0.6 * perMetre).toVar(), acc = float(0).toVar();
      Loop({ start: int(0), end: int(M), type: 'int', condition: '<', name: 'j' }, ({ j }) => { const shake = fract(vec2(0.7548777, 0.5698403).mul(float(j)).add(turn.mul(vec2(0.1591549, 0.6180340)))).sub(0.5), o = disc(j, M).mul(r).add(shake).toVar(); acc.addAssign(litTexel(map, base.add(o), S, z.add(plane(o.div(perMetre))))); });
      lit.assign(acc.div(M));
    });
    return lit;
  }).setLayout({ name: N > 8 ? 'softShadowFine' : 'softShadow', type: 'float', inputs: [{ name: 'at', type: 'vec3' }, { name: 'tilt', type: 'vec2' }, { name: 'turn', type: 'float' }] });
  const made = new Map();
  return Fn(({ depthTexture, shadowCoord }, builder) => {
    const fine = !!builder.material?.userData.fineShadow, map = shadowTexels(depthTexture, builder.renderer); // smooth round things show the sampling pattern most: they get more samples and the same pattern for all pixels
    if (made.get(fine)?.map !== map) made.set(fine, { map, run: taps(map, fine ? 19 : 8, fine ? 34 : 14) });
    const p = screenCoordinate.xy.add(softShadow.frame.mul(5.588238)), n = (fine ? softShadow.frame.mul(0.61803399).fract() : fract(fract(dot(p, vec2(0.06711056, 0.00583715))).mul(52.9829189))).mul(6.2831853); // turned per pixel, on smooth things only per frame
    // tilt of the lit surface against the light: without it a wide search disc finds the surface itself as an obstacle
    const ax = dFdx(shadowCoord).toVar(), ay = dFdy(shadowCoord).toVar(), det = ax.x.mul(ay.y).sub(ax.y.mul(ay.x)).toVar(); const inv = abs(det).greaterThan(1e-14).select(float(1).div(det), float(0)).toVar(), lim = 9 / range; // depth per metre at most
    const tilt = clamp(vec2(ay.y.mul(ax.z).sub(ax.y.mul(ay.z)), ax.x.mul(ay.z).sub(ay.x.mul(ax.z))).mul(inv).div(S.div(perMetre)), vec2(-lim), vec2(lim)); // per metre
    if (!gate) return made.get(fine).run(shadowCoord, tilt, n);
    const on = smoothstep(0.028, 0.06, gate).toVar(), res = float(1).toVar(); If(on.greaterThan(0), () => { res.assign(mix(float(1), made.get(fine).run(shadowCoord, tilt, n), on)); }); return res;
  });
}
