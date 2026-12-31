// FX layer helpers. The FX layer is rendered after the main pass at half resolution, premultiplied, without a depth buffer: every material here fades by hand against scene depth.
import * as THREE from 'three/webgpu';
import { Fn, texture, vec2, vec3, vec4, float, screenUV, positionView, smoothstep, instancedDynamicBufferAttribute, positionGeometry, cameraViewMatrix, cameraProjectionMatrix, varying, length, exp, max, step, dot, pow, mix } from 'three/tsl';

/** view-space distance (metres, positive) of the opaque scene at a screen uv */
export const sceneDepth = (ctx, q = screenUV) => ctx.gfx.velocityNode.sample(q).z;
/** Material for ctx.fxScene. color: linear radiance vec3 node, alpha: opacity node 0..1, additive 0..1 (1 = pure light), soft: metres of fade where it meets geometry. For own vertex math pass vertexNode (clip space) and viewDepth (varying, metres). */
export function fxMaterial(ctx, { color, alpha, additive = 0, soft = 0.4, nearFade = 0.5, vertexNode = null, viewDepth = null, name = 'fx' }) {
  const m = new THREE.NodeMaterial(); m.name = name; m.transparent = true; m.depthTest = m.depthWrite = false; m.side = THREE.DoubleSide; m.blending = THREE.CustomBlending; m.blendEquation = THREE.AddEquation; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor; if (vertexNode) m.vertexNode = vertexNode;
  m.fragmentNode = Fn(() => { const z = viewDepth || positionView.z.negate(); const f = smoothstep(0, soft, sceneDepth(ctx).sub(z)).mul(smoothstep(0.12, 0.12 + nearFade, z)); const a = float(alpha).mul(f).clamp(0, 1).toVar(); return vec4(vec3(color).mul(a), a.mul(1 - additive)); })(); return m;
}

/** Halos around lamps, beacons, windows: one draw call for all. Visibility is tested at the lamp centre, so poles never cut the halo. */
export class Glows {
  constructor(ctx, cap = 256) {
    this.max = cap; this.a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage); this.free = []; this.n = 0; for (let i = 0; i < cap; i++) this.a.setXYZW(i, 0, -1e4, 0, 0);
    const A = instancedDynamicBufferAttribute(this.a, 'vec4'), B = instancedDynamicBufferAttribute(this.b, 'vec4'); const m = new THREE.NodeMaterial(); m.name = 'glow'; m.transparent = true; m.depthTest = m.depthWrite = false; m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor; m.blendSrcAlpha = THREE.ZeroFactor; m.blendDstAlpha = THREE.OneFactor;
    const view = cameraViewMatrix.mul(vec4(A.xyz, 1)).xyz; const q = varying(positionGeometry.xy.mul(2)), c = varying(B);
    const velTex = ctx.gfx.scenePass.getTexture('velocity'); // raw texture: pass nodes drag screen coordinates into the vertex stage
    const vis = varying(Fn(() => {
      const v = view.toVar(); const clip = cameraProjectionMatrix.mul(vec4(v, 1)).toVar(); const s = clip.xy.div(max(clip.w, 0.01)).mul(vec2(0.5, -0.5)).add(0.5).toVar(); let sum = float(0);
      for (const [x, y] of [[0, 0], [1, 0.4], [-0.4, 1], [-1, -0.4], [0.4, -1]]) sum = sum.add(step(v.z.negate().sub(max(A.w.mul(0.14), 0.35)), texture(velTex, s.add(vec2(x, y).mul(0.0035)).clamp(0.002, 0.998), 0).z));
      return sum.div(5).mul(smoothstep(0.2, 1.5, v.z.negate()));
    })());
    m.vertexNode = Fn(() => { const v = view.toVar(); const size = A.w.mul(v.z.negate().mul(0.012).add(1)); return cameraProjectionMatrix.mul(vec4(v.xy.add(positionGeometry.xy.mul(2).mul(size)), v.z, 1)); })(); // far lamps keep a visible halo
    m.fragmentNode = Fn(() => { const r = length(q); const h = exp(r.mul(r).mul(-26)).mul(1.1).add(exp(r.mul(-6.5)).mul(0.26)).mul(smoothstep(1, 0.55, r)); return vec4(c.rgb.mul(c.a).mul(h).mul(vis).mul(0.42), 0); })();
    const mesh = this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, cap); const I = new THREE.Matrix4(); for (let i = 0; i < cap; i++) mesh.setMatrixAt(i, I); mesh.frustumCulled = false; mesh.count = 1; mesh.name = 'glows'; mesh.renderOrder = 50; ctx.fxScene.add(mesh);
  }
  /** pos [x,y,z] world, color linear rgb, size = halo radius in metres, power 0..n. Returns a handle {set(pos,power), remove()} */
  add(pos, color = [1, 0.62, 0.25], size = 1.2, power = 1) { const i = this.free.pop() ?? (this.n < this.max ? this.n++ : -1); const h = { i, set: (p, w) => { if (h.i < 0) return; if (p) this.a.setXYZW(h.i, p[0] ?? p.x, p[1] ?? p.y, p[2] ?? p.z, size); if (w !== undefined) this.b.setW(h.i, w); this.a.needsUpdate = this.b.needsUpdate = true; }, remove: () => { if (h.i < 0) return; this.a.setXYZW(h.i, 0, -1e4, 0, 0); this.a.needsUpdate = true; this.free.push(h.i); h.i = -1; } }; if (i >= 0) { this.b.setXYZW(i, ...color, power); h.set(pos, power); this.mesh.count = Math.max(1, this.n); } return h; }
}
