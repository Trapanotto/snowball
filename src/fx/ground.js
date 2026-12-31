// The ground the particles know about: a scrolling 32 m x 32 m window of heights around the action, sampled from a CPU function a few rows per frame.
import * as THREE from 'three/webgpu';
import { Fn, attributeArray, uniform, int, vec3, floor, mix, max, abs, select } from 'three/tsl';

const N = 64, CELL = 0.5;
export class GroundMap {
  constructor() { this.h = attributeArray(N * N, 'float'); this.data = this.h.value.array; this.c = uniform(new THREE.Vector2(0, 0)); this.on = uniform(0); this.fn = null; this.i0 = this.j0 = NaN; this.todo = 0; }
  set(fn) { this.fn = fn; this.i0 = NaN; this.on.value = 0; }
  _cell(i, j) { this.data[(((j % N) + N) % N) * N + (((i % N) + N) % N)] = this.fn(i * CELL, j * CELL); }
  covers(x, z) { return this.on.value > 0 && Math.max(Math.abs(x - this.c.value.x), Math.abs(z - this.c.value.y)) < (N / 2 - 3) * CELL; }
  /** follow x,z: only rows and columns that enter the window are sampled again (about 64 height lookups per half metre), after a cut the window fills up within four frames */
  update(x, z) {
    if (!this.fn) return; this.c.value.set(x, z); const i1 = Math.floor(x / CELL) - N / 2, j1 = Math.floor(z / CELL) - N / 2, di = i1 - this.i0, dj = j1 - this.j0; if (di === 0 && dj === 0 && !this.todo) return;
    if (!(Math.abs(di) < N / 2 && Math.abs(dj) < N / 2)) { this.i0 = i1; this.j0 = j1; this.todo = N; this.on.value = 0; }
    if (this.todo) { for (let k = 0; k < N / 4; k++) { const j = this.j0 + N - this.todo--; for (let i = 0; i < N; i++) this._cell(this.i0 + i, j); } if (!this.todo) this.on.value = 1; }
    else {
      for (let k = 0; k < Math.abs(dj); k++) { const j = dj > 0 ? j1 + N - 1 - k : j1 + k; for (let i = 0; i < N; i++) this._cell(i1 + i, j); } for (let k = 0; k < Math.abs(di); k++) { const i = di > 0 ? i1 + N - 1 - k : i1 + k; for (let j = 0; j < N; j++) this._cell(i, j1 + j); }
      this.i0 = i1; this.j0 = j1;
    }
    this.h.value.needsUpdate = true;
  }
  /** compute shader: vec3(height, dh/dx, dh/dz). plane = (gx, gz, c) per particle: h = gx x + gz z + c; c > 1e8 means "stand on the window", which ends in a void outside of it */
  at(p, plane) {
    return Fn(() => {
      const g = p.xz.div(CELL).toVar(), f = floor(g).toVar(), t = g.sub(f).toVar(); const w = v => int(v).add(N * 4096).mod(N); const x0 = w(f.x), x1 = w(f.x.add(1)), y0 = w(f.y).mul(N), y1 = w(f.y.add(1)).mul(N);
      const a = this.h.element(y0.add(x0)), b = this.h.element(y0.add(x1)), c = this.h.element(y1.add(x0)), d = this.h.element(y1.add(x1)); const ab = mix(a, b, t.x).toVar(), cd = mix(c, d, t.x).toVar();
      const map = vec3(mix(ab, cd, t.y), mix(b.sub(a), d.sub(c), t.y).div(CELL), cd.sub(ab).div(CELL)); const o = abs(p.xz.sub(this.c)); const free = plane.z.greaterThan(1e8), inside = max(o.x, o.y).lessThan((N / 2 - 1.5) * CELL).and(this.on.greaterThan(0.5));
      return select(free, select(inside, map, vec3(-1e5, 0, 0)), vec3(plane.x.mul(p.x).add(plane.y.mul(p.z)).add(plane.z), plane.xy));
    })();
  }
}
