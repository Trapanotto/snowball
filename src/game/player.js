// The snowball as a physical thing: rolls on whatever World.ground reports, flies off kickers, grows in fresh snow, crumbles when it hits something hard.
import * as THREE from 'three/webgpu';
import { clamp, lerp, damp, smooth } from '../core/math.js';
const G = 10.6; export const R_MIN = 0.105, R_MAX = 1.22, R_START = 0.115;
const HARD = { trunk: 1, rock: 1.15, wall: 0.8, post: 0.75, furniture: 0.32, fence: 0.35, vehicle: 1.5 };
const _n = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3(), _q = new THREE.Vector3();

export class Player {
  constructor(world, ball) { this.w = world; this.ball = ball; this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.n = new THREE.Vector3(0, 1, 0); this.last = new THREE.Vector3(); this.input = { steer: 0, hop: false }; this.on = {}; this.steer = 0; this.r = R_START; this.vis = R_START; this.dist = 0; this.lap(0); this.bias = { x: 0, k: 0 }; this.reset(this.pos, this.vel, R_START); }
  reset(pos, vel, r = R_START) { this.pos.copy(pos); this.vel.copy(vel); this.last.copy(pos); this.r = this.vis = r; this.grounded = false; this.air = 0; this.airY = pos.y; this.launch = 0; this.jumped = false; this.safe = 0; this.hopT = 0; this.kind = 'snow'; this.dead = false; this.steer = 0; this.free = false; this.surf = [0, 0, 1, 0]; this.speed = vel.length(); this.stamped = false; this.coyote = 0; this.bump = 0; this.growRate = 0; this.maxR = r; this.hopBuf = 0; this.stall = this.stalls = 0; this.wall = 0; this.deep = this.soft = 0; }
  emit(k, a) { this.on[k]?.(a); }
  /** what the snow gives, lap by lap. packed: growth per metre on the groomed run, enough in the first lap, later it is frozen hard and rubs snow off. fresh: how much is left of ordinary powder. The heaped patches keep feeding, from then on they decide. hard: how much a blow costs */
  lap(n) { const k = smooth(0, 4, n); this.packed = n ? lerp(0.0006, -0.00135, k) : 0.00135; this.fresh = n ? lerp(0.8, 0.42, k) : 1; this.hard = n ? lerp(1.2, 2.35, k) : 1; }
  /** target speed for the distance travelled so far */
  cruise() { const s = this.w.cur; return (12.2 + 11.5 * (1 - Math.exp(-this.dist / 4200)) + clamp(this.r) * 2.6) * (s?.pace ?? 1); }
  update(dt) {
    if (this.dead) return; const n = Math.max(1, Math.min(10, Math.ceil(dt / 0.0042))), h = dt / n; this.steer = damp(this.steer, this.input.steer, 11, dt); this.safe -= dt; this.hopT -= dt; this.hopBuf = this.input.hop ? 0.14 : this.hopBuf - dt; /* pressed just before touching down: remembered */ this.last.copy(this.pos); for (let i = 0; i < n && !this.dead; i++) this._step(h);
    const moved = Math.hypot(this.pos.x - this.last.x, this.pos.z - this.last.z); this.speed = this.vel.length(); if (!this.free) this.dist += Math.max(0, this.last.z - this.pos.z); this._size(moved, dt); this._show(dt, moved); this._unstick(dt);
  }
  /** nothing may stop the run for good: whoever hangs somewhere gets pushed off, harder every time, and loses a little snow */
  _unstick(dt) {
    if (this.free || this.dead) return; if (this.speed > 2.4) { this.stall = 0; if (this.speed > 7) this.stalls = 0; return; } this.stall += dt; if (this.stall < 0.6 || this.dist - (this.from || 0) < 4) return;
    this.stall = 0; const k = Math.min(++this.stalls, 5), x = this.w.track.cxAt(-this.pos.z), side = (this.bias.k > 0.1 ? Math.sign(x + this.bias.x - this.pos.x) : this.wall) || (Math.random() < 0.5 ? -1 : 1); this.vel.addScaledVector(_r, side * (2.6 + k)).addScaledVector(_f, 1.5 + k * 0.6); this.vel.y = 3.4 + k * 0.5; this.pos.y += 0.02; this.grounded = false; this.jumped = true; this.emit('nudge', this); this.safe = 0; this.hurt(0.012 + 0.006 * k, { soft: true }); if (this.bias.k <= 0.1) this.wall = -side; // next time the other way
  }
  _step(h) {
    const { pos: p, vel: v, w } = this, T = w.track; const s = -p.z, d = (T.cxAt(s + 2) - T.cxAt(s - 2)) / 4; _f.set(d, 0, -1).normalize(); _r.set(-_f.z, 0, _f.x);
    v.y -= G * h;
    if (this.free) { p.addScaledVector(v, h); return; }
    const g0 = w.ground(p.x, p.z, p.y - this.r * 0.4), ice = g0.ice; const agility = lerp(10.5, 6.6, clamp(this.r)) * (this.grounded ? (ice ? 0.42 : 1) : 0.34);
    let vf = v.dot(_f), vl = v.dot(_r); const want = this.steer * lerp(7.2, 9.6, clamp(vf / 24)); const dv = (want - vl) * (1 - Math.exp(-(agility / 2.3) * h)); v.addScaledVector(_r, clamp(dv, -agility * 2.2 * h, agility * 2.2 * h));
    if (this.bias.k) v.addScaledVector(_r, clamp((this.bias.x - (p.x - T.cxAt(s))) * 2.4 - vl * 1.6, -14, 14) * this.bias.k * h); // gentle guidance towards a set-piece
    if (this.grounded) { const vt = this.cruise(); v.addScaledVector(_f, clamp((vt - vf) * 1.25, -5.5, 8.5) * h); } else if (vf < 8) v.addScaledVector(_f, 5 * h);
    const e = Math.abs(p.x - T.cxAt(s)) - T.wAt(s) - 16; if (e > 0) v.addScaledVector(_r, -Math.sign(p.x - T.cxAt(s)) * Math.min(e, 6) * 5 * h); // the mountain leads you back
    if (this.hopBuf > 0 && this.hopT <= 0 && (this.grounded || this.coyote > 0)) { this.hopBuf = 0; this.hopT = 0.55; this.launch = v.y; v.y += 5.3; /* seen from the slope: about a second in the air and 1.3 m high, enough for a bench or a body on the ground */ p.y += 0.02; this.grounded = false; this.coyote = 0; this.jumped = true; this.emit('hop', this); }
    p.addScaledVector(v, h);
    const g = w.ground(p.x, p.z, p.y - this.r * 0.4); _n.set(g.nx, g.ny, g.nz); if (_n.z < -0.5 && this.vel.dot(_n) > 4) _n.set(0, 1, 0); /* on the edge of a lip the ground seems to face forward: it must not push the ball ahead */ const sink = g.kind === 'snow' ? 0.96 : 1;
    // a patch of deep snow is no step: the ball breaks into it at full depth and then works its way up until it lies in it up to a sixth
    const D = g.kind === 'snow' ? w.softAt(p.x, p.z) : 0, S = this.soft; if (D > 0 || S > 0) { this.soft = Math.max(Math.min(D, 0.3 * this.r + (this.grounded ? 0 : 0.05 * Math.max(0, -v.y))), Math.min(D, S + Math.max(0, D - this.deep) - Math.min(1.1, 0.07 * Math.hypot(v.x, v.z)) * h)); /* the slope it really rolls on is that of the heap less what it ploughs away: read off its own path, or, when it hardly moves, off the heap */ const hv = v.x * v.x + v.z * v.z; let gx = 0, gz = 0; if (hv > 9 && h > 0) { const k = 0.5 * Math.sqrt(hv), c = clamp((this.soft - S) / h, -k, k) / hv; gx = c * v.x; gz = c * v.z; } else if (D > 0) { gx = (w.softAt(p.x + 0.35, p.z) - w.softAt(p.x - 0.35, p.z)) / 0.7; gz = (w.softAt(p.x, p.z + 0.35) - w.softAt(p.x, p.z - 0.35)) / 0.7; } _n.set(_n.x / _n.y + gx, 1, _n.z / _n.y + gz).normalize(); } this.deep = D;
    const dd = (p.y - g.y + this.soft) * _n.y - this.r * sink; const vn = v.dot(_n); this.kind = g.kind; this.ice = g.ice;
    if (dd <= 0) { p.addScaledVector(_n, -dd); if (vn < 0) { const e = g.kind === 'wood' ? 0.22 : g.ice ? 0.16 : 0.06; v.addScaledVector(_n, -vn * (1 + (vn < -2.2 ? e : 0))); if (vn < -2.4 && !this.grounded) this.emit('land', { speed: -vn, air: this.air, kind: g.kind, drop: this.airY - p.y }); this.bump = Math.max(this.bump, -vn); } if (!this.grounded) { this.air = 0; this.jumped = false; } this.grounded = true; this.coyote = 0.1; this.n.copy(_n); }
    else if (this.grounded && !this.jumped && dd < 0.05 + this.r * 0.12 && vn < 2.1) { v.addScaledVector(_n, -Math.min(vn + dd / h * 0.25, 1.2 + 26 * h)); p.addScaledVector(_n, -dd * 0.35); this.n.lerp(_n, 0.3).normalize(); } // stay glued over small ripples
    else { if (this.grounded) { this.airY = p.y; this.air = 0; this.launch = v.y; this.emit('takeoff', this); this.launch = Math.max(this.launch, v.y); } this.grounded = false; this.air += h; this.coyote -= h; this.airY = Math.max(this.airY, p.y); }
    w.grid.sphere(p.x, p.y, p.z, this.r * 0.94, (c, k) => this._hit(c, k));
  }
  _hit(c, k) {
    const v = this.vel; _q.set(k.nx, k.ny, k.nz); const vn = -v.dot(_q); if (c.onTouch && c.onTouch(this, k, vn) === true) return;
    if (this.r >= c.smash) { if (c.live) { c.live = false; const f = c.tag === 'trunk' ? 0.93 : 0.97; v.multiplyScalar(f); this.emit('smash', { c, speed: this.speed, p: k }); } return; }
    if (c.tag === 'trunk' || c.tag === 'post') { const along = _q.dot(_f); if (along < -0.55) { const side = Math.sign((this.pos.x - c.x) * _r.x + (this.pos.z - c.z) * _r.z) || (Math.random() < 0.5 ? 1 : -1); _q.addScaledVector(_r, side * 0.95).normalize(); } }
    this.pos.addScaledVector(_q, k.depth * 0.9 + 0.002); const v2 = -v.dot(_q); if (v2 > 0) { const up = Math.max(v.y, 5.5); v.addScaledVector(_q, v2 * (v2 > 2.5 ? 1.34 : 1)); if (c.tag === 'rock' && v.y > up) v.y = up; /* a round rock would throw it over all the masts */ } if (vn < 1.3) { if (vn > 0.2) this.emit('scrape', { c, p: k, speed: vn }); return; }
    this.wall = Math.sign(_q.dot(_r)); if (this.safe > 0) return; this.safe = 0.9; /* one blow at a time: time to react before the next one counts */ const vf = v.dot(_f); if (vf < 6.5) v.addScaledVector(_f, 6.5 - vf); const loss = clamp((0.012 + vn * 0.0135) * (HARD[c.tag] ?? 0.8) * lerp(0.62, 1.12, clamp(this.r)) * this.hard, 0, 0.42); this.hurt(loss, { c, p: k, speed: vn });
  }
  /** lose snow. returns true when that was the end */
  hurt(loss, info = {}) { if (this.dead) return true; const before = this.r; if (this.dist - (this.from || 0) < 160) loss = Math.min(loss, Math.max(0, before - 0.125)); // the first metres after every throw forgive everything
    if (before > 0.2) loss = Math.min(loss, before * 0.5); /* no single blow ends a run out of the blue */ this.r = Math.max(0.03, this.r - loss); this.emit('hit', { ...info, loss, before }); if (this.r < R_MIN) { this.r = R_MIN * 0.5; this.dead = true; this.emit('dead', info); return true; } return false; }
  _size(m, dt) {
    if (this.free) return; const S = this.surf = this.w.surfaceAt(this.pos.x, this.pos.z); let k = 0; if (this.grounded) { if (this.kind === 'snow' || this.kind === 'roof') k = (Math.max(this.packed, 0.001 * (1 - smooth(0.2, 0.45, this.r))) /* a small ball finds something to pick up everywhere */ + 0.0062 * this.fresh * S[2] + 0.0016 * this.fresh * S[1] + 0.017 * smooth(0.04, 0.2, this.deep)) * lerp(1, 0.3, smooth(1, 5, Math.abs(this.pos.x - this.w.track.cxAt(-this.pos.z)) - this.w.track.wAt(-this.pos.z))) /* the good snow lies on the way, not beside it */ * Math.exp(-this.r / 0.42) * (this.w.cur?.grow ?? 1) * (1 - smooth(R_MAX - 0.12, R_MAX, this.r)) + Math.min(0, this.packed) * (1 - S[2]) * smooth(0.25, 0.8, this.r); else if (this.kind === 'wood') k = -0.0029 * lerp(0.35, 1, clamp(this.r * 1.4)); else if (this.ice) k = -0.00105 * lerp(0.3, 1, clamp(this.r * 1.4)); }
    this.growRate = damp(this.growRate, k, 6, dt); const d = k * m; this.r = clamp(this.r + d, d < 0 ? R_MIN * 1.04 : 0, R_MAX); this.maxR = Math.max(this.maxR, this.r);
  }
  _show(dt, moved) { this.vis = damp(this.vis, this.r, this.vis > this.r ? 16 : 9, dt); if (this.grounded || this.free) this.ball.roll(this.vel, this.grounded ? this.n : UP, dt); else this.ball.roll(this.vel, UP, dt * 0.75); const lies = this.grounded && this.kind === 'snow' ? smooth(0.12, 0.4, this.vis) * (0.02 + 0.07 * Math.max(this.surf[2], 0.5 * this.surf[1])) : 0; this.sunk = damp(this.sunk ?? 0, lies, 7, dt); /* the heavier the ball and the softer the snow, the deeper it lies */ this.ball.set(_q.copy(this.pos).addScaledVector(this.n, (this.grounded ? this.vis - this.r : 0) - this.sunk * this.vis), this.vis); this.bump = damp(this.bump, 0, 7, dt); }
}
const UP = new THREE.Vector3(0, 1, 0);
