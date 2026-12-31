// Streams the mountain in 40 m slices. Heights live on the CPU grid that is also rendered, so physics touches exactly what you see.
import * as THREE from 'three/webgpu';
import { clamp, lerp } from '../core/math.js';

export const CHUNK = 40; const STEP = 0.5, ROWS = CHUNK / STEP; // 80 cells
const FINE = 20, FSTEP = 0.4; const U = (() => { const half = [0]; for (let u = FSTEP; u <= FINE + 1e-6; u += FSTEP) half.push(u); let st = FSTEP; while (half.length < 73) { st *= 1.185; half.push(half[half.length - 1] + st); } return Float32Array.from([...half.slice(1).reverse().map(v => -v), ...half]); })();
const COLS = U.length; const HALF = U[COLS - 1]; export const TERRAIN_HALF_WIDTH = HALF; // 145 columns
const LUTR = 0.1, LUT = (() => { const n = Math.ceil((2 * HALF) / LUTR) + 2, a = new Uint16Array(n); let c = 0; for (let i = 0; i < n; i++) { const u = -HALF + i * LUTR; while (c < COLS - 2 && U[c + 1] <= u) c++; a[i] = c; } return a; })();

function indexFor(step) {
  const idx = [], R = ROWS + 1; const v = (r, c) => r * COLS + c;
  for (let r = 0; r < ROWS; r += step) for (let c = 0; c < COLS - 1; c += step) { const a = v(r, c), b = v(r, c + step), d = v(r + step, c), e = v(r + step, c + step); if (((r / step + c / step) & 1) === 0) idx.push(a, b, e, a, e, d); else idx.push(a, b, d, b, e, d); }
  const sk = R * COLS; for (const [r, o, flip] of [[0, sk, 1], [ROWS, sk + COLS, 0]]) for (let c = 0; c < COLS - 1; c += step) { const a = v(r, c), b = v(r, c + step), d = o + c, e = o + c + step; if (flip) idx.push(a, d, b, b, d, e); else idx.push(a, b, d, b, e, d); }
  return new THREE.BufferAttribute(new Uint32Array(idx), 1);
}
const INDEX = [1, 2, 4].map(indexFor);

class Chunk {
  constructor(mat) {
    const n = (ROWS + 1 + 2) * COLS; this.h = new Float32Array((ROWS + 3) * COLS); this.cx = new Float32Array(ROWS + 3);
    this.pos = new Float32Array(n * 3); this.nor = new Float32Array(n * 3); this.surf = new Uint8Array(n * 4); this.uv = new Float32Array(n * 2);
    const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3)); g.setAttribute('surf', new THREE.BufferAttribute(this.surf, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2));
    g.setIndex(INDEX[0]); this.lods = INDEX.map(ix => { const q = new THREE.BufferGeometry(); for (const k in g.attributes) q.setAttribute(k, g.attributes[k]); q.setIndex(ix); q.boundingSphere = new THREE.Sphere(); return q; });
    this.mesh = new THREE.Mesh(this.lods[0], mat); this.mesh.receiveShadow = true; this.mesh.castShadow = true; this.mesh.name = 'terrain'; this.ready = false;
  }
}

export class Terrain {
  constructor({ scene, material, track, sectionHeight, sectionSurface }) { Object.assign(this, { scene, material, track, sectionHeight, sectionSurface }); this.chunks = new Map(); this.pool = []; this.job = null; this.group = new THREE.Group(); this.group.name = 'terrainGroup'; scene.add(this.group); this.onChunk = []; this.ahead = 460; this.behind = 50; }
  height(x, s) { const t = this.track, u = x - t.cxAt(s); return this._h(u, s, x); }
  _h(u, s, x) { let h = this.track.hill(u, s, x); return this.sectionHeight ? this.sectionHeight(u, s, x, h) : h; }
  *_build(i) {
    const c = this.pool.pop() || new Chunk(this.material); c.i = i; c.s0 = i * CHUNK; c.ready = false; const { h, cx, pos, nor, surf, uv } = c; const t = this.track; const sf = [0, 0, 0, 0]; let lo = 1e9, hi = -1e9;
    for (let r = -1; r <= ROWS + 1; r++) { const s = c.s0 + r * STEP, X = t.cxAt(s); cx[r + 1] = X; const o = (r + 1) * COLS; for (let k = 0; k < COLS; k++) { const v = this._h(U[k], s, X + U[k]); h[o + k] = v; } if ((r & 1) === 0) yield; }
    for (let r = 0; r <= ROWS; r++) {
      const s = c.s0 + r * STEP, X = cx[r + 1], dcx = (cx[r + 2] - cx[r]) / (2 * STEP), o = (r + 1) * COLS;
      for (let k = 0; k < COLS; k++) {
        const v = r * COLS + k, y = h[o + k]; const a = Math.max(0, k - 1), b = Math.min(COLS - 1, k + 1); const dx = (h[o + b] - h[o + a]) / (U[b] - U[a]); const ds = (h[o + COLS + k] - h[o - COLS + k]) / (2 * STEP) - dx * dcx; const l = 1 / Math.hypot(dx, 1, ds);
        pos[v * 3] = X + U[k]; pos[v * 3 + 1] = y; pos[v * 3 + 2] = -s; nor[v * 3] = -dx * l; nor[v * 3 + 1] = l; nor[v * 3 + 2] = ds * l; uv[v * 2] = U[k]; uv[v * 2 + 1] = s; if (y < lo) lo = y; if (y > hi) hi = y;
        this.sectionSurface(U[k], s, X + U[k], sf, l); surf[v * 4] = clamp(sf[0]) * 255; surf[v * 4 + 1] = clamp(sf[1]) * 255; surf[v * 4 + 2] = clamp(sf[2]) * 255; surf[v * 4 + 3] = clamp(sf[3]) * 255;
      }
      if ((r & 3) === 0) yield;
    }
    for (const [r, off] of [[0, ROWS + 1], [ROWS, ROWS + 2]]) for (let k = 0; k < COLS; k++) { const v = r * COLS + k, w = off * COLS + k; for (let j = 0; j < 3; j++) { pos[w * 3 + j] = pos[v * 3 + j]; nor[w * 3 + j] = nor[v * 3 + j]; } pos[w * 3 + 1] -= 0.8; for (let j = 0; j < 4; j++) surf[w * 4 + j] = surf[v * 4 + j]; uv[w * 2] = uv[v * 2]; uv[w * 2 + 1] = uv[v * 2 + 1]; }
    for (const k in c.geo.attributes) c.geo.attributes[k].needsUpdate = true;
    const mid = c.s0 + CHUNK / 2; for (const g of c.lods) { g.boundingSphere.center.set(t.cxAt(mid), (lo + hi) / 2, -mid); g.boundingSphere.radius = Math.hypot(HALF + 12, CHUNK / 2 + 2, (hi - lo) / 2 + 1); }
    c.lo = lo; c.hi = hi; c.ready = true; this.group.add(c.mesh); this.chunks.set(i, c); for (const f of this.onChunk) f(c, true);
  }
  /** needS: guaranteed track length; budget in ms (Infinity = build everything now) */
  update(s, budget = 1.6) {
    const a = Math.floor((s - this.behind) / CHUNK), b = Math.floor((s + this.ahead) / CHUNK); const t0 = performance.now();
    for (const [i, c] of this.chunks) if (i < a || i > b + 1) { this.chunks.delete(i); this.group.remove(c.mesh); c.ready = false; for (const f of this.onChunk) f(c, false); this.pool.push(c); }
    for (;;) {
      if (!this.job) { let next = null; for (let i = a; i <= b; i++) if (!this.chunks.has(i)) { next = i; break; } if (next === null) break; if ((next + 1) * CHUNK + 2 > this.track.y.length - 1) break; this.job = this._build(next); }
      if (this.job.next().done) this.job = null; if (performance.now() - t0 > budget) break;
    }
    for (const [, c] of this.chunks) { const d = c.s0 - s; const l = d < 42 ? 0 : d < 130 ? 1 : 2; if (c.mesh.geometry !== c.lods[l]) c.mesh.geometry = c.lods[l]; c.mesh.castShadow = d < 60; }
  }
  clear() { for (const [, c] of this.chunks) { this.group.remove(c.mesh); for (const f of this.onChunk) f(c, false); this.pool.push(c); } this.chunks.clear(); this.job = null; }
  /** height of the rendered surface; falls back to the analytic function outside the built range */
  heightAt(x, z) {
    const s = -z, i = Math.floor(s / CHUNK), c = this.chunks.get(i); if (!c) return this.height(x, s);
    const fr = (s - c.s0) / STEP, r = clamp(Math.floor(fr), 0, ROWS - 1), t = fr - r; const u = x - lerp(c.cx[r + 1], c.cx[r + 2], t); if (u <= -HALF || u >= HALF) return this.height(x, s);
    let k = LUT[Math.floor((u + HALF) / LUTR)]; if (U[k + 1] < u && k < COLS - 2) k++; const f = (u - U[k]) / (U[k + 1] - U[k]); const o = (r + 1) * COLS + k, h = c.h;
    return lerp(lerp(h[o], h[o + 1], f), lerp(h[o + COLS], h[o + COLS + 1], f), t);
  }
  normalAt(x, z, out, e = 0.3) { const hx = this.heightAt(x + e, z) - this.heightAt(x - e, z), hz = this.heightAt(x, z + e) - this.heightAt(x, z - e); return out.set(-hx, 2 * e, -hz).normalize(); }
}
