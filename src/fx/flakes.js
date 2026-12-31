// Light snowfall: flakes that live in a box around the camera and wrap from one side to the other. No simulation, their path is a formula.
import * as THREE from 'three/webgpu';
import { Fn, If, instanceIndex, uniform, varyingProperty, positionGeometry, cameraPosition, cameraViewMatrix, cameraProjectionMatrix, float, vec2, vec3, vec4, sin, dot, length, max, min, mod, mix, smoothstep, exp } from 'three/tsl';
import { sceneDepth } from '../core/glow.js'; import { rnd } from './common.js';

const CAP = 2600, NEARBOX = 1100; // a third of them in a small box right in front of the lens, the rest gives depth
export class Flakes {
  constructor(ctx) {
    this.ctx = ctx; this.k = 0; const u = this.u = { drift: uniform(new THREE.Vector3()), eyeVel: uniform(new THREE.Vector3()), time: uniform(0), k: uniform(0) }; this.drift = u.drift.value; const lf = ctx.lf, atmo = ctx.atmo;
    const q = varyingProperty('vec2', 'fq'), col = varyingProperty('vec4', 'fc'), vz = varyingProperty('float', 'fz'); const m = new THREE.NodeMaterial(); m.name = 'snowfall'; m.transparent = true; m.depthTest = m.depthWrite = false; m.side = THREE.DoubleSide; m.blending = THREE.CustomBlending; m.blendSrc = m.blendSrcAlpha = THREE.OneFactor; m.blendDst = m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
    m.vertexNode = Fn(() => {
      const i = instanceIndex, s = i.add(77), R = k => rnd(s, k), near = i.lessThan(NEARBOX).select(float(1), float(0)); const box = mix(vec3(34, 15, 34), vec3(7, 5, 7), near).toVar(); const clip = vec4(0, 0, 2, 1).toVar();
      const w = u.time.mul(R(5).mul(1.4).add(0.5)).add(R(6).mul(6.28)); const p = vec3(R(1), R(2), R(3)).mul(box).add(u.drift.mul(mix(float(0.75), float(1.25), R(4)))).add(vec3(sin(w), sin(w.mul(1.3)).mul(0.3), sin(w.mul(0.83).add(1.7))).mul(0.16)).toVar();
      p.assign(mod(p.sub(cameraPosition).add(box.mul(0.5)), box).sub(box.mul(0.5))); const d = length(p).toVar(); // wrapped around the camera
      const fade = smoothstep(0.5, 0.38, max(max(p.x.abs().div(box.x), p.y.abs().div(box.y)), p.z.abs().div(box.z))).mul(smoothstep(0.35, 0.9, d)).mul(smoothstep(R(7).mul(0.98), R(7).add(0.02), u.k)).toVar();
      If(fade.greaterThan(0.003), () => {
        const P = p.add(cameraPosition).toVar(), v = cameraViewMatrix.mul(vec4(P, 1)).toVar(); const size = mix(float(0.0045), float(0.013), R(8).mul(R(9))).toVar(), min_ = v.z.negate().mul(0.0011); const grow = max(size, min_).toVar(); // never thinner than a pixel, dimmer instead
        const vel = cameraViewMatrix.mul(vec4(u.eyeVel.negate(), 0)).xyz; const g = positionGeometry.xy.mul(2); const sm = vec2(vel.xy.sub(v.xy.div(v.z).mul(vel.z))).mul(0.011).toVar(), sl = length(sm).toVar(); const dir = sm.div(max(sl, 1e-5)); const side = vec2(dir.y.negate(), dir.x); // streak along the path during the exposure
        v.xy.addAssign(dir.mul(g.x.mul(grow.add(sl.mul(0.5)))).add(side.mul(g.y.mul(grow)))); q.assign(g); vz.assign(v.z.negate()); const f = lf.at(P); const key = vec3(0.96, 0.72, 0.36).mul(f.r).mul(0.75), amb = vec3(0.06, 0.17, 0.36).mul(f.b);
        col.assign(vec4(key.add(amb).add(vec3(0.4, 0.2, 0.07).mul(f.a)), fade.mul(size.div(grow)).mul(size.div(grow)).mul(grow.div(grow.add(sl.mul(0.4)))).mul(1.6).min(0.95))); clip.assign(cameraProjectionMatrix.mul(v));
      });
      return clip;
    })();
    m.fragmentNode = Fn(() => { const a = exp(dot(q, q).mul(-3.2)).mul(col.a).mul(smoothstep(0, 0.15, sceneDepth(ctx).sub(vz))); return vec4(col.rgb.mul(a), a); })();
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 1; const o = this.mesh = new THREE.Mesh(g, m); o.name = 'snowfall'; o.frustumCulled = false; o.renderOrder = 12; ctx.fxScene.add(o);
  }
  set(k) { this.k = Math.min(1, Math.max(0, k || 0)); }
  update(dt, time, wind, camera, eyeVel) { const u = this.u, d = this.drift; u.k.value += (this.k - u.k.value) * Math.min(1, dt * 1.5); u.time.value = time % 4000; d.x += (wind[0] * 0.8 + 0.15) * dt; d.y -= 0.85 * dt; d.z += wind[2] * 0.8 * dt; u.eyeVel.value.copy(eyeVel); this.mesh.geometry.instanceCount = u.k.value > 0.004 ? CAP : 1; }
}
