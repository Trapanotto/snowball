// How light meets airborne snow.
//  1. Every frame the puffs are splatted from the flood light's point of view into a small float map: optical depth, mean depth and spread
//     along the light ("moments"). From it any point in the world knows how much powder stands between it and the lamp.
//  2. That transmittance is multiplied into the flood light itself (key.colorNode), so ground, ball, people and rocks receive the soft blue
//     shadows of the powder clouds, and the puffs shade each other.
//  3. volume(): the light field at a point in the air (flood + shadow map + powder shadow, sky, warm fill, bounce, local lamps) for vertex shaders.
import * as THREE from 'three/webgpu';
import { Fn, Loop, texture, uniform, positionWorld, float, int, vec2, vec3, vec4, ivec2, dot, exp, max, min, abs, smoothstep, mix, step, normalize, length } from 'three/tsl';
import { COL } from '../env/atmosphere.js'; import { shadowTexels } from '../env/softshadow.js';

const W = 640, H = 320, TEXEL = 1 / 16; // 40 m x 20 m at 6 cm
const TAPS = [[0.0, 0.0], [0.71, 0.33], [-0.38, 0.78], [-0.82, -0.29], [0.25, -0.86], [0.42, -0.21], [-0.31, 0.24], [-0.12, -0.47]];
export class PowderLight {
  constructor(ctx) {
    this.ctx = ctx; const r = ctx.renderer; const f32 = r.hasFeature('float32-blendable') && r.hasFeature('float32-filterable'); // half floats work too, thin veils then shade themselves a little less precisely
    this.rt = new THREE.RenderTarget(W, H, { type: f32 ? THREE.FloatType : THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); this.map = this.rt.texture; this.map.name = 'powderShadow';
    this.o = uniform(new THREE.Vector3()); this.X = uniform(new THREE.Vector3(1, 0, 0)); this.Y = uniform(new THREE.Vector3(0, 1, 0)); this.Z = uniform(new THREE.Vector3(0, 0, 1)); this.strength = uniform(1); this.carry = uniform(0); this.beam = uniform(0); this.thin = uniform(1); /* least share of flood light on airborne powder. carry: for a moment after a cut, when the light field does not know the new place yet. beam: a cloud as high as a house climbs into the beam of a lamp that only grazes the ground (nothing happens where no lamp reaches). thin: how much of its own shadow the powder keeps, less when a big cloud tears open around the camera */ this.half = vec2(W * TEXEL / 2, H * TEXEL / 2);
    this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); const key = ctx.atmo.key; this.sm = uniform(new THREE.Matrix4()).onRenderUpdate(() => key.shadow.matrix);
    // Lit materials keep the colour node the light had when they were first drawn, so the powder shadow is grafted into that very node. dispose() is three's way to
    // say "light changed": materials that were already on screen rebuild once (free if nothing has been drawn yet, see preparePowder)
    const c = key.colorNode, T = this.world(); if (c.isOperatorNode && c.op === '*') { c.bNode = c.bNode.mul(T); key.dispose(); } else key.colorNode = c.mul(T);
  }
  /** light space: xy in -1..1 across the map, z metres towards the lamp */
  project(p) { const d = p.sub(this.o); return vec3(vec2(dot(d, this.X), dot(d, this.Y)).div(this.half), dot(d, this.Z)); }
  /** optical depth of the powder between a point and the lamp */
  depth(p) {
    return Fn(() => { const q = this.project(p).toVar(); const m = texture(this.map, q.xy.mul(0.5).add(0.5), 0).toVar(); const t = max(m.r, 1e-5), mu = m.g.div(t), sd = max(m.b.div(t).sub(mu.mul(mu)), 0.004).sqrt();
      const edge = max(abs(q.x), abs(q.y)); return m.r.mul(float(1).div(exp(mu.sub(q.z).div(sd).mul(-1.9)).add(1))).mul(smoothstep(1, 0.88, edge)); })();
  }
  /** what is left of the flood light on opaque things; light that scattered through the cloud keeps the shadow from going fully blue */
  world() { return Fn(() => { const t = this.depth(positionWorld).mul(this.strength).toVar(); return exp(t.mul(-0.95)).mul(0.86).add(exp(t.mul(-0.25)).mul(0.14)); })(); }
  /** visibility of the flood light in the regular shadow map, with a kernel as wide as the puff (vertex stage: plain loads) */
  lit(p, radius) {
    const key = this.ctx.atmo.key, map = key.shadow.map; if (!map) return float(1); const { x: w, y: h } = key.shadow.mapSize, c = key.shadow.camera, kx = w / (c.right - c.left), ky = h / (c.top - c.bottom); const T = shadowTexels(map.depthTexture, this.ctx.renderer);
    return Fn(() => { const s = this.sm.mul(vec4(p, 1)).xyz.toVar(); const uv = vec2(s.x.mul(w), s.y.oneMinus().mul(h)).toVar(); const r = radius.clamp(0.05, 0.6); const sum = float(0).toVar();
      for (const [a, b] of TAPS) { const q = uv.add(vec2(a * kx, b * ky).mul(r)); sum.addAssign(step(s.z.sub(0.0012), T.load(ivec2(q.clamp(vec2(0), vec2(w - 1, h - 1)))).r)); }
      const o = max(abs(s.x.sub(0.5)), abs(s.y.sub(0.5))); return mix(sum.div(TAPS.length), float(1), step(0.499, o)); })();
  }
  /** light arriving at a point in the air, as the radiance of a white scatterer. key: flood light, up / down: sky and ground, high: what a cloud taller than a man gets on top of that from the pale horizon of this section, fill: lamps and warm rooms, from all sides */
  volume(p, radius) {
    const { atmo, lf } = this.ctx, V = c => vec3(...c); const f = lf.at(p).toVar(); const tint = mix(V(COL.amber), V(COL.neutral), f.g.mul(0.65).add(0.35)).toVar(); /* powder is paler than the lit side of solid snow (measured in the footage): its light has bounced around among the blue */ const U = atmo.u, cool = mix(vec3(1.75, 1.16, 1.0), vec3(1.03, 0.93, 0.90), smoothstep(0.12, 0.5, f.r)), sky = cool.mul(U.ambient).mul(f.b).mul(0.9).toVar(), env = d => atmo.sky.look(d, float(1)).mul(sky), above = env(vec3(0, 1, 0)).toVar(), amb = U.amb || float(1), rim = U.skyGain ? U.skyGain.sub(1).mul(1.5).add(1).max(0.2) : float(1); // the very sky light the snow gets: keep in step with scene.environmentNode in atmosphere.js, or the dust has another colour than the snow it comes from
    const key = tint.mul(max(f.r, max(this.carry, this.beam.mul(smoothstep(0.015, 0.08, f.r))))).mul(2 * 0.9 / Math.PI).mul(atmo.u.keyIntensity).mul(this.lit(p, radius)); const L = atmo.lamps; const lamp = vec3(0).toVar();
    Loop({ start: int(0), end: int(L.slots), type: 'int', condition: '<' }, ({ i }) => { const P = L.P.element(i), D = L.D.element(i), C = L.C.element(i); const d = P.xyz.sub(p); const l2 = dot(d, d), l = l2.sqrt(), w = l.mul(P.w); const a = max(w.mul(w).mul(w).oneMinus(), 0); const spot = mix(float(1), smoothstep(D.w, D.w.add(0.22), dot(d.negate().div(max(l, 0.01)), D.xyz)), step(-0.999, D.w)); lamp.addAssign(C.rgb.mul(a.mul(a)).mul(spot).div(l2.add(0.5).add(radius.mul(radius).mul(0.3)))); });
    return { key, up: above.mul(amb), high: above.mul(rim), down: env(vec3(0, -1, 0)).mul(amb), fill: V(COL.warmFill).mul(f.a).mul(0.9).add(lamp.mul(0.55)).add(atmo.u.fill ? tint.mul(atmo.u.fill).mul(smoothstep(0, 0.11, f.r)).mul(0.35) : 0) }; // (last: the other lamps along the slope, see atmosphere.js)
  }
  /** centre the map on the action. Snapped to texels, so still powder keeps still shadows */
  update(focus) {
    const d = this.ctx.atmo._dir, x = this.X.value.set(0, 1, 0).cross(d).normalize(), y = this.Y.value.copy(d).cross(x); this.Z.value.copy(d); const px = Math.round(focus.dot(x) / TEXEL) * TEXEL, py = Math.round(focus.dot(y) / TEXEL) * TEXEL; this.o.value.set(0, 0, 0).addScaledVector(x, px).addScaledVector(y, py).addScaledVector(d, focus.dot(d));
  }
  render() { const { renderer } = this.ctx, prev = renderer.getRenderTarget(); renderer.setRenderTarget(this.rt); renderer.render(this.scene, this.cam); renderer.setRenderTarget(prev); }
}
