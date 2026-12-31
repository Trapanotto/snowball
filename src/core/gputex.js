// Tiling detail textures generated on the GPU at start-up (a few ms) instead of being downloaded.
import * as THREE from 'three/webgpu';
import { Fn, uv, vec2, vec3, vec4, float, floor, fract, sin, cos, dot, mod, mix, abs, max, min, texture, smoothstep, length, clamp } from 'three/tsl';
import { once } from './programs.js';

// setLayout turns a node function into a real function of the graphics program. Without it the whole body is written out again at every call, and programs of 200 KB take the browser seconds to translate
export const hash22 = Fn(([p]) => fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))).mul(43758.5453))).setLayout({ name: 'hash22', type: 'vec2', inputs: [{ name: 'p', type: 'vec2' }] });
const grad = ip => { const a = hash22(ip).x.mul(6.2831853); return vec2(cos(a), sin(a)); };
/** periodic gradient noise, ~[-1,1] */
export const pnoise = Fn(([p, per]) => {
  const i = floor(p), f = fract(p); const u = f.mul(f).mul(f).mul(f.mul(f.mul(6).sub(15)).add(10));
  const g = (x, y) => { const o = vec2(x, y); return dot(grad(mod(i.add(o), per)), f.sub(o)); };
  return mix(mix(g(0, 0), g(1, 0), u.x), mix(g(0, 1), g(1, 1), u.x), u.y).mul(1.5);
}).setLayout({ name: 'pnoise', type: 'float', inputs: [{ name: 'p', type: 'vec2' }, { name: 'per', type: 'float' }] });
export const pfbm = (p, per, oct, gain = 0.5) => { let s = float(0), a = 1, n = 0; for (let i = 0; i < oct; i++) { const k = 2 ** i; s = s.add(pnoise(p.mul(k).add(i * 11.3 * 0), float(per * k)).mul(a)); n += a; a *= gain; } return s.div(n); };
export const pbillow = (p, per, oct, gain = 0.5) => { let s = float(0), a = 1, n = 0; for (let i = 0; i < oct; i++) { const k = 2 ** i; s = s.add(abs(pnoise(p.mul(k), float(per * k))).mul(a)); n += a; a *= gain; } return s.div(n); };
/** periodic worley: returns F1 distance 0..1 */
export const pworley = Fn(([p, per]) => {
  const i = floor(p), f = fract(p); let d = float(8);
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const o = vec2(x, y); const r = o.add(hash22(mod(i.add(o), per))).sub(f); d = min(d, dot(r, r)); }
  return d.sqrt();
}).setLayout({ name: 'pworley', type: 'float', inputs: [{ name: 'p', type: 'vec2' }, { name: 'per', type: 'float' }] });

const quad = new THREE.QuadMesh();
/** Render a TSL node into a mip-mapped tiling texture. */
export function bakeTexture(renderer, size, node, { mips = true, type = THREE.UnsignedByteType, format = THREE.RGBAFormat, repeat = true, anisotropy = 8, name = 'baked' } = {}) {
  const [w, h] = Array.isArray(size) ? size : [size, size];
  const rt = new THREE.RenderTarget(w, h, { type, format, depthBuffer: false, generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const t = rt.texture; t.name = name; t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = anisotropy; t.colorSpace = THREE.NoColorSpace;
  const m = new THREE.NodeMaterial(); m.fragmentNode = node; m.depthTest = m.depthWrite = false; m.name = 'bake:' + name;
  once(() => { quad.material = m; const prev = renderer.getRenderTarget(); renderer.setRenderTarget(rt); quad.render(renderer); renderer.setRenderTarget(prev); }, () => m.dispose());
  return t;
}
/** height(uv)->float node  =>  RGBA texture: normal.xy (0..1), height, extra */
export function bakeNormal(renderer, size, heightFn, strength, extraFn, name) {
  const hTex = bakeTexture(renderer, size, vec4(heightFn(uv()), 0, 0, 1), { mips: false, type: THREE.HalfFloatType, name: name + ':h' });
  const node = Fn(() => {
    const e = 1 / size; const h = (x, y) => texture(hTex, uv().add(vec2(x * e, y * e))).r;
    // sobel, periodic thanks to repeat wrapping
    const gx = h(1, -1).add(h(1, 0).mul(2)).add(h(1, 1)).sub(h(-1, -1)).sub(h(-1, 0).mul(2)).sub(h(-1, 1)).mul(size / 8);
    const gy = h(-1, 1).add(h(0, 1).mul(2)).add(h(1, 1)).sub(h(-1, -1)).sub(h(0, -1).mul(2)).sub(h(1, -1)).mul(size / 8);
    const n = vec3(gx.mul(-strength), gy.mul(-strength), 1).normalize();
    return vec4(n.xy.mul(0.5).add(0.5), h(0, 0).mul(0.5).add(0.5), extraFn ? extraFn(uv()) : float(1));
  })();
  const t = bakeTexture(renderer, size, node, { name });
  once(() => {}, () => hTex.renderTarget.dispose()); // only needed for the normals
  return t;
}

export function makeDetailTextures(renderer) {
  const smoothH = p => pfbm(p.mul(4), 4, 6, 0.52).mul(0.8).add(pfbm(p.mul(24), 24, 3, 0.55).mul(0.12));
  // chopped / clumpy snow: rounded billows with sharp creases plus crumbs
  const clumpH = p => { const b = float(1).sub(pbillow(p.mul(5), 5, 5, 0.55).mul(1.9)); const w = pworley(p.mul(26), float(26)); const crumbs = smoothstep(0.42, 0.05, w).mul(smoothstep(-0.1, 0.5, pnoise(p.mul(7), float(7)))); return b.mul(0.75).add(crumbs.mul(0.16)); };
  const grain = p => hash22(floor(p.mul(1024))).x.mul(0.5).add(hash22(floor(p.mul(512)).add(7)).y.mul(0.5));
  const sparkle = p => { const c = floor(p.mul(256)); const h = hash22(c.add(3.7)); const f = fract(p.mul(256)).sub(0.5); return smoothstep(0.93, 1.0, h.x).mul(smoothstep(0.45, 0.1, length(f.sub(h.sub(0.5).mul(0.4))))); };
  const snowSmooth = bakeNormal(renderer, 1024, smoothH, 0.055, grain, 'snowSmooth');
  const snowClump = bakeNormal(renderer, 1024, clumpH, 0.05, sparkle, 'snowClump');
  // generic noise: fbm, billow, worley, white-ish
  const noise = bakeTexture(renderer, 512, Fn(() => { const p = uv(); return vec4(pfbm(p.mul(4), 4, 6).mul(0.5).add(0.5), pbillow(p.mul(5), 5, 5), pworley(p.mul(12), float(12)), pfbm(p.mul(16).add(0.5), 16, 4, 0.7).mul(0.5).add(0.5)); })(), { name: 'noise' });
  return { snowSmooth, snowClump, noise };
}
