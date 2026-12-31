// Small GPU toolbox shared by the powder modules: random numbers, turbulence, sprite discs.
import * as THREE from 'three/webgpu';
import { Fn, uint, float, vec3, sin, cos, uniform, uniformArray } from 'three/tsl';

/** integer hash (PCG): good, cheap random numbers in compute shaders */
export const pcg = Fn(([v]) => { const s = v.mul(uint(747796405)).add(uint(2891336453)).toVar(); const w = s.shiftRight(s.shiftRight(uint(28)).add(uint(4))).bitXor(s).mul(uint(277803737)).toVar(); return w.shiftRight(uint(22)).bitXor(w); });
/** k-th random number 0..1 of a particle */
export const rnd = (seed, k) => float(pcg(seed.add(uint(k * 7919 + 13)))).mul(1 / 4294967296);
/** direction on the unit sphere from two random numbers */
export const unit3 = (a, b) => { const y = a.mul(2).sub(1), p = b.mul(6.2831853), s = y.mul(y).oneMinus().max(0).sqrt(); return vec3(s.mul(cos(p)), y, s.mul(sin(p))); };
/** divergence-free turbulence (three octaves of ABC flow, about -1..1 per axis): air that curls instead of jittering */
export const flow = Fn(([p, t]) => {
  const abc = q => vec3(sin(q.z).add(cos(q.y)), sin(q.x).add(cos(q.z)), sin(q.y).add(cos(q.x)));
  return abc(p.add(vec3(0, t.mul(0.31), 0))).mul(0.42).add(abc(p.yzx.mul(2.17).add(vec3(t.mul(0.7), 1.7, 0.4))).mul(0.27)).add(abc(p.zxy.mul(4.61).add(vec3(2.1, t.mul(1.3), 5.2))).mul(0.17));
});
/** unit disc with inner rings: corners of a quad would only cost fill rate, inner vertices carry the light gradient across big puffs */
export function discGeometry(count) {
  const g = new THREE.InstancedBufferGeometry(), p = [0, 0, 0], ix = []; const A = 9, B = 12, R = 1 / Math.cos(Math.PI / B);
  for (let i = 0; i < A; i++) p.push(Math.cos((i / A) * 6.28319) * 0.55, Math.sin((i / A) * 6.28319) * 0.55, 0); for (let i = 0; i < B; i++) p.push(Math.cos((i / B) * 6.28319) * R, Math.sin((i / B) * 6.28319) * R, 0);
  for (let i = 0; i < A; i++) ix.push(0, 1 + i, 1 + ((i + 1) % A)); let a = 0, b = 0; while (a < A || b < B) { const ia = 1 + (a % A), ib = 1 + A + (b % B); if (b < B && (b + 0.5) / B <= (a + 0.5) / A) { ix.push(ia, ib, 1 + A + ((b + 1) % B)); b++; } else { ix.push(ia, ib, 1 + ((a + 1) % A)); a++; } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.instanceCount = count; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6); return g;
}
/** ring allocator: a slice [start, start + size) of a particle buffer that is overwritten oldest first */
export class Ring { constructor(start, size) { this.start = start; this.size = size; this.head = 0; } take(n) { const h = this.head; this.head = (h + n) % this.size; return h; } }
/** Spawn orders for a compute shader: a queue of fixed-size records that goes into a uniform array, at most `max` per frame. Nothing is allocated after start-up. */
export class Jobs {
  constructor(max, vecs, keep = 96) { this.max = max; this.vecs = vecs; this.node = uniformArray(Array.from({ length: max * vecs }, () => new THREE.Vector4()), 'vec4'); this.count = uniform(0, 'int'); this.q = Array.from({ length: keep }, () => new Float32Array(vecs * 4)); this.head = this.n = 0; }
  /** next free record, or null when far too much is going on */
  next() { if (this.n >= this.q.length) return null; return this.q[(this.head + this.n++) % this.q.length]; }
  upload() { const k = Math.min(this.n, this.max), A = this.node.array; for (let j = 0; j < k; j++) { const r = this.q[(this.head + j) % this.q.length]; for (let i = 0; i < this.vecs; i++) A[j * this.vecs + i].fromArray(r, i * 4); } this.head = (this.head + k) % this.q.length; this.n -= k; this.count.value = k; }
  clear() { this.n = 0; this.count.value = 0; }
}
/** Upper bound of how many particles are alive, kept on the CPU (time buckets of 1/8 s): draws and passes that have nothing to show are cut short. */
export class Alive {
  constructor() { this.b = new Int32Array(96); this.t = 0; this.i = 0; this.n = 0; }
  add(n, life) { this.b[(this.i + Math.min(94, Math.ceil(life * 8) + 1)) % 96] += n; this.n += n; }
  step(dt) { this.t += dt * 8; while (this.t >= 1) { this.t -= 1; this.i = (this.i + 1) % 96; this.n -= this.b[this.i]; this.b[this.i] = 0; } return this.n; }
  clear() { this.b.fill(0); this.n = 0; }
}
/** Which stretch of a ring can still contain living particles: `n` slots from `tail` on. Emissions are remembered in time slices of 1/8 s and dropped from the front once their longest life is over. */
export class Span {
  constructor(ring) { this.ring = ring; this.b = new Int32Array(64); this.end = new Float64Array(64); this.clear(); }
  add(n, life) { const h = this.h & 63; this.b[h] += n; this.end[h] = Math.max(this.end[h], this.now + life + 0.1); this.n += n; }
  step(dt) {
    this.now += dt; if (this.now >= this.next) { this.next = this.now + 0.125; if (this.b[this.h & 63] > 0) { if (this.h - this.t >= 63) this._drop(); this.h++; this.b[this.h & 63] = 0; this.end[this.h & 63] = 0; } }
    while (this.t < this.h && this.end[this.t & 63] < this.now) this._drop(); if (this.t === this.h && this.n > 0 && this.end[this.h & 63] < this.now) { this.b[this.h & 63] = 0; this.end[this.h & 63] = 0; this.n = 0; }
    const S = this.ring.size, n = Math.min(this.n, S); this.tail = (this.ring.head - n + S) % S; return n;
  }
  _drop() { this.n -= this.b[this.t & 63]; this.t++; }
  clear() { this.b.fill(0); this.end.fill(0); this.h = this.t = this.n = this.now = this.next = this.tail = 0; }
}
/** writes three numbers into a record */
export const put3 = (r, i, v) => { r[i] = v[0]; r[i + 1] = v[1]; r[i + 2] = v[2]; };
