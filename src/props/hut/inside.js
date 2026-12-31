// The hall: open roof (king-post trusses, purlins, rafters, board ceiling with a hip over the lake side), panelled walls, windows, floor, lamps, counter wall.
import { Soup, timber, board, slab, boards, plate, sheet, lathe, wire, brick, M4, add, sub, mul, norm, lerp3, rng, noise2, BEAM, BOARD, ANY } from './kit.js';
import { D, ceilY, PENDANTS, SCONCES, WIN } from './dims.js';

export const HONEY = [1.0, 0.94, 0.86], TIMBER = [0.96, 0.88, 0.78], TRIM = [0.86, 0.72, 0.56];
const NR = norm([-0.68, -1, 0]), CO = 1 / Math.hypot(1, 0.68); // inner normal of the right roof slope
const onSlope = (s, x, z, d) => { const n = [NR[0] * s, NR[1], 0]; return [s * x + n[0] * d, ceilY(x) + n[1] * d, z]; };
const hipY = z => D.ridge - D.hipK * (D.hipZ - z), HN = norm([0, -1, D.hipK]); const onHip = (x, z, d) => [x, hipY(z) + HN[1] * d, z + HN[2] * d];
const hipX = z => D.hw * (D.hipZ - z) / (D.hipZ - D.ze); // half width of the hip face at depth z

export function buildInside() {
  const wood = new Soup('wood'), ceil = new Soup('ceil', { lm: true }), floor = new Soup('floor', { lm: true }), plaster = new Soup('plaster', { lm: true }), glass = new Soup('glass'), cloth = new Soup('cloth'), metal = new Soup('metal'), lampShade = new Soup('shade'), bulbs = new Soup('bulb'); const sheets = []; const R = rng(77); let sd = 100; const seed = () => ++sd;
  const S = (...a) => { const s = sheet(...a); sheets.push(s); return s; };
  // --- ceiling boards --------------------------------------------------------------------------------------------------------
  const slope = D.hw / CO, zF = -0.36, Lz = zF - D.ze, dip = D.hipZ - D.ze; const cb = { w: 0.27, piece: [3.4, 5.6], groove: 0.006, dark: 0.42, vary: 0.10, set: ANY, tint: HONEY };
  boards(ceil, S('ceilR', [D.hw, D.eave, D.ze], [0, 0, 1], [-CO, 0.68 * CO, 0], Lz, slope, 0.095), { ...cb, seed: 1, span: v => [[dip * v / slope, Lz]] });
  boards(ceil, S('ceilL', [-D.hw, D.eave, zF], [0, 0, -1], [CO, 0.68 * CO, 0], Lz, slope, 0.095), { ...cb, seed: 2, span: v => [[0, Lz - dip * v / slope]] });
  const hipL = Math.hypot(D.ridge - D.eave, dip); boards(ceil, S('hip', [-D.hw, D.eave, D.ze], [1, 0, 0], [0, D.ridge - D.eave, dip], 2 * D.hw, hipL, 0.085), { ...cb, seed: 3, span: v => [[D.hw * v / hipL, 2 * D.hw - D.hw * v / hipL]] });
  const eave = S('eave', [-D.ow - 0.4, 2.74, D.roofEnd], [1, 0, 0], [0, D.eave - 2.74, D.ze - D.roofEnd], 2 * D.ow + 0.8, Math.hypot(D.eave - 2.74, D.ze - D.roofEnd), 0.12); boards(ceil, eave, { ...cb, seed: 4 });
  // --- rafters -----------------------------------------------------------------------------------------------------------------
  const rw = 0.16, rh = 0.22, hw = 0.25, hh = 0.23; // the ones of the hip are as broad as beams
  for (let z = -0.85; z > D.ze + 0.3; z -= 1.12) for (const s of [-1, 1]) { const top = z > D.hipZ ? 0.06 : D.hw - D.hw * (z - D.ze) / dip + 0.1; if (top > D.hw - 0.3) continue; timber(wood, onSlope(s, D.hw + 0.05, z, rh / 2), onSlope(s, top, z, rh / 2), rw, rh, { up: [NR[0] * s, NR[1], 0], seed: seed(), tint: TIMBER, bevel: 0.009, caps: 0, seg: 0.62 }); }
  for (let x = -6.3; x < 6.4; x += 1.26) { const zt = D.ze + dip * (1 - Math.abs(x) / D.hw); timber(wood, onHip(x, D.ze - 0.1, hh / 2), onHip(x, zt - 0.05, hh / 2), hw, hh, { up: HN, seed: seed(), tint: TIMBER, bevel: 0.009, caps: 0, seg: 0.6 }); }
  for (let x = -8.19; x < 8.3; x += 1.26) { const f = (D.ze - D.roofEnd); timber(wood, [x, D.eave - 0.115, D.ze + 0.05], [x, 2.74 - 0.105, D.roofEnd - 0.12], 0.115, 0.18, { seed: seed(), tint: TRIM, bevel: 0.01, seg: 0.4, up: norm([0, -f, 0.36]) }); }
  for (const s of [-1, 1]) timber(wood, [s * (D.hw + 0.1), D.eave - 0.2, D.ze - 0.05], [s * 0.05, D.ridge - 0.24, D.hipZ + 0.02], 0.17, 0.26, { seed: seed(), tint: TIMBER, caps: 0, seg: 0.6 }); // hip rafters
  // --- purlins, wall plates, trusses ----------------------------------------------------------------------------------------------
  timber(wood, [0, D.ridge - 0.42, -0.36], [0, D.ridge - 0.42, D.hipZ - 0.1], 0.2, 0.26, { seed: seed(), tint: TIMBER, seg: 0.7 });
  for (const s of [-1, 1]) { const x = 3.95, zEnd = D.ze + dip * (1 - x / D.hw); const p = onSlope(s, x, 0, 0.33); timber(wood, [p[0], p[1], -0.36], [p[0], p[1], zEnd], 0.17, 0.24, { seed: seed(), tint: TIMBER, seg: 0.7 }); timber(wood, [s * 7.42, 2.69, -0.36], [s * 7.42, 2.69, D.ze + 0.02], 0.22, 0.26, { seed: seed(), tint: TIMBER, seg: 0.6 }); }
  { const y = onHip(0, D.ze + dip * 0.5, 0.33); timber(wood, [-3.7, y[1], y[2]], [3.7, y[1], y[2]], 0.17, 0.22, { seed: seed(), tint: TIMBER }); }
  for (const z of D.trusses) {
    const n = s => [NR[0] * s, NR[1], 0]; const off = 0.345, A = s => add(onSlope(s, D.hw + 0.12, z, 0), mul(n(s), off)), B = s => add(onSlope(s, 0.24, z, 0), mul(n(s), off));
    for (const s of [-1, 1]) timber(wood, A(s), B(s), 0.2, 0.28, { up: n(s), seed: seed(), tint: TIMBER, bevel: 0.016, hew: 0.002, crook: 0.006, seg: 0.55, caps: 0 });
    const yc = 4.74, xc = 4.62; timber(wood, [-xc, yc, z], [xc, yc, z], 0.21, 0.29, { seed: seed(), tint: TIMBER, bevel: 0.016, hew: 0.002, crook: 0.008, seg: 0.45, caps: 0 });
    timber(wood, [0, yc + 0.1, z], [0, D.ridge - 0.35, z], 0.2, 0.2, { up: [0, 0, 1], seed: seed(), tint: TIMBER, bevel: 0.014, seg: 0.4, caps: 0 });
    for (const s of [-1, 1]) timber(wood, [s * 2.55, yc + 0.1, z], [s * 0.42, D.ridge - 0.66, z], 0.17, 0.19, { up: [0, 0, 1], seed: seed(), tint: TIMBER, bevel: 0.013, seg: 0.45, caps: 0 }); // inclined struts
    for (const s of [-1, 1]) { timber(wood, [s * 7.34, 1.98, z], [s * 6.52, 2.95, z], 0.13, 0.15, { up: [0, 0, 1], seed: seed(), tint: TIMBER, caps: 0 }); } // knee braces at the wall posts
    for (const s of [-1, 1]) for (const o of [-1, 1]) for (const [px, py] of [[4.32, 4.74], [4.1, 4.74]]) lathe(metal, [[0, 0.012], [0.017, 0.012], [0.022, 0.004], [0.022, 0]], { seg: 8, m: M4([s * px, py + (px > 4.2 ? 0.05 : -0.05), z + o * 0.106], [o * Math.PI / 2, 0, 0]), tint: [0.10, 0.09, 0.085] });
  }
  // --- lake side: posts, tie beam -----------------------------------------------------------------------------------------------
  timber(wood, [-D.hw - 0.2, 2.78, D.ze], [D.hw + 0.2, 2.78, D.ze], 0.24, 0.32, { seed: seed(), tint: TIMBER, bevel: 0.016, hew: 0.002, seg: 0.45, crook: 0.006 });
  for (const x of [-3.55, 3.55, -6.05, 6.05]) { timber(wood, [x, 0, D.ze], [x, 2.63, D.ze], 0.2, 0.2, { up: [0, 0, 1], seed: seed(), tint: TIMBER, bevel: 0.018, seg: 0.35, caps: 0 }); for (const s of [-1, 1]) { if (Math.abs(x + s * 0.8) > 6.2) continue; timber(wood, [x + s * 0.06, 1.98, D.ze], [x + s * 0.66, 2.66, D.ze], 0.12, 0.13, { up: [0, 0, 1], seed: seed(), tint: TIMBER, caps: 0, seg: 0.3 }); } }
  // --- walls ------------------------------------------------------------------------------------------------------------------------
  const cap = 1.02; const bay = (s, za, zb, kind, i) => {
    const L = za - zb, o = s > 0 ? [D.hw, 0, zb] : [-D.hw, 0, za], u = [0, 0, s]; // sheets look into the room
    const wa = S(`wainscot${s}${i}`, o, u, [0, 1, 0], L, 2.58, 0.16); boardsUp(ceil, wa, { w: 0.115, y1: cap, seed: seed(), tint: mul(HONEY, 0.93) });
    slab(wood, [s * 7.455, cap + 0.02, (za + zb) / 2], 0.10, 0.045, L, { grain: 'z', seed: seed(), tint: TRIM, seg: 0.5 }); slab(wood, [s * 7.47, 0.07, (za + zb) / 2], 0.04, 0.14, L, { grain: 'z', seed: seed(), tint: TRIM, seg: 0.6 });
    if (kind === 'plaster') plate(plaster, S(`plaster${s}${i}`, [o[0] - s * 0.03, cap + 0.03, o[2]], u, [0, 1, 0], L, 1.53, 0.05), { tint: [1.0, 0.95, 0.86], cell: 0.4 });
    else if (kind === 'window') {
      const y0 = 1.13, y1 = 2.46, zc = (za + zb) / 2, w = L - 0.44; boardsUp(ceil, wa, { w: 0.115, y0: cap + 0.04, y1: 2.58, seed: seed(), tint: mul(HONEY, 0.93), hole: [0.22, y0 - 0.02, L - 0.22, y1 + 0.02] });
      const X = s * 7.50; for (const [a, b, ww, hh] of [[[X, y1 + 0.03, zc - w / 2 - 0.07], [X, y1 + 0.03, zc + w / 2 + 0.07], 0.07, 0.12], [[X, y0 - 0.03, zc - w / 2 - 0.09], [X, y0 - 0.03, zc + w / 2 + 0.09], 0.13, 0.05], [[X, y0, zc - w / 2 - 0.02], [X, y1, zc - w / 2 - 0.02], 0.07, 0.11], [[X, y0, zc + w / 2 + 0.02], [X, y1, zc + w / 2 + 0.02], 0.07, 0.11]]) timber(wood, a, b, ww, hh, { up: a[1] === b[1] ? [0, 1, 0] : [0, 0, 1], seed: seed(), tint: TRIM, bevel: 0.008, set: BOARD, seg: 0.5, hew: 0, crook: 0 });
      const n = 3; for (let k = 0; k < n; k++) { const a = zc - w / 2 + w * k / n, b = a + w / n; for (const [p, q] of [[[a + 0.03, y0], [a + 0.03, y1]], [[b - 0.03, y0], [b - 0.03, y1]], [[a, y0 + 0.03], [b, y0 + 0.03]], [[a, y1 - 0.03], [b, y1 - 0.03]], [[a, (y0 + y1) / 2 + 0.12], [b, (y0 + y1) / 2 + 0.12]]]) board(wood, [s * 7.545, p[1], p[0]], [s * 7.545, q[1], q[0]], 0.05, p[0] === q[0] ? 0.05 : 0.045, { up: p[0] === q[0] ? [0, 0, 1] : [0, 1, 0], seed: seed(), tint: mul(TRIM, 0.95), caps: 0, seg: 0.7 }); }
      const gx = s * 7.56, a = glass.v([gx, y0, zc + s * -w / 2], [-s, 0, 0], 0, 0), b = glass.v([gx, y0, zc + s * w / 2], [-s, 0, 0], w, 0), c = glass.v([gx, y1, zc + s * w / 2], [-s, 0, 0], w, 1.33), d = glass.v([gx, y1, zc - s * w / 2], [-s, 0, 0], 0, 1.33); glass.quad(a, b, c, d);
      wire(metal, [[s * 7.40, y1 + 0.06, zc - w / 2 - 0.12], [s * 7.40, y1 + 0.06, zc + w / 2 + 0.12]], 0.009, { tint: [0.35, 0.2, 0.07], seg: 6, div: 2 }); for (const e of [-1, 1]) curtain(cloth, s, zc + e * (w / 2 - 0.13), y1 + 0.06, 1.42, 0.40, seed());
    }
  };
  for (const s of [-1, 1]) { const P = [zF, ...D.posts]; for (let i = 0; i < P.length - 1; i++) { const mid = (P[i] + P[i + 1]) / 2; const plain = i === 0 || (s > 0 && i < 3); bay(s, P[i], P[i + 1], plain ? 'boards' : i === 1 || SCONCES.some(q => q[0] * s > 7 && Math.abs(q[2] - mid) < 0.9) ? 'plaster' : 'window', i); if (plain) { boardsUp(ceil, sheets.find(q => q.id === `wainscot${s}${i}`), { w: 0.115, y0: cap + 0.04, y1: 2.58, seed: seed(), tint: mul(HONEY, 0.93) }); } } for (const z of D.posts) timber(wood, [s * 7.42, 0, z], [s * 7.42, 2.57, z], 0.2, 0.2, { up: [0, 0, 1], seed: seed(), tint: TIMBER, bevel: 0.016, seg: 0.35, caps: 0 }); }
  for (const s of [-1, 1]) boards(ceil, S(`frieze${s}`, s > 0 ? [7.46, 2.78, D.ze] : [-7.46, 2.78, zF], [0, 0, s], [0, 1, 0], Lz, 0.42, 0.14), { w: 0.21, piece: [3, 5], seed: 60 + s, tint: mul(HONEY, 0.95), groove: 0.008, dark: 0.3 }); // closes the wall above the plate
  // inner side of the front wall: only seen when the camera turns, but it closes the room for the eye and for the light
  { const wf = S('frontIn', [D.hw, 0, zF], [-1, 0, 0], [0, 1, 0], 2 * D.hw, D.ridge + 0.47, 0.16), hole = ([x, w, y0, y1]) => [D.hw - x - w / 2 + 0.12, y0 + 0.12, D.hw - x + w / 2 - 0.12, y1 - 0.12]; plate(plaster, wf, { tint: [1.0, 0.95, 0.86], cell: 0.5, holes: [[D.hw - 1.36, 0, D.hw + 1.36, D.door.h + 0.01], ...WIN.map(hole)], top: u => D.ridge + 0.46 - D.k * Math.abs(D.hw - u) });
    const fr = (x0, x1, y0, y1, w = 0.13) => { for (const [a, b, up] of [[[x0 - w / 2, Math.max(0, y0 - w), zF - 0.02], [x0 - w / 2, y1 + w, zF - 0.02], [0, 0, 1]], [[x1 + w / 2, Math.max(0, y0 - w), zF - 0.02], [x1 + w / 2, y1 + w, zF - 0.02], [0, 0, 1]], [[x0, y1 + w / 2, zF - 0.02], [x1, y1 + w / 2, zF - 0.02], [0, 1, 0]], ...(y0 > 0 ? [[[x0, y0 - w / 2, zF - 0.02], [x1, y0 - w / 2, zF - 0.02], [0, 1, 0]]] : [])]) timber(wood, a, b, up[1] ? 0.05 : w, up[1] ? w : 0.05, { up, seed: seed(), tint: TRIM, bevel: 0.008, set: BOARD, seg: 0.4, hew: 0, crook: 0 }); }; fr(-1.35, 1.35, 0, D.door.h); for (const [x, w, y0, y1] of WIN) fr(x - w / 2 + 0.13, x + w / 2 - 0.13, y0 + 0.13, y1 - 0.13, 0.10); timber(wood, [-D.hw, 2.95, zF - 0.03], [D.hw, 2.95, zF - 0.03], 0.12, 0.20, { seed: seed(), tint: TIMBER, seg: 0.5, caps: 0 }); }
  // piers left and right of the lake opening
  for (const s of [-1, 1]) { plate(plaster, S(`pier${s}`, [s > 0 ? 6.14 : -7.36, 0, D.ze + 0.07], [1, 0, 0], [0, 1, 0], 1.22, 2.63, 0.05), { tint: [1.0, 0.95, 0.86], cell: 0.3 }); plate(plaster, S(`pierOut${s}`, [s > 0 ? 8.6 : -5.96, 0, D.ze - 0.09], [-1, 0, 0], [0, 1, 0], 2.64, 2.65, 0.1), { tint: [1.0, 0.97, 0.9], cell: 0.5 }); slab(wood, [s * 6.75, 0.08, D.ze + 0.1], 1.2, 0.16, 0.04, { seed: seed(), tint: TRIM }); }
  // --- floor --------------------------------------------------------------------------------------------------------------------------
  boards(floor, S('floor', [-D.hw - 0.02, 0, D.ze - 0.1], [0, 0, 1], [1, 0, 0], -0.3 - D.ze + 0.1, 2 * D.hw + 0.04, 0.085), { w: 0.225, seed: 31, piece: [2.8, 5.0], groove: 0.004, dark: 0.6, tilt: 0.2, vary: 0.12, set: ANY, tint: [0.92, 0.80, 0.66] }); // swept and waxed for decades: the joints are full
  // --- lamps ----------------------------------------------------------------------------------------------------------------------------
  PENDANTS.forEach(([x, y, z], i) => pendant(lampShade, metal, bulbs, x, y, z, i));
  for (const [x, y, z, nx, nz] of SCONCES) sconceIn(lampShade, metal, bulbs, x, y, z, nx, nz);
  return { wood, ceil, floor, plaster, glass, cloth, metal, shade: lampShade, bulbs, sheets, onSlope };
}
/** upright panelling on a wall sheet: boards run along v */
export function boardsUp(S, sh, { w = 0.12, y0 = 0, y1 = sh.H, seed = 1, tint = HONEY, hole = null, u0 = 0, u1 = sh.W, dark = 0.3 }) {
  const n = Math.round((u1 - u0) / w); const sub2 = sheet(sh.id, sh.o, sh.v, mul(sh.u, -1), sh.H, sh.W, sh.res); // rotated twin only for the board layout, light map stays the parent's
  const T = { ...sub2, o: add(sh.o, mul(sh.u, sh.W)), n: sh.n }; const keep = S.sheet; const tmp = new Soup('t'); const V = tmp.v.bind(tmp); const spans = v => { const u = sh.W - v; if (u < u0 || u > u1) return [[0, 0], [0, 0]]; if (hole && u > hole[0] && u < hole[2]) return [[y0, Math.max(y0, hole[1])], [Math.min(y1, hole[3]), y1]]; return [[y0, y1], [y1, y1]]; };
  boards(tmp, T, { w, seed, tint, piece: [4, 5], groove: 0.009, dark, tilt: 0.6, vary: 0.09, span: spans }); const b = S.count; S.sheet = sh; for (let i = 0; i < tmp.count; i++) S.v(tmp.p.slice(i * 3, i * 3 + 3), tmp.n.slice(i * 3, i * 3 + 3), tmp.t[i * 2], tmp.t[i * 2 + 1], tmp.c.slice(i * 4, i * 4 + 3), tmp.c[i * 4 + 3]); for (const k of tmp.i) S.i.push(b + k); S.sheet = keep; return n;
}
/** gathered linen with real folds */
export function curtain(S, s, z, y1, h, w, seed) {
  const r = rng(seed), nx = 34, ny = 10, b = S.count, ph = r() * 9, f = r.range(5.5, 7.5); const P = (i, j) => { const q = i / nx, t = j / ny; const gather = 1 - 0.16 * Math.sin(t * 3.1); const fold = Math.sin(q * f * 6.283 + ph + Math.sin(t * 2.2 + ph) * 0.5) * (0.018 + 0.016 * t) + noise2(q * 7 + ph, t * 2.3) * 0.012; return [s * (7.385 - 0.012 + fold * 1.0), y1 - t * h - 0.01 * Math.sin(q * 20 + ph) * t, z + (q - 0.5) * w * gather + noise2(q * 5, ph) * 0.012]; };
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const p = P(i, j), a = P(Math.min(nx, i + 0.5), j), c = P(Math.max(0, i - 0.5), j), d = P(i, Math.min(ny, j + 0.5)), e = P(i, Math.max(0, j - 0.5)); const t1 = sub(a, c), t2 = sub(d, e); let n = norm([t1[1] * t2[2] - t1[2] * t2[1], t1[2] * t2[0] - t1[0] * t2[2], t1[0] * t2[1] - t1[1] * t2[0]]); if (n[0] * -s < 0) n = mul(n, -1); const red = j > ny - 1.6 || (j / ny > 0.86 && j / ny < 0.9); S.v(p, n, i / nx * w * 2, j / ny * h, red ? [0.62, 0.12, 0.07] : [0.93, 0.88, 0.78], 1); }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const o = b + j * (nx + 1) + i, q = [o, o + 1, o + nx + 2, o + nx + 1]; if (s > 0) S.quad(q[0], q[3], q[2], q[1]); else S.quad(...q); }
}
const ENAMEL = [0.92, 0.90, 0.84];
/** a flat enamel dish with a small dome: from the side a bright line under a brown roof, from below a pale disc with a darker ring and the bulb in its middle. shade.a = own light: strong inside near the bulb, hardly any on the outside */
export function pendant(shade, metal, bulbs, x, y, z, i) {
  const at = [x, y, z], R = 0.30; const out = [[R + 0.002, 0.0], [R + 0.007, 0.005], [R + 0.003, 0.012], [R - 0.014, 0.017], [0.236, 0.034], [0.172, 0.050], [0.120, 0.060], [0.097, 0.065], [0.091, 0.076], [0.083, 0.100], [0.060, 0.117], [0.038, 0.123], [0.034, 0.142]], inn = [[0.030, 0.118], [0.058, 0.110], [0.080, 0.094], [0.088, 0.066], [0.116, 0.054], [0.170, 0.043], [0.234, 0.027], [R - 0.016, 0.009], [R, 0.001]];
  lathe(shade, out, { seg: 40, at, tint: [0.62, 0.38, 0.13], sharp: 1.2, aoFn: (r, h) => (r > R - 0.004 ? 0.12 : 0.040 + 0.040 * (r / R) ** 3) }); lathe(shade, inn, { seg: 40, at, tint: ENAMEL, sharp: 1.2, aoFn: (r, h) => (r > R - 0.004 ? 0.20 : r > R - 0.03 ? 0.30 : r > 0.2 ? 0.27 : r > 0.15 ? 0.17 : r > 0.1 ? 0.20 : r > 0.07 ? 0.32 : 0.24) }); // steps of the pressed sheet: every ring catches another share of the light
  lathe(shade, [[0.035, 0.136], [0.038, 0.142], [0.037, 0.170], [0.026, 0.192], [0.011, 0.204], [0.006, 0.25]], { seg: 16, at, tint: [0.30, 0.17, 0.06], a0: 0.02 }); const top = Math.abs(x) < 0.5 ? D.ridge - 0.56 : ceilY(x) - 0.25; wire(metal, [[x, y + 0.24, z], [x, (y + top) / 2, z], [x, top, z]], 0.0045, { seg: 5, div: 2, tint: [0.045, 0.04, 0.035], caps: false });
  lathe(metal, [[0.0, 0.115], [0.021, 0.115], [0.023, 0.080], [0.019, 0.062]], { seg: 12, at, tint: [0.12, 0.07, 0.03] }); lathe(bulbs, [[0.012, 0.064], [0.017, 0.054], [0.026, 0.034], [0.029, 0.018], [0.026, 0.002], [0.015, -0.009], [0, -0.013]], { seg: 16, at, a0: 1 });
}
/** half-round plaster/enamel cup: light goes up and down along the wall */
function sconceIn(shade, metal, bulbs, x, y, z, nx, nz) {
  const a = Math.atan2(nx, nz), m = o => M4([x + nx * o, y, z + nz * o], [0, a, 0]); const prof = [[0.060, -0.055], [0.066, -0.052], [0.072, -0.02], [0.074, 0.02], [0.070, 0.052], [0.064, 0.055]]; const n = 12, b = shade.count;
  for (const [i, p] of prof.entries()) for (let k = 0; k <= n; k++) { const t = (k / n) * Math.PI, c = Math.cos(t), s = Math.sin(t); const q = [c * p[0] * 1.25, p[1], s * p[0] * 1.05]; const w = [x + nx * q[2] + nz * q[0], y + q[1], z + nz * q[2] - nx * q[0]], nn = [nx * s + nz * c, 0, nz * s - nx * c]; shade.v(w, nn, 0, 0, [0.70, 0.60, 0.45], 0.035 + (i === 0 || i === 5 ? 0.28 : 0.0)); }
  for (let j = 0; j < prof.length - 1; j++) for (let k = 0; k < n; k++) { const o = b + j * (n + 1) + k; shade.quad(o, o + n + 1, o + n + 2, o + 1); }
  for (const e of [-1, 1]) { const c = shade.v([x + nx * 0.03, y + e * 0.048, z + nz * 0.03], [0, e, 0], 0, 0, ENAMEL, 1.0), ring = []; for (let k = 0; k <= n; k++) { const t = (k / n) * Math.PI, q = [Math.cos(t) * 0.075, Math.sin(t) * 0.063]; ring.push(shade.v([x + nx * q[1] + nz * q[0], y + e * 0.050, z + nz * q[1] - nx * q[0]], [0, e, 0], 0, 0, ENAMEL, 0.6)); } for (let k = 0; k < n; k++) if (e > 0) shade.tri(c, ring[k + 1], ring[k]); else shade.tri(c, ring[k], ring[k + 1]); }
  brick(metal, [x + nx * 0.006, y, z + nz * 0.006], nz ? 0.05 : 0.012, 0.09, nz ? 0.012 : 0.05, { tint: [0.35, 0.22, 0.08] });
}
