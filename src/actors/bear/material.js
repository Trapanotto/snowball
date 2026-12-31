// Shading of everything on the bear. Fur: two shifted hair highlights (Kajiya-Kay), wrapped diffuse, light glowing through the tips against the lamp, dark roots, soft sky rim.
import * as THREE from 'three/webgpu';
import { shadowTexels, litTexel } from '../../env/softshadow.js';
import { Fn, uniform, positionLocal, positionPrevious, normalLocal, attribute, texture, abs, select, varying, vertexStage, vec3, vec4, float, cross, sign, dFdx, dFdy, positionView, mix, smoothstep, dot, normalize, pow, max, sqrt, length, tangentGeometry, tangentLocal, positionGeometry, positionViewDirection, normalView, normalViewGeometry, normalWorldGeometry, normalGeometry, diffuseColor, reflectVector, modelViewMatrix, cameraViewMatrix, luminance, context, vec2, cos, sin, interleavedGradientNoise, screenCoordinate, frameId } from 'three/tsl';

/** the sky is brighter overhead than the forest around, and the coat is thick: what looks down is darker, but the snow under him throws light back up */
export const overhead = y => mix(float(0.78), float(1.40), smoothstep(-0.7, 0.95, y));

/** the bottom of the coat: brightness of its colour and tip value for the light. Skin and hair roots share it, or one would see where every lock begins.
 *  long: 0 short .. 1 long hair, calm: below 1 when a drawn lock stands for several, contrast has to go down then */
export const bottom = (long, calm) => { const e = calm.sub(0.17).div(0.83); return { color: mix(float(1), float(0.54), smoothstep(0.04, 0.45, long).mul(e)), tip: mix(float(0.78), mix(float(0.85), float(0.12), long), e) }; };

/** how much a lock shows its own direction in the light. Short hair is lit like the skin it lies on, or the face would look speckled; a lock that stands for several has their mean direction */
export const ownWay = (long, calm) => smoothstep(0.04, 0.45, long).mul(0.68).add(0.32).mul(calm.mul(0.75).add(0.25));

/** the occlusion was baked on a bear standing on the snow: it opens up when the animal rears or lies on its back */
export const occlusion = (ao, u) => pow(ao.max(0.001), u.open.mul(-0.68).add(1));

/** two jittered bilinear taps instead of the scene's full contact-hardening filter */
export const softTaps = Fn(({ depthTexture, shadowCoord, shadow }, b) => { const map = shadowTexels(depthTexture, b.renderer), size = vec2(shadow.mapSize.x, shadow.mapSize.y), base = shadowCoord.xy.mul(size); const r = interleavedGradientNoise(screenCoordinate.xy.add(float(frameId.mod(8)).mul(5.588238))).mul(6.2831853), o = vec2(cos(r), sin(r)).mul(5); return litTexel(map, base.add(o), size, shadowCoord.z).add(litTexel(map, base.sub(o.mul(0.55)), size, shadowCoord.z)).mul(0.5); });

/** o.T: hair direction (view), o.tip: 0 root .. 1 tip, o.sheen: strength of the highlight (short hair is dull), o.ao: how open the place is, o.sky / o.key: light gathered beforehand (already balanced), o.vertex: gather the light per vertex (ribbons are a few pixels wide, that is as good as per pixel and far cheaper) */
class FurLighting extends THREE.LightingModel {
  constructor(o) { super(); this.o = o; }
  direct({ lightDirection: Ld, lightColor, lightNode, reflectedLight }) {
    const { T, tip, u, vertex, key, ao, sheen = 0.2 } = this.o, at = vertex ? vertexStage : x => x, N = vertex ? normalize(normalViewGeometry) : normalView, V = positionViewDirection; const Lc = (key ? key.mul(lightNode.shadowNode ?? 1) : mix(lightColor, vec3(luminance(lightColor)), u.adaptKey)).toVar();
    const nl = dot(N, Ld), tl = dot(T, Ld), sinTL = sqrt(max(float(1).sub(tl.mul(tl)), 0.02)), crevice = mix(float(1), nl.max(0).add(ao.mul(ao).mul(3.4)).sub(1).clamp(0, 1), 0.75), shade = mix(float(0.30), float(1), tip).mul(crevice); // roots sit in the shadow of the coat, and the lamp hardly reaches into folds
    const kd = nl.add(0.30).div(1.30).clamp(0, 1).mul(mix(float(1), sinTL, 0.55)).mul(shade).mul(1 / Math.PI);
    const Hv = normalize(Ld.add(V)), lobe = (shift, e) => { const t = normalize(T.add(N.mul(shift))), h = dot(t, Hv); return pow(sqrt(max(float(1).sub(h.mul(h)), 0.0001)), e); }; const vis = smoothstep(-0.12, 0.35, nl).mul(shade).mul(u.gloss).mul(sheen);
    const k1 = lobe(-0.12, 46).mul(0.030).mul(vis), k2 = lobe(0.16, 13).mul(0.060).mul(vis), glow = pow(max(dot(V.negate(), Ld), 0), 3).mul(pow(dot(N, V).clamp(0, 1).oneMinus(), 1.5)).mul(tip).mul(0.16); // hair lights up against the lamp
    const k = at(vec3(kd, k1, k2.add(glow))), base = sqrt(diffuseColor.rgb.max(0.0001)); reflectedLight.directDiffuse.addAssign(Lc.mul(diffuseColor.rgb).mul(k.x)); reflectedLight.directSpecular.addAssign(Lc.mul(vec3(1.0, 0.96, 0.90).mul(k.y).add(base.mul(k.z))));
  }
  indirect(builder) {
    const { ambientOcclusion, irradiance, reflectedLight } = builder.context, { tip, u, vertex, sky } = this.o, at = vertex ? vertexStage : x => x, ao = float(ambientOcclusion ?? 1);
    const N = vertex ? normalize(normalViewGeometry) : normalView, up = smoothstep(-0.35, 0.75, dot(N, cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz)), f = pow(dot(N, positionViewDirection).clamp(0, 1).oneMinus(), 2.6).mul(0.42).mul(up).add(0.012).mul(tip).mul(u.rim); // soft rim from the sky
    const E0 = irradiance.div(Math.PI), E = sky ? at(vec4(sky, f)) : vec4(mix(E0, vec3(luminance(E0)), u.adaptSky).mul(overhead(normalWorldGeometry.y)), f).toVar(), deep = at(mix(float(0.42), float(1), tip));
    reflectedLight.indirectDiffuse.addAssign(E.rgb.mul(deep).mul(diffuseColor.rgb).mul(ao)); reflectedLight.indirectSpecular.addAssign(E.rgb.mul(mix(vec3(0.5), sqrt(diffuseColor.rgb.max(0.0001)), 0.6)).mul(E.a).mul(ao));
  }
}
/** eyes, nose, claws: a normal glossy material that sees the same balanced light as the fur */
class PartMaterial extends THREE.MeshPhysicalNodeMaterial {
  constructor(u) { super(); this._u = u; }
  setupLightingModel(b) { const m = super.setupLightingModel(b), direct = m.direct, u = this._u; m.direct = function (o, ...r) { return direct.call(this, { ...o, lightColor: mix(o.lightColor, vec3(luminance(o.lightColor)), u.adaptKey) }, ...r); }; return m; }
}
export class HairLitMaterial extends THREE.MeshStandardNodeMaterial { constructor(o) { super(); this._o = o; this.metalness = 0; this.roughness = 0.9; } setupLightingModel() { return new FurLighting(this._o); } }

/** adaptKey / adaptSky: how far the eye balances coloured light on the fur (a brown bear stays brown at blue hour). open: 1 when the belly, hidden in the standing pose, sees the sky. grain: metres a drawn lock covers at least, per metre of distance */
export const makeLook = () => ({ adaptKey: uniform(0.66), adaptSky: uniform(1), gloss: uniform(1), rim: uniform(1), bright: uniform(new THREE.Vector3(0.44, 0.35, 0.36)) /* the bear of the film is a dark one, dark even in front of the bright slope */, snow: uniform(0.30), wind: uniform(1), tipGain: uniform(1), open: uniform(0), grain: uniform(0.003), lines: uniform(1100) });

export function makeSkinMaterials(ctx, u, lmax) {
  const noise = ctx.detail.noise, tone = attribute('tone', 'vec4'), F = attribute('fur', 'vec4'), G = tangentGeometry, T0 = varying(modelViewMatrix.mul(vec4(tangentLocal, 0)).xyz).normalize();
  const len = F.x.mul(F.x).mul(lmax), dark = smoothstep(0.20, 0.13, tone.x), long = smoothstep(0.012, 0.055, len).mul(F.w.mul(-0.7).add(1)).mul(dark.mul(-0.5).add(1)).toVar(), calm = mix(float(0.0018), float(0.0066), smoothstep(0.004, 0.075, len)).div(length(positionView).mul(u.grain).min(0.030)).clamp(0.25, 1).toVar(), low = bottom(long, calm), T = T0.add(normalViewGeometry.mul(G.w.mul(0.36).add(0.04).mul(ownWay(long, calm)))).normalize(); // the same values as in fur.js: the skin that shows between the locks has to look like more hair
  const skin = new HairLitMaterial({ T, tip: low.tip, ao: occlusion(F.y, u), sheen: long.mul(0.5).add(0.12), u }); skin.name = 'bearSkin'; skin.contextNode = context({ shadowFilter: softTaps });
  { const t0 = tone.rgb.mul(tone.rgb), g = normalize(G.xyz), P = positionGeometry, a = abs(normalGeometry); const at = p => select(a.x.greaterThan(max(a.y, a.z)), p.zy, select(a.y.greaterThan(a.z), p.xz, p.xy)).mul(6.2); let s = float(0); for (let i = 0; i < 4; i++) s = s.add(texture(noise, at(P.add(g.mul((i - 1.5) * 0.0042)))).a); const line = s.div(4).sub(0.5).mul(2.4).add(0.5).clamp(0, 1); // noise smeared along the coat: the finest hair between the ribbons
    const c = t0.mul(low.color).mul(line.sub(0.5).mul(mix(float(0.30), float(0.50), long)).add(1.08)); skin.colorNode = mix(c, t0, F.z).mul(u.bright); skin.aoNode = occlusion(F.y, u); skin.normalNode = normalViewGeometry;
    skin.positionNode = Fn(() => { const sink = normalLocal.mul(F.x.mul(F.x).mul(lmax).sub(0.022).max(0).mul(0.19)).toVar(); positionPrevious.subAssign(sink); return positionLocal.sub(sink); })(); } // the skin keeps below a long coat, or it would swallow the hair wherever a joint folds it
  // eyes and nose: the same balance of the blue light as the fur, and brows and fur hide most of the sky from the wet eye
  const parts = new PartMaterial(u); parts.name = 'bearParts'; const env = ctx.scene.environmentNode, wet = smoothstep(0.16, 0.08, tone.a), up = reflectVector.y; parts.envNode = mix(env, vec3(luminance(env)), u.adaptSky).mul(mix(float(0.55), smoothstep(0.02, 0.34, up).mul(4).add(0.10), wet)); // a wet eye mirrors a patch of sky under the brow, below that the dark cheek
  parts.colorNode = tone.rgb.mul(tone.rgb); parts.roughnessNode = tone.a; parts.aoNode = occlusion(F.y, u); parts.specularIntensity = 1; parts.metalness = 0;
  parts.normalNode = Fn(() => { // nose leather is pebbled, one millimetre or so
    const p = positionGeometry, h = texture(noise, vec2(p.x.add(p.z.mul(0.4)), p.y.sub(p.z.mul(0.3))).mul(56)).b.mul(-0.00042).mul(F.z), N = normalViewGeometry, sx = dFdx(positionView), sy = dFdy(positionView), r1 = cross(sy, N), r2 = cross(N, sx), det = dot(sx, r1); return normalize(N.mul(abs(det)).sub(r1.mul(dFdx(h)).add(r2.mul(dFdy(h))).mul(sign(det)))); })();
  return { skin, parts };
}
