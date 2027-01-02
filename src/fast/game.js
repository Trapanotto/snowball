import { plan } from './route.js'
// Spielregeln, Bewegung, Kamera und Effekte.
import { World, KIND } from './world.js';
import { center, height, W, EDGE, SLOPE } from './terrain.js';
import { palette } from './sky.js';
import { clamp, mix, smooth, rnd, pick, qAxis, qMul, qNorm, qRot, norm } from './math.js';
export const R0 = .42, RMIN = .23, RMAX = 2.5;
const G = 21, UP = [0, 1, 0], WOODY = { table:1, tree: 1, fence: 1, log: 1, gate: 1, lantern: 1 };

export class Game {
  constructor(ren, audio, ui) {
    this.r = ren; this.a = audio; this.ui = ui; this.w = new World(); this.mode = 'title'; this.time = 0; this.pn = 0; this.stars = [];
    const N = 1200; this.p = { x: new Float64Array(N), y: new Float64Array(N), s: new Float64Array(N), vx: new Float32Array(N), vy: new Float32Array(N), vs: new Float32Array(N), l: new Float32Array(N), m: new Float32Array(N), z: new Float32Array(N), k: new Uint8Array(N), a: new Float32Array(N), rot: new Float32Array(N) }; this.pi = 0; this.N = N; this.active=0;
    this.b = { s: 0, x: center(0), y: height(center(0), 0), vy: 0, vx: 0, v: 9, r: .62, rv: .62, q: [0, 0, 0, 1], ground: true, inv: 0, ice: 0, sq: 1, sqv: 0, gy: 0, dead: false };
    this.tu = 0; this.start = 0; this.dist = 0; this.bits = []; this.stick = []; this.shake = 0; this.hitT = 0; this.slow = 0; this.row = 0; this.wind = [0, 0, 0]; this.lamps = new Float32Array(24); this.dir = 0; this.want = false; this.buf = 0; this.over = 0; this.bonus = 0;
    this.c = { s: -6, x: this.b.x, y: this.b.y + 3, lx: 0, ly: 0, d: 6, fov: 1, roll: 0 };
    this.hold(); this.w.reset(0); this.w.fill(420);
  }
  get cruise() { return this.mode === 'title' ? 11 : 14.5 + 17 * (1 - Math.exp(-this.dist / 2300)); }

  hold() {
    const b=this.b, c=this.c
    b.x=center(b.s); b.y=height(b.x,b.s)+1.13
    b.r=b.rv=.165; b.v=b.vy=b.vx=0; b.sq=1; b.inv=0
    b.ground=false; b.dead=false; b.q=ID
    c.x=b.x; c.s=b.s-1.43; c.y=b.y+.59; c.lx=b.x+.42
    c.d=1.43; c.h=1.72; c.ly=-3.3; c.roll=0
  }
  begin() {
    const b = this.b, c = this.c, first = this.mode === 'title'; this.mode = 'play';  this.dist = 0; this.bonus = 0; this.over = 0; this.stick.length = 0; this.want = false; this.buf = 0;
    if (!first || b.dead) { b.s = c.s + 1.5; b.x = c.x; b.y = c.y - .3; b.vx = 0; } else b.y += .02;
    b.r = R0; b.v = first ? 15 : 19; b.vy = first ? 4 : 2; b.ground = false; b.inv = 1.2; b.dead = false; this.start = b.s; this.tu = clamp(b.x - center(b.s), -6, 6); this.row = Math.floor(b.s * 8); this.tf = this.tx = undefined;
    this.maxR=R0; this.maxAir=0; this.flight=0; this.people=0; this.lapStart=b.s
    if (!first) { this.bits.length=0; this.p.l.fill(0); this.active=0; this.w.reset(b.s); this.w.fill(b.s+420); }
    this.release=this.time; this.powder(b.x, b.y, b.s, 14, .5, 3); this.a.hit('throw_');
  }
  jump() { this.buf = .14; }
  steer(u) { this.tu = clamp(u, -EDGE, EDGE); }

  // ---------- Teilchen ----------
  emit(x, y, s, vx, vy, vs, life, size, kind, alpha = 1) { const p = this.p, max = Math.min(this.N, this.r.q?.parts || 200), i = this.pi = (this.pi + 1) % max; this.active=Math.max(this.active,i+1); p.x[i] = x; p.y[i] = y; p.s[i] = s; p.vx[i] = vx; p.vy[i] = vy; p.vs[i] = vs; p.l[i] = p.m[i] = life; p.z[i] = size; p.k[i] = kind; p.a[i] = alpha; p.rot[i] = rnd(6.28); }
  powder(x, y, s, n, size, sp, kind = 0) { n = Math.ceil(n * [.35, .6, 1, 1.6][this.r.t]); for (let i = 0; i < n; i++) { const a = rnd(6.28), q = rnd(.2, 1) * sp; this.emit(x + Math.cos(a) * size * .4, y + rnd(size * .6), s + Math.sin(a) * size * .4, Math.cos(a) * q, rnd(.3, 1.1) * sp, Math.sin(a) * q + this.b.v * .45, rnd(.45, 1.1), size * rnd(.35, .95), kind, kind ? .8 : .42); } }
  chunks(x, y, s, n, size, sp, t = [1, 1, 1]) { for (let i = 0; i < n && this.bits.length < 70; i++) this.bits.push({ x: x + rnd(-size, size), y: y + rnd(size), s: s + rnd(-size, size), vx: rnd(-sp, sp), vy: rnd(.4, 1.2) * sp, vs: this.b.v * rnd(.5, 1.1), z: size * rnd(.12, .3), l: rnd(1, 2), q: qAxis(1, 0, 0, rnd(6)), w: norm([rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)]), ws: rnd(4, 14), t }); }

  // ---------- Zusammenstöße ----------
  toss(e, side) { const b = this.b, k = clamp(b.v / 22, .5, 1.4); e.mode = 1; e.q = e.q || ID; e.vx = side * rnd(2, 6) * k + b.vx * .4; e.vy = rnd(5, 9) * k; e.vs = b.v * rnd(.9, 1.35); e.w = norm([rnd(-1, 1), rnd(-.4, .4), rnd(-1, 1)]); e.ws = rnd(4, 10); e.life = 2.6; e.bounced = 0; }
  touch(e) {
    const b = this.b, play = this.mode === 'play', side = Math.sign(e.x - b.x) || 1, living = e.k === 'skier' || e.k === 'bear';
    if(play && living && (b.r>=e.thr || b.inv<=0)) this.people++;
    if (e.k === 'gate') { this.toss(e, side); this.a.hit('crumb'); return; }
    const win = b.r >= e.thr || !play && KIND[e.k].thr < 50, y = e.y + Math.min(e.h * .4, b.r + .5);
    if (win) {
      this.powder(e.x, y, e.s, 12 + e.h * 3, .5 + e.r * .5, 4 + b.v * .12); if (e.k === 'tree') this.powder(e.x, e.y + e.h * .35, e.s, 9, .16, 6, 2);
      const col = e.k === 'rock' ? [.5, .52, .56] : e.k === 'snowman' ? [1, 1, 1] : null; if (col) { this.chunks(e.x, y, e.s, e.k === 'rock' ? 12 : 16, e.r, 5, col); e.gone = 1; }
      else if (living && this.stick.length < 4 && b.r > .55 && Math.random() < .5) { const q = [-b.q[0], -b.q[1], -b.q[2], b.q[3]]; e.mode = 2; e.off = qRot(q, norm([e.x - b.x, .2, -(e.s - b.s)])); e.rq = qMul(q, e.q || ID); e.life = rnd(1.1, 1.7); this.stick.push(e); }
      else this.toss(e, side);
      if (!living) b.r = Math.max(b.r * .985, RMIN + .02); b.v *= .97; this.shake = Math.max(this.shake, .22 + e.r * .12); if (play) this.slow = .05; this.a.hit(WOODY[e.k]?'crack':living?'body':'thud',clamp(e.r,.4,1)); this.ui.buzz(12); return;
    }
    if (b.inv > 0) return;
    // verloren: Schnee weg, Tempo weg, zur Seite geworfen
    const loss = b.r; if (play) {
      const damage = (1-KIND[e.k].dmg)*(1+Math.min(.45,this.w.lap*.12))
      b.r *= 1-Math.min(.5,damage)
      if (b.s-this.lapStart<160) b.r=Math.max(b.r,Math.min(loss,RMIN+.07))
    } const f = loss - b.r;
    this.powder(b.x, b.y + b.r, b.s + b.r, 26, .55 + b.r * .5, 5.5); this.chunks(b.x, b.y + b.r, b.s, 8 + f * 22, .3 + loss * .5, 5);
    if (living || e.k==='table' || e.k === 'snowman' || e.k === 'fence' || e.k === 'lantern') this.toss(e, side); else if (e.k === 'tree') { e.shake = 1; this.powder(e.x, e.y + e.h * .5, e.s, 12, .7, 2); }
    b.v *= e.k === 'hut' || e.k === 'groomer' ? .35 : .55; b.vx = -side * (5 + b.v * .15); this.tu = clamp(b.x - center(b.s) - side * (e.r + b.r + 1), -EDGE, EDGE); b.vy = Math.max(b.vy, 4); b.ground = false; b.inv = 1.05;
    this.shake = .7; this.hitT = 1; if (play) this.slow = .09; this.a.hit('thud',1); this.ui.buzz(45); if (play && b.r < RMIN) this.die();
  }
  die() { const b = this.b; this.mode = 'over'; b.dead = true; this.over = 0; this.powder(b.x, b.y + .3, b.s, 60, .8, 7); this.chunks(b.x, b.y + .3, b.s, 26, .5, 7); b.r = 0; for (const e of this.stick) this.toss(e, 1); this.stick.length = 0; this.a.hit('end',1); this.ui.over(this.dist); }

  /** Boden samt Rampen. */
  floor(x, s) { let y = height(x, s), on = null;
    this.wood=false
    for(const e of this.near) {
      if(e.k==='terrace' && Math.abs(s-e.s)<=1 && Math.abs(x-e.x)<=3.5) {
        y+=.12
        this.wood=true
        break
      }
    }
     for (const e of this.near) if (e.k === 'ramp') { const d = s - e.s, dx = x - (e.x + (center(s) - center(e.s))); if (d > -3 && d < 3 && Math.abs(dx) < 2.5) { const t = (d + 3) / 6, h = 1.38 * t * t * .75 + 1.38 * .25 * t; y += h; on = e; } } this.onRamp = on; return y; }

  step(h) {
    const b = this.b, w = this.w, play = this.mode === 'play', c0 = center(b.s), u = b.x - c0;
    if (b.dead) { b.v = Math.max(3.5, b.v - h * 9); b.s += b.v * h; b.x += (center(b.s) - b.x) * h * 1.5; b.y = height(b.x, b.s); this.track(0); return; }
    // Steuern
    if (this.auto) { const n = w.laneAt(b.s + 1); if (n) { this.tu = n.u; if (this.auto > 1) for (const m of w.patches) if (!m.t && m.full > .5 && m.s > b.s + 2 && m.s < n.s - 6) { this.tu = clamp(m.x - center(m.s), n.u - 3, n.u + 3); break; } } }
    if (play && w.goal && w.goal.s-b.s<40) {
      this.tu=0
      if (b.s>=w.goal.s-1) return this.finish(w.goal)
    } else if (this.dir) this.tu = clamp(u + this.dir * 4.6, -EDGE, EDGE);
    const grip = b.ground ? mix(1, .28, b.ice) : .4, vmax = 9 + b.v * .32, want = clamp((this.tu - u) * 7, -vmax, vmax); b.vx += (want - b.vx) * Math.min(1, h * 11 * grip / (1 + b.r * .18));
    const e = Math.abs(u) - W; if (e > -.2) b.vx -= Math.sign(u) * (e + .2) * 22 * h; // die Böschung drückt zurück
    const powder = smooth(6.4, 8.6, Math.abs(u)); b.v += (this.cruise * (1 - powder * .1) * (1 + b.ice * .08) - b.v) * Math.min(1, h * (b.v < this.cruise ? .75 : .5));
    const s1 = b.s + b.v * h, x1 = b.x + b.vx * h + (center(s1) - c0), moved = b.v * h;
    // Höhe
    const g0 = b.gy, g1 = this.floor(x1, s1), rate = clamp((g1 - g0) / h, -14, 11); b.vy -= G * h; let y = b.y + b.vy * h, was = b.ground;
    if (y <= g1 || was && b.vy <= rate + .9 && y - g1 < .07) { if (!was) { const imp = rate - b.vy; if (imp > 3) { b.sqv -= Math.min(imp * .32, 3.4); this.powder(x1, g1 + .1, s1, 5 + imp * 1.4, .35 + b.r * .4, 2 + imp * .22); this.a.hit('land',clamp(imp / 12, .2, 1)); if (imp > 7) this.shake = Math.max(this.shake, .2); } } y = g1; b.vy = rate; b.ground = true; b.air = 0; } else { b.ground = false; b.air = (b.air || 0) + h; }
    const fall = clamp((height(x1, s1 + 1) - height(x1, s1 - 1)) / 2 * b.v, -9, 4); // Neigung mal Tempo: Sprünge zählen ab Hang
    if (this.onRamp && b.ground && s1 > this.onRamp.s + 2.5 && !this.onRamp.used) { this.onRamp.used = 1; b.vy = fall + 10.2; b.ground = false; y += .12; this.a.hit('throw_'); this.powder(x1, g1, s1, 14, .5, 4); }
    b.gy = height(x1, s1); if (this.onRamp && b.ground) b.gy = g1; b.y = y; b.s = s1; b.x = x1;
    this.buf -= h; if (this.buf > 0 && (b.ground || b.air < .09)) { this.buf = 0; b.vy = Math.max(b.vy, fall + 8.2); b.ground = false; b.air = 1; b.y += .03; b.sqv += 2.2; this.a.hit('throw_'); this.powder(b.x, b.y, b.s, 7, .3 + b.r * .3, 2.5); }
    b.inv -= h; b.sqv += (1 - b.sq) * 260 * h - b.sqv * 13 * h; b.sq = clamp(b.sq + b.sqv * h, .62, 1.3);
    // Rollen
    const ax = norm([-b.v, 0, -b.vx * 1]), sp = Math.hypot(b.v, b.vx) * h / Math.max(b.rv, .2) * (b.ground ? 1 : .8); b.q = qNorm(qMul(qAxis(ax[0], 0, ax[2], sp), b.q));
    // Schnee sammeln und verlieren
    let ice = 0; for (const m of w.patches) { const dx = (b.x - m.x) / m.rx, ds = (b.s - m.s) / m.rs, d = dx * dx + ds * ds; if (d > 1) continue; if (m.t) { if (d < .7 && b.ground) ice = 1; } else if (m.full > .95 && b.y - height(b.x, b.s) < m.a + .3) { m.full = .94; if (play) b.r += .05 + m.a * .13 / (1 + b.r * .55); for (const d of [-1, 1]) this.powder(b.x + d * b.r, b.y + .1, b.s, 15, .45 + b.r * .3, 4.2); this.a.hit('puff'); this.ui.buzz(8); b.sqv += 1.6; this.glow = 1; } }
    b.ice += (ice - b.ice) * Math.min(1, h * 9);
    if(play && ice && !this.iceTip) { this.ui.tip?.('ice'); this.iceTip=true }
    if(play && b.r>.68 && !this.growTip) { this.ui.tip?.('grow'); this.growTip=true }
    if (play) { if (b.ground) b.r += moved * (this.wood ? -.003 : ice ? -.0045 * b.r : mix(.0007-.00027*Math.min(w.lap,4), .0034, powder) / (1 + b.r) - .0011 * b.r * b.r); b.r = clamp(b.r, 0, RMAX); this.dist = b.s - this.start+this.bonus;
      this.maxR=Math.max(this.maxR,b.r)
      this.flight=b.ground?0:this.flight+h
      if(!(this.catchTime>0)) this.maxAir=Math.max(this.maxAir,this.flight);
       if (b.r < RMIN) return this.die(); }
    // Treffer
    for (const o of this.near) { if (o.mode || o.gone || o.fade || o.k === 'ramp') { continue; } const K = KIND[o.k]; if (!K) continue; const ds = o.s - b.s, dx = o.x - b.x;
      if (o.gate && ds < 0 && !o.done) { o.done = 1; if (play && Math.abs(b.x - center(o.s) - o.gate.u) < 2.3) { b.r = Math.min(RMAX, b.r + .035); this.a.hit('gate'); this.ui.buzz(8); this.glow = 1; } }
      if (b.y - o.y > o.h) continue; const R = b.r * .82; let hit; if (K.hl) { const q = Math.max(Math.abs(dx) - K.hl, 0); hit = q * q + ds * ds < (R + o.r) * (R + o.r); } else hit = dx * dx + ds * ds < (R + o.r) * (R + o.r); if (hit) { this.touch(o); if (b.dead) return; } }
    // Spur und Pulverfahne
    const t = this.r; this.track(b.ground && !this.wood ? 1 - b.ice * .9 : 0);
    this.spray = (this.spray || 0) + moved * (b.ground ? (1.1 + powder * 3 + Math.abs(b.vx) * .16) * [.35, .7, 1.2, 1.9][t.t] : 0);
    while (this.spray > 1) { this.spray--; const sd = rnd() < .5 ? -1 : 1; this.emit(b.x + sd * b.rv * rnd(.2, .6), b.y + .05, b.s - b.rv * .4, sd * rnd(.3, 1.6) - b.vx * .15, rnd(.6, 2.2) + powder, b.v * rnd(.35, .7), rnd(.35, .9), rnd(.14, .34) * (.6 + b.rv), 0, .4 + powder * .3); }
  }

  /** Spur in den Schnee schreiben; zwischen zwei Rechenschritten wird überblendet, damit sie glatt bleibt. */
  track(depth) {
    const b = this.b, f = b.s * 8, row = Math.floor(f), u = b.x - center(b.s), f0 = this.tf ?? f, u0 = this.tx ?? u, w = Math.max(b.rv * .62, .05);
    for (let i = Math.max(this.row + 1, row - 60); i <= row; i++) this.r.trailRow(((i % 1024) + 1024) % 1024, mix(u0, u, f > f0 ? clamp((i + .5 - f0) / (f - f0), 0, 1) : 1), w, depth);
    this.row = row; this.tf = f; this.tx = u;
  }

  things(h) {
    const b = this.b, w = this.w;
    for (const e of w.ents) {
      if (e.fade) { e.fade -= h * 3; if (e.fade <= 0) e.gone = 1; continue; }
      if (e.seg) { e.f = (e.f + h * 2.2 / e.L * e.dir + 1) % 1; const g = e.seg; e.x = g[0] + g[3] * e.f; e.y = g[1] + g[4] * e.f; e.s = g[2] + g[5] * e.f; continue; }
      if (e.mode === 1) { e.vy -= G * h; e.x += e.vx * h; e.s += e.vs * h; e.y += e.vy * h; e.q = qNorm(qMul(qAxis(e.w[0], e.w[1], e.w[2], e.ws * h), e.q)); const g = height(e.x, e.s) + .15; if (e.y < g) { e.y = g; e.vy = Math.abs(e.vy) * .42; e.vx *= .6; e.vs *= .62; e.ws *= .55; if (++e.bounced < 4) this.powder(e.x, g, e.s, 7, .4, 2.5); } e.life -= h
        if (e.life<=0 && (e.k==='skier'||e.k==='bear')) {
          e.mode=3; e.y=g; e.q=ID; e.vs=e.vx=e.vy=0
        }
        continue; }
      if (e.mode === 2) { e.life -= h; const o = qRot(b.q, e.off); e.x = b.x + o[0] * b.rv * .9; e.y = b.y + b.rv + o[1] * b.rv * .9; e.s = b.s - o[2] * b.rv * .9; e.q = qMul(b.q, e.rq); if (e.life < 0) { this.stick.splice(this.stick.indexOf(e), 1); this.toss(e, Math.sign(o[0]) || 1); e.y += .5; } continue; }
      if (e.vs || e.walk) {
        if (e.s - b.s > 130) continue; e.s += e.vs * h; let u = e.x - center(e.s - e.vs * h), tilt = 0;
        if (e.weave) { e.ph += h * e.weave; const nu = clamp(e.u0 + Math.sin(e.ph) * 2.2, -8, 8); tilt = -(nu - u) / Math.max(h, .004) * .06; u = nu; } if (e.walk) { u += e.walk * h; if (Math.abs(u) > 8) e.walk = -Math.sign(u) * Math.abs(e.walk); e.ph += h * 7; }
        e.x = center(e.s) + u; e.y = height(e.x, e.s); const y = yaw(e); e.q = qMul(qMul(qAxis(0, 1, 0, y + (e.weave ? -tilt * 1.2 : e.face ? Math.PI : e.walk > 0 ? -1.2 : 1.2)), qAxis(1, 0, 0, (e.face ? -1 : 1) * Math.atan2(height(e.x, e.s + 1) - height(e.x, e.s - 1), 2) * (e.walk ? 0 : 1))), qAxis(0, 0, 1, clamp(tilt, -.4, .4)));
        if (e.k === 'skier' && e.s - b.s < 60 && rnd() < h * 14) this.emit(e.x, e.y + .05, e.s - .6, rnd(-.8, .8), rnd(.3, 1), e.vs * .5, .7, .28, 0, .35);
      } else if (!e.q) e.q = ID;
      if (e.shake) e.shake = Math.max(0, e.shake - h * 1.6);
      if (e.k === 'hut' && e.s - b.s < 110 && rnd() < h * 3) { const o = qRot(e.q, [1.5, 7.8, -1.2]); this.emit(e.x + o[0], e.y + o[1], e.s - o[2], rnd(.2, .6), rnd(.8, 1.3), 0, 4.5, .45, 1, .32); }
    }
    for (const m of w.patches) if (m.full < .95 && m.full > 0) m.full = Math.max(0, m.full - h * 3.4);
    const B = this.bits; let n = 0; for (const c of B) { c.vy -= G * h; c.x += c.vx * h; c.y += c.vy * h; c.s += c.vs * h; const g = height(c.x, c.s); if (c.y < g + c.z * .5) { c.y = g + c.z * .5; c.vy = Math.abs(c.vy) * .35; c.vx *= .7; c.vs *= .7; c.ws *= .7; } c.q = qNorm(qMul(qAxis(c.w[0], c.w[1], c.w[2], c.ws * h), c.q)); c.l -= h; if (c.l > 0) B[n++] = c; } B.length = n;
    const p = this.p; for (let i = 0; i < this.active; i++) if (p.l[i] > 0) { p.l[i] -= h; const k = p.k[i]; p.vy[i] -= (k === 1 ? -.05 : k === 2 ? 7 : 3.4) * h; const d = 1 - h * (k === 1 ? .3 : 1.9); p.vx[i] *= d; p.vy[i] *= d; p.vs[i] *= d; p.x[i] += p.vx[i] * h; p.y[i] += p.vy[i] * h; p.s[i] += p.vs[i] * h; }
  }

  finish(goal) {
    const b=this.b, w=this.w
    const bonus=Math.round(b.r*200)*2
    this.bonus+=bonus
    this.dist=b.s-this.start+this.bonus
    this.powder(goal.x,goal.y+1,goal.s,85,1.6,8)
    this.chunks(goal.x,goal.y+1,goal.s,24,1.1,7)
    this.a.hit('launch',1)
    this.glow=1
    goal.gone=true
    this.lapStart=b.s
    w.goal=null
    w.route=plan(++w.lap)
    this.ui.lap(w.lap+1,bonus)
    b.vy=12; b.ground=false; b.vx=0; b.r=R0; b.inv=1.6
    this.tu=0
    this.catchTime=1.55
    for (const e of this.stick) this.toss(e,1)
    this.stick.length=0
  }

  update(dt) {
    const b = this.b, w = this.w; this.time += dt; if (this.slow > 0) { this.slow -= dt; dt *= .22; }
    while(this.active && this.p.l[this.active-1]<=0) this.active--
    if(this.catchTime>0) {
      const before=this.catchTime
      this.catchTime-=dt
      if(before>.99 && this.catchTime<=.99) this.ui.veil?.(true)
      if(before>.76 && this.catchTime<=.76) {
        this.hold()
        this.bits.length=0; this.p.l.fill(0); this.active=0
        this.a.hit('catch',1)
        this.ui.veil?.(false)
      }
      if(this.catchTime<=0) {
        this.flight=0; this.release=this.time
        b.r=R0; b.v=this.cruise; b.vy=2; b.inv=1.4
        this.a.hit('throw_')
      }
    }
    if(this.mode==='title'||(this.catchTime>0 && this.catchTime<=.76)) {
      this.wind[0]+=dt*.8
      this.a.update(dt,{speed:0,r:b.r})
      return
    }
    const near=this.near??=[]
    near.length=0
    for (const e of w.ents) if(!e.deco && Math.abs(e.s-b.s)<9) near.push(e)
    const n = Math.max(1, Math.ceil(dt * 100)); for (let i = 0; i < n; i++) this.step(dt / n); this.things(dt);
    if (this.mode === 'over') this.over += dt;
    b.rv += (b.r - b.rv) * Math.min(1, dt * 9); this.shake = Math.max(0, this.shake - dt * 1.9); this.hitT = Math.max(0, this.hitT - dt * 2.4); this.glow = Math.max(0, (this.glow || 0) - dt * 2.5);
    w.fill(b.s + (this.r.q?.far || 300) + 30); w.prune(this.c.s);
    const machine=w.ents.find(e=>e.k==='groomer' && !e.mode && Math.abs(e.s-b.s)<40)
    this.a.update(dt,{groomer:machine?{d:Math.abs(machine.s-b.s)}:null,speed:b.dead?0:b.v,r:b.rv,grounded:b.ground,kind:this.wood?'wood':b.ice>.5?'ice':'snow',steer:b.vx/12});
    // Kamera
    const c = this.c, tall = innerHeight > innerWidth, R = b.dead ? .5 : b.rv, k = f => 1 - Math.exp(-dt * f), D = (tall ? 6.6 : 5.2) + R * (tall ? 4.6 : 3.7), H = (tall ? 3.1 : 2.15) + R * (tall ? 2.5 : 1.9);
    c.d += (D - c.d) * k(2.5); c.h = c.h === undefined ? H : c.h + (H - c.h) * k(2.5); c.s = b.s - c.d; const u = b.x - center(b.s), tx = center(c.s) + u * .8; c.x += (tx - c.x) * k(10); const gy = Math.max(height(c.x, c.s) + c.h, height(c.x, c.s + 2) + .8, Math.max(b.y - height(b.x, b.s), 0) * .7 + height(c.x, c.s) + c.h); c.y += (gy - c.y) * k(12); if (Math.abs(c.y - gy) > 6) c.y = gy;
    const ls = b.s + 13, lx = center(ls) + u * .72, ly = height(center(ls), ls) + (tall ? .2 : 1.5) + R * .7 + Math.max(b.y - height(b.x, b.s), 0) * .6; c.lx += (lx - c.lx) * k(9); c.lu = ly - gy; c.ly = c.ly === undefined || Math.abs(c.ly - c.lu) > 9 ? c.lu : c.ly + (c.lu - c.ly) * k(7); c.roll += (clamp(-b.vx * .006, -.07, .07) - c.roll) * k(5);
    this.wind[0] += dt * .9; this.wind[1] -= dt * 1.5; this.wind[2] += dt * .3;
  }

  draw(alpha = 1) {
    const r = this.r, q = r.q, b = this.b, c = this.c, w = this.w, t = this.time, s0 = b.s, y0 = height(b.x, b.s), P = palette(s0), tall = innerHeight > innerWidth, asp = innerWidth / innerHeight; r.begin();
    const far = q.far, sh = this.shake * this.shake * .5, cam = [c.x + Math.sin(t * 47) * sh * .5, c.y - y0 + Math.sin(t * 59 + 1) * sh * .5, s0 - c.s], fwd = [c.lx - c.x, c.ly, -(b.s + 13 - c.s)];
    const sp = smooth(14, 34, b.v), ty = Math.tan((tall ? 35 + sp * 3 : 27 + sp * 4) * Math.PI / 180) * (asp > 2 ? 2 / asp * .5 + .5 : 1);
    const held=this.mode==='title'||(this.catchTime>0 && this.catchTime<=.76)
    const swing=held?0:Math.min(1,(t-(this.release??-1))*3.7)
    if(swing<1) r.add('glove',0,b.x,b.y-y0+.16-.82*swing+.009*Math.sin(t*2.5),swing*.2,1,1,1,qAxis(1,0,0,swing*.95),1,1,1,0)
    // Wald
    const [l0, l1] = q.lod; for (const e of w.decor) { if (e.p > q.decor) continue; const d = e.s - s0; if (d > far || d < -c.d - 6) continue; const k = e.k * smooth(far, far * .82, d); if (k < .05) continue; r.add('tree', d < l0 ? 0 : d < l1 ? 1 : 2, e.x, e.y - y0, -d, e.kx * k / e.k, k, e.kx * k / e.k, e.q, e.c, e.c, e.c, e.ph); }
    let nl = 0; const L = this.lamps; L.fill(0); let g = 0; const near = [];
    for (const e of w.ents) {
      const d = e.s - s0; if (e.invisible || d > far || (d < -c.d - 10 && !e.end) || e.gone) continue; let k = smooth(far, far * .85, d) * (e.fade ? e.fade : 1); if (e.mode === 1) k *= clamp(e.life * 2.5, 0, 1); if (k < .02) continue; const y = e.y - y0; let Q = e.q || ID;
      if (e.shake) Q = qMul(qAxis(0, 0, 1, Math.sin(t * 38) * e.shake * .07), Q); const name = e.m || e.k, lod = name === 'tree' ? (d < l0 ? 0 : d < l1 ? 1 : 2) : name[0] === 'r' && name[1] === 'o' ? (d < l0 + 30 && r.t > 0 ? 0 : 1) : 0;
      r.add(name, lod, e.x, y, -d, e.sx * (e.k === 'cable' ? 1 : k), e.sy * (e.k === 'cable' ? 1 : k), e.k === 'cable' ? e.sz : e.sz * k, Q, e.t[0], e.t[1], e.t[2], e.k === 'skier' ? e.ph * 1.6 : e.ph);
      if (e.k === 'lantern' && !e.mode) near.push([d, e.x, y + 3.3, -d, 13]); else if (e.k === 'hut') { const o = qRot(e.q, [0, 2.4, 7]); near.push([d, e.x + o[0], y + o[1], -d + o[2], 17]); } else if (e.k === 'groomer' && !e.mode) { near.push([d, e.x, y + 1.5, -d + 7, 15]); if (P.lamp > .2) for (const x of [-.75, .75]) this.sprite(e.x + x, y + 2.62, -d + 1.6, .9, 1, 3); }
      if (e.k === 'lantern' && !e.mode && d < 220 && P.lamp > .15) this.sprite(e.x, y + 3.28, -d, .95 + d * .006, .8, 3);
    }
    near.sort((a, b) => Math.abs(a[0] - 8) - Math.abs(b[0] - 8)); for (const l of near) if (nl < q.nl && l[0] < 90) { L[nl * 4] = l[1]; L[nl * 4 + 1] = l[2]; L[nl * 4 + 2] = l[3]; L[nl * 4 + 3] = l[4] * smooth(90, 60, l[0]); nl++; }
    for (const e of this.bits) r.add('chunk', 0, e.x, e.y - y0, -(e.s - s0), e.z, e.z, e.z, e.q, e.t[0], e.t[1], e.t[2], 0);
    for (const m of w.patches) { const d = m.s - s0; if (d > Math.min(far, 260) || r.nq >= 60 || m.full <= 0) continue; const o = r.nq++ * 8, D = r.qd; D[o] = m.x; D[o + 1] = d; D[o + 2] = m.rx; D[o + 3] = m.rs; D[o + 4] = m.t; D[o + 5] = m.a * m.full; D[o + 6] = m.seed; }
    const p = this.p; for (let i = 0; i < this.active; i++) if (p.l[i] > 0) { const f = p.l[i] / p.m[i], k = p.k[i]; this.sprite(p.x[i], p.y[i] - y0, -(p.s[i] - s0), p.z[i] * (k === 2 ? 1 : k === 1 ? 1 + (1 - f) * 3.2 : .55 + (1 - f) * 1.3), p.a[i] * Math.min(1, f * 1.6) * (k === 1 ? Math.min(1, (1 - f) * 6) : 1), k, p.rot[i]); }
    const mod = (a, m) => ((a % m) + m) % m, blink = b.inv > 0 && this.mode === 'play' && b.inv < 1.05 && Math.sin(t * 34) < -.55;
    r.draw({ s: s0, y0, off: y0 + SLOPE * s0, cam, fwd, up: [c.roll, 1, 0], tx: ty * asp, ty, ball: [b.x, b.y - y0 + b.rv * (b.sq * .5 + .5) * .97, 0, b.dead || blink ? 0 : Math.max(b.rv, .05)], q: b.q, squash: b.sq, P, lamps: L, wind: [mod(this.wind[0], 34), mod(this.wind[1] - y0, 20), mod(this.wind[2] + s0, 44)], turn: s0 * .00022, time: t % 3600, speed: sp, hit: this.hitT });
  }
  sprite(x, y, z, size, a, k, rot = 0) { const r = this.r; if (r.np >= 1390) return; const o = r.np++ * 8, D = r.pd; D[o] = x; D[o + 1] = y; D[o + 2] = z; D[o + 3] = size; D[o + 4] = a; D[o + 5] = k; D[o + 6] = 0; D[o + 7] = rot; }
}
const ID = [0, 0, 0, 1], yaw = e => -Math.atan(center(e.s + 1) - center(e.s));
