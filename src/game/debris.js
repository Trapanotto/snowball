// Small rigid body solver for everything the ball sends flying: benches, planks, plates, fence rails, snowman parts. Boxes against ground, ball and simple walls.
import * as THREE from 'three/webgpu';
const G = 11, _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(1, 1, 1), _p = new THREE.Vector3(), _r = new THREE.Matrix4();
export class Debris {
  /** ground(x, z, y) -> { y, nx, ny, nz } */
  constructor(ground, max = 90) { this.ground = ground; this.max = max; this.list = []; this.ball = null; }
  /** body: { pos: Vector3, quat: Quaternion, half: [x,y,z], mass, vel?: Vector3, spin?: Vector3, set(matrix4), life?: seconds, onRest?, ice? } */
  add(b) { b.vel ||= new THREE.Vector3(); b.spin ||= new THREE.Vector3(); b.life ??= 14; b.age = 0; b.still = 0; b.asleep = false; b.scale ||= null; const [x, y, z] = b.half, m = b.mass || 5; b.im = 1 / m; b.ii = [3 / (m * (y * y + z * z)), 3 / (m * (x * x + z * z)), 3 / (m * (x * x + y * y))]; b.rad = Math.hypot(x, y, z); this.list.push(b); while (this.list.length > this.max) this._drop(0); return b; }
  _drop(i) { const b = this.list[i]; this.list.splice(i, 1); b.onEnd?.(b); }
  remove(b) { const i = this.list.indexOf(b); if (i >= 0) this.list.splice(i, 1); }
  clear() { for (const b of this.list) b.onEnd?.(b); this.list.length = 0; }
  /** ball = { pos, vel, r } ; onTouch(b, impulse) */
  update(dt, ball) {
    const n = Math.min(4, Math.max(1, Math.ceil(dt / 0.0085))), h = dt / n;
    for (let k = this.list.length - 1; k >= 0; k--) {
      const b = this.list[k]; b.age += dt; if (b.age > b.life || (ball && b.pos.z > ball.pos.z + 45)) { this._drop(k); continue; }
      if (b.asleep) { if (!ball || dist2(b.pos, ball.pos) > (b.rad + ball.r + 0.4) ** 2) continue; b.asleep = false; b.still = 0; }
      for (let i = 0; i < n; i++) this._step(b, h, ball);
      if (b.vel.lengthSq() < 0.05 && b.spin.lengthSq() < 0.12) { b.still += dt; if (b.still > 0.4) { b.asleep = true; b.vel.set(0, 0, 0); b.spin.set(0, 0, 0); } } else b.still = 0;
      _m.compose(b.pos, b.quat, b.scale || _s); b.set(_m);
    }
  }
  _step(b, h, ball) {
    b.vel.y -= G * h; b.vel.multiplyScalar(1 - 0.12 * h); b.spin.multiplyScalar(1 - 0.5 * h); b.pos.addScaledVector(b.vel, h); const w = b.spin.length(); if (w > 1e-4) { if (w > 28) b.spin.multiplyScalar(28 / w); _p.copy(b.spin).normalize(); b.quat.premultiply(_q.setFromAxisAngle(_p, b.spin.length() * h)).normalize(); }
    const R = rot(b.quat), [hx, hy, hz] = b.half; const g0 = this.ground(b.pos.x, b.pos.z, b.pos.y);
    if (b.pos.y - b.rad < g0.y + 0.3) { let deep = 0; const fr = g0.ice ? 0.12 : 0.62; for (let c = 0; c < 8; c++) { const lx = c & 1 ? hx : -hx, ly = c & 2 ? hy : -hy, lz = c & 4 ? hz : -hz; const rx = R[0] * lx + R[1] * ly + R[2] * lz, ry = R[3] * lx + R[4] * ly + R[5] * lz, rz = R[6] * lx + R[7] * ly + R[8] * lz; const g = b.rad > 0.35 ? this.ground(b.pos.x + rx, b.pos.z + rz, b.pos.y) : g0; const d = g.y - (b.pos.y + ry); if (d <= 0) continue; if (d > deep) deep = d; impulse(b, R, rx, ry, rz, g.nx, g.ny, g.nz, 0, 0, 0, 0.12, fr); } if (deep > 0.004) b.pos.y += Math.min(deep - 0.004, 0.25) * 0.7; }
    if (ball && dist2(b.pos, ball.pos) < (b.rad + ball.r) ** 2) { // sphere against oriented box
      const dx = ball.pos.x - b.pos.x, dy = ball.pos.y - b.pos.y, dz = ball.pos.z - b.pos.z; const lx = cl(R[0] * dx + R[3] * dy + R[6] * dz, hx), ly = cl(R[1] * dx + R[4] * dy + R[7] * dz, hy), lz = cl(R[2] * dx + R[5] * dy + R[8] * dz, hz); const rx = R[0] * lx + R[1] * ly + R[2] * lz, ry = R[3] * lx + R[4] * ly + R[5] * lz, rz = R[6] * lx + R[7] * ly + R[8] * lz; let nx = rx - dx, ny = ry - dy, nz = rz - dz; let l = Math.hypot(nx, ny, nz); if (l < ball.r) { if (l < 1e-4) { nx = b.pos.x - ball.pos.x; ny = 0.4; nz = b.pos.z - ball.pos.z; l = Math.hypot(nx, ny, nz) || 1; } nx /= l; ny /= l; nz /= l; ny = Math.max(ny, 0.05); const j = impulse(b, R, rx, ry, rz, nx, ny, nz, ball.vel.x, ball.vel.y + 1.2, ball.vel.z, 0.35, 0.3); b.pos.x += nx * (ball.r - l) * 0.8; b.pos.y += ny * (ball.r - l) * 0.8; b.pos.z += nz * (ball.r - l) * 0.8; if (j > 0) b.onTouch?.(b, j); }
    }
  }
}
const cl = (v, h) => (v < -h ? -h : v > h ? h : v), dist2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
const M = new Float64Array(9); function rot(q) { const { x, y, z, w } = q; M[0] = 1 - 2 * (y * y + z * z); M[1] = 2 * (x * y - z * w); M[2] = 2 * (x * z + y * w); M[3] = 2 * (x * y + z * w); M[4] = 1 - 2 * (x * x + z * z); M[5] = 2 * (y * z - x * w); M[6] = 2 * (x * z - y * w); M[7] = 2 * (y * z + x * w); M[8] = 1 - 2 * (x * x + y * y); return M; }
/** apply inverse world inertia */
function iinv(b, R, x, y, z, o) { const a = (R[0] * x + R[3] * y + R[6] * z) * b.ii[0], c = (R[1] * x + R[4] * y + R[7] * z) * b.ii[1], d = (R[2] * x + R[5] * y + R[8] * z) * b.ii[2]; o[0] = R[0] * a + R[1] * c + R[2] * d; o[1] = R[3] * a + R[4] * c + R[5] * d; o[2] = R[6] * a + R[7] * c + R[8] * d; return o; }
const _a = [0, 0, 0], _b = [0, 0, 0];
/** contact impulse at arm r along n against a surface moving with v. returns normal impulse */
function impulse(b, R, rx, ry, rz, nx, ny, nz, sx, sy, sz, e, mu) {
  const { vel: v, spin: w } = b; let vx = v.x + w.y * rz - w.z * ry - sx, vy = v.y + w.z * rx - w.x * rz - sy, vz = v.z + w.x * ry - w.y * rx - sz; const vn = vx * nx + vy * ny + vz * nz; if (vn >= 0) return 0;
  const K = (ax, ay, az) => { iinv(b, R, ry * az - rz * ay, rz * ax - rx * az, rx * ay - ry * ax, _a); return b.im + ax * (_a[1] * rz - _a[2] * ry) + ay * (_a[2] * rx - _a[0] * rz) + az * (_a[0] * ry - _a[1] * rx); };
  const hit = (j, ax, ay, az) => { v.x += j * b.im * ax; v.y += j * b.im * ay; v.z += j * b.im * az; iinv(b, R, (ry * az - rz * ay) * j, (rz * ax - rx * az) * j, (rx * ay - ry * ax) * j, _b); w.x += _b[0]; w.y += _b[1]; w.z += _b[2]; };
  const j = (-(1 + (vn < -0.8 ? e : 0)) * vn) / K(nx, ny, nz); hit(j, nx, ny, nz); const tx = vx - vn * nx, ty = vy - vn * ny, tz = vz - vn * nz, tl = Math.hypot(tx, ty, tz); if (tl > 1e-3) { const ax = tx / tl, ay = ty / tl, az = tz / tl; hit(-Math.min(mu * j, tl / K(ax, ay, az)), ax, ay, az); } return j;
}
