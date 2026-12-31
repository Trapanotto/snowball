// Lamps as the light bake sees them, and stand-ins for things that only matter as reflectors.
import { PENDANTS, SCONCES, FRONT, D, ITEMS } from './dims.js'; import { Soup, plate, sheet } from './kit.js';
export const WARM_MAX = 1.8, HUE = [0.1, 0.62]; // largest radiance of a white surface and the range of G/R that the 8 bit light maps can hold
const C = [1, 0.54, 0.17]; const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** P = radiance on a white wall at 1 m, I(dx,dy,dz) = share sent in a direction, r = source radius */
export function lampList() {
  const L = []; for (const [x, y, z] of PENDANTS) { const big = Math.abs(x) < 5 ? 1 : 0.8; L.push({ p: [x, y + 0.02, z], P: 1.0 * big, r: 0.22, flat: true, c: C, range: 16, max: 1, I: (dx, dy) => (dy < 0 ? 0.07 + 0.93 * sm(0.42, 0.90, -dy) : 1.35 * sm(-0.05, 0.35, dy)) }); } // a soft edged cone: pools on tables and floor with dusk between them. Thin enamel glows upwards too: the roof is the brightest part of the room
  for (const it of ITEMS) if (it.kind === 'candle') L.push({ p: [it.pos[0], it.pos[1] + 0.09, it.pos[2]], P: 0.018, r: 0.055, flat: true, c: [1, 0.55, 0.19], range: 1.6, max: 1, I: () => 1 }); // tea lights: a bright table top, light on hands and chins
  for (const [x, y, z, nx, nz] of SCONCES) for (const e of [-1, 1]) L.push({ p: [x + nx * 0.055, y + e * 0.07, z + nz * 0.055], P: e > 0 ? 0.095 : 0.060, r: 0.035, flat: true, c: C, range: 5, max: 1, I: (dx, dy) => sm(0.22, 0.90, dy * e) });
  const Cw = [1, 0.53, 0.215]; for (const [x, y, z] of [FRONT.s1, FRONT.s2]) L.push({ p: [x, y - 0.015, z], P: 0.27, r: 0.045, flat: false, c: Cw, range: 11, max: 1, I: (dx, dy) => (dy > 0.30 ? 0.10 : 0.30 + 0.70 * sm(-0.35, 0.45, -dy)) }); // the roof of the lantern keeps its light down
  for (const lx of [1.7, 5.0]) L.push({ p: [lx, 2.72, 0.55], P: 1.45, r: 0.10, flat: false, c: [1, 0.47, 0.15], range: 12, max: 1, I: (dx, dy, dz) => sm(-0.10, 0.35, dz) * (0.22 + 0.78 * sm(0.05, 0.55, -dy)) + 0.19 * sm(0.0, 0.5, dy) }); // what a wall lamp throws out over the boards and up under the balcony
  { const [x, y, z] = FRONT.antler; L.push({ p: [x, y + 0.02, z - 0.10], P: 0.60, r: 0.15, flat: false, c: [1, 0.46, 0.155], range: 7, max: 1, I: () => 1 }, { p: [x, y - 0.1, 0.95], P: 0.14, r: 0.2, flat: false, c: [1, 0.46, 0.16], range: 14, max: 1, I: () => 1 }); }
  for (const lx of [-4.6, 0, 4.6]) L.push({ p: [lx, 2.5, -27.35], P: 3.0, r: 0.18, flat: true, c: C, range: 14, max: 1, I: (dx, dy, dz) => sm(-0.05, 0.30, -dz) * (dy < 0 ? Math.min(1, 0.42 / Math.max(0.05, -dy)) ** 2.3 : 0.10) }); // lamps under the eaves towards the terrace
  return L;
}
/** kind 3 = constant light (snow outside), 4 = black, 1.. see hut_bake */
export function ghosts() {
  const G = []; const flat = (o, u, v, W, H, extra) => { const s = new Soup('ghost'); plate(s, sheet('g', o, u, v, W, H, 1), { cell: 40 }); G.push({ s, kind: 3, ...extra }); };
  flat([-60, -0.06, 60], [1, 0, 0], [0, 0, -1], 120, 60, { sky: 0.95 }); flat([-60, -0.06, D.deckEnd], [1, 0, 0], [0, 0, -1], 120, 60, { sky: 0.95 }); // snow in front and behind
  flat([-60, -0.06, 0], [1, 0, 0], [0, 0, -1], 51.5, 34, { sky: 0.95 }); flat([8.5, -0.06, 0], [1, 0, 0], [0, 0, -1], 51.5, 34, { sky: 0.95 });
  return G;
}
