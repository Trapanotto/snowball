// Look-dev of the alpine restaurant. dev.html?m=hut&ground=0&cam=<name>
// cams f1740 f1800 f1850 f1890 f1975 f2075 f2110 = the frames of the clip, inside169 = landscape hall, the rest are close-ups.
// doors=0..1 people=0 trail=0 hut=0 exp=<exposure> r=<ball radius>
import * as THREE from 'three/webgpu';
import { createHut } from '../props/hut.js'; import { Ball } from '../ball/ball.js';
const Q = new URLSearchParams(location.search), num = (k, d) => (Q.has(k) ? +Q.get(k) : d);
export async function setup(ctx) {
  const t0 = performance.now(), hut = Q.get('hut') === '0' ? null : await createHut(ctx); console.warn('hut created in', (performance.now() - t0).toFixed(0), 'ms');
  if (hut) { hut.place(0, 0, 0, 0); hut.show?.('inside'); ctx.lf.paint(-64, 64, (x, s) => hut.lightAt(x, -s, [])); }
  if (ctx.terrain === undefined) ground(ctx);
  const ball = new Ball(ctx.detail), bp = new THREE.Vector3(); ctx.scene.add(ball.group); const folk = hut && Q.get('people') !== '0' ? await guests(ctx, hut) : [];
  // [camera, look, fov, ball z, zone: 0 in front | 1 hall | 2 terrace, ball radius]
  const pitch = (x, y, z, deg, fov, bz, k, r = 0.55) => [[x, y, z], [x, y - Math.tan(deg * Math.PI / 180) * 10, z - 10], fov, bz, k, r];
  const cams = {
    f1740: pitch(0, 5.6, 24, 24, 92, 19.6, 0, 0.95), f1800: pitch(0.15, 3.1, 13.8, 25, 92, 9.4, 0, 0.8), f1850: pitch(0.1, 1.3, 5.4, 17, 92, 2.5, 0), f1890: pitch(0, 1.35, -1.15, 20, 92, -4.3, 1), f1975: pitch(0, 1.3, -13.2, 16.3, 92, -16.6, 1), f2075: pitch(0, 1.35, -25.9, 14, 92, -30.2, 1, 0.6), f2110: pitch(0, 1.3, -30.6, 14, 92, -34.6, 2, 0.6),
    inside169: [[0.2, 1.35, -3.4], [0, 1.02, -14], 62, -7.4, 1, 0.55], front169: [[1.2, 1.7, 13], [0, 2.7, 0], 56, 8, 0, 0.8],
    facade: [[2.5, 1.7, 8], [0.5, 3.0, 0], 60, 5, 0], gable: [[1.5, 2.2, 7], [0, 6, 0], 60, 5, 0], detail: [[3.2, 1.5, 3.2], [1.2, 1.4, 0], 60, 9, 0], left: [[-3.4, 1.6, 5.5], [-6, 1.3, 0], 64, 9, 0], right: [[4.2, 1.6, 6.2], [6.4, 1.3, 0], 64, 9, 0],
    terrace: [[1.5, 1.6, -27.5], [-2, 0.4, -34], 64, -40, 2], roof: [[0, 1.5, -8], [0.4, 5, -13], 70, -12, 1], bar: [[0.2, 1.5, -2.3], [6.4, 1.15, -3.3], 62, -9, 1], stove: [[0.6, 1.5, -2.1], [-6.6, 1.15, -3.9], 62, -9, 1], table: [[-1.55, 1.42, -4.4], [-3.3, 0.7, -5.6], 52, -9, 1], table2: [[1.5, 1.15, -9.9], [3.1, 0.75, -10.9], 46, -13, 1], floor: [[0.3, 0.9, -8.2], [0, 0, -10.2], 60, -12.6, 1], hip: [[0, 1.6, -15.5], [0, 4.2, -24], 70, -20, 1],
  };
  const zones = [[1.34, 0.9, [1, 1.1, 0.9], [-1.45, 0.33], 0], [hut?.exposure ?? 2.1, 1, [1, 1, 1], hut ? [hut.key.az, hut.key.el] : [0.5, 1], 1], [1.5, 0.95, [1, 1.1, 1.05], [-1.45, 0.33], 1]]; let cur = null, bz0 = 9;
  const pick = () => { const c = ctx.camera.position; let best = null, bd = 1e9; for (const v of Object.values(cams)) { const d = Math.hypot(v[0][0] - c.x, v[0][1] - c.y, v[0][2] - c.z); if (d < bd) { bd = d; best = v; } } return best; };
  return { cams: Object.fromEntries(Object.entries(cams).map(([k, [pos, look, fov]]) => [k, { pos, look, fov }])), hut, ball, folk, update(dt) {
    const v = pick(), rb = num('r', v[5] || 0.55), [ex, sat, white, key, open] = zones[v[4]]; bp.set(0, rb, v[3]); ball.set(bp, rb); if (cur !== v) { cur = v; bz0 = 14; } if (Q.get('trail') !== '0') for (let i = 0; i < 24 && bz0 > v[3]; i++) { const z = bz0 - 0.3; if (Math.abs(z - v[3]) < 22) { if (z > 5 || z < -34) ctx.trail.stamp(0, bz0, 0, z, rb * 0.52, rb * 0.17, rb * 0.05); else ctx.trail.stamp(0, bz0, 0, z, rb * 0.42, 0.012, 0); } bz0 = z; } // the ball's track, like in the game
    const u = ctx.gfx.u; u.exposure.value = num('exp', ex); u.sat.value = sat; u.warmTint.value.set(...white); ctx.atmo.setKey(...key); if (hut) { hut.doors(num('doors', open)); hut.update(dt, ctx.camera); } for (const a of folk) a.update(dt);
  } };
}
/** guests on the seats: the real people if their files are there, capsules otherwise */
async function guests(ctx, hut) {
  const out = []; try {
    const [{ Rig, Actor }, { HUMAN }, POSES, { loadAtlas, humanMaterial }, { assemble }, { TYPES }] = await Promise.all([import('../actors/rig.js'), import('../actors/human/spec.js'), import('../actors/human/poses.js'), import('../actors/human/material.js'), import('../actors/human/parts.js'), import('../actors/human/types.js')]);
    const [lib, atlas] = await Promise.all([ctx.loadMeshes('humans'), loadAtlas('humans_map')]), rig = new Rig(HUMAN), m = humanMaterial(ctx, atlas, lib.meta), cache = {};
    const add = (type, pose, [x, y, z], yaw) => { const g = (cache[type] ??= assemble(lib, TYPES[type].parts, 0)); const a = new Actor(rig, { lods: [{ geometry: g, material: m }], clips: { p: { fn: P => POSES[pose](P) } } }); for (const b of HUMAN.bones) if (b.half) { const o = a.bones[b.name], src = a.bones[b.half]; o.updateMatrix = function () { this.quaternion.identity().slerp(src.quaternion, 0.5); THREE.Object3D.prototype.updateMatrix.call(this); }; } a.root.position.set(x, y, z); a.root.rotation.y = yaw; a.play('p'); ctx.scene.add(a.root); out.push(a); };
    hut.seats.forEach((s, i) => add('guest' + ((i * 5 + 3) % 8), 'SIT', s.pos, s.yaw)); add('waiter', POSES.CARRY ? 'CARRY' : 'HANG', [-1.35, 0, -19.5], Math.PI);
  } catch (e) { console.warn('people: capsules instead,', e.message); const { stubHuman } = await import('../actors/stub.js'); hut.seats.forEach((s, i) => { const a = stubHuman([0x20242c, 0x7a1810, 0x2c3a2c, 0x111318][i % 4]); a.root.position.set(s.pos[0], -0.4, s.pos[2]); a.root.rotation.y = s.yaw; a.play?.('stand'); ctx.scene.add(a.root); out.push(a); }); }
  return out;
}
/** level snow around the footprint of the hut, shaped like the game shapes its terrain */
function ground(ctx) {
  const N = 180, L = 120, g = new THREE.PlaneGeometry(L, L, N, N); g.rotateX(-Math.PI / 2); const p = g.attributes.position, S = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }; const n2 = (x, z) => Math.sin(x * 0.9 + Math.sin(z * 0.7)) * Math.cos(z * 1.1 + 0.5 * Math.sin(x * 1.3));
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.abs(x); let y = -0.03 + 0.05 * n2(x / 3, z / 3) + 0.02 * n2(x, z) + 0.55 * S(8.4, 10.5, a) * S(3, -2, z); if (z < 5.5 && z > -34.4 && a < 8.9) y = -0.42; if (z < -34.4) y = -0.12 - 0.88 * S(-34.4, -41, z); p.setY(i, y); }
  g.computeVertexNormals(); g.setAttribute('surf', new THREE.BufferAttribute(new Float32Array(p.count * 4).map((_, i) => [0.12, 0.35, 0.25, 0][i % 4]), 4)); const m = new THREE.Mesh(g, ctx.snow); m.receiveShadow = true; ctx.scene.add(m);
}
