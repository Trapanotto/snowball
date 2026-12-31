// Bakes the snow that lies on the spruce boughs (src/props/forest/grow.js decides where), five levels of detail each, with ray traced occlusion by snow and needles.
import { mesh, refine, simplify, bakeAO, paint, save, compact, fbm3, noise3, clamp, smooth, lerp } from './sdf.mjs';
import { TYPES, growBough, snowField, along } from '../../src/props/forest/grow.js'; import { tufts, wood, Mesh } from '../../src/props/forest/mesh.js';
const t00 = Date.now(), only = process.argv[2] ? process.argv[2].split(',') : null, parts = {}, stat = [];
const asMesh = M => ({ positions: new Float32Array(M.p), index: new Uint32Array(M.i) });
for (const o of TYPES) {
  if (only && !only.includes(o.name)) continue; const b = growBough(o), s = snowField(b); if (!s.caps.length) continue; const fine = o.bare || o.round, cell = fine ? 0.0085 : 0.0125 * Math.pow(o.L / 2, 0.3); const A = fine ? 0.25 : 1;
  // settled snow: soft swellings, small lumps where clods fell from above, crumbly edge
  const f = (x, y, z) => { const d = s.f(x, y, z); return (Math.abs(d) > 0.05 ? d : d - A * (0.0100 * fbm3(x * 7.5, y * 9, z * 7.5, 3) + 0.0045 * noise3(x * 31, y * 34, z * 31) * smooth(0.02, -0.01, y - 0) + 0.0022 * noise3(x * 62, y * 62, z * 62))) * 0.55; };
  let m = mesh(f, s.lo, s.hi, cell); refine(m, f, { iterations: 2, eps: 0.003 }); m = dropCrumbs(m, fine ? 24 : 90); const full = m.index.length / 3;
  const occ = [asMesh(tufts(b, 1)), asMesh(wood(b, 1))].filter(q => q.index.length); const k = Math.pow(o.L / 2.4, 1.15), T = fine ? [260, 120, 44, 18, 8] : [2600 * k, 900 * k, 430 * k, 180 * k, 26 * k].map(v => Math.max(8, Math.round(v)));
  const up = (m, h = 0.10) => { bakeAO(m, { rays: 64, dist: 0.32, extra: occ }); }; // needles hang below, so undersides go dark by themselves
  let q = m; for (let i = 0; i < 5; i++) { q = await simplify({ positions: q.positions, normals: q.normals, index: q.index }, T[i], { error: i < 2 ? 0.05 : 0.6 }); up(q); const tx = q.positions; paint(q, 'uvh', 2, (x, y, z) => { const tt = clamp(x / (b.axis[16][0] || 1)); const a = along(b.axis, tt); return [clamp((y - a[1]) / 0.25 + 0.5), clamp(Math.abs(z - a[2]) / o.lat)]; }); parts[`${o.name}${i}`] = { positions: q.positions, normals: q.normals, index: q.index, ao: q.ao, h: q.uvh }; }
  stat.push(`${o.name}: ${full} -> ${[0, 1, 2, 3, 4].map(i => parts[o.name + i].index.length / 3).join('/')}`);
}
/** remove loose specks */
function dropCrumbs(m, minTris) { const n = m.positions.length / 3, par = new Int32Array(n).map((_, i) => i), find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; }; for (let i = 0; i < m.index.length; i += 3) { const a = find(m.index[i]); par[find(m.index[i + 1])] = a; par[find(m.index[i + 2])] = find(a); } const c = new Map(); for (let i = 0; i < m.index.length; i += 3) { const a = find(m.index[i]); c.set(a, (c.get(a) || 0) + 1); } const ix = []; for (let i = 0; i < m.index.length; i += 3) if (c.get(find(m.index[i])) >= minTris) ix.push(m.index[i], m.index[i + 1], m.index[i + 2]); return compact({ positions: m.positions, normals: m.normals, index: new Uint32Array(ix) }); }
console.log(stat.join('\n')); if (!only) await save('forest', parts); console.log('time', ((Date.now() - t00) / 1000).toFixed(1) + ' s');
