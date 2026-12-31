// The whole hut as plain vertex lists. Runs identically in the browser (to draw it) and in Node (to bake its light), so light can be stored per vertex index.
import { pack, Soup } from './kit.js'; import { buildOutside, doorLeaf, doorPose } from './outside.js'; import { buildInside } from './inside.js'; import { buildDress } from './dress.js'; import { buildKinds } from './furniture.js'; import { ITEMS } from './dims.js';
export const ATLAS_W = 512;
/** baked light volume for everything that can move: min corner, cell size, counts */
export const VOL = { o: [-7.4, 0.05, -34.2], c: [0.74, 0.62, 0.7], n: [21, 9, 50] };
/** soups of all kinds in a fixed order (their occlusion is stored back to back) */
export const kindSoups = kinds => Object.entries(kinds).flatMap(([k, q]) => ['wood', 'ware'].filter(m => q[m]).map(m => ({ kind: k, mat: m, s: q[m], q })));
/** average albedo per material, used for light bounces */
const PINE = [0.60, 0.35, 0.115];
export function buildScene() {
  const I = buildInside(); Object.assign(I, buildDress(I)); const vertexLit = [], sheetLit = [];
  vertexLit.push({ s: I.wood, albedo: PINE }, { s: I.cloth, albedo: [0.8, 0.8, 0.8], two: true }, { s: I.metal, albedo: [0.5, 0.5, 0.5] }, { s: I.paint, albedo: [1, 1, 1] }, { s: I.print, albedo: [0.4, 0.36, 0.3], eps: 0.05 }); sheetLit.push({ s: I.ceil, albedo: PINE }, { s: I.floor, albedo: PINE }, { s: I.plaster, albedo: [0.84, 0.82, 0.78] }, { s: I.mat, albedo: [0.03, 0.02, 0.015] });
  const O = buildOutside(); Object.assign(I, O); for (const [k, albedo] of [['owood', [0.55, 0.3, 0.1]], ['ometal', [0.3, 0.3, 0.3]], ['opaint', [1, 1, 1]], ['oprint', [0.3, 0.28, 0.24]]]) vertexLit.push({ s: O[k], albedo, eps: k === 'oprint' ? 0.06 : 0.006 }); sheetLit.push({ s: O.facade, albedo: [0.80, 0.80, 0.80] }, { s: O.planks, albedo: PINE }, { s: O.deck, albedo: [0.30, 0.2, 0.09] });
  const doors = [-1, 1].map(side => { const leaf = doorLeaf(side), at = {}; for (const [k, open] of [['c', 0], ['o', 1]]) { const s = at[k] = new Soup(`door${side < 0 ? 0 : 1}${k}`); s.copy(leaf, doorPose(side, open)); vertexLit.push({ s, albedo: PINE, skip: true, eps: 0.012 }); } return { side, leaf, at }; });
  const sheets = [...I.sheets, ...O.osheets]; const H = pack(sheets, ATLAS_W);
  return { I, doors, solids: [O.osnow], vertexLit, sheetLit, sheets, atlas: [ATLAS_W, H], black: [], kinds: buildKinds(), items: ITEMS };
}
