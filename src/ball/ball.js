// The hero: a hand-packed snowball. Lumpy displaced sphere, crystal detail at a constant real-world scale while it grows.
import * as THREE from 'three/webgpu';
import { Fn, texture, vec2, vec3, vec4, float, uniform, mix, normalize, abs, max, floor, fract, log2, exp2, positionGeometry, normalGeometry, transformNormalToView, attribute, smoothstep, pow, clamp, length, mrt, velocity, positionView, normalWorld, normalWorldGeometry, positionWorld, positionLocal, property } from 'three/tsl';
import { SnowMaterial, ballUniforms } from '../terrain/snow.js';
import { noise2 } from '../core/math.js';
import { trackMover, rigidVelocity } from '../core/view.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export function cubeSphere(n) {
  const pos = [], idx = []; const faces = [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
  for (const [f, a, b] of faces) { const o = pos.length / 3; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const u = Math.tan(((i / n) * 2 - 1) * Math.PI / 4), v = Math.tan(((j / n) * 2 - 1) * Math.PI / 4); const p = [0, 1, 2].map(k => f[k] + a[k] * u + b[k] * v); const l = Math.hypot(...p); pos.push(p[0] / l, p[1] / l, p[2] / l); } for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const p = o + j * (n + 1) + i; idx.push(p, p + 1, p + n + 2, p, p + n + 2, p + n + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
const n3 = (x, y, z, f, o) => (noise2(x * f + o, y * f - o * 0.7) + noise2(y * f + 31.7 + o, z * f + o) + noise2(z * f - 11.3, x * f + 5.9 + o)) / 2.1;

export function makeBallGeometry(res = 72, seed = 0) {
  const g = cubeSphere(res), p = g.attributes.position; const d = (x, y, z) => { const s = seed * 7.3; const big = n3(x, y, z, 1.35, s) * 0.013; const a = n3(x, y, z, 2.3, s + 4), lump = a * 0.013 - Math.max(0, 0.13 - Math.abs(a)) * 0.06 * Math.max(0, n3(z, x, y, 1.7, s + 6) + 0.12); const small = n3(x, y, z, 5.1, s + 9) * 0.0065; return 1 + big + lump + small - 0.004; };
  const nor = new Float32Array(p.count * 3), v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), t = new THREE.Vector3(), q = new THREE.Vector3(), r = new THREE.Vector3(); const e = 0.018;
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); t.set(0, 1, 0); if (Math.abs(v.y) > 0.8) t.set(1, 0, 0); a.crossVectors(t, v).normalize(); b.crossVectors(v, a); const at = w => { w.normalize(); return w.multiplyScalar(d(w.x, w.y, w.z)); }; const p0 = at(q.copy(v)).clone(); const p1 = at(q.copy(v).addScaledVector(a, e)).clone(); const p2 = at(r.copy(v).addScaledVector(b, e)); const n = p1.sub(p0).cross(p2.sub(p0)).normalize(); nor[i * 3] = n.x; nor[i * 3 + 1] = n.y; nor[i * 3 + 2] = n.z; p.setXYZ(i, p0.x, p0.y, p0.z); }
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.computeBoundingSphere(); return g;
}

/** broken-off piece of snow: crumbly, never round and never a cube */
export function makeLumpGeometry(res = 8, seed = 1) {
  const g = cubeSphere(res), p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const s = seed * 5.1; const box = Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)); let d = 0.84 / Math.pow(box, 0.16) + n3(v.x, v.y, v.z, 0.95, s) * 0.42 + n3(v.x, v.y, v.z, 2.3, s + 3) * 0.24 - Math.max(0, n3(v.x, v.y, v.z, 1.6, s + 8)) * 0.42; p.setXYZ(i, v.x * d, v.y * d * 0.86, v.z * d); }
  const w = mergeVertices(g, 1e-3); w.computeVertexNormals(); w.computeBoundingSphere(); return w;
}

export function makeBallMaterial(detail, radius = ballUniforms.radius, delta = null) {
  const grown = smoothstep(0.16, 0.5, radius); // in the hand and just thrown it has a crisp light side and a blue one, later the light wraps around it
  const pressed = mix(float(3.6), float(1), grown), dir = normalize(positionGeometry); // fingers press facets into a small ball, rolling evens them out
  const m = new SnowMaterial({ wrap: mix(float(0.12), float(0.42), grown), glint: 0.08, tint: [mix(float(1.07), float(1.13), grown), 0.97, mix(float(0.95), float(0.79), grown)], bounce: 0.12, matte: true, gain: ballUniforms.lit.mul(0.67).mul(mix(float(1), smoothstep(-0.05, 0.12, normalize(mix(normalWorldGeometry, normalWorld, 0.4)).dot(ballUniforms.hand.xyz)), ballUniforms.hand.w)) }); m.userData.skyShare = ballUniforms.amb; m.userData.lampShare = ballUniforms.fill; m.name = 'ball'; m.userData.aoMask = 0; m.userData.fineShadow = true;
  m.positionNode = dir.mul(length(positionGeometry).sub(1).mul(pressed).add(1)); const patch = property('float', 'ballPatch'); const N = Fn(() => {
    const n = normalize(dir.add(normalize(normalGeometry).sub(dir).mul(pressed))), p = positionGeometry; const w = pow(abs(n), vec3(5)).toVar(); w.divAssign(w.x.add(w.y).add(w.z)); const l = log2(max(radius, 0.05)).add(1.2); const k = fract(l), k0 = exp2(floor(l));
    const tri = (tex, s, amp) => { const c = q => { const t = texture(tex, q); return vec4(t.xy.mul(2).sub(1), t.z.sub(0.5), 0); }; const X = c(p.zy.mul(s)), Y = c(p.xz.mul(s)), Z = c(p.xy.mul(s)); const g = vec3(0, X.y, X.x).mul(w.x).add(vec3(Y.x, 0, Y.y).mul(w.y)).add(vec3(Z.x, Z.y, 0).mul(w.z)); return vec4(g.mul(amp), X.z.mul(w.x).add(Y.z.mul(w.y)).add(Z.z.mul(w.z))); };
    const amp = mix(float(1), float(0.2), smoothstep(0.08, 0.5, radius)); // hand packed and crumbly when small, rolled smooth when big
    const at = s => tri(detail.snowClump, s.mul(0.30), 0.24).add(tri(detail.snowClump, s.mul(1.1), 0.11).mul(vec4(1, 1, 1, 0.4))).add(tri(detail.snowSmooth, s.mul(0.7), 0.22).mul(vec4(1, 1, 1, 0.3)));
    const a = at(float(k0)), b = at(float(k0.mul(2))); const g = mix(a, b, k).mul(amp);
    // patches where snow was packed on in layers: they turn with the ball and draw the soft streaks that show how fast it rolls
    const P = tri(detail.snowSmooth, float(0.21), 0.66), Q = tri(detail.snowClump, float(0.34), 0.3); const big = smoothstep(0.12, 0.5, radius); patch.assign(P.w.mul(1.5).add(Q.w.mul(0.9)).mul(big)); return vec4(normalize(n.add(g.xyz).add(P.xyz.add(Q.xyz).mul(big.mul(0.5)))), g.w);
  })().toVar('ballN');
  m.normalNode = transformNormalToView(N.xyz);
  m.colorNode = vec3(0.905, 0.912, 0.918).mul(N.w.mul(0.12).add(patch.mul(0.16)).add(1)); m.roughnessNode = float(0.82);
  m.aoNode = N.w.mul(mix(float(0.25), float(1.2), grown)).add(patch.mul(0.75)).add(1).clamp(0.55, 1.12).mul(mix(mix(float(0.86), mix(float(0.74), float(0.96), ballUniforms.lamp), grown), float(1.08), smoothstep(-0.98, 0.5, normalWorldGeometry.y))).mul(max(float(0.3), normalWorld.x.mul(ballUniforms.side.x).add(normalWorld.y.max(-0.2).mul(ballUniforms.side.y)).add(1))); // brightest on top, dark towards the foot (unless lit snow around it shines up); the evening sky is not equally bright everywhere, that is what makes it round without a lamp
  m.shadowSide = THREE.FrontSide; m.castShadowPositionNode = positionLocal.mul(0.93); // the caster sits inside the surface, so the terminator stays soft
  m.mrtNode = mrt({ velocity: delta ? vec4(rigidVelocity(delta), positionView.z.negate(), 1) : vec4(velocity, positionView.z.negate(), 0.16) });
  return m;
}

export class Ball {
  constructor(detail) { this.mesh = new THREE.Mesh(makeBallGeometry(76), makeBallMaterial(detail, undefined, trackMover(ballUniforms.pos.value))); this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.name = 'ball'; this.group = new THREE.Group(); this.group.add(this.mesh); this.radius = 0.4; this.q = new THREE.Quaternion(); this._ax = new THREE.Vector3(); this._dq = new THREE.Quaternion(); this.spin = 0.5; /* half of what its way needs: at full speed the pattern would flicker from picture to picture */ }
  set(pos, r) { this.group.position.copy(pos); this.radius = r; this.mesh.scale.setScalar(r); ballUniforms.pos.value.copy(pos); ballUniforms.radius.value = r; }
  /** roll without slipping over ground normal n */
  roll(v, n, dt) { this._ax.crossVectors(n, v); const w = this._ax.length(); if (w < 1e-4) return; this._ax.divideScalar(w); this._dq.setFromAxisAngle(this._ax, (w / this.radius) * dt * this.spin); this.mesh.quaternion.premultiply(this._dq); }
}
