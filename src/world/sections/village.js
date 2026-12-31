// The jump over the snowed-in barn, and the finale: ramp, rock ledge, snowman, lift-off.
import { Section } from '../section.js';
import { island, ruts, funnel } from '../features.js';
import { smooth, noise2, fbm2, clamp, lerp } from '../../core/math.js';

const RIDGE = 6.0, EAVE = 3.0, HALF = 5.6, PITCH = (RIDGE - EAVE) / HALF; // snow surface of the barn roof, metres above the yard
/** rounded minimum: where two slopes of snow meet there is a hollow, never a crease */
const smin = (a, b, k) => { const h = clamp(0.5 + (0.5 * (b - a)) / k); return lerp(b, a, h) - k * h * (1 - h); };
const smax = (a, b, k) => -smin(-a, -b, k);
/** hump of width w around 0 */
const bell = (x, w) => Math.exp(-((x / w) ** 2));
/** farmyard and summit belong to the ball alone: whoever was swept along from the scene before gets stuck in the deep snow at their edge. Nobody slides through a barn or stands beside the snowman, and nobody flies along beside the ball over the roof */
const alone = (sec, W, dt, ball) => { const L = W.npcs?.list; if (!L) return; const down = Math.exp(-8 * dt), air = Math.exp(-2.4 * dt); for (let i = 0; i < L.length; i++) { const n = L[i]; if (n.mode === 'stuck' && -ball.pos.z - sec.s0 > -30) n.hold = Math.min(n.hold, n.t); /* the ball lets go of whoever sticks to it, with its next turn */ if (n.mode !== 'ragdoll' && n.mode !== 'up') continue; const p = n.actor.root.position, q = -p.z - sec.s0; if (q < -16 || q > sec.length) continue; const dx = p.x - ball.pos.x, d = ball.pos.z - p.z, lane = d > -1 && d < 14 && Math.abs(dx) < 3.4, k = lane ? 1 : q < 1 || p.y > W.yAt(p.x, -p.z) + 0.9 ? air : down, out = lane ? (dx < 0 ? -20 : 20) * dt : 0; /* first out of the ball's lane, then slower: lying in its way they would be hit again and again */ if (n.mode === 'up') { n.slx = n.slx * k + out; n.slz *= k; } else n.doll?.push(out - n.doll.vx * (1 - k), -n.doll.vz * (1 - k)); } };
/** rounded max(0, x) */
const soft = (x, k) => (x > 30 * k ? x : k * Math.log(1 + Math.exp(x / k)));

/** Key frames of the camera, [q, rise, tilt]: fitted so that it stands as high and looks as far down as in every quarter second of the film (worm's view on the ramp, up over the roof just in time, below the lip again at the snowman) */
const CLIMB = [[0, -0.14, -0.04], [5, -0.04, -0.01], [10, -0.06, -0.04], [14, -0.12, 0.03], [17.5, -0.16, 0.08], [21, 0.1, -0.16], [24.5, 0.26, -0.27], [28, 0.27, -0.27], [32, 0.1, -0.12], [35, -0.03, 0.04], [42, 0, 0]], LAST = [[-22, 0.08, -0.05], [-3, 0.1, -0.18], [2, 0.15, -0.16], [7, 0.14, -0.14], [11, -0.03, -0.06], [15, -0.15, 0.16]];
const direct = (T, q, o) => { let i = 1; while (i < T.length - 1 && q > T[i][0]) i++; const a = T[i - 1], b = T[i], k = smooth(a[0], b[0], q); o.rise = lerp(a[1], b[1], k); o.tilt = lerp(a[2], b[2], k); o.rate = 6; };

/** The snowman's hill, metres above its foot: summit and lip of the ramp. All its shapes are measured in frames 25.50 to 26.25; tools/sculpt/rocks.mjs fits the rock into it, so bake the ledge again after every change */
export const PEAK = 8.9, LIP = 5.8;
/** its sky line, metres above the summit: a flat top, a steep shoulder on the left, an even slope on the right */
const crest = u => { const e = soft(-u - 3.4, 0.5); return -0.33 * e - 0.75 * (1 - Math.exp(-e / 1.6)) - 0.35 * (soft(u - 0.8, 0.8) - 0.25); };
/** where the rock shows through the steep front, projected from frame 26.25 onto this very hill: [metres right of the ramp's axis, metres above the summit]. Lobes under the edge of the cap, a pointed left end, a bank of snow over the right end. What lies below the lip nobody sees */
export const ROCK = [[-5.45, -2.16], [-4.53, -1.98], [-4.08, -1.78], [-3.97, -1.39], [-4.05, -0.98], [-3.77, -0.84], [-3.37, -0.78], [-2.93, -0.95], [-2.72, -1.17], [-2.55, -1.0], [-2.39, -1.11], [-2.19, -1.03], [-1.81, -0.86], [-1.42, -0.68], [-1.19, -0.8], [-0.85, -0.87], [-0.43, -0.94], [0.3, -0.88], [0.97, -0.98], [1.45, -1.05], [1.92, -1.25], [2.1, -1.48], [2.2, -1.89], [2.32, -2.17], [2.38, -2.48], [2.2, -2.83], [2.11, -3.14], [2.22, -3.4], [2.34, -3.67], [2.17, -3.85], [1.96, -4.05], [1.9, -5.6], [-1.6, -5.6], [-1.95, -4.3], [-2.15, -4.27], [-2.54, -4.13], [-2.72, -3.94], [-2.98, -3.72], [-3.52, -3.48], [-3.99, -3.19], [-4.28, -2.98], [-4.4, -2.74], [-4.88, -2.47]];
/** distance to that outline, < 0 on bare rock */
export const rockEdge = (x, y) => { let d = 1e9, s = 1; for (let i = 0, j = ROCK.length - 1; i < ROCK.length; j = i++) { const [ax, ay] = ROCK[i], [bx, by] = ROCK[j], ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay, t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey)); d = Math.min(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2); if (ay > y !== by > y && x < (ex * wy) / ey + ax) s = -s; } return s * Math.sqrt(d); };

/** what the barn hands to the lake before it, from this metre on */
const HAND = -4, LOOK = ['exposure', 'eye', 'sat', 'white', 'dome', 'amb', 'ballAmb', 'ballFill', 'ballSide'];
/** The farm around the barn, laid out after frames 23.00 to 25.50: kind, u, metres behind the middle of the barn, height above the yard, turn, scale, radius of the level ground it stands on, where that ends on the right and behind */
const FARM = [
  ['barnSmall', -11.3, 6.6, 1.6, 1.36, 1.12, 6, -5.8, 3.6], // side-on, its gable turned a little towards the track, dug into the slope up to its back wall like the big one, wall to wall with the barn: its dark gable shows beside the roof the ball rolls on
  ['barnSmall', -11.8, 17.5, 5.7, 0.05, 1.22, 6.5], // up on the slope: it stays beside the ball on the way to the snowman
  ['boathouse', -18.5, -3.4, 0.1, 0.3, 1.15, 4.5], // the bright lamp that mirrors in the lake
];

/** Over the barn. It is dug into the hillside: behind it the snow lies as high as the ridge, so the ball rolls off the roof straight on towards the next hill */
export class BarnJump extends Section {
  constructor(o = {}) {
    const S = o.film ? 10 : 0; /* in the film the heap rises straight from the ice: that much less run-up. All places below are given without it, Q = q + S */ super({ name: 'scheune', length: o.film ? 45 - S : 116, width: 13, right: 14, left: 5, straight: true, bend: () => 0, flood: 0, key: [2.35, 0.3], wake: 0.08, exposure: 1.4, amb: [1.2, 1.19, 1.05], ballAmb: [0.7, 0.77, 0.89], ballSide: [-0.28, 0.32], ballFill: [0.5, 0.5, 0.5], sat: 0.75, white: [1.13, 1.06, 1.025], dome: [1.12, 1.2, 1.08], moon: 0, sink: 0.12, eye: 4, firm: o.film ? 1 : 0 /* beaten snow: the ball hardly marks it */, pace: o.film ? 1.2 : 1, ...o });
    this.S = S; const t = Q => clamp((Q - 22) / 18); this.slope = q => { const Q = q + S; return 0.03 * (1 - smooth(18, 24, Q)) - (RIDGE * 6 * t(Q) * (1 - t(Q))) / 18 + (this.film ? -0.12 * smooth(38, 44, Q) : 0.21 * smooth(44, 62, Q)); }; // six metres up behind the gable, then on: up to the finale, or downhill again
    this.barnQ = 33 - S; this.fixed = [[11.6, 43.2, 0.4], [13.2, 44.8, 0.45], [14.7, 42, 0.38], [20.5, 38, 0.5]].map(([u, Q, scale]) => ({ u, q: Q - S, scale, kind: 'mature' })); // the big spruces to the right of the barn: one dark clump, and the mast of the flood light stands behind it
    this.farm = this.film ? FARM.filter(f => f[2] < 10) : FARM; // in the film lap the finale brings its own house for the slope behind
  }
  plan(R) {
    this.k = { q: this.film ? 0 : 3, lip: 20 - this.S, H: 3.3, fall: this.film ? 0.54 : 0.78, foot: this.film ? 8.6 : 6.6 /* how steep its sides fall, half its width at the foot */, seed: this.film ? 3 : R.range(0, 50) }; this.line = () => 0;
    if (!this.film) this.features.push(ruts({ u: 0.6, q0: 58, q1: 112, gap: 1.5, d: 0.12, bend: 0.8 }), island({ u: -5, q: 74, ru: 3, rq: 12, seed: 2 }), island({ u: 5.5, q: 92, ru: 3.5, rq: 13, seed: 3 }));
  }
  /** the jump: snow shovelled into a big heap against the yard, no higher than the eaves, so the farm stands above it all the way across the lake. Wide at the foot, further up a level track with sides as steep as snow lies. Where the ball rolls it is smooth, the flanks are lumpy */
  heap(u, q) {
    const { q: q0, lip, H, seed, fall, foot } = this.k; if (q < q0 - 2 || q > lip + 2) return 0; const n = noise2(q / 2.7 + seed, u / 4), a = Math.abs(u) + 0.6 * n * smooth(1, 4, Math.abs(u)), t = clamp((q - q0) / (lip - q0)), top = H * (this.film ? t * t * (1.57 - 0.57 * t) /* starts level: it begins right at the seam, where any bend would draw a straight crease across the whole picture */ : 0.35 * t + 0.65 * t * t), side = Math.max(0, fall * (lerp(foot, 2.3 + top / fall, smooth(0.3, 0.7, t)) - a)), lumps = noise2(u / 1.7 + seed, q / 1.9) * 0.16 + noise2(u / 3.6, q / 3.1 + seed) * 0.2;
    return (Math.max(0, smin(top, side, 0.45)) + lumps * t * smooth(0, 1.2, side) * smooth(1.8, 4.2, a)) * (1 - smooth(0, 0.55, q - lip - 0.3 * noise2(u / 1.6 + seed, 7.7) * smooth(0.5, 2.5, a) + 0.015 * a * a));
  }
  get y0() { return (this._y ??= this.T.yAt(this.s0 + 22 - this.S)); }
  height(u, q, x, s, h) {
    const T = this.T; if (!T) return super.height(u, q, x, s, h); const B = this.barnQ, Y = this.y0, a = Math.abs(u), z = B - q, Q = q + this.S;
    if (Q > 6 && Q < 60) { const lag = (5 * smooth(4, 13, u) - 9 * smooth(4, 12, -u) + 4 * noise2(u / 14, 2.2) * smooth(8, 20, a)) * smooth(6, 16, Q) * (1 - smooth(44, 52, Q)); h += T.yAt(s + lag) - T.yAt(s); } // the slope comes down to the barn earlier on the right, later on the left where the houses stand
    h = super.height(u, q, x, s, h) + this.heap(u, q); if (Q < 14 || q > B + 34) return h;
    { const k = smooth(this.k.lip - 1, this.k.lip + 1.5, q) * (1 - smooth(-5.1, -3.9, -z)) * smooth(14, 8, a); h = lerp(h, Y + 0.10 * noise2(x / 3.1, s / 2.3) + 0.25 * smooth(4.5, 8, a), k); } // level yard in front of the gable
    if (z < 6.5) { // beside the front half of the barn the snow stays below the eaves, on the right the slope has buried them. From behind it has drifted up onto the ridge, so the ball rolls off without a step; the left side of the roof stays free down to the eaves
      const e = u > 0 ? lerp(HALF, 3.6, smooth(3, -5, z)) : HALF, r = a < e ? RIDGE - PITCH * a : RIDGE - PITCH * e + (a - e) * (u > 0 ? 0.8 : 1.2); h = smin(h, Y + r - 0.75 + 8 * lerp(smooth(-6.3, -9.5, z), smooth(1.5, -7, z), smooth(-4.2, -1.9, u)), 0.5);
    }
    h += 0.14 * bell(q - B - 7.7, 1.7) * smooth(2.6, 0.8, a); // the blanket on the roof is thicker than the slope behind it: a drift takes up the step
    for (const f of this.farm) { const e = q - B - f[2], d = Math.hypot(u - f[1], e); if (d < f[6] * 1.5) h = lerp(h, Y + f[3] + 0.06 * noise2(x / 2.7, s / 2.7), smooth(f[6] * 1.5, f[6] * 0.8, d) * (f[7] ? smooth(f[7] + 1.4, f[7], u) : 1) * (f[8] ? smooth(f[8] + 2.2, f[8], e) : 1)); }
    return h;
  }
  /** nobody has been here since it snowed */
  surface(u, q, x, s, w, o) { super.surface(u, q, x, s, w, o); const k = this.film ? 1 : 1 - smooth(48, 62, q); o[0] *= 1 - 0.9 * k; o[1] = lerp(o[1], 0.05 + 0.07 * noise2(x / 6, s / 6), k); o[2] = lerp(o[2], lerp(0.15, 0.6, smooth(37, 39, q + this.S) * smooth(3.4, 1.8, Math.abs(u))), k); /* behind the roof it is loose along the track: a soft hollow, no rail */ }
  light(u, q, x, s, w, o) { super.light(u, q, x, s, w, o); const wood = q < 64 ? smooth(0.08, 0.5, this.tree(u, q, x, s, w)) : 0; /* hardly any sky gets down to the snow under the trees: from afar the slopes are nearly black */ q += this.S; const k = this.film ? 0 : smooth(58, 92, q); const a = Math.abs(u), f = this.film ? 1 : 1 - smooth(50, 64, q); /* the heap and the roofs lie open to the sky. The yard between them sees less of it, and the slopes around the farm still less: against them everything stands out */ o[2] *= 1 - f * (0.22 * smooth(20.5, 22, q) * smooth(28, 26, q) * smooth(9, 6, a) + (u > 0 ? 0.4 * smooth(6.5, 9.5, u) * smooth(12, 24, q) : 0.26 * smooth(6, 9, -u) * smooth(12, 20, q) * smooth(36, 33.5, q))); o[2] *= 1 - 0.82 * wood; o[0] = (0.035 + 0.4 * k * smooth(26, 10, a)) * (1 - 0.85 * wood); o[1] = lerp(1, 0.6, k); o[3] = 0.02 * bell(q - 26, 4) * smooth(11, 5, Math.abs(u)); }
  tree(u, q, x, s, w) { const a = Math.abs(u); if (q > 64) return super.tree(u, q, x, s, w); return u > 0 ? 0.75 * smooth(17, 30, a) * smooth(8, 26, q + this.S + a * 0.3) : 0.6 * smooth(30, 44, a); }
  /** low spruces stand for a wood that is further away: only the four at the barn are tall */
  treeSize(u, q, w, x, s) { return q > 64 ? super.treeSize(u, q, w, x, s) : (u > 0 ? 0.42 : 0.55) * (1 + 0.3 * noise2(x / 11 + 3, s / 13)); }
  spawn(W, R) {
    this.T = W.track; const B = this.barnQ, P = (k, u, q, o) => this.at(q, () => W.prop('village', k, u, q, this, { keep: 14, ...o }), 450);
    this.at(B, () => {
      const h = W.prop('village', 'barn', 0, B, this, { y: this.y0, keep: 16 }); if (!h) return; const rf = h.roof, X = h.x, Y = h.y, Z = h.z; this.roof = { h, X, Y, Z, front: rf.z1 + Z, ridge: rf.ridgeY + Y };
      const o = { test: (x, z, y, G) => { const lx = Math.abs(x - X), lz = z - Z; if (lx > rf.halfW || lz < rf.z0 || lz > rf.z1 || y < Y + rf.eaveY - 0.7) return false; const ry = Y + lerp(rf.ridgeY, rf.eaveY, lx / rf.halfW); if (y < ry - 1 || G.y > ry) return false; const l = 1 / Math.hypot(1, PITCH); G.y = ry; G.nx = Math.sign(x - X) * PITCH * l * smooth(0, 0.5, lx); G.ny = l; G.nz = 0; G.kind = 'roof'; return true; } };
      W.overlays.push(o); W.keep({ s: this.s0 + B + 16, remove: () => { const i = W.overlays.indexOf(o); if (i >= 0) W.overlays.splice(i, 1); } });
    }, 450);
    for (const [k, u, d, h, yaw, scale] of this.farm) P(k, u, B + d, { yaw, scale }); this.at(B + 27, () => { const h = W.prop('piste', 'floodPole', 16.2, B + 27, this, { yaw: Math.PI / 2, keep: 12, sink: 1.8 }); for (const g of h?.light?.glows || []) g.set(null, 0.16); /* from here two small white dots with hardly any halo */ }, 460);
    if (!this.film) { for (let i = 0; i < 6; i++) { P('fence', -9.5 - 0.3 * i, 64 + i * 3, { yaw: Math.PI / 2, seed: i }); P('fence', 9.8, 70 + i * 3, { yaw: Math.PI / 2, seed: i + 9 }); } P('sled', R.range(0, 6), 88, { yaw: 0.6 }); }
  }
  /** the lip throws the ball just high enough to come down on the ridge, softly: it rises a hand's breadth above the roof and settles on its first half */
  takeoff(p) { if (Math.abs(-p.pos.z - this.s0 - this.k.lip) < 2.2) this._throw(p); }
  _throw(p) {
    const R = this.roof; if (!R) return; const up = Math.max(0.1, R.ridge + p.r - p.pos.y), vy = Math.sqrt(21.2 * (up + 0.25)), most = (14 * 10.6) / (vy + 2.3), v = clamp(-p.vel.z, Math.min(14.5, most), most) /* faster, and it would sail right over the barn */, T = Math.max(0.2, (p.pos.z - R.front + 0.9) / v);
    p.vel.z = -v; p.vel.y = Math.max(vy, (up + 0.12) / T + 5.3 * T); p.vel.x = (R.X - p.pos.x) / (T + 0.35);
  }
  shot(q, ball, o) { direct(CLIMB, q + this.S, o); o.rate = lerp(2.4, o.rate, smooth(0, 10, q)); /* falls back gently at first */ o.zoom = 1.85; o.kick = 0; if (!this.film) { const k = smooth(44, 60, q); o.rise = lerp(o.rise, 0.18, k); o.zoom = lerp(1.85, 1, k); } }
  /** whoever drops into the yard would stand in front of the gable for good. The way out is on the right, where the slope leads up beside the roof: across the middle of the yard, along the wall the woodpile is in the way */
  _yard(dt, W, ball, q, lip, B) {
    if (q < lip + 1.5 || q > B + 2) return; const p = ball.pos, u = p.x - W.track.cxAt(-p.z); if (u < -4.8 || p.y - ball.r > this.y0 + (u > 8 ? 5 : 2.8)) return;
    ball.bias.k = 1.8; ball.bias.x = 16; ball.steer = Math.max(0, ball.steer); /* steering back towards the gable would hold it here for good */ if (u < 11.5) ball.vel.z += clamp(clamp((q - B + 8.2) * 3, -3, 7) - ball.vel.z, -30 * dt, 30 * dt);
  }
  /** the heap leads every ball to its middle, and up there it hardly obeys any more */
  update(dt, W, ball, q) { if (q > -40 && q < this.length) alone(this, W, dt, ball); const B = this.barnQ + this.S, lip = this.k.lip + this.S; q += this.S; this.wake = lerp(0.08, 0.015, smooth(lip - 6, lip - 2.5, q) * smooth(lip + 7, lip + 4, q)); /* what it stirs up at the lip would fly on and hang in front of the dark gable */ if (this.film) { const k = smooth(24, 40, q), w = this.white, b = this.ballAmb, d = smooth(17, 20, q) * smooth(37, 29, q); this.exposure = 1.54 - 0.2 * smooth(17, 21, q) + 0.2 * smooth(26, 35, q) - 0.38 * smooth(38.5, 45, q); this.sat = lerp(0.75, 0.86, k); w[0] = lerp(1.13, 1.07, k); w[2] = lerp(1.025, 1.035, k); b[0] = lerp(0.64, 0.21, d); { const e = smooth(24.5, 26.5, q), g = smooth(31, 37, q), z = smooth(40, 46, q); b[0] = lerp(b[0], 0.95, z); b[1] = lerp(lerp(lerp(0.84, 0.54, e), 0.62, g), 1.05, z); b[2] = lerp(lerp(lerp(1.03, 0.66, e), 0.68, g), 1.1, z); this.ballSide[1] = lerp(0.32, -0.35, smooth(38, 44, q)); } /* in the air, between the dark gable and the sky, it is the darkest thing that is snow */ const p = q > HAND && q < 20 && W.sections[this.index - 1]; if (p && p.name === 'huette') for (const f of LOOK) p[f] = this[f]; /* these values follow slowly. The heap stands at the shore, so its light has to come up on the last metres of the ice */ } /* from the grey of the yard over to the clear blue of the hill */ const k = q > -14 && q < B + 8 ? smooth(-14, 4, q) : 0; ball.bias.k = 1.8 * k; ball.bias.x = 0; this._yard(dt, W, ball, q, lip, B); if (ball.hopT > 0.4 && !ball.grounded && q > lip - 12 && q < lip + 1 && this.roof) { const t = Math.max(0.2, (ball.pos.z - this.roof.front) / Math.max(8, -ball.vel.z)), up = (this.roof.ridge + 0.15 - ball.pos.y + ball.r) / t + 5.3 * t; if (ball.vel.y < up) ball.vel.y = up; } /* everybody hops on a ramp. That would carry a small ball flat over the lip and into the gable, so a hop here gets the height it takes to come down on the roof */ if (q > 3 && q < lip) ball.steer *= (1 - 0.5 * smooth(3, 12, q)) ** (dt * 60); if (q > B - 6.4 && q < B + 7) { this._crack(dt, W, ball); const R = this.roof; if (R && q < B && ball.vel.y > 1 && ball.pos.y - ball.r > R.ridge - 0.25) ball.vel.y = 1; /* it brushes the snow on the edge of the roof. That takes the swing out of it, so it settles in the first third without a thump */ } }
  /** on the roof the blanket of snow breaks open along the track */
  _crack(dt, W, ball) { const R = this.roof, x = R && ball.pos.x - R.X; if (R && ball.grounded && Math.abs(x) < 5 && ball.pos.y - ball.r > R.ridge - 3) R.h.roll?.(x, ball.pos.z - R.Z, dt); }
}

/** Last section of every lap: up the ramp, off the lip, and right into the snowman */
export class Finale extends Section {
  constructor(o = {}) {
    const run = o.film ? 0 : 44; super({ name: 'finale', length: run + 130, width: 12, right: q => lerp(14, 27, smooth(run + 48, run + 100, q)), left: 6, blend: o.film ? 8 : 26, straight: true, bend: () => 0, slope: q => (run ? 0.13 * (1 - smooth(run - 12, run + 4, q)) : -0.12 * (1 - smooth(4, 11, q))) + 0.15 * smooth(run + 28, run + 40, q), key: [0.9, 0.22], flood: 0.3, tint: 1, ballLit: 1.5, amb: [1.15, 1.25, 1.18], ballAmb: [0.76, 0.9, 1], ballSide: [0, -0.42], ballFill: [0.3, 0.3, 0.3], final: true, open: 0.92, wake: 0.12, exposure: 1.12, sat: 0.9, white: [0.95, 1.06, 1.01], dome: [0.8, 0.83, 0.89], moon: 0, sink: 0.12, pace: o.film ? 1.2 : 1, ...o });
    this.fixed = [[9.4, 1.6, 1.25], [10.5, 3, 1], [11.6, 0.8, 1.5], [13.4, 4.4, 1.2]].map(([u, q, scale]) => ({ u, q: q + run, scale, kind: 'young' }));
    this.run = run; this.kq = run + 4; this.lip = this.kq + 16; this.face = this.lip + 2.7; this.top = this.lip + 4.6; // foot and lip of the ramp, the rock behind it, the snowman
  }
  plan(R) { this.k = { lip: this.lip }; this.line = () => 0; if (this.run) this.features.push(funnel({ q0: 10, q1: this.kq + 2, w0: 26, w1: 11, h: 1.2 }), ruts({ u: 0, q0: 4, q1: this.kq, gap: 1.6, d: 0.1, bend: 1 }), island({ u: 4, q: 16, ru: 3, rq: 12, seed: 5 }), island({ u: -4, q: 32, ru: 3, rq: 11, seed: 6 })); }
  /** the line the ball climbs, metres above the foot. b = metres before the lip */
  ramp(b) { const t = clamp(1 - b / 16); return LIP * (0.62 * t + 0.38 * t * t); }
  /** the whole hill as one sheet of snow, without ramp and rock: top, steep front, and below it the broad slope the ramp grows out of. z = metres in front of the rock */
  sheet(u, z) {
    const a = Math.abs(u), t = z + 1.9 + 0.02 * u * u, b = z - 2.7, front = PEAK + crest(u) - lerp(1.7, 1.05, smooth(5, 9, a)) * soft(t - 1.6, 0.3) - 0.26 * soft(-t - 2, 1);
    const k = clamp(1 - b / 16), slope = (this.ramp(b) * (1 - smooth(8, 27, a)) - (u < 0 ? 0.32 : 0.1) * soft(a - 2.5, 0.6) * k * (1 - smooth(u < 0 ? 8 : 12, u < 0 ? 24 : 27, a)) - 1.25 * smooth(7, 0, b) * (1 - smooth(10, 24, a))) * smooth(-14, -2, z); return smax(front, Math.max(0, slope), 1.1);
  }
  /** what the wind made of it: on the lit side ridges that run down and away from the ramp, with a sharp crest and hollows full of blue light between them, on the other a few scooped-out drifts that catch the sun */
  drifts(u, z) {
    const q = 22.7 - z, up = smooth(26, 14, z) * smooth(-16, -6, z), r = smooth(2.6, 4.6, u) * smooth(24, 15, u) * smooth(-1, 5, z + 0.7 * (u - 5)), l = smooth(3.2, 5.5, -u) * smooth(24, 15, -u) * smooth(0.5, 4, z + 0.5 * (-u - 6)); let h = 0; if (up <= 0) return 0;
    if (r > 0) h += r * (0.95 * this.crest(u, z, 0) * (0.55 + 0.7 * noise2((u * 0.87 + q * 0.5 + 0.8 * noise2(u / 5, q / 5)) / 7 + 5, (u * 0.5 - q * 0.87) / 5)) + 0.36 * this.crest(u, z, 1) - 0.15);
    if (l > 0) { const k = Math.max(0, noise2(u / 4.6 + 3.3, q / 3.8 + 0.4) - 0.02); h += l * (1.9 * k * k * smooth(7, 10, -u) + 0.10 * noise2(u / 1.7, q / 1.9)); } if (u < 0) { const o = this.wing(u, z), t = (z - 5) / 10; if (o > -3 && o < 1.2) h += DRIFT.h * smooth(0, 0.16, t) * smooth(1, 0.72, t) * (0.8 + 0.45 * noise2(z / 1.7, 5.5)) * (o < 0 ? smooth(-2.8, 0, o) : 1 - smooth(0, DRIFT.lee, o)); }
    return h * up;
  }
  /** metres to the right of the crest of the one long drift beside the ramp, which runs down and away from it. Its steep side looks at the sun */
  wing(u, z) { const t = z - 5; return u + DRIFT.u + 0.26 * t + 0.3 * Math.sin(t * 0.75 + 1); }
  /** wind crests, 0..1: broad ones (fine 0) and small ones (1), drawn out down the slope */
  crest(u, z, fine) { const q = 22.7 - z, p = u * 0.87 + q * 0.5 + 0.8 * noise2(u / 5, q / 5), t = u * 0.5 - q * 0.87, k = Math.max(0, 1 - Math.abs(fine ? noise2(p / 1.6 + 7.7, t / 4 + 0.4) : noise2(p / 2.2, t / 6.2 + 0.4)) * 2.1); return k * k; }
  height(u, q, x, s, h) {
    h = super.height(u, q, x, s, h); const z = this.face - q; if (z > 32) return h; const a = Math.abs(u), b = this.lip - q, Y = this.T ? this.T.yAt(s) : 0; let m = this.sheet(u, z) + this.drifts(u, z);
    h = lerp(h, Y, smooth(15, 8, a) * smooth(16, 9, z) * smooth(-12, -5, z)); // the rock was made for this very ground
    if (u > 5) h += 19 * smooth(5, 46, u) * smooth(0, 34, q - this.run - 0.6 * u - 22) * smooth(128, 108, u); // the wooded shoulder that closes the picture on the right. It stands clear of the light
    if (a < 7 && z > -1.2 && z < 5) { const y = m - PEAK; m -= 2.6 * smooth(0.25, -0.15, rockEdge(u, y) - 0.5 * smooth(-2.3, -1.3, y)) * smooth(-1.25, -0.85, z) * smooth(3.1, 2.5, z); } // room for the rock behind the sheet
    if (a < 8 && z < -0.6 && z > -9) m += 0.05 * smooth(-0.6, -1.4, z) * smooth(8, 6, a) * smooth(-9, -6, z); // covers the rim of the cap that was baked onto this very hill
    const w = 1.4 + 0.17 * clamp(b, 0, 9), side = lerp(0.8, 2.4, smooth(1, 9, b)), r = smooth(w + side, w, a) * smooth(16.5, 14.5, b) * smooth(-0.45, 0, b); return lerp(h + m, Y + this.ramp(b), r);
  }
  surface(u, q, x, s, w, o) { super.surface(u, q, x, s, w, o); const k = smooth(this.kq - 10, this.kq - 2, q); o[0] = lerp(o[0], 0.28, k); o[1] = lerp(o[1], 0.04 + 0.06 * noise2(x / 5, s / 5), k); o[2] = lerp(o[2], lerp(0.12, 0.02, smooth(3.4, 1.8, Math.abs(u))), k); /* the ramp is beaten hard, the ball hardly marks it: the sun stands so low that every deeper track throws a hard dark line all the way up */ }
  /** the sun stands low behind the ridge on the right: the foot of the hill still lies in the shade, higher up it is lit. The flank turns away from it, there only the crests and the edge against the sky are lit, blue between them. The ramp throws a broad band of blue shade over the slope to its left, further out the sun reaches the ground again and picks out a drift */
  light(u, q, x, s, w, o) {
    super.light(u, q, x, s, w, o); const L = LIGHT, b = this.lip - q, z = this.face - q, n = noise2(u / 9, 4), w0 = 1.4 + 0.17 * clamp(b, 0, 9), e = 1.9 + 0.17 * clamp(b, 0, 14), f = e + 1.9 + 0.22 * clamp(b, 0, 14) + 1.6 * noise2(q / 5, 2.7), hill = smooth(-14, 0, q - this.kq); let k = lerp(L.foot, 1, smooth(this.kq + 1, this.kq + 10, q + 0.2 * clamp(u, -9, 9) + 2.5 * n)) * hill;
    k *= 1 - 0.94 * smooth(e - 0.5, e + 1, -u) * smooth(f + 2.4, f - 0.6, -u) * smooth(-2.6, 0, b); o[2] *= lerp(1, 0.8, smooth(this.kq - 14, this.kq + 2, q));
    if (u > 1) { const c = -0.6 - 0.02 * u * u, F = smooth(2.4, 3.6, u) * smooth(22, 14, u) * smooth(17, 9, z), up = smooth(c - 0.5, c + 0.5, z), low = smooth(3, 5.5, z), g = Math.max(smooth(0.3, 0.75, this.crest(u + 0.3, z, 0)), 0.7 * smooth(0.4, 0.85, this.crest(u + 0.3, z, 1))); const st = smooth(0.95, 0.25, Math.abs(z + 0.75 - 0.62 * (u - 3.2))) * smooth(2.7, 3.4, u) * smooth(6.6, 5.4, u); k = lerp(k, lerp(L.edge, lerp(lerp(0.05, L.streak, st), lerp(0.3, L.crest, g), low), up), F * hill); o[2] *= 1 - L.dim * F * up * (1 - low); k = lerp(k, L.side, smooth(w0 - 0.3, w0 + 0.5, u) * smooth(w0 + 2.2, w0 + 1.2, u) * smooth(15, 10, b) * smooth(-0.4, 0.6, b)); }
    else if (u < -2) { const o2 = this.wing(u, z), p = Math.max(smooth(-1.3, -0.1, o2) * smooth(2.1, 1.1, o2) * smooth(4.6, 6.4, z) * smooth(15.5, 13, z), smooth(0.06, 0.3, this.drifts(u, z)) * smooth(7, 9, -u)) * hill; k = lerp(k, L.drift, p); o[3] += L.patch * p; }
    o[0] = this.flood * (this.run ? Math.max(k, smooth(4, 24, q) * (1 - smooth(this.kq - 22, this.kq - 12, q))) : k) * smooth(46, 26, Math.abs(u));
    const d = smooth(this.top + 14, this.top + 28, q) * smooth(16, 9, Math.abs(u)); o[0] = lerp(o[0], 2, d); /* far behind the summit nobody sees the ground: this light is for the ball that hangs up there like a moon */ o[1] = lerp(o[1], 0.3, smooth(4.6, 3, Math.abs(u)) * smooth(this.face - 2.2, this.face - 0.7, q) * (1 - d)); /* around the snowman it is warmer: that is for the cloud he turns into */
    if (q > this.kq - 14) { const wood = smooth(0.08, 0.5, this.tree(u, q, x, s, w)); o[2] *= 1 - 0.82 * wood; o[0] *= 1 - 0.9 * wood; } // the forest beside the hill is dark down to the ground
  }
  tree(u, q, x, s, w) { const a = Math.abs(u); if (q < this.kq - 14) return super.tree(u, q, x, s, w); return u > 0 ? 0.9 * smooth(11, 22, a) * smooth(30, 44, q - this.run - 0.51 * u) /* behind the hill the forest climbs to the right, but it leaves the way free for the light that comes from there */ : 0.6 * smooth(26, 40, a); }
  treeSize(u, q, w, x, s) { return q < this.kq - 14 ? super.treeSize(u, q, w, x, s) : (u > 0 ? 0.42 : 0.5) * (1 + 0.3 * noise2(x / 11 + 3, s / 13)); }
  spawn(W, R) {
    this.T = W.track; const P = (m, k, u, q, o) => this.at(q, () => W.prop(m, k, u, q, this, { keep: 60, ...o }), 460), scale = this.film ? 1.7 : R.range(1.55, 1.9), seed = this.film ? 4 : R.int(1, 99);
    this.at(this.top, () => { const s = this.s0 + this.top, x = W.xAt(s, 0), y = W.yAt(x, s); this.man = { x, y, z: -s, scale }; const h = W.A.snowmen?.place(x, y - 0.1, -s, { yaw: Math.PI, scale, seed }); if (h) h.group.rotation.x = -0.2; /* he leans back and looks up into the sky */ this.h = h; W.keep({ s: s + 80, remove: () => h?.remove() }); }, 460);
    this.at(this.face, () => { const s = this.s0 + this.top; W.prop('rocks', 'ledge', 0, this.face, this, { keep: 60, y: W.yAt(W.xAt(s, 0), s) }); }, 460);
    { const q = this.face - 0.9; this.at(q, () => W.prop('village', 'farmhouse', -12.4, q, this, { yaw: 0.06, scale: 0.97, seed: -1 /* nobody at home, its windows are dark */, keep: 60, y: W.track.yAt(this.s0 + q) - 0.5 }), 460); P('rocks', 'boulderC', -6.9, this.lip - 6, { yaw: 2.36, scale: 0.78, sink: 0.35 }); } // half buried in the flank of the hill, up to the eaves on the side of the ramp
    if (this.run) { P('village', 'barnSmall', -23, 14, { yaw: 0.5 }); P('village', 'hayHut', -19, 46, { yaw: 0.9 }); for (let q = 8; q < this.kq - 8; q += 18) for (const k of [-1, 1]) this.at(q, () => W.prop('piste', 'marker', k * 12.6, q, this, {})); }
  }
  /** on the climb the camera is as high as the lip: you see the ramp, the rock over it and the snowman on top at once. At the lip it is back below the ball */
  shot(q, ball, o) { const m = this.man; direct(LAST, q - this.kq, o); o.zoom = this.run ? lerp(1, 2.2, smooth(this.kq - 40, this.kq - 8, q)) : 2.2; o.room = 0.68; if (!m) return; const d = ball.pos.z - m.z; o.aim = this._aim ??= { x: m.x, y: m.y + 1.9 * m.scale, z: m.z }; o.aimK = smooth(62, 40, d); o.stay = -(this.s0 + this.lip - 1.5); }
  update(dt, W, ball, q) { if (q > -40) alone(this, W, dt, ball); const k = q < this.lip ? smooth(this.kq - 34, this.kq + 4, q) : 0; ball.bias.k = 2.4 * k; ball.bias.x = 0; this.wake = lerp(0.12, 0.07, smooth(this.lip - 10, this.lip - 1, q)); /* its powder flies on over the lip and hangs in front of the rock */ this.firm = smooth(this.kq - 10, this.kq - 2, q); /* on the beaten ramp the ball hardly leaves a mark */ { const b = this.ballAmb, e = smooth(12, 19, q - this.run); b[0] = lerp(0.76, 0.7, e); b[1] = lerp(0.9, 0.77, e); b[2] = lerp(1, 0.84, e); } /* the higher it climbs the more sun it gets */ if (q > this.kq && q < this.lip) ball.steer *= (1 - 0.5 * smooth(0, 8, q - this.kq)) ** (dt * 60); const G = W.game; if (G?.state === 'aim') this.v = -ball.vel.z; else if (G?.state === 'sky' && G.fin === this) this._blast(G, W.A.fx, dt); }
  /** the burst as the film shows it: the camera glides on to the end of the ramp and looks up at a small dome over the bare rock. Half a second later the cloud has risen into the last sun and rolls over the lens, dense enough to change the scene behind it. whiteout: age of that moment for the powder (2.2 .. 1.5: the beam of light comes up, below that powder rises in front of the lens) */
  _blast(G, fx, dt) { const t = G.tsky, B = BLAST; G.skyPos.z -= (this.v || 16) * smooth(B.stop, 0.16, t) * dt; G.skyPos.y += B.climb * smooth(0.1, 0.3, t) * smooth(0.9, 0.5, t) * dt; if (!fx) return; fx.whiteout = fx.time - (t < B.lens ? 2.2 - 0.69 * smooth(0, B.sun, t) : B.age + t - B.lens); if (fx.light) fx.light.carry.value = lerp(lerp(B.glow[0], B.glow[1], smooth(0.2, 0.45, t)), B.glow[2], smooth(0.5, 0.75, t)) * smooth(0, B.sun, t); const m = this.man, S = this._sp ||= { pos: [0, 0, 0], dir: [0, -1, 0.35], speed: 2, amount: 0.9, radius: 0.5, kind: 'spill' }; if (m && t > 0.05 && t < 0.45) for (let i = 0; i < 2; i++) { S.pos[0] = m.x + (Math.random() + Math.random() - 1) * 3.4; S.pos[1] = m.y - 0.2 - Math.random() * 0.4; S.pos[2] = m.z + this.top - this.face + 0.15 + Math.random() * 0.3; S.amount = Math.min(dt * 60, 2); fx.burst(S); } /* threads of snow run over the edge of the rock */ }
}
/** sun on the hill, in shares of its flood light: at the foot, on the edge against the sky, on the crests of the flank and a streak just right of the rock, on the right side of the ramp, on the drift to the left (patch: warm light there that no shadow takes away); dim = how much less sky the flank sees */
export const DRIFT = { u: 3.3, h: 0.62, lee: 0.85 }; // the lit drift beside the ramp: where it begins, height, width of the steep side
export const LIGHT = { foot: 0.35, edge: 1.2, crest: 2.4, streak: 0.3, side: 2, drift: 4.6, patch: 0.04, dim: 0.24 };
/** seconds after the hit: when the camera has come to rest (climb: m/s it is carried up), when the cloud reaches the sun, when it reaches the lens */
export const BLAST = { stop: 0.9, climb: 3.5, sun: 0.16, glow: [0.55, 0.42, 0.25], lens: 0.3, age: 0.75 };
