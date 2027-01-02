// Alle Gegenstände, aus dem Baukasten in mesh.js zusammengesetzt. Vorn ist -z (talwärts), Maße in Metern.
import { Mesh, ico } from './mesh.js';
import { qAxis, qMul, seeded, TAU, norm } from './math.js';
const WOOD = [.52, .36, .24], DARK = [.33, .23, .17], SNOW = [.96, .97, .99];

function spruce(H, R, tiers, per, segs, seed) {
  const m = new Mesh(), r = seeded(seed);
  m.set([.36, .27, .21], { snow: .3 }).lathe([[H * .024, -.4], [H * .018, H * .3], [H * .003, H * .95]], segs > 2 ? 8 : 5);
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1), y = H * (.1 + .86 * Math.pow(f, .8)), len = R * Math.pow(1 - f * .92, .74), n = Math.max(4, Math.round(per * (1 - f * .45))), off = t * 2.4;
    for (let b = 0; b < n; b++) {
      const an = off + (b + (r() - .5) * .5) / n * TAU, L = len * (.82 + r() * .34), w = L * Math.tan(Math.PI / n) * .95 + .1, c = Math.cos(an), s = Math.sin(an), droop = .34 + r() * .2, yy = y + (r() - .5) * H * .02, g = .8 + r() * .4;
      m.set([.2 * g, .33 * g, .25 * g], { snow: .62, sss: .5 }); let prev = null;
      for (let k = 0; k <= segs; k++) {
        const q = k / segs, rad = L * (.03 + q * .97), h = yy + L * (.2 * q - (droop + .2) * q * q), z = segs > 3 ? (k % 2 ? 1.12 : .74) : 1;
        const hw = k === segs ? .012 : w * z * Math.pow(Math.sin(Math.PI * Math.min(.18 + q * .84, 1)), .8) * (.55 + .45 * q), sag = hw * .5, dark = .42 + .7 * q;
        const P = (side, dy) => [c * rad - s * side, h + dy, s * rad + c * side], N = side => norm([c * .55 - s * side * .75, .75, s * .55 + c * side * .75]);
        const row = [m.vert(P(-hw, -sag), N(-1), dark * .8), m.vert(P(0, 0), N(0), dark), m.vert(P(hw, -sag), N(1), dark * .8)];
        if (prev) for (const e of [0, 1]) { m.tri(prev[e], prev[e + 1], row[e]); m.tri(prev[e + 1], row[e + 1], row[e]); }
        prev = row;
      }
    }
  }
  return m.pack();
}
function spruceFar() {
  const m = new Mesh();
  for (let t = 0; t < 4; t++) { const y = 10 * (.08 + t * .2), r = 2.5 * (1 - t * .23), base = m.n; m.set([.23, .35, .28], { snow: .7, sss: .3 });
    for (let k = 0; k <= 7; k++) { const a = k / 7 * TAU + t, c = Math.cos(a), s = Math.sin(a), z = k % 2 ? 1 : .82; m.vert([c * r * z, y - .3, s * r * z], norm([c, .55, s]), .75); m.vert([0, y + 3.9 - t * .15, 0], norm([c * .6, .8, s * .6]), 1); }
    for (let k = 0; k < 7; k++) m.tri(base + k * 2, base + k * 2 + 1, base + k * 2 + 2); }
  return m.pack();
}
function rock(level, seed, col, snow, rough = .3) {
  const { v, f } = ico(level), m = new Mesh(), r = seeded(seed), pl = Array.from({ length: 11 }, () => [norm([r() - .5, r() - .4, r() - .5]), .62 + r() * .3]);
  m.set(col, { snow }); const P = v.map(p => { let d = 1; for (const [n, h] of pl) { const k = p[0] * n[0] + p[1] * n[1] + p[2] * n[2]; if (k > .05) d = Math.min(d, h / k); } d *= 1 + (r() - .5) * .06 * rough; return [p[0] * d, p[1] * d, p[2] * d]; });
  for (let i = 0; i < f.length; i += 3) { const [a, b, c] = [P[f[i]], P[f[i + 1]], P[f[i + 2]]], u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]), n = norm([u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]);
    m.tri(...[a, b, c].map(p => { const s = norm(p); return m.vert(p, norm(n.map((x, k) => x * .75 + s[k] * .25)), .8 + .2 * Math.min(1, p[1] + .8)); })); }
  return m.pack();
}
function hut() {
  const m = new Mesh(), W = 3.1, D = 3.8, h1 = 2.5, h2 = 4.4;
  m.set([.5, .49, .5], { snow: .5 }).box([0, .1, 0], [W * 2 + .3, 1.6, D * 2 + .3]);
  m.set(WOOD, { wood: 1 }).extrude([[-W, .8], [W, .8], [W, h2], [0, h2 + 2.25], [-W, h2]], -D, D);
  for (const x of [-W, W]) for (const z of [-D, D]) m.set(DARK).box([x, 2.5, z], [.3, 3.7, .3]);
  // Dach mit Überstand, darauf eine dicke Schneedecke
  const roof = (t, o, y0) => { const X = W + o, s = 2.25 / W, y = x => h2 + 2.25 - x * s + y0; return [[-X, y(X)], [0, y(0)], [X, y(X)], [X, y(X) + t], [0, y(0) + t * 1.15], [-X, y(X) + t]].reverse(); };
  m.set(DARK, { wood: .5 }).extrude(roof(.2, 1, .02), -D - 1.1, D + 1.1);
  m.set(SNOW, { snow: 1 }); const X = W + 1.05, s = 2.25 / W;
  for (const sg of [-1, 1]) { const q = qAxis(0, 0, 1, -sg * Math.atan(s)), L = Math.hypot(X, X * s); m.at([sg * X / 2, h2 + 2.25 - X * s / 2 + .38, 0], q).ball([0, 0, 0], [L * .56, .36, D + 1.35], 18); m.at([sg * X / 2, h2 + 2.25 - X * s / 2 + .3, 0], q).box([0, 0, 0], [L * .97, .3, D * 2 + 2.1]); }
  m.at().limb([0, h2 + 2.62, -D - 1], [0, h2 + 2.62, D + 1], .3, .3, 10);
  // Fenster und Tür, vorn wie hinten und an den Seiten
  const win = (x, y, z, ry, w = .95, h = 1.05) => {
    const q = qAxis(0, 1, 0, ry); m.at([x, y, z], q); m.set([1, .66, .3], { glow: 1 }).box([0, 0, 0], [w, h, .1]);
    m.set(SNOW); for (const a of [-1, 1]) { m.box([a * w / 2, 0, .06], [.1, h + .1, .1]); m.box([0, a * h / 2, .06], [w + .1, .1, .1]); } m.box([0, 0, .06], [.05, h, .06]); m.box([0, .1, .06], [w, .05, .06]);
    m.set([.35, .5, .42], { wood: .6 }); for (const a of [-1, 1]) m.box([a * (w * .78), 0, .06], [w * .45, h + .1, .06]);
    m.set(SNOW, { snow: 1 }).ball([0, -h / 2 - .02, .16], [w * .62, .09, .14], 8); m.at();
  };
  for (const [z, r] of [[D + .02, 0], [-D - .02, Math.PI]]) { win(-1.75, 2.1, z, r); win(1.75, 2.1, z, r); win(-1.2, 4.35, z, r, .8, .9); win(1.2, 4.35, z, r, .8, .9); }
  for (const [x, r] of [[W + .02, Math.PI / 2], [-W - .02, -Math.PI / 2]]) for (const z of [-2.1, 0, 2.1]) win(x, 2.2, z, r);
  for (const z of [D + .06, -D - .06]) { m.set([.3, .2, .14], { wood: .8 }).box([0, 1.75, z], [1.05, 2, .14]); m.set([1, .7, .35], { glow: .8 }).box([0, 2.3, z], [.6, .45, .2]); }
  // Balkon
  for (const g of [1, -1]) { m.set(DARK, { wood: .4 }).box([0, 3.3, g * (D + .55)], [W * 2, .14, 1.1]); m.box([0, 4.05, g * (D + 1.05)], [W * 2, .12, .12]); for (let x = -W; x <= W + .01; x += W / 7) m.box([x, 3.7, g * (D + 1.05)], [.09, .75, .06]); m.set(SNOW, { snow: 1 }).limb([-W, 4.14, g * (D + 1.05)], [W, 4.14, g * (D + 1.05)], .09, .09, 6); }
  m.set([.5, .47, .46], { snow: .5 }).box([1.5, 6.6, -1.2], [.75, 2, .75]); m.set(SNOW, { snow: 1 }).ball([1.5, 7.62, -1.2], [.5, .2, .5], 10);
  return m.pack();
}
function lantern() {
  const m = new Mesh(); m.set([.2, .21, .23]).limb([0, -.3, 0], [0, 3, 0], .07, .05, 8).lathe([[.16, 0], [.13, .3], [.07, .4]], 8);
  m.limb([0, 2.9, 0], [.0, 3.05, 0], .16, .16, 8, false); m.set([1, .72, .36], { glow: 1 }).lathe([[.12, 3.05], [.19, 3.5]], 6); m.set([.2, .21, .23]); for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; m.limb([Math.cos(a) * .13, 3.05, Math.sin(a) * .13], [Math.cos(a) * .2, 3.5, Math.sin(a) * .2], .015, .015, 4); }
  m.lathe([[.27, 3.5], [.02, 3.75]], 8); m.set(SNOW, { snow: 1 }).ball([0, 3.66, 0], [.26, .16, .26], 10); return m.pack();
}
function fence() {
  const m = new Mesh(); m.set(WOOD, { wood: .3, snow: .9 });
  for (const x of [-1.4, 0, 1.4]) { m.limb([x, -.4, 0], [x + .03, 1.12, 0], .085, .07, 7); m.set(SNOW, { snow: 1 }).ball([x + .03, 1.16, 0], [.12, .09, .12], 8).set(WOOD, { wood: .3, snow: .9 }); }
  for (const [y, d] of [[.42, .05], [.88, -.04]]) m.limb([-1.75, y - d, .08], [1.75, y + d, .08], .06, .05, 7); return m.pack();
}
function snowman() {
  const m = new Mesh(); m.set(SNOW, { snow: 1 }).ball([0, .55, 0], [.72, .66, .72], 18).ball([0, 1.42, 0], [.52, .49, .52], 16).ball([0, 2.1, 0], [.36, .35, .36], 16);
  for (const s of [1, -1]) { m.set([.95, .45, .12]).limb([0, 2.08, s * .3], [0, 2.02, s * .72], .065, .012, 7); m.set([.06, .06, .07]); for (const x of [-.13, .13]) m.ball([x, 2.2, s * .31], .045, 6); for (let k = -2; k <= 2; k++) m.ball([k * .07, 1.95 + k * k * .012, s * .33], .024, 5); for (const y of [1.25, 1.45, 1.62]) m.ball([0, y, s * (.5 - Math.abs(y - 1.42) * .2)], .05, 6); }
  m.set([.32, .22, .15]); for (const s of [-1, 1]) { m.limb([s * .45, 1.55, 0], [s * 1.1, 1.95, .05], .035, .02, 5); m.limb([s * .92, 1.83, .03], [s * 1.12, 1.72, .03], .018, .01, 4); }
  m.set([.92, .92, .92], { tint: 1 }).lathe([[.36, 1.76], [.43, 1.82], [.36, 1.9]], 14); m.limb([.2, 1.8, .3], [.3, 1.3, .5], .08, .06, 6);
  m.set([.1, .1, .12], { snow: .7 }).lathe([[0, 2.36], [.5, 2.36], [.5, 2.41], [.28, 2.42], [.3, 2.82], [0, 2.84]], 14); return m.pack();
}
function skier() {
  const m = new Mesh(), J = { tint: 1 };
  for (const s of [-1, 1]) {
    const p = s > 0 ? 1 : 2; m.set([.16, .18, .24], { part: p }).limb([s * .12, .95, .04], [s * .15, .52, -.12], .105, .085).limb([s * .15, .52, -.12], [s * .15, .14, .04], .085, .065);
    m.set([.85, .85, .88], { part: p }).limb([s * .15, .1, .08], [s * .15, .1, -.14], .08, .075); m.set([.95, .7, .15], { part: p }).box([s * .15, .02, -.05], [.09, .025, 1.7]).limb([s * .15, .02, -.88], [s * .15, .14, -1.06], .04, .02, 5);
    m.set([.97, .97, .97], { ...J, part: 0 }).limb([s * .22, 1.38, 0], [s * .36, 1.14, -.12], .075, .065).limb([s * .36, 1.14, -.12], [s * .34, 1.06, -.38], .06, .05); m.set([.08, .08, .1]).ball([s * .34, 1.06, -.42], .06, 7); m.set([.75, .76, .8]).limb([s * .34, 1.1, -.42], [s * .42, .5, .45], .013, .01, 4); m.ball([s * .415, .53, .42], [.06, .02, .06], 6);
  }
  m.set([.97, .97, .97], J).limb([0, .98, .03], [0, 1.36, -.06], .19, .2, 10).ball([0, 1.44, -.06], [.24, .12, .16], 10); m.set([.2, .2, .24]).ball([0, 1.2, .17], [.15, .22, .11], 9);
  m.set([.92, .72, .6]).ball([0, 1.66, -.12], [.11, .13, .12], 10); m.set([.95, .95, .97]).ball([0, 1.72, -.09], [.14, .13, .15], 12); m.set([.1, .1, .14]).limb([-.08, 1.67, -.215], [.08, 1.67, -.215], .045, .045, 6); return m.pack();
}
function bear() {
  const m = new Mesh(), B = [.42, .3, .21]; m.set(B).ball([0, 1.05, .1], [.52, .5, .92], 16).ball([0, 1.22, -.45], [.45, .44, .5], 14).ball([0, 1.0, .72], [.48, .47, .42], 12).limb([0, 1.3, -.8], [0, 1.4, -1.1], .28, .26, 10).ball([0, 1.46, -1.22], [.27, .25, .29], 14);
  m.set([.62, .48, .35]).limb([0, 1.38, -1.4], [0, 1.35, -1.58], .15, .11, 9); m.set([.06, .05, .05]).ball([0, 1.4, -1.68], [.065, .05, .045], 7); for (const s of [-1, 1]) m.ball([s * .11, 1.55, -1.45], .03, 6);
  m.set([.36, .25, .18]); for (const s of [-1, 1]) m.ball([s * .2, 1.68, -1.14], [.09, .1, .05], 8);
  for (const s of [-1, 1]) for (const z of [-.6, .66]) { m.set([.33, .23, .16], { part: s * z > 0 ? 1 : 2 }).limb([s * .3, .9, z], [s * .3, .45, z + .03], .2, .15, 9).limb([s * .3, .45, z + .03], [s * .3, .12, z - .02], .15, .14, 9).ball([s * .3, .09, z - .09], [.17, .1, .23], 9); }
  return m.pack();
}
function groomer() {
  const m = new Mesh(), R = { tint: 1, snow: .6 }, red = [.92, .2, .12], blk = [.1, .1, .12];
  for (const s of [-1, 1]) { m.set(blk).at([s * 1.35, 0, 0], [0, Math.SQRT1_2, 0, Math.SQRT1_2]).extrude([[-2.3, .42], [-1.7, 0], [1.7, 0], [2.3, .42], [2.1, .95], [-2.1, .95]], -.5, .5).at(); for (let z = -1.8; z <= 1.8; z += .45) m.set([.35, .36, .4]).box([s * 1.35, .02, z], [1.08, .09, .1]); for (const z of [-1.4, -.5, .5, 1.4]) m.set([.3, .3, .33]).limb([s * .8, .5, z], [s * 1.9, .5, z], .3, .3, 10, false); }
  m.set(red, R).box([0, 1.1, .3], [2.5, .7, 3.6]).box([0, 1.55, 1.2], [2.3, .5, 1.6]);
  m.set(red, R).extrude([[-1.05, 1.4], [1.05, 1.4], [.9, 2.75], [-.9, 2.75]], -1.3, .35); m.set([.1, .16, .22]).box([0, 2.1, -1.32], [1.7, .85, .08]); for (const s of [-1, 1]) m.box([s * .99, 2.1, -.45], [.06, .8, 1.2]);
  m.set(SNOW, { snow: 1 }).ball([0, 2.8, -.45], [.95, .16, .85], 12); m.set(blk).box([0, 2.62, -1.4], [1.9, .12, .2]);
  m.set([1, .9, .65], { glow: 1 }); for (const x of [-.75, -.3, .3, .75]) m.ball([x, 2.62, -1.5], [.12, .1, .06], 8); for (const x of [-.9, .9]) m.ball([x, 1.25, -1.55], [.15, .12, .06], 8); m.set([1, .5, .08], { glow: 1 }).lathe([[.12, 2.9], [.12, 3.12], [0, 3.16]], 8);
  m.set([.95, .75, .1], { snow: .6 }).box([0, .65, -2.75], [4.4, 1.05, .14]); for (const s of [-1, 1]) m.box([s * 2.3, .65, -2.95], [.12, 1.05, .55]).limb([s * .7, .7, -1.5], [s * .7, .6, -2.7], .09, .09, 6); m.set(blk).box([0, .35, 2.6], [4.2, .45, .7]); return m.pack();
}
function ramp() {
  const m = new Mesh(), q = [0, Math.SQRT1_2, 0, Math.SQRT1_2]; // Keil steigt nach -z
  m.at([0, 0, 0], q).set(SNOW, { snow: 1 }).extrude([[-3, -.6], [3, -.6], [3, 1.35], [1.6, .82], [0, .36], [-1.6, .08], [-3, -.03]], -2.1, 2.1);
  for (const z of [-2.12, 2.12]) m.set([.12, .5, .95]).extrude([[2.85, 1.12], [3.02, 1.12], [3.02, 1.38], [1.6, .86], [0, .4], [0, .3], [1.6, .7]], z - .04, z + .04);
  m.at(); m.set([.95, .35, .1]); for (const s of [-1, 1]) m.limb([s * 2.3, -.2, -2.9], [s * 2.3, 2.3, -2.9], .035, .03, 5).box([s * 2.3 - s * .28, 2.05, -2.9], [.55, .4, .03]); return m.pack();
}
function gate() {
  const m = new Mesh(); for (const x of [-.55, .55]) m.set([.9, .9, .92], { tint: 0 }).limb([x, -.3, 0], [x, 1.75, 0], .028, .024, 6); m.set([1, 1, 1], { tint: 1 }).box([0, 1.25, 0], [1.05, .7, .025]); return m.pack();
}
function log() {
  const m = new Mesh(); m.set([.42, .31, .23], { snow: .97 }).limb([-1.9, .34, 0], [1.9, .38, 0], .36, .33, 12, false); for (const [x, s] of [[-1.92, -1], [1.92, 1]]) m.set([.8, .62, .42]).limb([x - s * .02, .36, 0], [x, .36, 0], .3, .3, 12, false); m.set([.4, .3, .22], { snow: .9 }).limb([.6, .5, 0], [.8, 1, .3], .07, .04, 6).limb([-.8, .4, .2], [-1, .7, .7], .06, .03, 6); return m.pack();
}
function pylon() {
  const m = new Mesh(); m.set([.5, .54, .58], { snow: .5 }).limb([0, -2, 0], [0, 9.6, 0], .28, .2, 10).box([0, 9.6, 0], [5, .24, .3]); for (const s of [-1, 1]) { m.box([s * 2.3, 9.45, 0], [.12, .3, 2]); for (const z of [-.7, 0, .7]) m.set([.15, .15, .18]).limb([s * 2.3 - .07, 9.72, z], [s * 2.3 + .07, 9.72, z], .15, .15, 8, false).set([.5, .54, .58], { snow: .5 }); } m.set(SNOW, { snow: 1 }).limb([-2.3, 9.76, 0], [2.3, 9.76, 0], .12, .12, 6); return m.pack();
}
function chair() {
  const m = new Mesh(); m.set([.32, .35, .4]).limb([0, 0, 0], [0, -1.6, .25], .035, .035, 5).limb([-.7, -1.6, .25], [.7, -1.6, .25], .035, .035, 5); for (const s of [-1, 1]) m.limb([s * .7, -1.6, .25], [s * .7, -2.5, .2], .03, .03, 5).limb([s * .7, -2.5, .2], [s * .7, -2.5, -.3], .03, .03, 5);
  m.set([.15, .3, .5], { snow: .9 }).box([0, -2.5, -.05], [1.4, .07, .48]).box([0, -2.15, .22], [1.4, .55, .06]); return m.pack();
}
const cable = () => new Mesh().set([.12, .13, .15]).limb([0, 0, 0], [0, 0, -1], .035, .035, 4, false).pack();

/** Name → { lods, piv (Beine, Arme, Ausschlag, Wind) }. Liste statt Sofortbau: der Start verteilt die Arbeit. */
function terrace() {
  const m=new Mesh()
  for(let i=0;i<6;i++) {
    m.set(i%2?WOOD:[.60,.44,.33],{wood:1})
    m.box([0,-.15,(i-2.5)/3],[7,.54,.32])
  }
  return m.pack()
}
function table() {
  const m=new Mesh().set(DARK,{wood:1})
  for(const side of [-1,1]) {
    for(const dir of [-1,1]) m.limb([.69*side,0,.56*dir],[.69*side,.79,-.19*dir],.07,.07,5)
    m.box([.69*side,.35,0],[.12,.13,1.68])
  }
  m.set(WOOD,{wood:1,snow:.64})
  for(const z of [-.7,.7]) m.box([0,.45,z],[2,.09,.32])
  for(const z of [-.26,0,.26]) m.box([0,.84,z],[2,.11,.248])
  return m.pack()
}
function barn() {
  const m=new Mesh().set([.55,.21,.13],{wood:1})
  for(const side of [-1,1]) {
    for(let i=0;i<10;i++) m.box([side*5,2.45,(i-4.5)*.8],[.25,7,.78])
    m.set(DARK,{wood:1}).box([side*4.8,3.5,0],[.32,.36,8.4])
    m.set([.55,.21,.13],{wood:1})
  }
  for(const z of [-4,4]) m.set(DARK,{wood:1}).box([0,5.8,z],[10,.4,.32])
  for(const side of [-1,1]) {
    m.at([side*2.85,6.95,0],qAxis(0,0,1,-side*.39))
    m.set(DARK,{wood:1}).box([0,0,0],[6.3,.26,9])
    m.set(SNOW,{snow:1}).box([0,.22,0],[6.45,.31,9.2])
  }
  return m.pack()
}
function glove() {
  const m=new Mesh()
  m.set([.085,.124,.205]).limb([-.45,-1.1,.91],[-.065,-.28,.14],.32,.19,16)
  m.set([.92,.32,.105]).limb([-.16,-.49,.33],[-.135,-.435,.28],.238,.23,16)
  m.set([.045,.063,.094]).limb([-.13,-.43,.28],[-.045,-.25,.12],.232,.208,16)
  m.ball([0,-.2,.02],[.243,.145,.25],18)
  m.ball([-.17,-.085,.09],[.106,.157,.098],14)
  for(let i=0;i<4;i++) {
    const x=(i-1.5)*.105, y=.09-Math.abs(x)*.42
    m.limb([x,-.21,-.105],[x,y,-.158],.077,.064,10)
    m.ball([x,y,-.158],.064,10)
  }
  m.set([.175,.214,.285]).ball([.12,-.19,.145],[.075,.088,.083],12)
  return m.pack()
}
export const MODELS = {
  glove: {lods:[glove]}, terrace:{lods:[terrace]}, table:{lods:[table]}, barn:{lods:[barn]},
  tree: { lods: [() => spruce(10, 2.55, 15, 11, 6, 5), () => spruce(10, 2.6, 8, 7, 2, 5), spruceFar], piv: [0, 0, 0, .0009] },
  rock: { lods: [() => rock(3, 11, [.42, .43, .47], .96), () => rock(1, 11, [.42, .43, .47], .96)] },
  rockB: { lods: [() => rock(3, 29, [.38, .4, .45], .96), () => rock(1, 29, [.38, .4, .45], .96)] },
  chunk: { lods: [() => rock(1, 4, SNOW, 1)] },
  hut: { lods: [hut] }, lantern: { lods: [lantern] }, fence: { lods: [fence] }, snowman: { lods: [snowman] },
  skier: { lods: [skier], piv: [.95, 0, .22, 0] }, bear: { lods: [bear], piv: [.9, 0, .5, 0] }, groomer: { lods: [groomer] },
  ramp: { lods: [ramp] }, gate: { lods: [gate] }, log: { lods: [log] }, pylon: { lods: [pylon] }, chair: { lods: [chair] }, cable: { lods: [cable] },
};
