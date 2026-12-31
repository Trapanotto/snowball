// Pools for repeated props: one draw call per geometry/material, individual instances can be moved, tinted or freed at any time.
import * as THREE from 'three/webgpu';
const HIDE = new THREE.Matrix4().makeScale(0, 0, 0).setPosition(0, -1e4, 0);
export class InstancePool {
  constructor(geometry, material, max, { castShadow = true, receiveShadow = true, name = 'pool', parent = null } = {}) {
    const m = this.mesh = new THREE.InstancedMesh(geometry, material, max); m.name = name; m.castShadow = castShadow; m.receiveShadow = receiveShadow; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < max; i++) m.setMatrixAt(i, HIDE); m.count = 1; this.used = 0; this.free_ = []; this.max = max; parent?.add(m);
  }
  alloc(matrix) { let i = this.free_.pop(); if (i === undefined) { if (this.used >= this.max) return -1; i = this.used++; this.mesh.count = Math.max(1, this.used); } this.set(i, matrix); return i; }
  set(i, matrix) { if (i < 0) return; this.mesh.setMatrixAt(i, matrix); this.mesh.instanceMatrix.needsUpdate = true; }
  free(i) { if (i < 0) return; this.set(i, HIDE); this.free_.push(i); }
}
