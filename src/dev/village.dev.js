// Look-dev for src/props/village.js. URL: set=barn (hero, default) | row (every house) | far (the hamlet of f_23.00) | props (small things) | none (empty stage, for timing). look=scheune: graded like the barn jump in the game. Cameras are named after the reference frames.
import * as THREE from 'three/webgpu';
import { createVillage, HAMLET } from '../props/village.js';
import { snowPropMaterial } from '../core/materials.js';
import { noise2, smooth } from '../core/math.js';
const Q = new URLSearchParams(location.search), set = Q.get('set') || 'barn';
const c = (o, pos, look, fov) => ({ o, pos, look, fov }); // o = z of the object the camera belongs to
const CAMS = {
  barn: { f2475: c(-34, [0.1, 6.1, 9.6], [0, 5.35, 0], 92), f2450: c(-34, [0, 5.4, 16], [0, 5.3, 0], 80), f2400: c(-34, [2, 4.6, 26], [0, 3.6, 0], 80), front: c(-34, [1.5, 1.7, 13], [0, 2.6, 5], 55), door: c(-34, [0.4, 1.6, 9], [-0.6, 1.5, 5.3], 55), wood: c(-34, [0.6, 2.2, 7.6], [0.2, 2.6, 5.3], 50), eave: c(-34, [6.2, 1.7, 9.5], [4.2, 2.2, 3.5], 60), roof: c(-34, [0.8, 7.4, 8.4], [0, 5.4, 0], 80), ridge: c(-34, [0.3, 6.9, 5.2], [-0.6, 5.7, 1.5], 60), side: c(-34, [15, 2.4, 9], [2, 2.2, 0], 55), barnL0: c(-34, [60, 3, 45], [0, 3, 0], 12.6), barnL1: c(-34, [65, 3, 48.7], [0, 3, 0], 11.7) },
  row: { small: c(-30, [5, 1.7, 9.5], [0, 2.0, 1], 55), smallSide: c(-30, [-8, 1.8, 5.5], [-1.5, 1.8, 0], 60), hut: c(-56, [3.5, 1.7, 7.5], [0, 1.9, 1], 55), hutClose: c(-56, [0.8, 1.6, 4.4], [-0.3, 1.5, 2], 55), farm: c(-88, [6, 1.8, 18], [0, 4.0, 4], 60), farmClose: c(-88, [1.6, 1.7, 10.5], [-0.8, 3.0, 5], 65), farmWin: c(-88, [-2.4, 1.7, 7.8], [-3, 1.65, 5], 50), farmRoof: c(-88, [7, 11, 14], [0, 6.5, 2], 60), kiosk: c(-116, [2.2, 1.6, 6], [0, 1.6, 1], 55), kioskClose: c(-116, [0.4, 1.6, 3.6], [-0.1, 1.55, 1], 55) },
  far: { f2300: c(-62, [0, 1.9, 54], [-1.5, 0.6, 0], 74), mid: c(-62, [-3, 2.2, 38], [-3, 2.6, 0], 50), zoom: c(-62, [2, 1.9, 56], [-4, 3, 0], 30), farm: c(-84, [26, 3, 34], [37, 4.6, 0], 45) },
  props: { fence: c(-20, [1.2, 1.5, 4.2], [-0.5, 0.6, 0], 60), fenceClose: c(-20, [-2.4, 1.1, 2.0], [-3.0, 0.7, 0], 55), pile: c(-26, [1.8, 1.4, 3.6], [0, 0.6, 0], 50), sled: c(-32, [1.6, 1.2, 2.4], [0, 0.3, 0], 50), trough: c(-38, [1.8, 1.4, 3.0], [0, 0.5, 0], 50), shrine: c(-44, [1.0, 1.6, 3.4], [0, 1.4, 0], 50), sign: c(-50, [0.8, 1.6, 3.2], [0, 1.5, 0], 50), lampPost: c(-56, [1.6, 1.7, 6.5], [0, 2.1, 0], 55), all: c(-38, [7, 2.4, 17], [0, 0.8, 0], 60) },
};
CAMS.none = { ...CAMS.barn, ...CAMS.far };
/** the test slope is flat: snow hill behind the hamlet and the bank in front of it, as at the lake */
function hill(ctx, x, z, rx, rz, h, seed = 1, n = 72) {
  const g = new THREE.PlaneGeometry(2, 2, n, n).rotateX(-Math.PI / 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const u = p.getX(i), v = p.getZ(i), X = x + u * rx, Z = z + v * rz, d = Math.hypot(u, v); p.setXYZ(i, X, ctx.groundAt(X, Z) - 0.3 + (h + 0.3) * smooth(1, 0.15, d) * (0.85 + 0.35 * noise2(X * 0.16 + seed, Z * 0.2)) + 0.1 * noise2(X * 0.6, Z * 0.7 + seed) * smooth(1, 0.7, d), Z); }
  g.computeVertexNormals(); const m = new THREE.Mesh(g, hill.mat ??= snowPropMaterial(ctx, { scale: 1.6, clump: 0.12, name: 'dev:hill' })); m.receiveShadow = true; ctx.scene.add(m);
}
/** look=scheune | finale | <exposure>: the grading these sections have in the game, so that tones are judged as the player sees them */
const LOOK = { scheune: { exposure: 2.35, sat: 0.66, white: [1, 0.97, 0.85], amb: [1.2, 1.19, 1.05] }, finale: { exposure: 1.12, sat: 0.9, white: [0.95, 1.06, 1], amb: [1, 1.12, 1.07], dome: [0.66, 0.68, 0.74] } };
export function gameLook(ctx, name = Q.get('look')) { if (!name) return; const g = LOOK[name] || { exposure: +name }, U = ctx.gfx.u; U.exposure.value = g.exposure; if (g.sat) U.sat.value *= g.sat; if (g.white) U.warmTint.value.multiply(new THREE.Vector3(...g.white)); if (g.amb) ctx.atmo.u.amb.value.set(...g.amb); if (g.dome) ctx.atmo.u.skyGain.value.set(...g.dome); }
export async function setup(ctx) {
  gameLook(ctx);
  if (set !== 'none') {
    const t = performance.now(), v = await createVillage(ctx); window.__village = v; v.ms = performance.now() - t; const put = (k, x, z, yaw = 0, o = {}) => v.kinds[k] && v.place(k, x, (o.y ?? ctx.groundAt(x, z)) - (o.sink ?? 0), z, { yaw, seed: o.seed ?? 1, scale: o.scale ?? 1 });
    if (set === 'barn') put('barn', 0, -34);
    if (set === 'row') { put('barnSmall', 0, -30); put('hayHut', 0, -56); put('farmhouse', 0, -88); put('kiosk', 0, -116); }
    if (set === 'far') { hill(ctx, 14, -92, 46, 24, 6.4, 3); hill(ctx, 4, -47, 15, 6, 1.25, 5); hill(ctx, -22, -48, 14, 5, 0.6, 8); for (const [k, x, z, o] of HAMLET) put(k, x + 2.2, z - 60, o.yaw, { ...o, sink: -(o.rise || 0) }); put('farmhouse', 38, -84, -0.6, { sink: -1 }); for (let i = 0; i < 5; i++) put('fence', 13.5 + i * 3, -60 + i * 0.8, -0.26, { seed: i }); }
    if (set === 'props') { for (let i = 0; i < 6; i++) put('fence', -7.5 + i * 3, -20, 0, { seed: i }); put('woodpile', 0, -26); put('sled', 0, -32); put('trough', 0, -38); put('shrine', 0, -44); put('signpost', 0, -50); put('lampPost', 0, -56); }
  }
  if (set === 'row') for (const [k, z] of [['barnSmall', -30], ['hayHut', -56], ['farmhouse', -88], ['kiosk', -116]]) for (const l of [0, 1]) { const K = window.__village.kinds[k], d = K.lod + (l ? 1 : -5); CAMS.row[k + 'L' + l] = c(z, [d * 0.8, 2.2, d * 0.6], [0, K.size[1] * 0.45, 0], 2 * Math.atan(K.size[0] * 0.75 / d) * 57.3); } // just before and just after the switch
  const cams = {}; for (const [k, q] of Object.entries(CAMS[set])) { const y = ctx.groundAt(0, q.o); cams[k] = { pos: [q.pos[0], q.pos[1] + y, q.pos[2] + q.o], look: [q.look[0], q.look[1] + y, q.look[2] + q.o], fov: q.fov }; } return { cams };
}
