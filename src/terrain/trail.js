// Scrolling imprint map around the ball: grooves, rims and churned snow, drawn as instanced stamps with MAX blending.
import * as THREE from 'three/webgpu';
import { texture, vec2, vec3, vec4, float, uniform, instancedDynamicBufferAttribute, positionGeometry, Fn, smoothstep, abs, max, exp, length, select, varying, step, mix } from 'three/tsl';

const SIZE = 48, RES = 2048, MAX = 192;
export class TrailMap {
  constructor(renderer) {
    this.renderer = renderer; this.size = SIZE;
    this.rt = new THREE.RenderTarget(RES, RES, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: false });
    this.tex = this.rt.texture; this.tex.wrapS = this.tex.wrapT = THREE.RepeatWrapping; this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.tex.name = 'trail';
    this.center = uniform(new THREE.Vector2(0, 0));
    this.cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage);
    const make = clear => {
      const m = new THREE.NodeMaterial(); m.depthTest = m.depthWrite = false; m.transparent = true; m.side = THREE.DoubleSide;
      const A = instancedDynamicBufferAttribute(this.a, 'vec4'), B = instancedDynamicBufferAttribute(this.b, 'vec4'); // A: centre.xy (uv), half length, half width ; B: dir.xy, depth, rim
      const p = positionGeometry.xy.mul(2); const ext = clear ? vec2(A.z, A.w) : vec2(A.z.add(A.w.mul(1.7)), A.w.mul(1.7));
      const l = p.mul(ext); const w = vec2(l.x.mul(B.x).sub(l.y.mul(B.y)), l.x.mul(B.y).add(l.y.mul(B.x))).add(A.xy);
      m.vertexNode = vec4(w.mul(2).sub(1).mul(vec2(1, -1)), 0, 1);
      if (clear) { m.fragmentNode = vec4(0, 0, 0, 0); m.blending = THREE.NoBlending; m.transparent = false; }
      else {
        const L = varying(l), S = varying(vec2(A.z, A.w)), D = varying(B.zw);
        m.fragmentNode = Fn(() => {
          const dx = max(abs(L.x).sub(S.x), 0); const q = length(vec2(dx, L.y)).div(S.y).toVar(); // capsule distance, 1 = groove edge
          const e = max(q.mul(q).oneMinus(), 0), soft = D.y.lessThan(0); const bowl = select(soft, e.mul(e.sqrt()), e.sqrt()); const rim = exp(q.sub(1.14).div(select(soft, float(0.32), float(0.17))).pow(2).negate());
          return vec4(bowl.mul(D.x), rim.mul(abs(D.y)), smoothstep(1.7, 0.9, q), 1);
        })();
        m.blending = THREE.CustomBlending; m.blendEquation = THREE.MaxEquation; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneFactor; m.blendEquationAlpha = THREE.MaxEquation; m.blendSrcAlpha = THREE.OneFactor; m.blendDstAlpha = THREE.OneFactor;
      }
      const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), m, MAX); mesh.frustumCulled = false; const s = new THREE.Scene(); s.add(mesh); for (let i = 0; i < MAX; i++) mesh.setMatrixAt(i, _m); return { mesh, scene: s };
    };
    this.stampPass = make(false); this.clearPass = make(true); this.list = []; this.clears = []; this.last = null; this.first = true;
  }
  /** carve a groove from (x0,z0) to (x1,z1); half width w, depth d, raised rim r (metres), soft: walls that slope instead of a cut edge */
  stamp(x0, z0, x1, z1, w, d, r = d * 0.35, soft = false) { if (soft) r = -Math.max(r, 1e-5);
    if (Math.abs(x0 - this.center.value.x) > SIZE * 0.46 || Math.abs(z0 - this.zc) > SIZE * 0.5) return;
    let dx = x1 - x0, dz = z1 - z0; const l = Math.hypot(dx, dz) || 1e-4; this._push(this.list, (x0 + x1) / 2, (z0 + z1) / 2, l / 2, w, dx / l, dz / l, d, r, w * 1.7 + l / 2);
  }
  _push(list, x, z, hl, hw, dx, dz, d, r, ext) {
    const u = (((x / SIZE) % 1) + 1) % 1, v = (((z / SIZE) % 1) + 1) % 1, e = ext / SIZE;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const U = u + i, V = v + j; if (U + e < 0 || U - e > 1 || V + e < 0 || V - e > 1) continue; if (list.length < MAX) list.push([U, V, hl / SIZE, hw / SIZE, dx, dz, d, r]); }
  }
  /** x,z = ball. The window reaches 30 m ahead and 18 m behind. */
  update(x, z) {
    const zc = z - 6; this.zc = zc;
    if (!this.last || Math.abs(x - this.last.x) > 20 || Math.abs(zc - this.last.z) > 20) { this._push(this.clears, x, zc, SIZE / 2, SIZE / 2, 1, 0, 0, 0, SIZE / 2); this.last = { x, z: zc }; }
    else {
      const l = this.last; const dz = zc - l.z, dx = x - l.x;
      if (Math.abs(dz) > 0.2) { const edge = zc + Math.sign(dz) * SIZE / 2; this._push(this.clears, x, edge - dz / 2, SIZE / 2, Math.abs(dz) / 2 + 0.06, 1, 0, 0, 0, SIZE / 2); l.z = zc; }
      if (Math.abs(dx) > 0.2) { const edge = x + Math.sign(dx) * SIZE / 2; this._push(this.clears, edge - dx / 2, zc, Math.abs(dx) / 2 + 0.06, SIZE / 2, 1, 0, 0, 0, SIZE / 2); l.x = x; }
    }
    this.center.value.set(l2(this.last.x), l2(this.last.z));
    const { renderer } = this; const prev = renderer.getRenderTarget(), ac = renderer.autoClear; renderer.autoClear = this.first; renderer.setRenderTarget(this.rt);
    for (const [list, p] of [[this.clears, this.clearPass], [this.list, this.stampPass]]) { if (!list.length && !this.first) continue; list.forEach((v, i) => { this.a.setXYZW(i, v[0], v[1], v[2], v[3]); this.b.setXYZW(i, v[4], v[5], v[6], v[7]); }); p.mesh.count = Math.max(1, list.length); if (!list.length) { this.a.setXYZW(0, -9, -9, 0, 0); } this.a.needsUpdate = this.b.needsUpdate = true; renderer.render(p.scene, this.cam); renderer.autoClear = false; list.length = 0; }
    this.first = false; renderer.setRenderTarget(prev); renderer.autoClear = ac;
  }
  /** TSL: vec4(height m, dHeight/dx, dHeight/dz, churn) at world xz, already windowed */
  sampleNode(xz) {
    return Fn(() => {
      const uvw = xz.div(SIZE); const e = 1.35 / RES; const h = o => { const t = texture(this.tex, uvw.add(o)); return mix(t.g, t.r.negate(), smoothstep(0.0, 0.02, t.r)); };
      const d = abs(xz.sub(this.center)); const win = smoothstep(SIZE * 0.5, SIZE * 0.42, max(d.x, d.y));
      const l = h(vec2(-e, 0)), r = h(vec2(e, 0)), b = h(vec2(0, -e)), f = h(vec2(0, e)); const k = 1 / (2 * e * SIZE);
      const c = texture(this.tex, uvw);
      return vec4(l.add(r).add(b).add(f).mul(0.25), r.sub(l).mul(k), f.sub(b).mul(k), c.b).mul(win);
    })();
  }
}
const _m = new THREE.Matrix4(); const l2 = v => v;
