// All measures and the furnishing plan of the hut, in local metres: x right, y up, -z into the house, z = 0 facade.
import { rng } from '../../core/math.js';
export const D = {
  hw: 7.5, ow: 8.5, zi: -0.35, ze: -27, roofEnd: -28.5, deckEnd: -34, aisle: 1.9,
  ridge: 8.2, k: 0.68, eave: 3.1, hipZ: -21.1, hipK: 5.1 / 5.9, // inner roof: side slopes and the hip over the lake side
  door: { w: 2.7, h: 2.45 }, plate: 3.2, // facade: plaster up to `plate`
  oRidge: 9.25, oK: 0.505, oEaveX: 10.4, oFront: 2.15, // outer roof
  posts: [-1.5, -4.3, -7.1, -9.9, -12.7, -15.5, -18.3, -21.1, -23.9, -26.86], trusses: [-4.3, -9.9, -15.5, -21.1],
};
export const ceilY = x => D.ridge - D.k * Math.abs(x);
/** pendant lamps: [x, rim height, z] */
export const LAMP_ROWS = [[0, 2.42, -3.12, 6.0, 4], [-2.35, 2.2, -5.9, 5.75, 4], [2.35, 2.2, -7.5, 5.75, 4]]; // x, rim height, first z, spacing, count
export const PENDANTS = [...LAMP_ROWS.flatMap(([x, y, z, d, n]) => Array.from({ length: n }, (_, i) => [x, y, z - d * i])), ...[-6.7, -12.2, -17.7, -23.0].map(z => [-5.6, 2.2, z]), ...[-9.4, -14.9, -20.4].map(z => [5.6, 2.2, z]), [-5.35, 2.2, -1.0], [6.15, 2.2, -0.98]]; // the last two hang right behind the front windows
/** wall lamps indoors: [x, y, z, nx, nz] (they shine up and down the plaster) */
export const SCONCES = [];
for (const sx of [-1, 1]) for (const [a, b] of [[-4.3, -7.1], [-9.9, -12.7], [-15.5, -18.3], [-21.1, -23.9]]) { if (sx > 0 && a === -4.3) continue; const m = (a + b) / 2; for (const o of [-0.62, 0.62]) SCONCES.push([sx * 7.44, 1.92, m + o, -sx, 0]); }
for (const sx of [-1, 1]) { SCONCES.push([sx * 7.44, 1.92, -25.4, -sx, 0]); SCONCES.push([sx * 6.72, 1.92, -26.76, 0, 1]); }
/** facade lamps: [x, y, z] */
export const FRONT = { s1: [2.08, 2.18, 0.19], s2: [4.98, 2.12, 0.19], antler: [0, 6.72, 0.42], far: [-8.05, 2.5, 0.17] };
/** ground floor windows [centre x, outer width, sill y, top y], upper windows, balcony */
export const WIN = [[-3.45, 1.75, 0.66, 2.46], [3.42, 1.72, 0.66, 2.46], [6.42, 1.62, 0.70, 2.40], [-6.5, 0.74, 1.0, 1.98]];
export const UPWIN = [-4.1, -1.82, 1.68, 4.0].map(x => [x, 1.14, 4.66, 5.78]);

// ---- furnishing plan --------------------------------------------------------------------------------------------------------------
// Tables stand across the hall like in a railway carriage: long side along x, guests look up or down the hall. IN, OUT: middle of the tables at the aisle and at the wall; the free way between them is 2.9 m wide (the door never lets more than 1.5 m of snow through)
const IN = 2.62, OUT = 5.26;
const R = rng(4242); const jit = (a, b = a) => [R.range(-a, a), R.range(-b, b)];
export const ITEMS = []; // { kind, pos, yaw, tint }
export const SEATS = [];
const put = (kind, x, y, z, yaw = 0, extra = {}) => { ITEMS.push({ kind, pos: [x, y, z], yaw, ...extra }); return ITEMS.length - 1; };
const TOP = 0.76, SEAT = 0.45;
/** tableware for one guest: place in front of him; dir = +1 guest sits on the +z side */
function cover(x, z, dir, level) {
  const t = TOP, o = -dir; const [jx, jz] = jit(0.03); const pz = z + dir * 0.20;
  if (level > 0.25) put(R.pick(['plateA', 'plateB', 'plateC']), x + jx, t, pz + jz * 0.5, dir > 0 ? R.range(-0.4, 0.4) : Math.PI + R.range(-0.4, 0.4)); else if (level > 0.12) put('board', x + jx, t, pz, R.range(-0.3, 0.3) + (dir > 0 ? 0 : Math.PI));
  if (level > 0.2) put('cutlery', x + 0.2 * dir + jx, t, pz + jz, dir > 0 ? R.range(-0.12, 0.12) : Math.PI + R.range(-0.12, 0.12));
  put(R.pick(level > 0.6 ? ['mug', 'mug', 'glass', 'wine'] : ['mug', 'glass']), x - 0.2 * dir * (R() < 0.75 ? -1 : 1) + jx, t, z + dir * 0.05 + jz + o * 0.03, R.range(-3, 3));
}
const ROWS = [-5.35, -8.05, -10.75, -13.4, -16.1, -18.8, -21.45, -24.1, -2.72];
const guests = { // row: [ [table x, seat x offset, side(+1 = +z side, looks to the lake), who sits here in the film (guestN)], ... ]. Whoever passes close to the camera there sits right at the aisle
  8: [[-IN, -0.35, -1, 14], [IN, 0.45, -1, 12]], 0: [[IN, -0.75, -1, 22], [IN, -0.72, 1, 3], [-IN, -0.2, -1, 10]], 1: [[IN, -0.75, -1, 0], [-IN, -0.3, 1, 17], [OUT, -0.2, -1, 18]], 2: [[-IN, 0.75, -1, 1], [-IN, 0.02, -1, 19], [IN, 0.3, -1, 20], [IN, 0.05, 1, 15]], 3: [[IN, -0.75, -1, 2], [-OUT, 0.1, -1, 13], [-IN, -0.35, 1, 21]],
  4: [[IN, 0.35, -1, 11]], 5: [[IN, -0.75, -1, 5], [-IN, 0.25, -1, 16]], 6: [[IN, -0.75, -1, 4], [IN, -0.1, 1, 6]], 7: [[-IN, 0.78, -1, 7], [-IN, 0.14, -1, 8], [IN, -0.72, 1, 9]],
}, CHAIRS = [[1, -1], [2, 1], [5, -1], [0, 1], [7, 1], [8, -1]]; // [row, side of the aisle]: chairs instead of a bench on the +z side
ROWS.forEach((z0, r) => {
  for (const cx of [-OUT, -IN, IN, OUT]) {
    if ((cx > 5 && r === 0) || (Math.abs(cx) > 5 && r === 8)) continue; // counter and stove stand here
    const [jx, jz] = jit(0.035); const x = cx + jx, z = z0 + jz, yaw = R.range(-0.014, 0.014), near = Math.abs(cx) < 4; const L = near ? 2.3 : 2.2;
    put('table', x, 0, z, yaw + (R() < 0.5 ? Math.PI : 0), { L }); const mine = (guests[r] || []).filter(g => g[0] === cx);
    for (const dir of [1, -1]) { // dir +1: bench on the +z side, guests look towards -z
      const chairs = near && dir > 0 && CHAIRS.some(([a, b]) => a === r && b === Math.sign(cx)); const bz = z + dir * 0.67, by = dir > 0 ? 0 : Math.PI;
      if (chairs) for (const o of [-0.72, 0, 0.72]) { const taken = mine.some(g => g[2] === dir && Math.abs(g[1] - o) < 0.34); put('chair', x + o + R.range(-0.03, 0.03), 0, bz + dir * (taken ? 0.02 : R.range(-0.06, 0.16)), by + R.range(-0.16, 0.16)); }
      else put(dir > 0 || (r * 7 + (cx > 0 ? 3 : 0) + (near ? 1 : 0)) % 3 === 0 ? 'benchBack' : 'bench', x + R.range(-0.03, 0.03), 0, bz + dir * R.range(0, 0.04), by + R.range(-0.012, 0.012));
    }
    for (const g of mine) { let sx = x + g[1]; if (g[2] > 0 && near && CHAIRS.some(([a, b]) => a === r && b === Math.sign(cx))) sx = x + Math.round(g[1] / 0.72) * 0.72; SEATS.push({ pos: [sx, 0, z + g[2] * 0.68], yaw: g[2] > 0 ? 0 : Math.PI, who: g[3] }); cover(sx, z, g[2], 0.3 + R() * 0.7); }
    // things in the middle of the table: candle, menu, bread, salt; a few left-overs of guests who are gone
    put('candle', x + R.range(-0.25, 0.25), TOP, z + R.range(-0.05, 0.05), R.range(-3, 3)); if (R() < 0.75) put('menu', x + R.sign() * R.range(0.42, 0.85), TOP, z + R.range(-0.12, 0.12), R.range(-0.9, 0.9)); if (R() < 0.55) put('basket', x + R.range(-0.7, 0.7), TOP, z + R.range(-0.06, 0.06), R.range(-1, 1)); if (R() < 0.7) put('cruet', x + R.range(-0.4, 0.4), TOP, z + R.sign() * R.range(0.08, 0.16), R.range(-3, 3));
    const spare = near ? [-0.8, 0.8] : [-0.6, 0.55]; for (const o of spare) for (const dir of [1, -1]) if (R() < (near ? 0.42 : 0.3) && !mine.some(g => g[2] === dir && Math.abs(g[1] - o) < 0.45)) cover(x + o, z, dir, R() * 0.8);
  }
});
// terrace: two heavy sets, seen in the last second before the gate
for (const [x, z, y] of [[3.6, -29.7, 0.03], [-3.75, -29.9, -0.04]]) { put('table', x, 0, z, y, { L: 2.3, wet: true }); put('bench', x, 0, z + 0.7, y, { wet: true }); put('bench', x, 0, z - 0.7, y + Math.PI, { wet: true }); }
SEATS.push({ pos: [-3.2, 0, -29.2], yaw: 0, who: 23 }, { pos: [-1.86, 0, -20.08], yaw: Math.PI + 0.12, who: 24, up: 'standLean' }, { pos: [-4.75, 0, -26.15], yaw: -0.55, who: 25, up: 'standMug' }); // up: on their feet
// ski helmets, goggles still around them, on the tables of those who come straight from the piste
{ const free = (x, z) => !ITEMS.some(i => i.pos[1] > 0.5 && Math.hypot(i.pos[0] - x, i.pos[2] - z) < 0.25); for (const [kind, r, cx, yaw] of [['helmetA', 3, -OUT, 2.7], ['helmetB', 3, -IN, -0.5], ['helmetA', 2, IN, 0.7], ['helmetB', 0, -IN, 2.3], ['helmetA', 7, IN, 3.6], ['helmetB', 6, IN, -2.6]]) for (let i = 0; i < 60; i++) { const x = cx + R.range(-0.95, 0.95), z = ROWS[r] + R.range(-0.2, 0.2); if (free(x, z)) { put(kind, x, TOP, z, yaw); break; } } }
export const WAITER = [[-1.35, -23.6], [-1.3, -19.2], [-1.45, -14.6], [-1.3, -10.2], [-1.45, -6.6]];
/** solid data for physics: half sizes, mass in kg, ball radius that smashes it */
export const PHYS = { table: { half: [1.15, 0.39, 0.4], mass: 48, smash: 0.62 }, benchBack: { half: [1.15, 0.47, 0.22], mass: 22, smash: 0.5 }, bench: { half: [1.15, 0.23, 0.18], mass: 15, smash: 0.42 }, chair: { half: [0.22, 0.45, 0.23], mass: 6, smash: 0.3 }, plateA: { half: [0.14, 0.03, 0.14], mass: 0.9, smash: 0.1 }, plateB: { half: [0.14, 0.03, 0.14], mass: 0.9, smash: 0.1 }, plateC: { half: [0.14, 0.04, 0.14], mass: 0.9, smash: 0.1 }, board: { half: [0.17, 0.02, 0.1], mass: 0.6, smash: 0.1 }, cutlery: { half: [0.05, 0.006, 0.11], mass: 0.12, smash: 0.1 }, mug: { half: [0.065, 0.08, 0.05], mass: 1.1, smash: 0.1 }, glass: { half: [0.035, 0.07, 0.035], mass: 0.4, smash: 0.1 }, wine: { half: [0.04, 0.1, 0.04], mass: 0.3, smash: 0.1 }, candle: { half: [0.045, 0.06, 0.045], mass: 0.3, smash: 0.1 }, menu: { half: [0.075, 0.1, 0.05], mass: 0.1, smash: 0.1 }, basket: { half: [0.11, 0.05, 0.08], mass: 0.4, smash: 0.1 }, cruet: { half: [0.06, 0.06, 0.03], mass: 0.4, smash: 0.1 }, helmetA: { half: [0.12, 0.085, 0.15], mass: 0.5, smash: 0.1 }, helmetB: { half: [0.12, 0.085, 0.15], mass: 0.5, smash: 0.1 } };
