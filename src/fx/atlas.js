// Powder puff atlas, baked on the GPU at start-up: 16 procedural snow clouds, each marched through its own 256 x 256 x 64 density grid.
// "Six-way lighting": the bake stores how much light arrives from +x +y +z / -x -y -z, so at run time any light direction is a weighted
// mix of six maps and every flat sprite is shaded like a little volume, with its own lumps, creases and lit edge.
//   A = light from +x, +y, +z (viewer side), sqrt(optical depth / TAU_MAX)      B = light from -x, -y, -z (behind), dissolve pattern
import * as THREE from 'three/webgpu';
import { Fn, If, Loop, uniform, uniformArray, instanceIndex, attributeArray, float, int, uint, uvec2, vec3, vec4, abs, min, max, exp, length, smoothstep, mix, uv, mx_noise_float, packUnorm4x8, unpackUnorm4x8 } from 'three/tsl';
import { rng } from '../core/math.js';
import { once } from '../core/programs.js';

export const TILES = 4, TAU_MAX = 6; // 4 x 4 tiles
const N = 256, D = 64, BALLS = 16;
/** tile families: 0..3 dense cauliflower, 4..7 soft lumps, 8..11 smooth veil, 12..15 torn wisps */
export const FAMILY = { dense: [0, 4], lumps: [4, 4], veil: [8, 4], wisps: [12, 4] };

// kind, edge softness, billow depth, optical depth per radius | noise frequency, domain warp, low frequency erosion, squash
const SPEC = i => { const f = i >> 2, k = (i & 3) / 3;
  if (f === 0) return [0, 0.05 + 0.03 * k, 0.30, 9, 2.3 + k * 0.7, 0.10, 0.20, 0.92];
  if (f === 1) return [0, 0.16 + 0.10 * k, 0.34, 4.6, 1.9 + k * 0.6, 0.22, 0.55, 0.80];
  if (f === 2) return [1, 0.55, 0.0, 5.5, 1.3 + k * 0.5, 0.30, 0.8, 0.78];
  return [2, 0.4, 0.0, 3.4, 1.5 + k * 0.5, 0.40, 0.9, 0.88]; };

export function bakePuffAtlas(renderer) {
  const S = TILES * N, V = N * N * D; const bx = attributeArray(V, 'float'), by = attributeArray(V, 'float'), out = attributeArray(S * S, 'uvec2');
  const u0 = uniform(new THREE.Vector4()), u1 = uniform(new THREE.Vector4()), seed = uniform(0), tile = uniform(0, 'uint'), balls = uniformArray(Array.from({ length: BALLS }, () => new THREE.Vector4()), 'vec4');
  const n3 = p => mx_noise_float(p); // gradient noise, about -1..1
  const at = (x, y, z) => x.add(y.mul(N)).add(z.mul(N * N));

  const density = Fn(() => {
    const i = instanceIndex, x = i.mod(N), y = i.div(N).mod(N), z = i.div(N * N);
    const p = vec3(float(x).add(0.5).div(N / 2), float(y).add(0.5).div(N / 2), float(z).add(0.5).div(D / 2)).sub(1).toVar(); const r = length(p); const d = float(0).toVar();
    If(r.lessThan(0.985), () => {
      const s = vec3(seed.mul(17.3), seed.mul(-9.1), seed.mul(5.7)); const f = u1.x, guard = smoothstep(0.98, 0.78, r);
      const w = vec3(n3(p.mul(f.mul(0.8)).add(s)), n3(p.mul(f.mul(0.8)).add(s).add(31.7)), n3(p.mul(f.mul(0.8)).add(s).add(77.1))); const q = p.add(w.mul(u1.y)).toVar();
      If(u0.x.lessThan(0.5), () => {
        // a heap of balls, then outward billows: round lumps with sharp creases, the cauliflower look of thrown powder
        const h = float(1e3).toVar(); Loop({ start: int(0), end: int(BALLS), type: 'int', condition: '<' }, ({ i: k }) => { const b = balls.element(k); const e = length(q.sub(b.xyz)).sub(b.w); const m = max(float(0.10).sub(abs(h.sub(e))), 0).div(0.10); h.assign(min(h, e).sub(m.mul(m).mul(0.025))); });
        const b1 = abs(n3(q.mul(f).add(s.yzx))), b2 = abs(n3(q.mul(f.mul(2.15)).add(s.zxy))), b3 = abs(n3(q.mul(f.mul(4.7)).sub(s))), b4 = abs(n3(q.mul(f.mul(9.6)).sub(s.yzx)));
        const bill = b1.mul(0.52).add(b2.mul(0.27)).add(b3.mul(0.14)).add(b4.mul(0.07)); h.subAssign(bill.mul(2).sub(0.35).mul(u0.z)); const e = u0.y;
        const core = smoothstep(e, e.mul(-1.6), h); const thin = mix(float(1), smoothstep(-0.55, 0.45, n3(p.mul(1.7).sub(s)).add(n3(p.mul(4.1).add(s)).mul(0.5))), u1.z); d.assign(core.mul(thin).mul(guard));
      }).ElseIf(u0.x.lessThan(1.5), () => {
        // veil: the finest dust, no outline at all, only broad uneven drifts that run out into nothing
        const n = n3(q.mul(f).add(s)).mul(0.55).add(n3(q.mul(f.mul(2.1)).sub(s)).mul(0.28)).add(n3(q.mul(f.mul(4.4)).add(s.yzx)).mul(0.13)).add(n3(q.mul(f.mul(9)).sub(s.zxy)).mul(0.06)); const env = smoothstep(1, 0.05, length(p.mul(vec3(1, float(1).div(u1.w), 1.05))));
        d.assign(env.mul(env).mul(max(n.mul(u1.z).mul(1.9).add(0.62), 0)).mul(guard));
      }).Else(() => {
        // wisps: haze torn to shreds by the wind, holes and threads at every scale
        const q2 = q.add(vec3(n3(q.mul(2.3).add(s.zxy)), n3(q.mul(2.3).sub(s)), n3(q.mul(2.3).add(s.yxz))).mul(0.16)); const n = n3(q2.mul(f).add(s)).mul(0.50).add(n3(q2.mul(f.mul(2.1)).sub(s)).mul(0.27)).add(n3(q2.mul(f.mul(4.3)).add(s.yzx)).mul(0.17)).add(n3(q2.mul(f.mul(8.8)).add(s.zxy)).mul(0.10)); const rg = abs(n3(q2.mul(f.mul(1.7)).sub(s.yxz))).oneMinus();
        const env = smoothstep(1, 0.1, length(p.mul(vec3(1, float(1).div(u1.w), 1)))); const v = n.mul(1.7).add(rg.mul(rg).mul(0.35)).add(env.mul(1.15)).sub(0.78); d.assign(smoothstep(0, 1.1, v).mul(env).mul(1.5).min(1).mul(guard));
      });
    });
    bx.element(i).assign(d);
  })().compute(V, [64]);

  const sumY = Fn(() => { const x = instanceIndex.mod(N), z = instanceIndex.div(N); const s = float(0).toVar(); Loop({ start: uint(0), end: uint(N), type: 'uint', condition: '<' }, ({ i }) => { const k = at(x, i, z); s.addAssign(bx.element(k)); by.element(k).assign(s); }); })().compute(N * D, [64]);
  const sumX = Fn(() => { const y = instanceIndex.mod(N), z = instanceIndex.div(N); const s = float(0).toVar(); Loop({ start: uint(0), end: uint(N), type: 'uint', condition: '<' }, ({ i }) => { const k = at(i, y, z); s.addAssign(bx.element(k)); bx.element(k).assign(s); }); })().compute(N * D, [64]);

  // snow scatters light many times: the slow exponentials keep the shaded side of a puff luminous instead of black
  const ms = t => exp(t.negate()).mul(0.62).add(exp(t.mul(-0.32)).mul(0.26)).add(exp(t.mul(-0.09)).mul(0.12));
  const compose = Fn(() => {
    const x = instanceIndex.mod(N), y = instanceIndex.div(N); const kxy = u0.w.mul(2 / N), kz = u0.w.mul(2 / D); const total = float(0).toVar(), T = float(1).toVar(), front = float(0).toVar(), P = vec3(0).toVar(), M = vec3(0).toVar(), E = float(0).toVar();
    const dens = z => { const k = at(x, y, z); const prev = x.greaterThan(uint(0)).select(bx.element(k.sub(1).max(uint(0))), float(0)); return bx.element(k).sub(prev); };
    Loop({ start: uint(0), end: uint(D), type: 'uint', condition: '<' }, ({ i }) => { total.addAssign(dens(i)); });
    Loop({ start: uint(0), end: uint(D), type: 'uint', condition: '<' }, ({ i }) => {
      const z = uint(D - 1).sub(i).toVar(), k = at(x, y, z).toVar(); const dn = dens(z).toVar();
      If(dn.greaterThan(0.0005), () => {
        const xm = bx.element(k), xp = bx.element(at(uint(N - 1), y, z)).sub(xm), ym = by.element(k), yp = by.element(at(x, uint(N - 1), z)).sub(ym); const s = dn.mul(kz), a = float(1).sub(exp(s.negate())); const w = T.mul(a).toVar();
        P.addAssign(w.mul(vec3(ms(xp.mul(kxy)), ms(yp.mul(kxy)), ms(front.mul(kz))))); M.addAssign(w.mul(vec3(ms(xm.mul(kxy)), ms(ym.mul(kxy)), ms(total.sub(front).mul(kz)))));
        const q = vec3(float(x).div(N / 2), float(y).div(N / 2), float(z).div(D / 2)).toVar(); const c = vec3(seed.mul(3.1), seed.mul(7.7), seed); E.addAssign(w.mul(n3(q.mul(3.1).add(c)).mul(0.55).add(n3(q.mul(6.7).sub(c)).mul(0.30)).add(n3(q.mul(14).add(c)).mul(0.15)).mul(0.95).add(0.5)));
        T.mulAssign(a.oneMinus()); front.addAssign(dn);
      });
    });
    const o = max(T.oneMinus(), 1e-4); const tau = total.mul(kz).div(TAU_MAX).clamp(0, 1).sqrt(); const px = tile.mod(uint(TILES)).mul(N).add(x), py = tile.div(uint(TILES)).mul(N).add(y);
    out.element(py.mul(S).add(px)).assign(uvec2(packUnorm4x8(vec4(P.div(o), tau)), packUnorm4x8(vec4(M.div(o), E.div(o)))));
  })().compute(N * N, [64]);

  once(() => { for (let t = 0; t < TILES * TILES; t++) {
    const s = SPEC(t), r = rng(t * 37 + 11); u0.value.set(s[0], s[1], s[2], s[3]); u1.value.set(s[4], s[5], s[6], s[7]); seed.value = t + 1.37; tile.value = t;
    // big ball in the middle, smaller ones clinging to it, smaller again further out
    balls.array.forEach((b, i) => { const a = r() * 6.283, z = r.range(-1, 1), c = Math.sqrt(1 - z * z), lvl = i < 3 ? 0 : i < 9 ? 1 : 2; const R = [0.36, 0.23, 0.14][lvl] * r.range(0.85, 1.2), q = [0.14, 0.40, 0.54][lvl] * r.range(0.8, 1.12); b.set(Math.cos(a) * c * q, Math.sin(a) * c * q * s[7], z * q, R); });
    renderer.compute([density]); renderer.compute([sumY]); renderer.compute([sumX]); renderer.compute([compose]);
  } });

  const bakeOut = (k, name) => {
    const rt = new THREE.RenderTarget(S, S, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }); const t = rt.texture; t.name = name; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 1;
    const m = new THREE.NodeMaterial(); m.name = 'bake:' + name; m.depthTest = m.depthWrite = false; m.fragmentNode = Fn(() => { const c = uvec2(uv().mul(S)); const e = out.element(c.y.mul(S).add(c.x)); return unpackUnorm4x8(k ? e.y : e.x); })();
    const q = new THREE.QuadMesh(m); once(() => { const prev = renderer.getRenderTarget(); renderer.setRenderTarget(rt); q.render(renderer); renderer.setRenderTarget(prev); }, () => m.dispose()); return t;
  };
  const A = bakeOut(0, 'puffA'), B = bakeOut(1, 'puffB');
  once(() => {}, () => { for (const b of [bx, by, out]) { try { renderer.backend.destroyAttribute(b.value); } catch { /* freed by the garbage collector */ } } // 40 MB of scratch memory
    for (const c of [density, sumX, sumY, compose]) c.dispose(); });
  return { A, B };
}
