// The hero barn: gable to +Z, ridge along Z. Snow surface: ridge 6.0 m, eave 3.0 m at |x| = 5.6 m.
import { Build, TONE, PLAIN, WOOD, add, mul, norm, noise2, fbm2, lerp, smooth, clamp, mix3 } from './village_kit.mjs';
import { join } from './sdf.mjs';
import { roof, cladding, plane, doorLeaf, windowUnit, lamp, firewood, capSnow, ladder, tool, roofSnow, eaveIcicles, drift, snowMesh, snowStrip, icicle, pick } from './village_parts.mjs';

export const BARN = { halfW: 5.6, eaveY: 3.0, ridgeY: 6.0, z0: -6.45, z1: 6.45 };
const SL = 3 / 5.6, TOP = 5.45, HALF = 5.42, WX = 4.25, ZF = 5.3, ZB = -5.3, F = [0, 0, 1], X = [1, 0, 0];

/** roof timber darkens the wall right below it, splash water bleaches the foot, rain draws long streaks */
export const weathering = (yRoof, foot = 1.5) => (p, n, c, mat) => { if (mat !== WOOD) return c; const under = smooth(0.05, 1.5, yRoof(p[0], p[2]) - p[1]), low = smooth(foot, 0.2, p[1]), st = fbm2(p[0] * 3.1 + p[2] * 3.1, p[1] * 0.35, 3); return mix3(mul(c, (1 + st * 0.7) * lerp(0.5, 1, under)), [0.070, 0.066, 0.064], low * 0.42); };

export async function barn(lod = 0) {
  const B = new Build(11), S = new Build(12), G = new Build(13), Dr = new Build(14); B.lod = S.lod = G.lod = Dr.lod = lod; const r = B.r, yD = x => TOP - SL * Math.abs(x), caps = [];
  B.weather = weathering(x => yD(x));
  roof(B, { sl: SL, top: TOP, half: HALF, z0: -6.5, z1: 6.5, wx: WX, wz0: ZB, wz1: ZF, purlins: [0, -2.35, 2.35] });

  // --- front gable -------------------------------------------------------------------------------------------------
  const L = WX * 2, s = x => x + WX, door = [s(-1.95), s(0.55)], w1 = [s(1.75), s(2.35)], w2 = [s(-3.45), s(-2.95)], hatch = [s(0.05), s(0.95)];
  plane(B, [[-WX, -0.3, ZF - 0.09], [WX, -0.3, ZF - 0.09], [WX, yD(WX) - 0.01, ZF - 0.09], [0, TOP - 0.01, ZF - 0.09]]); plane(B, [[-WX, -0.3, ZF - 0.09], [0, TOP - 0.01, ZF - 0.09], [-WX, yD(WX) - 0.01, ZF - 0.09], [-WX, 1, ZF - 0.09]]);
  B.stones([-WX - 0.03, 0, ZF - 0.04], X, door[0] + 0.03, 0.52, F, { seed: 3, cell: 0.058 }); B.stones([-WX + door[1], 0, ZF - 0.04], X, L - door[1] + 0.03, 0.52, F, { seed: 5, cell: 0.058 });
  const bm = (a, b, w, h, o = {}) => B.beam(a, b, w, h, { side: F, segs: 6, tone: mul(TONE.burnt, r.range(0.8, 1.35)), bevel: 0.018, ...o });
  bm([-WX - 0.14, 0.6, ZF - 0.05], [-WX + door[0] - 0.02, 0.6, ZF - 0.05], 0.22, 0.2, { tone: TONE.grey, dust: 0.2 }); bm([-WX + door[1] + 0.02, 0.61, ZF - 0.05], [WX + 0.14, 0.59, ZF - 0.05], 0.22, 0.2, { tone: TONE.grey, dust: 0.2 });
  bm([-WX - 0.22, 2.02, ZF - 0.05], [WX + 0.22, 2.06, ZF - 0.05], 0.2, 0.22, { segs: 9, dust: 0.15 }); // tie beam, outer face at ZF + 0.05
  for (const x of [-WX + 0.1, WX - 0.1]) bm([x, 0.7, ZF - 0.05], [x, 1.93, ZF - 0.05], 0.23, 0.2, { side: X, segs: 3 });
  for (const x of [-WX + door[0] - 0.06, -WX + door[1] + 0.06]) bm([x, -0.05, ZF - 0.03], [x, 1.93, ZF - 0.03], 0.13, 0.16, { side: X, segs: 3, tone: TONE.grey });
  const lowPal = { slate: 5, grey: 1.5, burnt: 3, silver: 1, black: 2, red: 0.5 }, leaf = { slate: 4, grey: 1, burnt: 3, silver: 1 }; // the ground floor has greyed to slate
  cladding(B, { p0: [-WX, 0, ZF - 0.03], U: X, n: F, L, y0: () => 0.69 + r.range(-0.01, 0.01), y1: () => 1.93, holes: [[door[0] - 0.1, door[1] + 0.1, 0, 2], [w1[0], w1[1], 1.05, 1.62], [w2[0], w2[1], 1.1, 1.6]], pal: lowPal, w: [0.15, 0.27], segs: 3, dust: 0.12, brk: 0.06, gap: [0.005, 0.016] });
  // upper boards hang in front of the tie beam with ragged ends; the sun-worn ones sit in the middle
  const worn = (c, q) => { const m = Math.exp(-(((c - L * 0.5 + 0.5) / 2.1) ** 2)); return pick(q, { burnt: 4 - m, black: 3.6 - m * 1.2, red: 0.9 + m * 1.9, orange: 0.1 + m * 1.5, silver: 0.25, grey: 0.7 }); };
  cladding(B, { p0: [-WX - 0.02, 0, ZF + 0.075], U: X, n: F, L: L + 0.04, y0: () => 2.09 + r.range(-0.05, 0.04), y1: c => yD(c - WX) - 0.05, holes: [[hatch[0], hatch[1], 2.75, 3.75]], tone: worn, w: [0.12, 0.26], gap: [0.004, 0.018], segs: 5, rag: 0.035, dust: 0.06, brk: 0.12, skew: 0.007, depth: 0.009 });
  for (const [x, y, w, a] of [[-2.55, 3.1, 1.0, 0.03], [2.3, 2.52, 0.8, -0.05]]) B.board([x - w / 2, y - a, ZF + 0.105], [x + w / 2, y + a, ZF + 0.105], F, 0.17, 0.024, { segs: 2, tone: pick(r, { silver: 2, red: 2, burnt: 1 }), capA: 0.9, capB: 0.9, dust: 0.2 }); // repairs
  for (const x of [hatch[0] - 0.05, hatch[1] + 0.05]) bm([-WX + x, 2.66, ZF + 0.115], [-WX + x, 3.84, ZF + 0.115], 0.09, 0.06, { side: X, segs: 2, tone: TONE.burnt }); bm([-WX + hatch[0] - 0.12, 2.7, ZF + 0.14], [-WX + hatch[1] + 0.12, 2.71, ZF + 0.14], 0.12, 0.07, { segs: 2, tone: TONE.grey });
  doorLeaf(B, [-WX + hatch[0] + 0.01, 2.76, ZF + 0.075], X, F, 0.88, 1.0, { tone: { burnt: 4, red: 2, grey: 2 }, sag: 0.02, segs: 2 });
  // double barn door, the right leaf hangs and stands ajar
  doorLeaf(B, [-WX + door[0] + 0.02, 0.06, ZF - 0.02], X, F, 1.22, 1.86, { sag: 0.006, segs: 4, tone: leaf }); doorLeaf(B, [-WX + door[1] - 0.02, 0.03, ZF - 0.0], [-1, 0, 0], F, 1.22, 1.85, { sag: -0.016, open: 0.17, segs: 4, tone: leaf });
  windowUnit(B, null, S, [(w1[0] + w1[1]) / 2 - WX, 1.335, ZF - 0.01], X, F, 0.58, 0.55, { shutters: 1, open: 0.5, cross: [2, 1], tone: TONE.grey }); windowUnit(B, null, S, [(w2[0] + w2[1]) / 2 - WX, 1.35, ZF - 0.01], X, F, 0.48, 0.48, { cross: [2, 0], tone: TONE.grey });

  // --- long sides -----------------------------------------------------------------------------------------------------
  const D = ZF - ZB; for (const e of [1, -1]) { const n = [e, 0, 0], U = [0, 0, -e], x = e * WX, z = q => (e > 0 ? ZF - q : ZB + q), wy = yD(WX) - 0.28;
    plane(B, [[x - e * 0.09, -0.3, ZF], [x - e * 0.09, -0.3, ZB], [x - e * 0.09, wy + 0.2, ZB], [x - e * 0.09, wy + 0.2, ZF]]); B.stones([x - e * 0.04, 0, z(0)], U, D, 0.52, n, { seed: e > 0 ? 8 : 9, cell: 0.09 });
    B.beam([x - e * 0.05, 0.6, ZB - 0.1], [x - e * 0.05, 0.6, ZF + 0.1], 0.22, 0.2, { side: X, segs: 8, tone: TONE.grey, dust: 0.2 }); for (const q of [3.6, 7.1]) B.beam([x - e * 0.02, 0.7, z(q)], [x - e * 0.02, 1.9, z(q)], 0.2, 0.2, { side: X, segs: 2, tone: mul(TONE.burnt, 1.1), caps: null }); B.beam([x - e * 0.04, 1.97, ZB - 0.1], [x - e * 0.04, 1.97, ZF + 0.1], 0.17, 0.17, { side: X, segs: 8, tone: TONE.burnt, dust: 0.1 });
    const wins = e > 0 ? [7.6] : [2.9, 7.7]; for (const q of wins) windowUnit(B, null, S, [x - e * 0.01, 1.32, z(q)], U, n, 0.55, 0.5, { shutters: e > 0 ? 2 : 1, open: 0.12, cross: [1, 1], tone: TONE.grey });
    cladding(B, { p0: [x - e * 0.03, 0, z(0)], U, n, L: D, y0: () => 0.69, y1: () => 1.9, holes: wins.map(q => [q - 0.28, q + 0.28, 1.06, 1.58]), pal: lowPal, w: [0.18, 0.3], gap: [0.006, 0.022], segs: 2, dust: 0.12, brk: 0.05 });
    cladding(B, { p0: [x + e * 0.055, 0, z(0)], U, n, L: D, y0: () => 1.9 + r.range(-0.04, 0.04), y1: () => wy + 0.03, pal: { burnt: 5, black: 4, red: 1.2, grey: 1, orange: 0.3 }, w: [0.16, 0.29], gap: [0.006, 0.02], segs: 2, rag: 0.03, brk: 0.06 }); }
  // --- back gable ---------------------------------------------------------------------------------------------------------
  plane(B, [[WX, -0.3, ZB + 0.09], [-WX, -0.3, ZB + 0.09], [-WX, yD(WX) - 0.1, ZB + 0.09], [0, TOP - 0.1, ZB + 0.09]]); plane(B, [[WX, -0.3, ZB + 0.09], [0, TOP - 0.1, ZB + 0.09], [WX, yD(WX) - 0.1, ZB + 0.09], [WX, 1, ZB + 0.09]]); B.stones([WX + 0.03, 0, ZB + 0.04], [-1, 0, 0], L + 0.06, 0.52, [0, 0, -1], { seed: 14, cell: 0.13 });
  B.beam([-WX - 0.14, 0.6, ZB + 0.05], [WX + 0.14, 0.6, ZB + 0.05], 0.22, 0.2, { side: F, segs: 6, tone: TONE.grey, dust: 0.2 }); B.beam([-WX - 0.22, 2.03, ZB + 0.05], [WX + 0.22, 2.03, ZB + 0.05], 0.2, 0.2, { side: F, segs: 6, tone: TONE.burnt });
  cladding(B, { p0: [WX, 0, ZB + 0.03], U: [-1, 0, 0], n: [0, 0, -1], L, y0: () => 0.69, y1: () => 1.94, pal: lowPal, w: [0.2, 0.32], segs: 2 }); cladding(B, { p0: [WX, 0, ZB - 0.075], U: [-1, 0, 0], n: [0, 0, -1], L, y0: () => 1.94 + r.range(-0.04, 0.04), y1: c => yD(c - WX) - 0.05, pal: { burnt: 5, black: 4, red: 1, grey: 1 }, w: [0.18, 0.31], segs: 2, rag: 0.03, brk: 0.06 });

  // --- things left outside ---------------------------------------------------------------------------------------------
  const t1 = firewood(B, [1.42, 0.06, ZF + 0.24], X, F, 2.5, 0.96, { seed: 3, depth: 0.36, r0: 0.086 }), t2 = firewood(B, [WX + 0.28, 0.04, 4.7], [0, 0, -1], X, 3.3, 1.36, { seed: 6, depth: 0.4, r0: 0.108 });
  for (let i = 0; i < 6; i++) { caps.push({ c: [1.42 + 0.2 + i * 0.42, 0.06 + t1(0.2 + i * 0.42) + 0.13, ZF + 0.25 + noise2(i, 3) * 0.03], h: [0.24, 0.085 + 0.03 * noise2(i * 1.3, 8), 0.2] }); } const caps2 = Array.from({ length: 7 }, (_, i) => ({ c: [WX + 0.29 + noise2(i, 9) * 0.03, 0.04 + t2(0.2 + i * 0.48) + 0.12, 4.7 - 0.2 - i * 0.48], h: [0.2, 0.07 + 0.035 * noise2(i * 1.3, 4), 0.27] }));
  { // everything big enough to be missed stays in the coarse model too
    for (const z of [4.84, 1.28]) B.log([[WX + 0.3, -0.1, z], [WX + 0.31, 0.8, z], [WX + 0.28, 1.75, z]], 0.045, { seg: 7, tone: TONE.grey, rows: 2 });
    ladder(B, [-3.05, 0.0, ZF + 0.95], [-2.75, 2.98, ZF + 0.2], X, 0.44, { rungs: 9 }); if (!lod) { tool(B, 'rake', [-2.12, 0.02, ZF + 0.42], [-2.02, 1.82, ZF + 0.14], X); tool(B, 'fork', [0.86, 0.02, ZF + 0.4], [0.94, 1.42, ZF + 0.12], X); tool(B, 'shovel', [1.12, 0.05, ZF + 0.5], [1.2, 1.35, ZF + 0.16], X); }
    for (const [a, b, w] of [[[4.02, 0, ZF + 0.55], [4.24, 1.75, ZF + 0.16], 0.2], [[4.24, 0, ZF + 0.5], [4.38, 1.55, ZF + 0.14], 0.24]]) B.board(a, b, F, w, 0.03, { back: true, tone: TONE.silver, dust: 0.45, capA: 0.9, capB: 0.9 });
    B.lathe([-2.42, 0.0, ZF + 0.62], [[0.001, 0], [0.15, 0], [0.165, 0.03], [0.165, 0.36], [0.15, 0.42], [0.09, 0.5], [0.09, 0.56], [0.115, 0.57], [0.115, 0.6], [0.06, 0.625], [0.001, 0.63]], { tone: [0.13, 0.135, 0.14], seg: 16, dust: 0.2 });
    B.log([[-3.55, -0.05, ZF + 0.72], [-3.55, 0.2, ZF + 0.72], [-3.54, 0.44, ZF + 0.73]], [0.21, 0.19, 0.185], { seg: 11, tone: TONE.grey, rows: 5, caps: 3.2, rough: 0.05 });
  }
  const lamps = [[-3.78, 2.62, ZF + 0.38], [3.78, 2.66, ZF + 0.38]]; for (const p of lamps) lamp(B, G, p, F, { e: 0.5 });

  // --- snow ---------------------------------------------------------------------------------------------------------------
  const st = { step: 0.1 }; snowStrip(S, [-WX, 0.7, ZF + 0.02], [-WX + door[0], 0.7, ZF + 0.02], 0.1, 0.05, { seed: 6, ...st }); snowStrip(S, [-WX + door[1], 0.7, ZF + 0.02], [1.3, 0.7, ZF + 0.02], 0.1, 0.05, { seed: 7, ...st }); snowStrip(S, [-WX + hatch[0] - 0.1, 2.735, ZF + 0.16], [-WX + hatch[1] + 0.1, 2.745, ZF + 0.16], 0.1, 0.06, { seed: 8, gap: -0.1, step: 0.06 });
  drift(Dr, WX + 0.02, ZF + 0.02, ZB - 0.02, { h: 0.36, seed: 2, gaps: [[0, -2.1, 1.1]], reach: 1.9 });
  const warp = (x, y, z) => { const h = clamp(y / 5); return [noise2(z * 0.16 + 3, y * 0.3) * 0.05 * h + 0.022 * h, noise2(x * 0.22, z * 0.17 + 8) * 0.035 * h - 0.05 * h * (1 - (z / 6.5) ** 2), noise2(x * 0.2 + 5, y * 0.35) * 0.045 * h]; };
  const rs = await roofSnow({ sl: SL, ridge: 6, top: TOP, half: HALF, zd: 6.5, seed: 3, tris: lod ? 1300 : 11000, cell: lod ? 0.13 : 0.075 }); if (!lod) eaveIcicles(G, rs, { half: HALF, z0: -6.3, z1: 6.4, len: 0.34 });
  for (const b of [B, S, G]) b.warp(warp); const bend = m => { for (let i = 0; i < m.positions.length; i += 3) { const o = warp(m.positions[i], m.positions[i + 1], m.positions[i + 2]); for (let c = 0; c < 3; c++) m.positions[i + c] += o[c]; } return m; };
  const q = lod ? { cell: 0.06, tris: 60 } : { cell: 0.03, tris: 900 }; const top = [bend(rs), await capSnow(caps, { seed: 2, ...q }), await capSnow(caps2, { seed: 3, ...q })];
  if (!lod) for (const [c, h] of [[[-2.42, 0.66, ZF + 0.62], [0.1, 0.05, 0.1]], [[-3.54, 0.5, ZF + 0.73], [0.17, 0.085, 0.17]]]) top.push(await capSnow([{ c, h }], { seed: 5, cell: 0.02, tris: 220, r: 0.09 }));
  return { solid: B.mesh(), snow: join(...top.map(snowMesh), snowMesh(S.mesh())), ground: snowMesh(Dr.mesh()), gloss: G.mesh(), lamps: lamps.map(p => ({ p: add(p, warp(...p)), power: 0.62, range: 7.5, r: 0.07, skip: 0.17, fill: 0.005 })) };
}
