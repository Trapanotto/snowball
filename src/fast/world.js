// Strecke füllen: Abschnitte, Hindernisse, Schneehaufen, Wald. Alles wird vor der Nebelgrenze erzeugt und hinter der Kamera vergessen.
import { center, height, W, SLOPE } from './terrain.js';
import { rnd, pick, clamp, qAxis, qMul, mix } from './math.js';
/** thr: ab diesem Radius räumt der Ball es ab. r: Trefferradius, h: Höhe, dmg: verbleibender Anteil des Radius nach einem Treffer. */
export const KIND = {
  table: {thr:.68,r:.72,hl:.62,h:.92,dmg:.76},
  pillar: {thr:99,r:.2,h:6,dmg:.62},
  tree: { thr: 1.75, r: .75, h: 9, dmg: .6 }, rock: { thr: 1.15, r: .8, h: .9, dmg: .66 }, fence: { thr: .62, r: .1, hl: 1.75, h: 1.05, dmg: .78 }, log: { thr: .85, r: .3, hl: 1.85, h: .72, dmg: .72 },
  snowman: { thr: .5, r: .62, h: 2.3, dmg: .82 }, skier: { thr: .45, r: .45, h: 1.7, dmg: .85 }, bear: { thr: 1.15, r: .85, h: 1.6, dmg: .66 }, groomer: { thr: 2.1, r: 1.3, hl: 1.7, h: 2.6, dmg: .55 },
  lantern: { thr: .55, r: .16, h: 3.4, dmg: .82 }, gate: { thr: 0, r: .1, hl: .6, h: 1.6, dmg: 1 }, hut: { thr: 99, r: 2.6, hl: 1.9, h: 7, dmg: .5 }, ramp: {}, pylon: { thr: 99, r: .5, h: 9, dmg: .6 },
};
export const TINTS = [[1, .5, .42], [.36, .72, 1], [1, .84, .3], [.5, .95, .6], [1, .55, .85], [.95, .95, 1]];
const ID = [0, 0, 0, 1];
const pitch = (s, x) => qAxis(1, 0, 0, Math.atan2(height(x, s + 1.5) - height(x, s - 1.5), 3));
const yawAt = s => -Math.atan(center(s + 1) - center(s));

import { plan, difficulty } from './route.js'
export class World {
  reset(start) {
    this.ents.length = this.lane.length = this.patches.length = this.decor.length = 0
    this.dec = start-25
    this.next = start+55
    this.route = plan(0)
    this.lap = this.left = this.u = 0
    this.goal = null
  }
  section() {
    if (!this.route.length) {
      const s = this.next+34
      this.goal=this.put('snowman',s,0,{finale:true,sx:1.6,sy:1.6,sz:1.6,deco:1,t:[1,.3,.15]})
      this.lane.push({s,u:0})
      this.next=s+70
      this.u=0
      return
    }
    const z=this.zone=this.route.shift()
    this.left=z.length
    this.lampS=this.next
    const s=this.next
    if(z.name==='huette') {
      for(let i=0;i<10;i++){
        const at=s+14+i*2
        this.put('terrace',at,5,{q:pitch(at,center(at)+5)})
        if(i===2||i===7) this.put('table',at,5.8,{y:height(center(at)+5.8,at)+.12})
      }
    }
    if(z.name==='scheune') {
      const at=s+13
      this.put('barn',at,0,{deco:1,q:qAxis(0,1,0,yawAt(at))})
      for(const side of [-1,1]) for(let i=-4;i<=4;i++)
        this.put('pillar',at+i,side*5,{invisible:true})
    }
    if (z.name==='groomer') this.put('groomer',s+47,-5,{vs:-2.6,q:null,face:1})
    if (z.name==='wald') this.put('bear',s+40,5,{vs:0,walk:-1.2,q:null})
    if (z.name==='schanze'||z.name==='scheune') {
      this.put('ramp',s+25,0,{sx:1.6,q:pitch(s+25,center(s+25))})
      this.lane.push({s:s+25,u:0})
      this.u=0
    }
    if(z.id==='dorf') {
      for(let i=0;i<z.length/32;i++) {
        const side=i%2?1:-1, at=s+14+i*32, u=side*rnd(16,19), x=center(at)+u
        const y=Math.min(height(x-3,at-3),height(x+3,at-3),height(x,at+4))-.2
        this.put('hut',at,u,{y,q:qAxis(0,1,0,yawAt(at)-side*rnd(.35,.8)),house:side})
      }
    }
    if(z.id==='piste') this.liftLine(s,s+z.length)
  }
  constructor() { this.ents = []; this.decor = []; this.patches = []; this.lane = []; this.gens = 0; this.next = 40; this.dec = -30; this.u = 0; this.zone = null; this.left = 0; this.lift = 0; this.gateN = 0; this.last = -1; }
  put(k, s, u, o = {}) {
    const x = center(s) + u, e = { k, s, x, y: height(x, s), q: ID, sx: 1, sy: 1, sz: 1, t: [1, 1, 1], ph: rnd(6), mode: 0, vx: 0, vs: 0, vy: 0, w: null, r: KIND[k]?.r || 0, thr: KIND[k]?.thr || 0, h: KIND[k]?.h || 0, ...o };
    this.ents.push(e); return e;
  }
  mound(s, u, r, a) { const x = center(s) + u; this.patches.push({ t: 0, s, x, rx: r, rs: r * rnd(.9, 1.3), a, seed: rnd(6), full: 1 }); }
  ice(s, u, rx, rs) { this.patches.push({ t: 1, s, x: center(s) + u, rx, rs, a: 0, seed: rnd(6), full: 1 }); }
  tree(s, u, k) { const t = rnd(.85, 1.1); this.put('tree', s, u, { sx: k * rnd(.9, 1.1), sy: k, sz: k * rnd(.9, 1.1), q: qAxis(0, 1, 0, rnd(6.28)), r: .28 + .62 * k, thr: .42 + 1.45 * k, h: 9 * k, t: [t, t, t] }); }
  rock(s, u, k) { this.put('rock', s, u, { m: pick(['rock', 'rockB']), sx: k * rnd(.95, 1.25), sy: k * rnd(.75, 1.05), sz: k, q: qAxis(0, 1, 0, rnd(6.28)), r: k * .95, thr: .45 + k * .8, h: k * .85 }); }

  /** Eine Hindernisreihe. lane ist der Weg, der garantiert frei bleibt. */
  row(s, dif, gap) {
    const z = this.zone.id, reach = clamp(gap * .32, 3.5, 6), lane = clamp(this.u + rnd(-reach, reach), -7, 7), free = 2.65-.85*dif; this.u = lane; this.lane.push({ s, u: lane });
    const used = [], spot = (cr = 1) => { for (let i = 0; i < 12; i++) { const u = rnd(-8.3, 8.3); if (Math.abs(u - lane) > free + cr && used.every(v => Math.abs(v[0] - u) > v[1] + cr)) { used.push([u, cr]); return u; } } return null; };
    const some = (n, cr, f) => { for (let i = 0; i < n; i++) { const u = spot(cr), d = rnd(-2.5, 2.5); if (u !== null) f(s + d, u); } }, many = Math.random() < dif ? 1 : 0, R = Math.random();
    const skier = () => some(1, .8, (s, u) => { const sp = rnd(5, 9); this.put('skier', s + 6, u, { vs: sp, weave: rnd(1, 2), u0: u, t: pick(TINTS) }); });
    if (Math.random() < .3) this.rock(s + rnd(-4, 4), (lane > 0 ? -1 : 1) * 8.4, rnd(.5, .8)); // auch der Rand ist nicht umsonst
    if (Math.random() < .5) this.mound(s + rnd(-6, 6) - gap * .4, clamp(lane + rnd(-3.4, 3.4), -7.6, 7.6), rnd(1.5, 2.5), rnd(.4, .75));
    if (z === 'piste') {
      if (R < .4) { const i = this.gateN++ % 2; for (const g of [-1, 1]) this.put('gate', s, lane + g * 2.35, { t: i ? [.25, .5, 1] : [1, .22, .2], gate: g > 0 ? { u: lane, i } : null, q: qAxis(0, 1, 0, yawAt(s)) }); some(many, .8, (s, u) => this.tree(s, u, rnd(.22, .34))); }
      else if (R < .72) { skier(); if (many) skier(); some(1, .7, (s, u) => this.rock(s, u, rnd(.5, .8))); }
      else if (R < .82 && dif > .12) { const u = spot(2.4); if (u !== null) this.put('groomer', s + 14, u, { vs: -2.6, t: [1, 1, 1], q: null, face: 1 }); }
      else some(2 + many, .9, (s, u) => this.tree(s, u, rnd(.22, .42)));
    } else if (z === 'wald') {
      if (R < .13) some(1, 1.6, (s, u) => this.put('bear', s, u, { vs: rnd(-1, 1.5), walk: rnd(-1.6, 1.6), q: null }));
      else if (R < .33) this.wall('log', s, lane, 3.9, .75);
      some(2 + many + (dif > .5 ? 1 : 0), 1, (s, u) => this.tree(s, u, Math.random() < .45 ? rnd(.65, 1) : rnd(.25, .45))); if (many) some(1, .8, (s, u) => this.rock(s, u, rnd(.5, 1)));
    } else if (z === 'park') {
      if (R < .55) { this.put('ramp', s, lane, { q: qMul(qAxis(0, 1, 0, yawAt(s)), pitch(s, center(s) + lane)), sx: 1.15 }); this.mound(s + 17, clamp(lane + rnd(-2, 2), -7, 7), 2.4, .7); }
      some(1 + many, .9, (s, u) => Math.random() < .6 ? this.man(s, u) : this.rock(s, u, rnd(.5, .7))); if (R > .75) this.wall('fence', s + 3, lane, 3.6, .7);
    } else if (z === 'dorf') {
      if (R < .5) this.wall('fence', s, lane, 3.6, .8); else some(1 + many, .9, (s, u) => this.man(s, u)); if (R > .4) skier();
    } else if (z === 'see') {
      this.ice(s + rnd(-3, 3), rnd(-3, 3), rnd(5, 9), rnd(9, 14)); some(1, .9, (s, u) => Math.random() < .5 ? this.man(s, u) : this.rock(s, u, rnd(.5, .9))); if (many) skier();
    } else { some(2 + many, 1.3, (s, u) => this.rock(s, u, rnd(.55, 1.5))); if (R < .22) this.put('ramp', s, lane, { q: qMul(qAxis(0, 1, 0, yawAt(s)), pitch(s, center(s) + lane)), sx: 1.15 }); }
  }
  man(s, u) { const k = rnd(.8, 1.1); this.put('snowman', s, u, { sx: k, sy: k, sz: k, h: 2.3 * k, q: qAxis(0, 1, 0, rnd(-.6, .6)), t: pick(TINTS) }); }
  wall(k, s, lane, w, p) { for (let u = -7.4; u < 8; u += w) if (Math.abs(u - lane) > KIND[k].hl + 1.7 && Math.random() < p) { const x = center(s) + u; this.put(k, s, u, { q: qMul(qAxis(0, 1, 0, yawAt(s) + rnd(-.06, .06)), qAxis(0, 0, 1, Math.atan2(height(x + 1, s) - height(x - 1, s), 2))) }); } }

  /** Strecke bis „to“ auffüllen. Die Schwierigkeit hängt von der Runde ab. */
  fill(to) {
    while (!this.goal && this.next < to) {
      if (this.left <= 0) this.section()
      if (this.goal) break
      const dif = difficulty(this.lap)
      const gap = mix(24,16,dif)*rnd(.95,1.05), z=this.zone.id
      const offset = this.zone.length-this.left
      const jump = ['schanze','scheune'].includes(this.zone.name)
      if(this.zone.name==='huette' && offset<40) {
        this.u=-1.5
        this.lane.push({s:this.next,u:this.u})
      } else if(!jump || offset>65) this.row(this.next,dif,gap)
      if (z === 'dorf' || z === 'piste' || z === 'park') while (this.lampS < this.next + gap) { const g = Math.round(this.lampS / 24) % 2 ? 1 : -1; this.put('lantern', this.lampS, g * 9.6, {}); this.lampS += z === 'dorf' ? 17 : 34; }
      const step=Math.min(gap,this.left); this.next+=step; this.left-=step;
    }
    while (this.dec < to - 30) {
      const s = this.dec, open = this.zone?.id === 'gipfel' ? .3 : this.zone?.id === 'dorf' ? .55 : 1;
      for (const g of [-1, 1]) for (let i = 0; i < 5; i++) {
        const u = g * (10.4 + 52 * Math.pow(Math.random(), 1.45)), S = s + rnd(5), p = Math.random(); if (p > open) continue; const x = center(S) + u;
        if (this.ents.some(e => (e.k === 'hut' && Math.hypot(e.x - x, e.s - S) < 7.5) || (e.k === 'pylon' && Math.hypot(e.x - x, e.s - S) < 4.5) || (e.k === 'lantern' && Math.hypot(e.x - x, e.s - S) < 1.8))) continue;
        const k = Math.abs(u) < 13 ? rnd(.3, .75) : rnd(.7, 1.5), c = rnd(.8, 1.12); this.decor.push({ s: S, x, y: height(x, S) - .1, k, kx: k * rnd(.85, 1.12), q: qAxis(0, 1, 0, rnd(6.28)), p: Math.random(), c, ph: rnd(6) });
      }
      this.dec += 5;
    }
  }
  liftLine(a, b) {
    const g = Math.random() < .5 ? -1 : 1, P = []; for (let s = a + 10; s < b; s += 46) { const x = center(s) + g * 13.5, y = height(x, s); P.push([x, y, s]); this.put('pylon', s, g * 13.5, { q: qAxis(0, 1, 0, yawAt(s)) }); }
    for (let i = 0; i + 1 < P.length; i++) for (const o of [-2.3, 2.3]) {
      const p = P[i], q = P[i + 1], dx = q[0] - p[0], dy = q[1] - p[1], ds = q[2] - p[2], L = Math.hypot(dx, dy, ds), rot = qMul(qAxis(0, 1, 0, -Math.atan2(dx, ds)), qAxis(1, 0, 0, Math.atan2(dy, Math.hypot(dx, ds))));
      this.ents.push({ k: 'cable', deco: 1, x: p[0] + o, y: p[1] + 9.85, s: p[2], q: rot, sx: 1, sy: 1, sz: L, t: [1, 1, 1], ph: 0, mode: 0, end: q[2] });
      for (let j = 0; j < 3; j++) this.ents.push({ k: 'chair', deco: 1, seg: [p[0] + o, p[1] + 9.8, p[2], dx, dy, ds], f: j / 3, dir: o > 0 ? 1 : -1, L, x: 0, y: 0, s: p[2], q: qAxis(0, 1, 0, o > 0 ? 0 : Math.PI), sx: 1, sy: 1, sz: 1, t: [1, 1, 1], ph: 0, mode: 0, end: q[2] });
    }
  }
  prune(s) {
    const keep = (a, f) => { let n = 0; for (let i = 0; i < a.length; i++) if (f(a[i])) a[n++] = a[i]; a.length = n; };
    keep(this.ents, e => !e.gone && (e.end || e.s) > s - 16 && e.y > -1e9); keep(this.decor, e => e.s > s - 16); keep(this.patches, e => e.s + e.rs > s - 14); keep(this.lane, e => e.s > s - 60);
  }
  laneAt(s) { const l = this.lane; for (let i = 0; i < l.length; i++) if (l[i].s > s) return l[i]; return null; }
  /** Platz schaffen, z. B. beim Neustart. */
  clear(a, b) { for (const e of this.ents) if (!e.deco && e.s > a && (e.s < b || e.k === 'skier' && e.s < a + 160) && !['hut', 'lantern', 'pylon'].includes(e.k)) e.fade = 1; }
}
export { SLOPE, W };
