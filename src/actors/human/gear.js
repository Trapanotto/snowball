// Things people carry: static meshes in the same material as their owners. `attach` positions are rest space of the bone (see Actor.attach).
import * as THREE from 'three/webgpu';
import { FAB, lin } from './parts.js';
import { zones } from './looks.js';
const enc = x => Math.max(0, Math.min(255, Math.round(x * 255)));
const STEEL = [[0.42, 0.43, 0.45], [0.30, 0, 0, 1]], china = [0xc4bfb5, [0.72, 0, 0, 0]];
/** colours of each object; boards differ per rider. base = side you see when somebody flies over you */
const wood = { 4: [0xb58448, FAB.matte], 5: [0x101012, FAB.matte], 6: [0x6e4a26, FAB.matte] }, bind = { 3: STEEL, 8: [0x121317, FAB.matte], 9: [0x1b1c21, FAB.leather], 10: [[0.30, 0.31, 0.33], [0.4, 0, 0, 1]] };
export const PAINT = {
  board: { mesh: 'board', z: { ...bind, 0: [0x17181c, FAB.plastic], 1: [0x0c0c0f, FAB.plastic], 2: [0xc8742a, FAB.plastic], ...wood } },
  boardDark: { mesh: 'board', z: { ...bind, 0: [0x11141b, FAB.plastic], 1: [0x0a0b0f, FAB.plastic], 2: [0x2a3a52, FAB.plastic], 4: [0x0e1015, FAB.matte], 5: [0x22344e, FAB.matte], 6: [0x8d97a5, FAB.matte] } },
  boardGraphic: { mesh: 'board', z: { ...bind, 0: [0x20252c, FAB.plastic], 1: [0x3a4650, FAB.plastic], 2: [0x9fb0b8, FAB.plastic], 4: [0x2b333b, FAB.matte], 5: [0x11151a, FAB.matte], 6: [0x91a3ac, FAB.matte] } },
  boardPale: { mesh: 'board', z: { ...bind, 0: [0x1b1d22, FAB.plastic], 1: [0x0e0f13, FAB.plastic], 2: [0xb8bcc2, FAB.plastic], 4: [0x465059, FAB.matte], 5: [0x15171c, FAB.matte], 6: [0x98a1aa, FAB.matte] } },
  ski: { mesh: 'ski', z: { 0: [0xd9dcdf, FAB.plastic], 1: [0xc93a12, FAB.plastic], 2: [0x15161a, FAB.plastic], 3: STEEL, 4: [0x0c0c0e, FAB.matte], 8: [0x17181c, FAB.matte], 10: [[0.32, 0.33, 0.35], [0.35, 0, 0, 1]] } },
  pole: { mesh: 'pole', z: { 0: [[0.34, 0.35, 0.37], [0.35, 0, 0, 1]], 1: [0x0d0e10, FAB.rubber], 2: [0x15161a, FAB.matte], 3: [0x16171b, FAB.twill], 10: STEEL } },
  pack: { mesh: 'pack', z: { 0: [0x2a3323, FAB.twill], 1: [0x212a1d, FAB.twill], 2: [0x101210, FAB.twill], 3: [0x0a0a0b, FAB.plastic] } },
  tray: { mesh: 'tray', z: { 0: [0x1a1412, [0.82, 0, 0, 0]] } },
  plateA: { mesh: 'plateA', z: { 0: china, 1: [[0.36, 0.135, 0.030], [0.62, 0, 0, 0]], 2: [[0.58, 0.31, 0.062], [0.5, 0, 0, 0]], 3: [[0.045, 0.13, 0.018], [0.5, 0, 0, 0]], 4: [[0.72, 0.55, 0.06], [0.35, 0, 0, 0]] } },
  plateB: { mesh: 'plateB', z: { 0: china, 5: [[0.46, 0.33, 0.18], [0.6, 0, 0, 0]], 6: [[0.15, 0.052, 0.014], [0.22, 0, 0, 0]], 3: [[0.05, 0.14, 0.02], [0.5, 0, 0, 0]] } },
  mug: { mesh: 'mug', z: { 0: [[0.62, 0.26, 0.018], [0.08, 0, 0, 0]], 1: [[0.80, 0.74, 0.62], [0.8, 0.3, 0, 0]], 2: [[0.46, 0.47, 0.45], [0.06, 0, 0, 0]] } },
  fork: { mesh: 'fork', z: { 10: [[0.55, 0.55, 0.55], [0.22, 0, 0, 1]] } },
};
/** colour a static part -> [near, far] geometry */
export function paintGear(lib, name) { const { mesh, z } = PAINT[name], pick = zones(z); return [0, 1].map(l => { const g = lib[`${mesh}.${l}`], n = g.attributes.position.count, inf = g.attributes.info.array; const C = new Uint8Array(n * 4), M = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { const r = pick(inf[i * 4]) || { c: [0.3, 0, 0.3], f: FAB.matte }; for (let j = 0; j < 3; j++) C[i * 4 + j] = enc(Math.sqrt(Math.min(1, r.c[j]))); C[i * 4 + 3] = inf[i * 4 + 1]; for (let j = 0; j < 4; j++) M[i * 4 + j] = enc(j === 2 ? r.f[2] / 8 : r.f[j]); } const o = new THREE.BufferGeometry(); o.setAttribute('position', g.attributes.position); o.setAttribute('normal', g.attributes.normal); o.setAttribute('uv', g.attributes.uv); o.setAttribute('color', new THREE.BufferAttribute(C, 4, true)); o.setAttribute('mat', new THREE.BufferAttribute(M, 4, true)); o.setIndex(g.index); o.computeBoundingSphere(); return o; }); }

// ---- where things sit ------------------------------------------------------------------------------------------------------------------------------------
export const STANCE = 0.27, SOLE = 0.031, SKATE_H = 0.078, SKI_H = 0.027; // distance of the feet from the board centre, height of the boot sole above board bottom / ice / snow
const D = Math.PI / 180; export const YAW = { L: -(90 - 15) * D, R: -(90 + 6) * D }; // direction of the feet on the board (left foot leads, body faces +X)
const FOOT = [0.1235, 0, -0.045]; // middle of the sole of the right foot in rest space
/** the board hangs on the left foot: [bone, position, rotation] in rest space */
export const boardMount = () => { const a = -YAW.L; return ['footL', [-FOOT[0] + STANCE * Math.sin(a), -SOLE, FOOT[2] + STANCE * Math.cos(a)], [0, a, 0]]; };
export const skiMount = s => ['foot' + s, [s === 'R' ? FOOT[0] : -FOOT[0], -SKI_H, FOOT[2] + 0.01], [0, 0, 0]];
/** how the right hand holds a thing, in the frame of the thing: hollow of the hand xyz, finger direction xyz, palm normal xyz (left hand: mirrored) */
export const GRIP = { mug: [0.074, 0.077, 0, 0, 0, -1, -1, 0, 0], pole: [0, 0, 0, 0, 0, -1, -1, 0, 0], fork: [0, 0.002, 0.012, -0.94, -0.35, 0, -0.35, 0.94, 0], tray: [0.168, -0.006, 0.045, -0.62, 0, -0.78, 0, 1, 0] };
/** box and weight of things that fly around on their own: half size (m), mass (kg) */
export const LOOSE = { board: { half: [0.15, 0.06, 0.78], mass: 4.2 }, ski: { half: [0.055, 0.06, 0.81], mass: 2.4 }, pole: { half: [0.045, 0.59, 0.045], mass: 0.5 }, tray: { half: [0.206, 0.014, 0.206], mass: 0.7 }, plateA: { half: [0.131, 0.028, 0.131], mass: 0.9 }, plateB: { half: [0.131, 0.030, 0.131], mass: 0.9 }, mug: { half: [0.064, 0.078, 0.044], mass: 1.0 }, fork: { half: [0.012, 0.008, 0.11], mass: 0.08 } };
