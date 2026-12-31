// Snow shading: wrapped, slightly subsurface diffuse, crystal glints, corduroy, chopped powder, ball groove, contact occlusion.
import * as THREE from 'three/webgpu';
import { Fn, uniform, attribute, texture, vec2, vec3, vec4, float, mix, smoothstep, clamp, dot, normalize, length, abs, max, min, pow, exp, sin, cos, fract, floor, step, cross, positionWorld, positionView, positionViewDirection, normalWorld, normalWorldGeometry, normalView, normalLocal, positionLocal, cameraViewMatrix, uv, select, diffuseContribution, BRDF_Lambert, log2, modelWorldMatrix, normalGeometry, positionGeometry, transformNormalToView, fwidth } from 'three/tsl';
import { hash22 } from '../core/gputex.js';
import { rush } from '../core/view.js';

/** Lambert with a warm-biased wrap (light bleeding through snow) and stochastic ice-crystal glints. */
export class SnowLightingModel extends THREE.PhysicalLightingModel {
  constructor(opts = {}) { super(); this.o = { wrap: 0.22, glint: 1, tint: null, bounce: 0.5, matte: false, ...opts }; }
  /** three.js lifts occlusion on white surfaces almost back to 1 (light bouncing on in the hollow). Entirely so, snow in the shade loses all shape; bounce says how much of that to keep */
  indirectDiffuse(builder) {
    const { ambientOcclusion: ao, irradiance, reflectedLight } = builder.context; const lifted = ao.mul(1.504).sub(3.674).mul(ao).add(3.17).mul(ao).max(ao);
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul(mix(ao, lifted, float(this.o.bounce))).mul(diffuseContribution).mul(1 / Math.PI));
  }
  /** a mirror-like rim makes a snowball look like glass */
  indirectSpecular(builder) { if (!this.o.matte) super.indirectSpecular(builder); }
  direct({ lightDirection, lightColor: raw, reflectedLight }) {
    const lit = this.o.gain ? raw.mul(this.o.gain) : raw, lightColor = this.o.tint ? lit.mul(vec3(...this.o.tint)) : lit;
    const ndl = dot(normalView, lightDirection); const w = float(this.o.wrap);
    const wrapped = ndl.add(w).div(w.add(1)).clamp(0, 1); const irr = wrapped.mul(wrapped).mul(0.35).add(wrapped.mul(0.65));
    const bleed = smoothstep(-0.25, 0.22, ndl).mul(smoothstep(0.65, 0.1, ndl)).mul(0.11);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(irr.mul(vec3(1)).add(bleed.mul(vec3(1.0, 0.80, 0.66)))).mul(diffuseContribution).mul(1 / Math.PI));
    if (this.o.glint) reflectedLight.directSpecular.addAssign(lightColor.mul(glints(lightDirection)).mul(smoothstep(-0.05, 0.2, ndl)).mul(this.o.glint));
    // broad sheen when looking towards the light: snow is strongly forward scattering
    const fwd = pow(max(dot(positionViewDirection.negate(), lightDirection), 0), 5).mul(pow(dot(normalView, positionViewDirection).clamp(0, 1).oneMinus(), 2)).mul(0.22);
    reflectedLight.directSpecular.addAssign(lightColor.mul(fwd).mul(smoothstep(-0.1, 0.3, ndl)));
  }
}
const glints = Fn(([L]) => {
  const d = length(positionView); const lod = floor(log2(max(d.mul(0.0024), 0.0045))); const cell = pow(float(2), lod); const p = positionWorld.div(cell).toVar();
  const c = floor(p.xz.add(p.y.mul(0.37))); const h = hash22(fract(c.mul(0.0137)).mul(219.7)); const f = fract(p.xz.add(p.y.mul(0.37))).sub(0.5);
  const a = h.x.mul(6.283), t = h.y.mul(0.85); const nr = normalize(normalView.add(vec3(cos(a), sin(a), 0.2).mul(t)));
  const s = pow(max(dot(nr, normalize(L.add(positionViewDirection))), 0), 420); const streak = length(cross(positionView, rush)).div(d.mul(d).mul(0.0024)); /* crystals it sweeps over in one exposure */ return s.mul(smoothstep(0.42, 0.12, length(f))).mul(smoothstep(26, 4, d)).mul(1.5).div(streak.mul(0.6).add(1));
});

export class SnowMaterial extends THREE.MeshStandardNodeMaterial { constructor(o) { super(); this._lm = o || {}; this.roughness = 0.78; this.metalness = 0; } setupLightingModel() { return new SnowLightingModel(this._lm); } }

export const ballUniforms = { pos: uniform(new THREE.Vector3(0, -99, 0)), radius: uniform(0.4), lit: uniform(1), amb: uniform(new THREE.Vector3(1, 1, 1)), fill: uniform(new THREE.Vector3(1, 1, 1)), side: uniform(new THREE.Vector2()), lamp: uniform(0), hand: uniform(new THREE.Vector4(1, 0, 0, 0)), churn: uniform(1) }; // how much of the flood light (lit), the sky light (amb) and the light of all other lamps (fill) the ball takes, tuned scene by scene. side: how much more sky light comes from the right and from above. lamp 0..1: flood light where the ball is. hand: direction of the light on the ball while the thrower holds it, w = how much that counts. churn 0..1: how torn the ball's track looks
/** the dark crescent where the ball meets the ground and the gap gets too narrow for any light (1 = open). For colours: it takes lamp light as well */
const crescent = (wide, deep) => Fn(([p, n]) => { const d = ballUniforms.pos.sub(p), r = ballUniforms.radius, up = dot(n, d); const h2 = max(dot(d, d).sub(up.mul(up)), 0); const gap = up.sub(max(r.mul(r).sub(h2), 0).sqrt()); return smoothstep(r.mul(wide), r.mul(-0.02), gap).pow(1.6).mul(deep).mul(smoothstep(r.mul(r).mul(1.6), r.mul(r), h2)) /* only beside the ball: on a hillside the ground far away can point past its centre too */.oneMinus(); });
export const ballContact = crescent(0.24, 0.96), snowContact = crescent(0.5, 0.5); /* snow passes light on underneath: a wide, soft shade in place of a dark line */
/** analytic ambient occlusion of the ball on any receiver (1 = open). Weak: the ball is white and lights the ground it stands on */
export const ballShade = Fn(([p, n]) => { const d = ballUniforms.pos.sub(p); const l = length(d); const r = ballUniforms.radius; const c = dot(n, d.div(l)).mul(0.5).add(0.5); return clamp(r.mul(r).div(l.mul(l).max(1e-3)).mul(c).mul(0.4), 0, 0.5).oneMinus(); });
/** the same with the crescent, for materials that have it nowhere else */
export const ballOcclusion = Fn(([p, n]) => min(ballShade(p, n), ballContact(p, n)));
/** screen-space occlusion next to the ball (0 = none): it is grainy there and the two functions above know better */
export const awayFromBall = Fn(([p]) => smoothstep(ballUniforms.radius.mul(1.5), ballUniforms.radius.mul(2.6), length(ballUniforms.pos.sub(p))));

export function makeSnowMaterial({ detail, trail }) {
  const m = new SnowMaterial({ wrap: 0.26, bounce: mix(float(0.5), float(1), ballUniforms.lamp) }); m.name = 'snow'; m.userData.aoMask = awayFromBall(positionWorld); m.shadowSide = THREE.FrontSide; /* the lit faces cast: with the back faces lamp light leaked through walls the ball touches */
  const surf = attribute('surf', 'vec4'); m._lm.glint = mix(float(0.8), float(2.6), surf.z.mul(surf.z)); // groomed, chopped, powder, bare (rock / dirt)
  const T = trail.sampleNode(positionWorld.xz);
  const S = Fn(() => { // returns world-space normal.xyz + cavity
    const P = positionWorld, d = length(positionView); const N = normalize(normalWorldGeometry).toVar(); const steep = smoothstep(0.62, 0.35, N.y);
    const flatUV = P.xz; const wallUV = select(abs(N.x).greaterThan(abs(N.z)), vec2(P.z, P.y), vec2(P.x, P.y)); const q = mix(flatUV, wallUV, step(0.5, steep));
    const nn = (t, s) => t.xy.mul(2).sub(1).mul(s);
    const groom = surf.x, rough = surf.y.add(T.w.mul(0.55).mul(ballUniforms.churn)).clamp(0, 1), powder = surf.z;
    const macro = texture(detail.snowSmooth, q.div(11.7)); const meso = texture(detail.snowSmooth, q.div(2.3).add(0.37)); const c1 = texture(detail.snowClump, q.div(1.55)); const c2 = texture(detail.snowClump, q.div(0.43).add(0.21)); const mic = texture(detail.snowSmooth, q.div(0.27));
    const near = smoothstep(16, 2, d), mid = smoothstep(60, 10, d), far = smoothstep(150, 25, d).mul(0.75).add(0.25);
    const g = nn(macro, mix(float(0.24), float(0.11), groom)).add(nn(meso, mix(float(0.20), float(0.055), groom).add(powder.mul(0.15)))).toVar(); // gentle: the lamps stand low, a slope of a few degrees already halves the light
    g.mulAssign(far); g.addAssign(nn(c1, rough.mul(0.62)).mul(mid)); g.addAssign(nn(c2, rough.mul(0.42).add(0.05)).mul(near)); g.addAssign(nn(mic, 0.16).mul(near));
    // corduroy: fine ridges along the track, wider lane seams every 5 m
    const u = uv().x; const lane = fract(u.div(5.2).add(0.5)).sub(0.5); const seam = exp(abs(lane).sub(0.5).mul(5.2).div(0.13).pow(2).negate());
    const ridge = sin(u.mul(6.2831853 / 0.055)).mul(0.22).mul(smoothstep(0.42, 0.12, fwidth(u).div(0.055))).mul(smoothstep(0.52, 0.78, texture(detail.noise, vec2(q.x.div(3.7), q.y.div(17))).r)); // only islands of it are left between tracks and drifted snow, and it fades out before it can alias
    g.x.addAssign(ridge.mul(smoothstep(0.5, 0.95, groom))); g.x.addAssign(seam.mul(sin(lane.sign().mul(1.2))).mul(0.32).mul(groom).mul(mid));
    // groove of the ball
    g.addAssign(vec2(T.y, T.z).clamp(-1.6, 1.6).negate().mul(mix(float(0.9), float(0.5), ballUniforms.lamp)));
    const n = select(steep.greaterThan(0.5), select(abs(N.x).greaterThan(abs(N.z)), vec3(0, g.y, g.x), vec3(g.x, g.y, 0)), vec3(g.x, 0, g.y));
    const cav = c1.z.sub(0.5).mul(rough).mul(0.9).add(meso.z.sub(0.5).mul(0.35)).add(1).clamp(0.55, 1.12);
    return vec4(normalize(N.add(n)), cav);
  })().toVar('snowN');
  m.normalNode = normalize(cameraViewMatrix.mul(vec4(S.xyz, 0)).xyz);
  const tone = texture(detail.noise, positionWorld.xz.div(31)).r.mul(0.6).add(texture(detail.noise, positionWorld.xz.div(6.3)).a.mul(0.4)).sub(0.5);
  const snowCol = vec3(0.895, 0.905, 0.915).mul(mix(mix(float(1), float(0.93), surf.x), float(1.05), surf.z)) /* packed snow is older and duller, fresh snow brighter: it is what the ball feeds on, so it has to be seen */.mul(tone.mul(0.07).add(1)).mul(mix(float(1), float(0.955), T.w));
  const dim = mix(float(1), float(0.3), ballUniforms.lamp); /* lamp light comes in from the side and reaches under the ball */
  m.colorNode = mix(snowCol, vec3(0.055, 0.047, 0.042), surf.w).mul(snowContact(positionWorld, normalWorldGeometry).oneMinus().mul(dim).oneMinus()); // as part of the colour, so the shade under the ball stays as blue as the snow around it
  m.roughnessNode = mix(float(0.80), float(0.62), surf.x);
  const groove = clamp(T.x.negate().mul(2.2), 0, 0.42);
  const soft = mix(float(1), float(0.22), ballUniforms.lamp); // lamp light comes in from the side: there a hollow would not get dark, it would only lose the blue of the sky and look dirty
  m.aoNode = S.w.oneMinus().mul(mix(float(1), float(0.4), ballUniforms.lamp)).oneMinus().mul(groove.mul(soft).oneMinus()).mul(ballShade(positionWorld, normalWorldGeometry).oneMinus().mul(soft).oneMinus());
  return m;
}
