// Static and moving obstacles as plain shapes, bucketed along the track. The ball only ever tests the few metres around it.
const CELL = 8;
/** local collider description + placement -> world collider */
export function toWorld(c, x, y, z, yaw = 0, scale = 1, extra = {}) {
  const C = Math.cos(yaw), S = Math.sin(yaw), [lx, ly, lz] = c.c || [0, 0, 0]; const w = { type: c.type, tag: c.tag || 'wall', smash: c.smash ?? Infinity, x: x + (lx * C + lz * S) * scale, y: y + ly * scale, z: z + (-lx * S + lz * C) * scale, live: true, ...extra };
  if (c.type === 'box') { w.hx = c.h[0] * scale; w.hy = c.h[1] * scale; w.hz = c.h[2] * scale; const a = yaw + (c.yaw || 0); w.cos = Math.cos(a); w.sin = Math.sin(a); w.ext = Math.hypot(w.hx, w.hz); }
  else { w.r = c.r * scale; w.hh = (c.hh ?? c.r) * scale; w.ext = w.r; }
  return w;
}
export class ColliderGrid {
  constructor() { this.cells = new Map(); this.stamp = 0; }
  _each(c, f) { const a = Math.floor((-c.z - c.ext) / CELL), b = Math.floor((-c.z + c.ext) / CELL); for (let i = a; i <= b; i++) f(i); }
  add(c) { c._k = []; this._each(c, i => { let l = this.cells.get(i); if (!l) this.cells.set(i, (l = [])); l.push(c); c._k.push(i); }); c._t = 0; return c; }
  remove(c) { if (!c._k) return; for (const i of c._k) { const l = this.cells.get(i); if (!l) continue; const j = l.indexOf(c); if (j >= 0) { l[j] = l[l.length - 1]; l.pop(); } if (!l.length) this.cells.delete(i); } c._k = null; c.live = false; }
  /** re-bucket after moving */
  move(c, x, y, z) { // both ends count: the front one reaches the next cell first
    if (c._k && Math.floor((-z - c.ext) / CELL) === Math.floor((-c.z - c.ext) / CELL) && Math.floor((-z + c.ext) / CELL) === Math.floor((-c.z + c.ext) / CELL)) { c.x = x; c.y = y; c.z = z; return; }
    this.remove(c); c.x = x; c.y = y; c.z = z; c.live = true; this.add(c);
  }
  /** calls f(collider, hit) for everything the sphere touches; hit = { nx,ny,nz, depth, px,py,pz } (reused object) */
  sphere(x, y, z, r, f) {
    const a = Math.floor((-z - r) / CELL), b = Math.floor((-z + r) / CELL); const st = ++this.stamp;
    for (let i = a; i <= b; i++) { const l = this.cells.get(i); if (!l) continue; for (let j = l.length - 1; j >= 0; j--) { const c = l[j]; if (!c || c._t === st || !c.live) continue; c._t = st; if (test(c, x, y, z, r)) f(c, H); } }
  }
  clear() { this.cells.clear(); }
}
const H = { nx: 0, ny: 0, nz: 0, depth: 0, px: 0, py: 0, pz: 0 };
export function test(c, x, y, z, r) {
  if (c.type === 'cyl') {
    const dx = x - c.x, dz = z - c.z, l = Math.hypot(dx, dz), R = c.r + r; if (l > R || y > c.y + c.hh + r || y < c.y - c.hh - r) return false; const top = c.y + c.hh, bot = c.y - c.hh;
    if (y <= top && y >= bot) { const k = l > 1e-5 ? 1 / l : 0; H.nx = k ? dx * k : 1; H.ny = 0; H.nz = dz * k; H.depth = R - l; H.px = c.x + H.nx * c.r; H.py = y; H.pz = c.z + H.nz * c.r; return true; }
    const e = y > top ? top : bot, q = Math.min(l, c.r), k = l > 1e-5 ? q / l : 0; H.px = c.x + dx * k; H.py = e; H.pz = c.z + dz * k; return finish(x, y, z, r);
  }
  if (c.type === 'sphere') { H.px = c.x; H.py = c.y; H.pz = c.z; const dx = x - c.x, dy = y - c.y, dz = z - c.z, l = Math.hypot(dx, dy, dz) || 1e-5; if (l > r + c.r) return false; H.nx = dx / l; H.ny = dy / l; H.nz = dz / l; H.depth = r + c.r - l; H.px += H.nx * c.r; H.py += H.ny * c.r; H.pz += H.nz * c.r; return true; }
  const wx = x - c.x, wy = y - c.y, wz = z - c.z; if (Math.abs(wy) > c.hy + r) return false; const lx = wx * c.cos - wz * c.sin, lz = wx * c.sin + wz * c.cos; if (Math.abs(lx) > c.hx + r || Math.abs(lz) > c.hz + r) return false;
  const qx = Math.max(-c.hx, Math.min(c.hx, lx)), qy = Math.max(-c.hy, Math.min(c.hy, wy)), qz = Math.max(-c.hz, Math.min(c.hz, lz));
  if (qx === lx && qy === wy && qz === lz) { // centre inside: leave through the nearest side
    const ax = c.hx - Math.abs(lx), ay = c.hy - Math.abs(wy), az = c.hz - Math.abs(lz); let nx = 0, ny = 0, nz = 0, d; if (ax < ay && ax < az) { nx = Math.sign(lx) || 1; d = ax; } else if (ay < az) { ny = Math.sign(wy) || 1; d = ay; } else { nz = Math.sign(lz) || 1; d = az; } H.nx = nx * c.cos + nz * c.sin; H.nz = -nx * c.sin + nz * c.cos; H.ny = ny; H.depth = d + r; H.px = x; H.py = y; H.pz = z; return true; }
  H.px = c.x + qx * c.cos + qz * c.sin; H.py = c.y + qy; H.pz = c.z - qx * c.sin + qz * c.cos; return finish(x, y, z, r);
}
function finish(x, y, z, r) { const dx = x - H.px, dy = y - H.py, dz = z - H.pz, l = Math.hypot(dx, dy, dz); if (l > r || l < 1e-6) return false; H.nx = dx / l; H.ny = dy / l; H.nz = dz / l; H.depth = r - l; return true; }
