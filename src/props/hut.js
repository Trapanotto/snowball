// The alpine restaurant the ball rolls through. Local frame: origin = middle of the door threshold, y = 0 floor, -Z leads into the house.
// Geometry is built from code (hut/inside, outside, dress, furniture), all light on it is path traced offline (tools/sculpt/hut_bake.mjs -> public/mesh/hut_light.bin).
// After any change to the geometry run: node tools/sculpt/hut_bake.mjs 1 6
import * as THREE from 'three/webgpu';
import { attribute, mix } from 'three/tsl';
import { smooth, clamp } from '../core/math.js'; import { snowPropMaterial } from '../core/materials.js';
import { buildScene } from './hut/scene.js'; import { loadLight } from './hut/baked.js'; import { makeWood } from './hut/wood.js'; import { makePrints } from './hut/prints.js'; import { Items } from './hut/items.js'; import { Soup } from './hut/kit.js';
import { D, FRONT, WIN, LAMP_ROWS, ITEMS, SEATS, WAITER, PHYS } from './hut/dims.js';
import { U, woodMaterial, plasterMaterial, plainMaterial, shadeMaterial, bulbMaterial, floorMaterial, paintMaterial, printMaterial, matMaterial, deckMaterial, needleMaterial, iceMaterial, glowMaterial, cardMaterial, decode } from './hut/mats.js';
export { U as hutUniforms };

const SWING = 1.72; // radians from closed to fully open
const doorPose = (m, side, a) => m.makeRotationY(side * a * SWING).setPosition(side * -1.345, 0, -0.045); // side 1 hangs on the left jamb

export async function createHut(ctx) {
  const light = await loadLight(), W = makeWood(ctx.renderer), B = buildScene(), I = B.I, group = new THREE.Group(); group.name = 'hut'; ctx.scene.add(group);
  const zone = { front: [], roof: [], hall: [], deco: [], back: [] }; // what can be hidden together
  const put = (geometry, mat, name, where, order) => { const m = new THREE.Mesh(geometry, mat); m.name = 'hut:' + name; m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = order; group.add(m); zone[where].push(m); return m; };
  const geo = soup => { const g = soup.geometry(B.atlas), b = light.verts4(soup.name); if (b) { if (b.length !== g.attributes.position.count * 4) console.error('hut: baked light is out of date for', soup.name); g.setAttribute('bake', new THREE.BufferAttribute(b, 4, true)); } return g; };
  const mesh = (soup, mat, where, order = 3) => put(geo(soup), mat, soup.name, where, order);
  const both = (soup, mat, order = 1) => { const [a, b] = cut(geo(soup), -10); put(a, mat, soup.name, 'front', order); if (b) put(b, mat, soup.name + 'Back', 'back', 3); };

  // --- hall
  const prints = makePrints(), map = light.map;
  mesh(I.wood, woodMaterial(ctx, W, { name: 'hutTimber' }), 'hall'); mesh(I.ceil, woodMaterial(ctx, W, { lightMap: map, name: 'hutBoards' }), 'hall'); mesh(I.plaster, plasterMaterial(ctx, { lightMap: map }), 'hall'); mesh(I.floor, floorMaterial(ctx, W, map), 'hall'); mesh(I.mat, matMaterial(ctx, map), 'hall', 2); mesh(I.shade, shadeMaterial(ctx), 'hall', 2); mesh(I.bulbs, bulbMaterial(), 'hall', 2);
  mesh(I.cloth, plainMaterial(ctx, { rough: 0.95, two: true, name: 'hutCloth' }), 'deco'); mesh(I.metal, plainMaterial(ctx, { rough: 0.35, metal: 0.85, name: 'hutMetal' }), 'deco'); mesh(I.paint, paintMaterial(ctx), 'deco'); mesh(I.print, printMaterial(ctx, prints), 'deco');
  // --- outside: parts that exist on both ends of the house are cut in two, so the half behind the camera costs nothing
  mesh(I.facade, plasterMaterial(ctx, { lightMap: map, sky: U.skyWall, lamps: [FRONT.s1, FRONT.s2], name: 'hutFacade' }), 'front', 1); both(I.planks, woodMaterial(ctx, W, { lightMap: map, inside: false, name: 'hutPlanks' })); both(I.owood, woodMaterial(ctx, W, { inside: false, name: 'hutOldWood' })); both(I.ometal, paintMaterial(ctx, { inside: false, name: 'hutIron' })); mesh(I.opaint, paintMaterial(ctx, { inside: false, name: 'hutStone' }), 'front', 1); mesh(I.oprint, printMaterial(ctx, prints, false), 'front', 1);
  both(I.deck, deckMaterial(ctx, W, map), 2); mesh(I.glow, glowMaterial(), 'front', 1); mesh(I.green, needleMaterial(), 'front', 1); mesh(I.ice, iceMaterial(ctx), 'front', 1);
  { const m = snowPropMaterial(ctx, { scale: 0.8, clump: 0.42, soft: 0.45, name: 'hutSnow' }); const [roof, rest] = cut(geo(I.osnow), 3.02, 1), [a, b] = cut(rest, -10); put(roof, m, 'roofSnow', 'roof', 4); put(a, m, 'snow', 'front', 1); put(b, m, 'snowBack', 'back', 3); }
  // --- door leaves carry two bakes, shut and open
  const doorMat = woodMaterial(ctx, W, { inside: false, name: 'hutDoor', E: decode(mix(attribute('bake', 'vec4').xyz, attribute('bakeOpen', 'vec4').xyz, U.door), U.skyWood) });
  const leaves = B.doors.map(({ side, leaf }, i) => { const g = leaf.geometry(); g.setAttribute('bake', new THREE.BufferAttribute(light.verts4(`door${i}c`), 4, true)); g.setAttribute('bakeOpen', new THREE.BufferAttribute(light.verts4(`door${i}o`), 4, true)); const m = put(g, doorMat, 'door' + i, 'front', 1); m.castShadow = true; return { side, m, a: 0, v: 0, hit: false }; });
  const poseDoors = () => { for (const l of leaves) { doorPose(l.m.matrix, l.side, l.a); l.m.matrixWorldNeedsUpdate = true; } U.door.value = clamp((leaves[0].a + leaves[1].a) / 2); };
  const doors = open => { for (const l of leaves) { l.a = open; l.v = 0; l.hit = false; } poseDoors(); };
  const items = new Items(ctx, group, B, light, W); const cards = put(windowCards().geometry(), cardMaterial(), 'cards', 'front', 1);

  // --- real lights for everything that is not baked (ball, people) and halos; both stay out of the way while the hut is hidden
  const P = (p, power, range, color, halo = 0, size = 1) => ({ p, w: new THREE.Vector3(0, -1e4, 0), l: ctx.lamps.add({ pos: new THREE.Vector3(0, -1e4, 0), power, range, color }), g: halo ? ctx.glows.add([0, -1e4, 0], [1, 0.60, 0.24], size, halo) : null });
  const lamps = [P([FRONT.s1[0], FRONT.s1[1] - 0.05, FRONT.s1[2] + 0.12], 0.38, 8, [1, 0.53, 0.2], 0.12, 0.45), P([FRONT.s2[0], FRONT.s2[1] - 0.05, FRONT.s2[2] + 0.12], 0.38, 8, [1, 0.53, 0.2], 0.12, 0.45), P([FRONT.antler[0], FRONT.antler[1] + 0.05, FRONT.antler[2] + 0.2], 0.9, 13, [1, 0.46, 0.16], 0.10, 1.5)];
  for (const [x, y, z0, dz, n] of LAMP_ROWS) for (let k = 0; k < n; k++) lamps.push(P([x, y - 0.05, z0 - dz * k], 0.40, 6.5, [1, 0.47, 0.16], 0.09, 0.7)); for (const x of [-3.4, 3.4]) lamps.push(P([x, 2.4, -27.4], 0.8, 8, [1, 0.52, 0.17]));
  const light3 = on => { for (const q of lamps) { if (on) q.w.set(...q.p).applyMatrix4(group.matrixWorld); else q.w.set(0, -1e4, 0); q.l.pos.copy(q.w); q.g?.set(q.w); } };

  let mode = 'hidden', detail = -1; const cam = new THREE.Vector3(0, 1.5, 60), inv = new THREE.Matrix4(); const vis = (list, on) => { for (const m of list) m.visible = on; };
  /** hides what cannot be seen from here; z = camera in hut space */
  const cull = () => {
    const z = cam.z, d = mode === 'far' ? 0 : mode === 'near' ? (z > 60 ? 0 : z < 42 ? 2 : 1) : z > -1.7 ? 2 : z > -29.5 ? 3 : 4; const lit = mode === 'far' ? 1 : smooth(24, 58, z); U.cards.value = lit; cards.visible = d < 3 && lit > 0.01; if (d === detail) return; detail = d; // 0 facade only, 1 hall behind the windows, 2 + everything on the tables, 3 inside (past the open door leaves), 4 out on the terrace
    vis(zone.front, d < 3); vis(zone.roof, d < 3); vis(zone.hall, d === 1 || d === 2 || d === 3); vis(zone.deco, d === 2 || d === 3); vis(zone.back, d > 1); items.show(d === 0 ? 0 : d === 1 ? 1 : 2);
  };
  const show = m => { mode = m; group.visible = m !== 'hidden'; if (group.visible) { detail = -1; cull(); } light3(group.visible); };
  doors(0); show('inside');

  return {
    group, B, light, items, show, doors,
    /** 0..1: how bright the lamps look to the camera, which closes its eye for the evening outside */
    dim(k) { U.lamp.value = 1.9 * k; },
    /** the ball bursts the shut door open: call once when it is about 1 m away, speed in m/s */
    breakDoor(speed = 10) { for (const l of leaves) l.v = Math.max(l.v, clamp(speed, 5, 30) * (l.side > 0 ? 0.62 : 0.56)); },
    place(x, y, z, yaw = 0) { group.position.set(x, y, z); group.rotation.y = yaw; group.updateMatrixWorld(true); inv.copy(group.matrixWorld).invert(); U.yaw.value.set(Math.cos(yaw), Math.sin(yaw)); light3(group.visible); },
    update(dt, camera) {
      U.cam.value.copy(cam.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inv)); if (mode !== 'hidden') cull(); let moving = false;
      for (const l of leaves) if (l.v !== 0) { // flies open, bangs against the wall, swings back a little and stays open: the camera follows right behind the ball
        moving = true; if (l.hit) l.v += (0.96 - l.a) * 38 * dt; l.v *= Math.exp(-(l.hit ? 5.5 : 1.1) * dt); l.a += l.v * dt; if (l.a > 1.04) { l.a = 1.04; l.v *= -0.38; l.hit = true; } if (l.hit && Math.abs(l.v) < 0.03 && Math.abs(l.a - 0.96) < 0.02) l.v = 0;
      }
      if (moving) poseDoors();
    },
    colliders: colliders(), seats: SEATS, waiterPath: WAITER, furniture: furniture(), setFurniture: (i, m) => items.set(i, m), resetFurniture: () => items.reset(),
    key: { az: 0.5, el: 1.05 }, exposure: 2.1, lightAt,
  };
}

/** Light plan for things the bake does not cover: [flood 0..2, tint, sky, warm]. Dusk outside, a warm glow near the lit front, warm room, then blue again beyond the terrace. */
export function lightAt(x, z, o) {
  const s = -z, a = Math.abs(x), room = smooth(8.7, 7.9, a), indoors = room * smooth(-0.6, 1.0, s) * smooth(30.5, 26.0, s), leave = smooth(26.5, 36.5, s); // leave: 0 in the hall .. 1 at the gate
  const near = 0.035 + 0.085 * smooth(-15, -2, s) * smooth(15, 5, a), porch = room * (1 - leave) * smooth(26, 27, s);
  o[0] = 0.12 * room * smooth(-0.4, 1.0, s) * (1 - smooth(26.5, 34, s)); o[1] = 0.25; o[2] = 1 - 0.92 * indoors - 0.32 * porch * (1 - indoors); o[3] = Math.max(s < 0 ? near : 0.03, 0.50 * indoors, 0.62 * porch); return o;
}

/** same vertices, two index lists: triangles whose coordinate `axis` lies above / below v. Each part gets its own bounds, so the renderer can cull it. */
function cut(g, v, axis = 2) {
  const p = g.attributes.position.array, I = g.index.array, L = [[], []]; for (let i = 0; i < I.length; i += 3) L[(p[I[i] * 3 + axis] + p[I[i + 1] * 3 + axis] + p[I[i + 2] * 3 + axis]) / 3 > v ? 0 : 1].push(I[i], I[i + 1], I[i + 2]); const q = new THREE.Vector3();
  return L.map(idx => { if (!idx.length) return null; const h = new THREE.BufferGeometry(); for (const k in g.attributes) h.setAttribute(k, g.attributes[k]); h.setIndex(new THREE.BufferAttribute(I.constructor.from(idx), 1)); const b = h.boundingBox = new THREE.Box3(); for (const i of idx) b.expandByPoint(q.fromArray(p, i * 3)); b.getBoundingSphere(h.boundingSphere = new THREE.Sphere()); return h; });
}

/** Lit panes for the long view, where the hall itself is not drawn: bright ceiling above, dark furniture below. */
function windowCards() {
  const S = new Soup('cards'), pane = (x0, x1, y0, y1) => { const n = 5, b = S.count; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const t = j / n, k = 0.55 + 0.45 * Math.sin(i * 2.3 + x0 * 7 + j * 1.7) ** 2, e = 0.10 + 0.42 * smooth(0.25, 0.9, t); S.v([x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * t, -0.33], [0, 0, 1], 0, 0, [e * k * 1.1, e * k * 0.24, e * k * 0.048], 1); } for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = b + j * (n + 1) + i; S.quad(o, o + 1, o + n + 2, o + n + 1); } };
  for (const [x, w, y0, y1] of WIN) pane(x - w / 2, x + w / 2, y0, y1); pane(-1.33, 1.33, 0.02, 2.4); return S; // the door pane reaches the floor: the game may leave the door open
}

/** plain data in local space: walls, posts, open door leaves, counter, stove, balustrade, heavy things in front of the house */
function colliders() {
  const L = [], box = (tag, c, h, o = {}) => L.push({ type: 'box', tag, c, h, yaw: 0, ...o }), H = 1.7;
  for (const s of [-1, 1]) {
    box('wall', [s * 8.0, H, -13.5], [0.52, H, 13.65]); box('wall', [s * 4.96, H, -0.16], [3.56, H, 0.24]); box('wall', [s * 1.39, 1.215, -0.72], [0.05, 1.215, 0.66], { door: true }); box('wall', [s * 6.85, H, -26.98], [0.95, H, 0.16]); // side wall, front wall, open leaf, pier at the lake opening
    L.push({ type: 'cyl', tag: 'post', c: [s * 3.55, 1.4, D.ze], r: 0.13, hh: 1.4 }); box('fence', [s * 5.13, 0.6, D.deckEnd], [3.46, 0.6, 0.12]); box('fence', [s * 8.55, 0.6, -30.6], [0.12, 0.6, 3.4]);
  }
  box('wall', [0, 2.85, -0.16], [1.45, 0.36, 0.24]); // lintel
  box('furniture', [5.42, 0.56, -2.9], [0.40, 0.56, 1.75]); box('wall', [-6.40, 1.08, -3.075], [1.02, 1.08, 1.2]); // counter, stove with its bench
  box('furniture', [-2.12, 0.5, 0.62], [0.25, 0.5, 0.26], { yaw: 0.22 }); L.push({ type: 'cyl', tag: 'furniture', c: [2.05, 0.43, 0.72], r: 0.29, hh: 0.43 }); box('rock', [-4.35, 0.41, 1.76], [1.18, 0.41, 0.37]); box('furniture', [5.0, 0.45, 0.48], [0.95, 0.45, 0.22]); box('furniture', [-9.37, 0.88, 0.22], [0.76, 0.88, 0.38]);
  for (const [x, z] of [[7.45, 0.85], [8.45, 1.15], [-7.75, 0.75]]) box('furniture', [x, 0.5, z], [0.34, 0.5, 0.31]); return L;
}

/** one entry per piece in the order of setFurniture; `on` = index of the table that carries a loose thing */
function furniture() {
  return ITEMS.map((it, i) => { const { half, mass, smash } = PHYS[it.kind], loose = it.pos[1] > 0.3; let on = -1, d = 9; if (loose) ITEMS.forEach((t, k) => { if (t.kind !== 'table') return; const q = Math.hypot(t.pos[0] - it.pos[0], t.pos[2] - it.pos[2]); if (q < d) { d = q; on = k; } }); return { kind: it.kind, pos: it.pos, yaw: it.yaw, half, mass, smash, on, i }; });
}
