// The start of every lap: the throw from the knoll and the first metres below it.
import { Section, safeLine } from '../section.js';
import { island, berm, kicker } from '../features.js';
import { smooth, lerp, clamp, noise2, fbm2 } from '../../core/math.js';
import { blocked, rock, thing, markers, skied, relief, oldTracks, cutTracks, carve, LANE } from './common.js';
import { Piste } from './slopes.js';
import { KINDS } from '../../props/forest/grow.js';

const BROAD = (r, young = 0.55) => { const a = r(); return a < young ? 6 : a < young * 0.33 + 0.67 ? 3 : 1; }; // sapling, spruceD, spruceB
const WIDE = 15, LOWER = 8.4; // half width of the open knoll and of the lane between the spruces below it
/** the knoll (m): how far it falls off to the right, how far its flat shoulder on the left stands above the way down, how deep the forest floor beside it lies */
const FALL = q => lerp(2.9, 5.8, smooth(8, 22, q)) - 2.4 * smooth(34, 50, q) - 3.2 * smooth(48, 80, q);
const SHOULDER = q => 0.45 * smooth(8, 16, q) * (1 - smooth(20, 47, q)), FLOOR = q => 4.6 * smooth(19, 34, q) * (1 - smooth(62, 104, q));
const mound = (u, q) => SHOULDER(q) * smooth(2.6, -2.6, u) - FALL(q) * smooth(1.2, 12.5, u) - FLOOR(q) * (smooth(-7.5, -18, u) + 0.7 * smooth(13, 24, u));
const DROP = q => 0.06 + 0.205 * smooth(7, 14, q) - 0.065 * smooth(68, 88, q); // slope of the way down
/** the lamps light the knoll, down in the lane it gets darker and bluer (first picture of the film). Once the ball flies the eye gets used to it: exposure up, the sky down by the same factor */
const FADE = q => 1 - 0.3 * smooth(9, 24, q) * (1 - smooth(82, 110, q)), DOME = [0.76, 0.83, 1.05];
const LAMP = [Math.sin(1.9) * Math.cos(0.46), Math.sin(0.46), Math.cos(1.9) * Math.cos(0.46)]; // where the flood light comes from (PISTE_KEY): x, y, down the run
/** smooth curve through [q, value] pairs, level before the first and after the last */
const through = list => q => { let i = 0; while (i < list.length && q >= list[i][0]) i++; if (!i) return list[0][1]; if (i === list.length) return list[i - 1][1]; const a = list[i - 1], b = list[i]; return lerp(a[1], b[1], smooth(a[0], b[0], q)); };
/** what the action cam does on the first 90 metres, read off the film: it looks steeply down on the tiny ball, sinks behind it while it grows, leans into the curve and gets up again */
const RISE = through([[8, 0.18], [18, 0.19], [24, 0.12], [31, 0.055], [38, 0.1], [46, 0.135], [57, 0.21], [72, 0.18]]), TILT = through([[8, 0], [16, -0.2], [23, -0.1], [30, -0.07], [38, -0.09], [46, -0.075], [57, -0.005], [84, 0]]);
const ZOOM = through([[8, 1], [16, 1.38], [24, 1.45], [32, 1.04], [39, 1], [47, 1.14], [58, 1.05], [84, 1]]), LEAN = through([[18, 0], [30, 0.1], [37, 0.2], [45, 0.28], [55, 0.21], [63, 0.1], [74, 0]]), PAN = through([[14, 0], [30, 0.045], [58, 0.05], [84, 0]]);
/** where the ball drifts by itself while nobody steers: it swings out to the right in the curve and is back in time for the groomer */
const DRIFT = through([[9, 1.2], [30, 2.3], [44, 2.5], [57, 1.4], [76, 0.7]]);
/** how dark the powder shades the snow, and how much of it flies out to the right, read off the film: torn blue patches from 2.2 s on, the largest at 3 s, then a warm bank beside the big ball */
const SHADE = through([[12, 1], [18, 1.4], [24, 3], [30, 3], [37, 2], [50, 1.1], [64, 0.5]]), BANK = through([[30, 1], [40, 0.75], [54, 0.7], [66, 0.25]]);
/** two boarders cut across in front of the ball, from the brow on the right to the edge of the forest on the left: [who, where (q) when the ball leaves the hand, m/s, way q -> u] */
const PAIR = [['boarderOrange', 42, 7, through([[26, 9.5], [42, 5.4], [54, -0.3], [62, -3.9], [84, -4.3]])], ['boarderNavy', 35.5, 6.1, through([[18, 10.5], [36, 8], [46, 5.3], [58, -1.4], [64, -2.7], [80, -6]])]];
/** old groomer tracks: shallow, but wide enough to be seen from the hand, 80 m away. c(q) -> u */
const old = ({ c, q0, q1, w = 0.6, d = 0.045 }) => ({ type: 'old', q0, q1, add: (u, q) => -d * smooth(q0, q0 + 9, q) * (1 - smooth(q1 - 9, q1, q)) * Math.exp(-(((u - c(q)) / w) ** 2)) });

/** every lap starts on a knoll: the run drops away in front of the hand into a narrow lane between spruces, and far below the groomer is already at work (first picture of the film) */
export class Opening extends Piste {
  constructor(o = {}) {
    super({ name: 'start', length: 118, blend: 1, width: q => lerp(WIDE, LOWER, smooth(9, 32, q)), right: q => lerp(-7, 8, smooth(60, 118, q)), left: -7, slope: DROP, open: 1, run: 0.725, churn: 0.15 /* the ball draws a clean furrow through silky snow, no crumbled trail */, ballLit: 1.16, ballAmb: [0.52, 0.98, 1.06], ballSide: [0.12, 0], dome: [...DOME], flood: 0.96, wake: 0.4, loose: true, shade: 5,
      bend: q => 0.19 * smooth(10, 30, q) * (1 - smooth(48, 82, q)) - 0.09 * smooth(74, 96, q), ...o });
    this.dust = { acc: 0, on: false, o: { p0: [0, 0, 0], p1: [0, 0, 0], vel: [0, 0, 0], dir: [0.45, 0.9, 0], spawnFlat: 0.3, life: [0.7, 1.7], size: [0.3, 1.5], drag: 2.4, sink: 0.5, tiles: [4, 8], flat: 0.82, turb: 0.9, growth: 1.3, rough: 0.55, streak: 2.8, billow: 1.5, clump: 1, path: [0, 0] } };
  }
  plan(R) {
    this.fixed = [{ u: 12.6, q: 93, kind: 'broad', scale: 0.74 }, { u: 11.8, q: 108, kind: 'broad', scale: 0.84 }, { u: 15.4, q: 99, kind: 'broad', scale: 0.7 }]; // a few old ones tower above the rest on the right (4.6 s)
    this.line = safeLine(R, this.length, 3); this.gun = 63; this.brow = [14, 34, 54]; /* no fence or row of rocks (gates.js) right below the hand: from the knoll nobody could aim for the gap */ const F = this.features;
    if (this.film) {
      F.push(berm({ u: LANE - 2.9, q0: 66, q1: this.length + 12, h: 0.24 }), berm({ u: LANE + 2.9, q0: 66, q1: this.length + 12, h: 0.3 })); // the lane the groomer is working on
      F.push(kicker({ u: -3.5, q: 102, w: 5.8, L: 9, H: 3.1, side: 0.3, curve: 0.25, batter: 0.1 }), kicker({ u: -9.9, q: 104, w: 5.8, L: 9, H: 2.9, side: 0.3, curve: 0.25, batter: 0.1 })); // the two white tables behind it, they also hide where the run goes on
    } else F.push(island({ u: -4.5, q: 58, ru: 3.2, rq: 12, h: 0.22, seed: R.range(0, 99) }), island({ u: R.range(-3, 3), q: 92, ru: 3, rq: 13, h: 0.24, seed: R.range(0, 99) }));
    if (this.film) F.push(old({ q0: 64, q1: 97, w: 0.42, d: 0.13, c: q => lerp(7.6, 6.1, smooth(64, 92, q)) }), old({ q0: 56, q1: 82, w: 0.42, d: 0.12, c: q => lerp(9, 7.4, smooth(56, 84, q)) }), old({ q0: 68, q1: 98, w: 0.5, d: 0.09, c: q => lerp(2.2, 3.4, smooth(66, 98, q)) })); // ruts the groomer has left on its way up
    else for (const [a, b, l] of [[1.5, 5.6, 0.052], [-2, -1.2, 0.06], [4.5, -2.5, 0.04]]) F.push(old({ q0: 26, q1: 112, c: q => lerp(a, b, smooth(30, 96, q)) + 1.1 * Math.sin(q * l) }));
    this.old = this.film ? [] : oldTracks(R, 5, -5, 6, { q0: 18, q1: this.length }); for (const [q, u, k] of [[12.5, -15, 3.4], [11.2, -15, 4.6]]) this.old.push({ board: false, q0: q, q1: q + 2.4, bite: () => 0, u: a => u + (a - q) * k }); // two of them cross the shoulder on the left
    if (this.film) for (const [q, u, k, l] of [[47, 3.4, 0.5, 15], [52, 4.6, 0.55, 12], [30, -7, 0.62, 13]]) this.old.push({ board: true, q0: q, q1: q + l, bite: () => 0.8, u: a => u + (a - q) * k }); // somebody has cut across here before
  }
  /** where the forest on the right would begin without the gap for the lamp */
  edge(q, w) { return lerp(20, w + 2.1 + 1.1 * noise2(q / 7, 8.1), smooth(12, 26, q)); }
  /** first row of the spruces, metres from the centre line */
  row(u, q, w) { return u < 0 ? w + 0.7 + 1.1 * noise2(q / 8, 3.7) + 9 * smooth(24, 17, q) + (this.film ? 4.6 * smooth(99, 103, q) : 0) : this.edge(q, w) + 5 * smooth(46, 54, q) * smooth(76, 68, q); } // on the right they make room for the lamp and the haze of the snow gun
  tree(u, q, x, s, w) {
    const e = Math.abs(u) - this.row(u, q, w); if (e < 0 || q < 13) return 0;
    return clamp(lerp(0.97, 0.84 + 0.4 * fbm2(x / 27 + 9, s / 27, 3), smooth(9, 24, e))) * (u < 0 ? 1 - smooth(62, 90, e) : 1 - smooth(104, 132, e)); // a closed wall, further in it has gaps, and behind that nobody can look
  }
  /** only broad kinds, half of them young ones grown big: scaled down the tall ones look like pencils */
  treeKind(u, q, r, w, kinds) { if (kinds) kinds.broad ||= [1]; /* for `fixed` */ const k = BROAD(r, u > 0 && q < 50 ? 0.85 : 0.5); this.tall = KINDS[k].H; return k; }
  /** metres: as tall as the view from the hand allows, all their tops end on one line below the hills */
  treeSize(u, q, w, x, s) { const h = (u < 0 ? lerp(6.2, 7.8, smooth(40, 78, q)) : lerp(5, 10, smooth(24, 82, q)) + 2.6 * smooth(20, 34, u)) /* beside the hand small ones: enlarged further, the snow on them would look like torn paper */ * (1 + 0.3 * noise2(x / 9 + 3, s / 11)); return Math.min(h, Math.max(3, this.room(x, s) + (u > 0 ? 2.5 * smooth(60, 76, q) : 0))) / this.tall; }
  /** height of that line above a place */
  sight(x, s) { const e = this.eye0; return e ? e.y - 0.2 * Math.hypot(x - e.x, s - e.s) : 1e3; }
  /** how tall something may be there without rising above it (m) */
  room(x, s) { return this.sight(x, s) - (this.eye0?.W.yAt(x, s) ?? 991); }
  /** hillsides far out (a..b metres beside the run) level off below that line, in later laps at the height of the run. y: height of the ground */
  low(u, x, s, y, a = 36, b = 66, much = 1) { const k = much * smooth(a, b, Math.abs(u)); if (!k || !this.eye0) return y; const top = Math.max(this.sight(x, s) - 4.5, this.film ? -1e9 : this.eye0.W.track.yAt(s) + 1) - 16 * smooth(86, 126, u); /* and they end behind the last trees, or their bare back shows above the tops */ return y > top ? lerp(y, top, k) : y; }
  /** the knoll is round: behind the brow the snow falls off to the right, down to the trees. The way down itself stays level across, or the low lamps would paint stripes on it */
  height(u, q, x, s, h) { return this.low(u, x, s, Section.prototype.height.call(this, u, q, x, s, h) + (this.film ? smooth(84, 116, q) : smooth(20, 50, q)) * relief(x, s) + mound(u, q) - 0.7 * smooth(38, 5, q) * smooth(4, 15, -u)); }
  /** nobody has groomed up here: smooth windblown snow, further down it is combed (in the film only from the groomer on) */
  surface(u, q, x, s, w, o) {
    skied(u, x, s, w, o); const k = this.film ? smooth(118, 100, q) : smooth(62, 36, q), e = Math.abs(u) - w; o[0] = lerp(o[0], lerp(0.9, 0.55, smooth(13, 20, q)) * (1 - smooth(-1, 3, e)), k); o[1] = lerp(o[1], 0.4 * smooth(0, 3, e) * (1 - smooth(4, 10, e)), k); o[2] = lerp(o[2], smooth(1, 7, e), k); o[3] = 0;
    for (const f of this.features) if (f.surf && q > f.q0 && q < f.q1) f.surf(u, q, o);
  }
  /** the lamps stand on the right: warm light there, weaker and bluer to the left. Where the knoll is round they are dimmed, so the snow keeps one even tone, and the spruces keep the light off the strip of snow at their feet */
  light(u, q, x, s, w, o) {
    const a = Math.abs(u), dx = (mound(u + 0.7, q) - mound(u - 0.7, q)) / 1.4 - 0.024 * u / w, ds = -DROP(q), l = Math.hypot(dx, 1, ds), got = Math.max(0.12, (-dx * LAMP[0] + LAMP[1] - ds * LAMP[2]) / l) / LAMP[1], even = clamp(0.86 / got, 0.5, 1.5);
    const t = this.edge(q, w) - 4.4 + 1.5 * noise2(s / 2.7, 5.5) + 0.9 * noise2(s / 1.1, 9.5), shade = smooth(t - 1, t + 1, u) * smooth(13, 22, q) * (1 - smooth(88, 104, q));
    const g = Math.exp(-(((q - this.gun) / 11) ** 2) - (((u - 17) / 6) ** 2)); // warm light in the haze of the snow gun, the run itself gets little of it
    o[0] = this.flood * (0.97 + 0.12 * noise2(s / 38, 4.2) + 0.05 * noise2(x / 9, s / 14)) * lerp(0.5, 1.08, smooth(-8, 6.5, u)) * (1 + 1.3 * smooth(1, 6, u) * smooth(20, 14, q)) * lerp(1, lerp(0.92, 1.27, smooth(-2.6, 1, u)) - 0.27 * smooth(1, 4, u), smooth(7.6, 9, q) * smooth(20, 14, q)) * even * (1 - lerp(u < 0 ? 0.66 : 0.88, 0.95, smooth(w + 10, w + 24, a)) * smooth(w - 0.5, w + 2, a)) * (1 - 0.84 * shade * (1 - Math.min(1, g * 1.3))) + 0.3 * g;
    o[1] = lerp(lerp(lerp(0.6, 0.05, smooth(-8, 6, u)) + 0.26 * smooth(16, 11, q), this.tint, smooth(70, 116, q)), 0, Math.min(1, g * 1.4)); o[2] = this.sky * (1 + 0.35 * smooth(w + 0.5, w + 2.5, a) - 0.4 * smooth(w + 10, w + 26, a) - 0.3 * smooth(w + 24, w + 44, a)) * (1 - 0.7 * g); o[3] = 0.4 * g;
    const f = lerp(FADE(q), 1, smooth(w + 0.5, w + 3.5, a)); o[0] *= f; o[2] *= f; o[3] *= f;
  }
  update(dt, W, ball, q) {
    { const f = FADE(q); this.exposure = lerp(this.open, this.run / f, smooth(8, 24, q)); for (let i = 0; i < 3; i++) this.dome[i] = DOME[i] * f; } cutTracks(this, W); carve(W);
    this.grow = (1.6 + 12 * smooth(17, 23, q) * (1 - smooth(40, 48, q)) - 0.4 * smooth(50, 56, q)) * (this.film ? lerp(1.6, 1, smooth(100, 118, q)) : lerp(1.9, 1, smooth(36, 62, q))); // tiny while it runs down the knoll, then the ball fills up within a second or two, as in the film. The smooth snow up here gives little, so it counts more
    if (q > 9 && q < (this.film ? 108 : 62) && ball.bias) { ball.bias.k = 0.9 * (1 - Math.min(1, Math.abs(ball.steer) * 2)); ball.bias.x = DRIFT(q); } // whoever steers is free at once
    if (W.cur !== this) return; if (this.haze) { const g = this.haze, t = W.ctx.time; g.rate = 80 + 100 * noise2(t * 1.5, 3.1); g.dir[1] = 0.3 + 0.5 * noise2(t * 1.9, 8.4); W.A.fx.plume(this, g); } /* it blows in gusts: that tears the haze into tongues */ const m = W.A.mountains?.own; if (m && q < 100) { m.tip = 0.05; m.clear = 1; } // the valley lies low from up here
    this.shade = SHADE(q); this.wake = lerp(0.3, 0.1, smooth(22, 30, q)); this.skim(W, ball, q); this.bank(dt, W, ball, BANK(q));
  }
  /** the ball comes in flat and ploughs the loose top of the snow just before it lands: so the furrow grows with it and soon reaches the camera (film, 1.5 s) */
  skim(W, p, q) {
    if (this.down) return; if (p.grounded || q > 20) { this.down = true; return; } const x = p.pos.x, z = p.pos.z, r = p.vis, k = smooth(0.2, 0.02, p.pos.y - W.yAt(x, -z) - r);
    if (k > 0 && this.skX !== undefined) W.ctx.trail.stamp(this.skX, this.skZ, x, z, r * lerp(0.7, 1.15, k), r * 0.5 * k, r * 0.24 * k, true); this.skX = x; this.skZ = z;
  }
  /** most of the snow flies out to the right, where the lamps are: a bright bank of dust over there, and its long blue shadow across the track behind the ball */
  bank(dt, W, p, much) {
    const f = W.A.fx, b = this.dust, o = b.o, r = p.vis, v = Math.hypot(p.vel.x, p.vel.z), way = -p.pos.z, k = smooth(0.105, 0.17, r) * clamp(v / 13) * much * clamp(0.75 + 0.9 * noise2(way * 0.55, 2.3), 0.2, 1.4) /* gusts, fixed in space: the bank is torn, not a wall */; if (!f?.puffs || !f.under || !p.grounded || p.kind !== 'snow' || dt <= 0) { b.on = false; return; }
    const x = p.pos.x + 0.08 + r * (0.7 + 0.75 * noise2(way * 0.9, 7.7)), y = p.pos.y - r * lerp(0.8, 0.45, smooth(0.3, 0.45, r)), z = p.pos.z + r * 0.5; if (!b.on) { b.on = true; o.p1[0] = x; o.p1[1] = y; o.p1[2] = z; } for (let i = 0; i < 3; i++) o.p0[i] = o.p1[i]; o.p1[0] = x; o.p1[1] = y; o.p1[2] = z; const d = Math.hypot(o.p1[0] - o.p0[0], o.p1[2] - o.p0[2]); o.path[0] = o.path[1]; o.path[1] = (o.path[1] + d / (0.9 + r * 2)) % 4000;
    b.acc += dt * (120 + 90 * smooth(0.42, 0.3, r)) * k; const n = Math.floor(b.acc); b.acc -= n; if (!n || d > 2) return; o.vel[0] = p.vel.x * 0.2 + 0.35 + r * 2.9; o.vel[1] = p.vel.y * 0.22; o.vel[2] = p.vel.z * 0.22; o.radius = r * 0.5; o.scatter = v * 0.04 + 0.25; o.speed = (1.1 + v * 0.11) * lerp(1, 0.75, smooth(0.3, 0.42, r)); o.size[0] = 0.12 + r * 0.45; o.size[1] = 0.3 + r * 2.3; o.density = 0.62 * Math.sqrt(k); o.scale = 0.5 + r; o.ground = f.under; f.puffs.emit('wake', n, o);
  }
  /** what the camera does here, see the curves above */
  shot(q, ball, o) { o.rate = 5; o.rise = RISE(q); o.tilt = TILT(q); o.zoom = ZOOM(q); o.lean = LEAN(q); o.pan = PAN(q); }
  /** whatever comes next: seen from the hand its forest may not hide the valley, so the flanks and the trees stay low for a while */
  view(W) {
    const t = W.track, n = W.sections[1]; if (!n || n.low) return; n.low = true; for (const far of W.sections.slice(2, 4)) { const at = far.at; far.at = function (q, fn, ahead = 420) { at.call(this, q, fn, Math.min(ahead, 230)); }; } // no lamp of a later scene glows above the end of the lane
    const s1 = this.s1; for (let i = 0; i < 150; i++) { const k = smooth(50, 150, i), j = s1 + i; if (j < t.right.length) { t.right[j] = lerp(Math.min(t.right[j], 0), t.right[j], k); t.left[j] = lerp(Math.min(t.left[j], -6), t.left[j], k); } }
    const me = this; for (const f of W.sections.slice(1)) { // out on the flanks no spruce may hide the hills beyond: from the hand they all end on one line, and whoever runs past never sees that far into the forest
      const ground = f.height, woods = /wald|schanze/.test(f.name), wide = f.s0 > this.s0 + 480 || /huette|scheune|finale/.test(f.name); if (f.s0 > this.s0 + 640) break; const soon = !this.film && f.s0 < this.s0 + 420, from = soon ? 24 : 60; /* wide: a lake or a village lies there, only the back of its steep hillside goes. In later laps such a scene may follow at once, then its hillside starts low as well */ f.height = function (u, q, x, s, h) { const y = ground.call(this, u, q, x, s, h); return !wide ? me.low(u, x, s, y, woods ? 52 : 36, woods ? 86 : 66) : u > from ? me.low(u, x, s, y, from, from + 34, smooth(8, 15, t.rightAt(s))) : y; }; if (wide && !soon) continue;
      const size = f.treeSize, kind = f.treeKind, own = f === n && (n instanceof Piste || n.name === 'groomer'), near = q => own ? smooth(130, 50, q) : 0, a = woods ? 30 : 24;
      f.treeKind = function (u, q, r, w, kinds, x, s) { this.mine = r() < near(q); const k = this.mine ? BROAD(r) : kind.call(this, u, q, r, w, kinds, x, s); this.tall = KINDS[k].H; return k; }; // the same low, broad spruces go on into an open run
      f.treeSize = function (u, q, w, x, s) { const h = this.mine ? lerp(6.8, 11, smooth(10, 120, q)) * (1 + 0.3 * noise2(x / 9 + 3, s / 11)) : this.tall * size.call(this, u, q, w, x, s) * (own ? lerp(0.6, 1, smooth(50, 150, q)) : 1), k = smooth(a, a + (woods ? 10 : 20), Math.abs(u)); if (!k) return h / this.tall; const m = me.room(x, s); return lerp(h, Math.min(h, m > 3 ? m : lerp(13, 3, smooth(-3, 3, m))), k) / this.tall; }; // where a hillside stands above the line anyway it is a dark forest
    }
  }
  spawn(W, R) {
    { const s = this.s0 + 7, x = W.track.cxAt(s); this.eye0 = { W, x, s, y: W.yAt(x, s) + 1.74 }; } this.view(W); /* eye0: the eye while the hand holds the ball */ const wide = q => W.track.wAt(this.s0 + q), d = this.diff ?? 0.4;
    if (!this.film) { markers(this, W, 34, this.length - 6, 18); for (let q = this.calm ?? 56; q < this.length - 8; q += lerp(26, 11, d) * R.range(0.7, 1.35)) { let u = 0, ok = false; for (let i = 0; i < 6 && !ok; i++) { u = R.range(-LOWER + 1.2, LOWER - 1.2); ok = !blocked(this.line, u, q, lerp(3.4, 2.3, d)); } if (!ok) continue; const uu = u, k = R() < 0.7 ? rock(this) : thing(this, R() < 0.5 ? 'bale' : 'crate'), seed = R.int(1, 999), yaw = R.range(-0.6, 0.6); this.at(q, () => k(W, uu, q, yaw, seed)); } }
    // a snow gun among the trees blows low across the edge of the run, a lamp stands in its haze
    const plume = (key, u) => { const s = this.s0 + this.gun, x = W.xAt(s, u); W.A.fx?.plume?.(key, { pos: [x, W.yAt(x, s) + 0.8, -s], dir: [-0.86, 0.44, 0.24], speed: 16, size: 1.6, rate: 60, dirt: 0.29 }); };
    if (this.film) this.at(this.gun, () => { plume(this, LOWER + 10); this.haze = { rate: 60, dir: [-0.95, 0.3, 0.2] }; W.keep({ s: this.s0 + this.gun + 10, remove: () => { this.haze = null; W.A.fx?.plume?.(this, null); } }); }); // in the film only its haze is in the picture
    else this.at(this.gun, () => { const h = W.prop('piste', 'snowGun', wide(this.gun) + 6, this.gun, this, { yaw: Math.PI / 2 + 0.5, keep: 10 }); if (h?.gun) plume(h.gun, wide(this.gun) + 4.6); }, 460);
    this.at(this.gun + 1, () => { const h = W.prop('piste', 'floodPole', LOWER + 4.6, this.gun + 1, this, { yaw: Math.PI / 2, keep: 12, scale: 0.72 }), L = h?.light; if (!L?.glows.length) return h; /* paler and smaller than usual: the camera passes close by */ const x = h.x, y = h.y + 10.4 * 0.72, z = h.z; if (L.lamp) L.lamp.power = 15; /* no spotlight on the snow */ for (const g of L.glows) g.remove(); L.glows = [-0.25, 0.25].map(k => W.ctx.glows.add([x, y, z + k], [1, 0.68, 0.32], 2, 1.2)); }, 460);
    this.at(24, () => W.prop('piste', 'floodPole', WIDE + 9, 24, this, { yaw: Math.PI / 2, keep: 12 }), 460);
    this.pair = []; this.out = false; PAIR.forEach(([t, q, v, way], i) => { const film = this.film, off = film ? 0 : R.range(-1.6, 1.6), k = film ? 1 : R.range(0.9, 1.3), amp = film ? 0.7 : R.range(0.8, 1.7), wave = R.range(5.2, 6.4), phase = film ? 2 * i : R.range(0, 6), S = this.s0, line = film ? s => way(s - S) : s => lerp(way(s - S) + off, this.line(s - S), smooth(60, 74, s - S)); /* in later laps there may be a fence with a gate further down */ this.at(0, () => {
      const a = W.human(film ? t : R.pick([t, 'skierOrange', 'boarderRed', 'boarderNavy']), q); if (!a) return; const n = W.npcs.rider(a, { u: line(S + q), s: S + q - 30 * i, speed: 9, amp, wave, clip: a.home === 'skis' ? 'ski' : 'ride', phase, release: W.freeHuman, loop: [S - 5, S + 92], line }), ride = n.update;
      n.update = (n, dt, ball, w) => { if (this.out) { if (W.npcs._stop(n, dt, S + (film ? 94 : 71), -1)) return; dt *= v * k / 9; } ride(n, dt, ball, w); n.yaw = -Math.atan(Math.tan(-n.yaw) + (line(n.s + 0.7) - line(n.s - 0.7)) / 1.4); }; n.q0 = S + q; this.pair.push(n); }); });
  }
  /** the riders circle below the title. Once the ball flies they are where the film has them: just ahead on the right, about to cross in front of it */
  thrown() { this.out = true; this.down = false; this.skX = undefined; for (const n of this.pair || []) if (n.live && n.mode === 'script') { n.s = n.q0; n.d = 0; } }
}
