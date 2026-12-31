// The one material people and their gear are made of: fabric, leather, skin, hair, plastic, goggles. Everything that differs sits in vertex attributes.
//   color.rgb albedo, color.a baked shade    mat = (roughness, sheen, kind / 8, 4th: on shell the glow of neon dyes, which turn blue light into their own colour; on smooth parts metal; on twill a woven check; on knit a band of stars around chest and arms)
//   kind: 0 smooth, 1 shell nylon, 2 twill, 3 knit, 4 fleece, 5 leather / rubber, 6 skin, 7 hair, 8 lens
import * as THREE from 'three/webgpu';
import { Fn, If, uv, texture, attribute, vec2, vec3, vec4, float, mix, smoothstep, dot, cross, normalize, abs, sign, max, min, pow, sin, cos, fract, floor, length, exp, step, reflect, dFdx, dFdy, positionView, positionWorld, positionViewDirection, normalView, normalWorld, normalViewGeometry, normalWorldGeometry, cameraViewMatrix, faceDirection, diffuseContribution, specularColor, specularColorBlended, positionGeometry } from 'three/tsl';
import { bakeTexture, pfbm, pworley, pnoise } from '../../core/gputex.js';
import { get } from '../../core/meshio.js';
const BASE = import.meta.env?.BASE_URL ?? './';

/** slope + occlusion atlas (three separate measures in one picture) */
export async function loadAtlas(file) { const b = await (await get(`${BASE}tex/${file}.avif`)).blob(); const im = await createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); const t = new THREE.Texture(im); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true; t.name = 'humans_map'; return t; }

/** 8 cm tile of cloth structure: r woven, g knit, b fleece, a leather / pores (heights 0..1) */
function clothTile(renderer) {
  return bakeTexture(renderer, 512, Fn(() => { const p = uv().toVar(); const w = p.mul(60); const odd = step(0.5, fract(floor(w.x).add(floor(w.y)).mul(0.5))); const f = fract(w).sub(0.5); const th = (a, b) => cos(a.mul(3.1416)).max(0).mul(cos(b.mul(2.4)).max(0).mul(0.55).add(0.45)); const woven = mix(th(f.x, f.y), th(f.y, f.x), odd); const g = p.mul(10); const rip = smoothstep(0.42, 0.5, abs(fract(g.x).sub(0.5))).max(smoothstep(0.42, 0.5, abs(fract(g.y).sub(0.5))));
    const k = p.mul(vec2(16, 20)); const kx = fract(k.x).sub(0.5), ky = fract(k.y.add(abs(kx).mul(0.9))).sub(0.5); const knit = exp(ky.mul(ky).mul(-14)).mul(smoothstep(0.5, 0.30, abs(kx))).mul(smoothstep(0.0, 0.10, abs(kx)).mul(0.6).add(0.4));
    const fl = pfbm(p.mul(18), 18, 4, 0.62).mul(0.7).add(0.5); const c = pworley(p.mul(46), float(46)); const le = smoothstep(0.05, 0.6, c).oneMinus().mul(0.7).add(pnoise(p.mul(30), float(30)).mul(0.25));
    return vec4(woven.mul(0.75).add(rip.mul(0.25)), knit, fl, le.add(0.15)); })(), { name: 'clothTile', anisotropy: 4 });
}

/** wrapped light through cloth fibres and skin, and the glow of neon cloth, on top of the standard model */
class BodyLighting extends THREE.PhysicalLightingModel {
  constructor(m) { super(); this.m = m; }
  direct(input, builder) { const { lightDirection, lightColor, reflectedLight } = input; super.direct({ ...input, lightColor: lightColor.mul(smoothstep(-0.02, 0.14, dot(this.m.nodes.geo, lightDirection))) }, builder); /* bumps on the far side catch no light */ const ndl = dot(normalView, lightDirection); const { skin, fuzz, glow } = this.m.nodes;
    const band = smoothstep(-0.35, 0.10, ndl).mul(smoothstep(0.55, 0.0, ndl)); reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuseContribution).mul(band).mul(vec3(0.30, 0.085, 0.045).mul(skin).add(vec3(0.05).mul(fuzz))).mul(1 / Math.PI)); reflectedLight.directDiffuse.addAssign(diffuseContribution.mul(lightColor.b.mul(glow).mul(ndl.clamp()).mul(1 / Math.PI))); }
  indirectDiffuse(builder) { super.indirectDiffuse(builder); const { ambientOcclusion, irradiance, reflectedLight } = builder.context; reflectedLight.indirectDiffuse.mulAssign(mix(vec3(1), vec3(0.88, 0.52, 0.52), this.m.nodes.skin)); /* blue sky on skin would look like plaster; on film faces in the shade stay reddish and dark */ reflectedLight.indirectDiffuse.addAssign(diffuseContribution.mul(irradiance.b.mul(this.m.nodes.glow).mul(ambientOcclusion ?? 1).mul(1 / Math.PI))); }
}
export class BodyMaterial extends THREE.MeshStandardNodeMaterial {
  setupLightingModel() { return new BodyLighting(this); }
  setupSpecular() { super.setupSpecular(); const k = this.nodes.gloss; specularColor.mulAssign(k); specularColorBlended.mulAssign(k); } // fibres swallow the mirror light: with the 4 % of plastic every black coat turns grey
}

export function humanMaterial(ctx, atlas, meta) {
  const S = meta.atlas * 0.002; const m = new BodyMaterial(); m.name = 'human'; m.userData.fineShadow = true; const tile = clothTile(ctx.renderer), d = ctx.detail;
  const mat = attribute('mat', 'vec4'), colS = attribute("color", "vec4"), col = vec4(colS.rgb.mul(colS.rgb), colS.a), kind = mat.z.mul(8).toVar(); const is = k => smoothstep(0.6, 0.3, abs(kind.sub(k)));
  const q = uv().mul(S), T = texture(atlas, uv()), dist = length(positionView); const skin = is(6), hair = is(7), lens = is(8), shell = is(1), twill = is(2), knit = is(3), fleece = is(4), leather = is(5); const flat = cross(dFdx(positionView), dFdy(positionView)), geo = normalViewGeometry.mul(sign(dot(flat, positionViewDirection)).mul(sign(dot(flat, normalViewGeometry)))); m.nodes = { skin, fuzz: mat.y, glow: mat.w.mul(shell), geo, gloss: twill.max(knit).max(fleece).mul(0.75).add(shell.mul(0.35)).oneMinus() }; // geo: normal of that side of the cloth we look at (folds, open collars)
  const near = smoothstep(9, 2, dist);
  // single strands: noise pulled long along the growth direction (v of the hair charts)
  const strand = texture(d.noise, vec2(q.x.div(0.055), q.y.div(1.1))).a.sub(0.5).mul(hair).mul(smoothstep(12, 3, dist)).toVar();
  const N = Fn(() => {
    const px = dFdx(positionView), py = dFdy(positionView), n = geo.toVar(); const r1 = cross(py, n), r2 = cross(n, px), det = dot(px, r1).mul(faceDirection); const s = T.xy.sub(0.5).mul(3.2).toVar();
    // crumple: centimetre creases of stiff nylon, softer for everything else
    s.addAssign(texture(d.snowClump, q.div(0.62)).xy.sub(0.5).mul(shell.mul(0.17).add(twill.mul(0.10)).add(leather.mul(0.16)))); s.addAssign(texture(d.snowSmooth, q.div(0.17)).xy.sub(0.5).mul(shell.mul(0.20).add(twill.mul(0.22)).add(fleece.mul(0.3)).add(knit.mul(0.25)).add(skin.mul(0.10)).add(leather.mul(0.25))).mul(near));
    const h = texture(tile, q.div(vec2(0.08))); const hh = h.r.mul(shell.mul(0.00016).add(twill.mul(0.00026))).add(h.g.mul(knit).mul(0.0011)).add(h.b.mul(fleece).mul(0.0011)).add(h.a.mul(leather.mul(0.00035).add(skin.mul(0.00012)))).mul(near).add(strand.mul(0.0011));
    const du = dFdx(q), dv = dFdy(q); const hx = dot(s, du).add(dFdx(hh)), hy = dot(s, dv).add(dFdy(hh)); return normalize(abs(det).mul(n).sub(sign(det).mul(hx.mul(r1).add(hy.mul(r2)))));
  })();
  m.normalNode = N; m.side = m.shadowSide = THREE.DoubleSide;
  const h2 = texture(tile, q.div(vec2(0.08))), tone = texture(d.noise, q.div(0.9)).r.sub(0.5).mul(0.16).add(texture(d.noise, q.div(0.21)).a.sub(0.5).mul(0.10)).add(1);
  const cavity = mix(float(1), h2.g.mul(0.5).add(0.62), knit.mul(near)).mul(mix(float(1), h2.b.mul(0.5).add(0.72), fleece.mul(near)));
  // skin and hair carry paint (brows, stubble, strands) in the occlusion channel, so it has to act on direct light too
  const pt = smoothstep(0.0, 0.80, T.z).mul(0.92).add(0.08), paint = mix(vec3(1), pow(vec3(pt), vec3(1.22, 1.0, 0.86)), skin).mul(mix(float(1), pt.mul(strand.mul(0.9).add(1)), hair.mul(0.85)));
  // goggles mirror the slope: bright snow below, a dark line of trees, open sky
  const R = reflect(positionViewDirection.negate(), normalView).transformDirection(cameraViewMatrix.transpose()), az = R.x.div(abs(R.z).add(0.25)); const ridge = sin(az.mul(2.3).add(0.6)).mul(0.045).add(sin(az.mul(6.1)).mul(0.022)).add(sin(az.mul(17)).mul(0.010)).add(0.055); const scene = mix(mix(vec3(0.95, 0.98, 1.05), vec3(0.10, 0.13, 0.17), smoothstep(-0.12, 0.0, R.y)), vec3(1.0), smoothstep(ridge.sub(0.02), ridge.add(0.05), R.y));
  const rim = pow(dot(normalView, positionViewDirection).clamp(0, 1).oneMinus(), 3.2);
  // patterns, in metres of cloth: a lumberjack check, and the band of a Norwegian sweater at the height of the chest (rest shape, so it goes on across the upper arms)
  const line = (x, w) => smoothstep(w + 0.05, w - 0.05, abs(fract(x).sub(0.5))), cx = q.x.div(0.066), cy = q.y.div(0.066), check = line(cx, 0.25).add(line(cy, 0.25)).mul(0.5).add(line(cx.add(0.5), 0.05).max(line(cy.add(0.5), 0.05)).mul(0.22));
  const py = positionGeometry.y, sx = abs(fract(q.x.div(0.052)).sub(0.5)), sy = abs(py.sub(1.292)).div(0.052), star = smoothstep(0.06, -0.02, sx.add(sy).sub(0.44)).mul(smoothstep(0.02, 0.07, abs(sx.sub(sy)))), dots = smoothstep(0.30, 0.22, abs(fract(q.x.div(0.013)).sub(0.5))).mul(smoothstep(0.0055, 0.0035, abs(abs(py.sub(1.292)).sub(0.042)))), rail = smoothstep(0.0035, 0.0020, abs(abs(py.sub(1.292)).sub(0.054)));
  const base = mix(mix(col.rgb, col.rgb.mul(check.mul(0.94).oneMinus().max(0.05)), mat.w.mul(twill)), vec3(0.50, 0.46, 0.38), star.max(dots).max(rail).mul(mat.w).mul(knit));
  // in a warm room the lamps hang above the tables: hair, brows and shoulders catch the light, laps and chins stay dark; and dark cloth drops to a reddish black, as it does for a camera set for lamp light
  const room = ctx.atmo?.lfNode ? smoothstep(0.20, 0.42, ctx.atmo.lfNode.a) : float(0), dark = dot(base, vec3(0.3, 0.5, 0.2)), deep = mix(vec3(1), vec3(1, 0.80, 0.72).mul(dark.div(dark.add(0.030))), room.mul(skin.oneMinus()));
  m.colorNode = base.mul(mix(vec3(1), scene, lens)).mul(paint).mul(tone).mul(cavity).mul(rim.mul(mat.y).mul(1.7).add(1)).mul(deep).add(rim.mul(mat.y).mul(0.004));
  m.roughnessNode = mat.x.add(tone.sub(1).mul(0.35)).clamp(0.05, 1); m.metalnessNode = lens.mul(0.85).max(is(0).mul(mat.w));
  m.aoNode = T.z.mul(col.a);
  if (ctx.atmo?.lfNode) m.userData.lampShare = mix(float(1), normalWorld.y.mul(1.35).add(1.15).max(0.22), room);
  return m;
}
