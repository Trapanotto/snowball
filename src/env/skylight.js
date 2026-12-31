// The light of the sky and of the snow around, blurred for every roughness and laid out flat in one small picture (the sphere unfolded to a square, seven blur steps on top of each other).
// Replaces three's cube map: a cube is one more kind of texture in every program, which costs the driver 0.14 s each to translate.
import * as THREE from 'three/webgpu';
import { Fn, Loop, If, uv, vec2, vec3, vec4, float, int, uint, abs, max, min, floor, sqrt, cos, sin, cross, normalize, select, clamp, mix, texture, materialEnvRotation } from 'three/tsl';
import { bakeTexture } from '../core/gputex.js';
const LEVELS = 7, SIZE = 96, TILE = SIZE + 2, HIGH = TILE * LEVELS; // one texel of margin around each step, filled with what lies beyond the edge
/** radiance(d): colour from direction d. Returns node(direction, roughness) */
export function bakeSkyLight(renderer, radiance) {
  const picture = Fn(() => {
    const p = uv().mul(vec2(TILE, HIGH)).toVar(), k = floor(p.y.div(TILE)).toVar(), q = vec2(p.x, p.y.sub(k.mul(TILE))).sub(1).div(SIZE).mul(2).sub(1).toVar();
    If(abs(q.x).greaterThan(1), () => { q.assign(vec2(q.x.sign().mul(2).sub(q.x), q.y.negate())); }); If(abs(q.y).greaterThan(1), () => { q.assign(vec2(q.x.negate(), q.y.sign().mul(2).sub(q.y))); });
    const h = abs(q.x).add(abs(q.y)).oneMinus().toVar(), t = max(h.negate(), 0), N = normalize(vec3(q.x.sub(q.x.sign().mul(t)), h, q.y.sub(q.y.sign().mul(t)))).toVar();
    const rough = k.div(LEVELS - 1).oneMinus().max(0).sqrt().oneMinus().toVar(), a = rough.mul(rough).toVar(), a2 = a.mul(a).toVar();
    const X = normalize(cross(select(abs(N.z).lessThan(0.999), vec3(0, 0, 1), vec3(1, 0, 0)), N)).toVar(), Y = cross(N, X).toVar(), sum = vec3(0).toVar(), weight = float(0).toVar();
    Loop({ start: int(0), end: int(256), type: 'int', condition: '<', name: 'i' }, ({ i }) => { // GGX lobe, seen straight on
      const u = float(i).add(0.5).div(256), f = float(i).mul(0.61803398875).fract().mul(6.283185307), D = float(1).div(u.oneMinus().add(a2.mul(u))), c = u.oneMinus().sub(a2.mul(u)).mul(D).toVar();
      If(c.greaterThan(0), () => { const s = a.mul(2).mul(sqrt(u.mul(u.oneMinus()))).mul(D); sum.addAssign(radiance(N.mul(c).add(X.mul(cos(f)).add(Y.mul(sin(f))).mul(s))).mul(c)); weight.addAssign(c); });
    });
    return vec4(sum.div(weight), 1);
  })();
  const map = bakeTexture(renderer, [TILE, HIGH], picture, { mips: false, repeat: false, anisotropy: 1, type: THREE.HalfFloatType, name: 'skyLight' });
  const look = Fn(([dir, rough]) => {
    const d = dir.div(abs(dir.x).add(abs(dir.y)).add(abs(dir.z))).toVar(), t = max(d.y.negate(), 0); // y is up
    const q = vec2(d.x.add(select(d.x.greaterThanEqual(0), t, t.negate())), d.z.add(select(d.z.greaterThanEqual(0), t, t.negate()))).mul(0.5).add(0.5).mul(SIZE).add(1).toVar();
    const l = clamp(rough.mul(float(2).sub(rough)), 0, 1).mul(LEVELS - 1).toVar(), k = min(floor(l), LEVELS - 2).toVar(); const at = k => texture(map, vec2(q.x, q.y.add(k.mul(TILE))).div(vec2(TILE, HIGH))).level(0).rgb;
    return mix(at(k), at(k.add(1)), l.sub(k));
  }).setLayout({ name: 'skyLight', type: 'vec3', inputs: [{ name: 'dir', type: 'vec3' }, { name: 'rough', type: 'float' }] });
  /** answers like three's own environment node: the lighting asks once for the reflection and once for the soft light from all sides */
  const node = Fn(b => { const c = b.context; return look(materialEnvRotation.mul(c.getUV(null, b)), float(c.getTextureLevel(null))); });
  return { map, look, node };
}
