// Look-dev page of the bear: /dev.html?m=bear&cam=f1360&flood=0&sky=0.6
//   clip=walk (idle sniff walk run startle roar sitDazed getUp shakeOff stuck rest)   phase=0.4 start there   at=0.4 freeze there   mode=clay|col|groom the bare sculpt   nofur skin only   empty scene only
//   In the console: __dev.r.pose('startle', 1.2)   __dev.r.play('walk')   await __dev.r.versus({ off: () => { __dev.r.a.root.visible = false; }, on: () => { __dev.r.a.root.visible = true; } })
import * as THREE from 'three/webgpu';
import { attribute, float, vec3 } from 'three/tsl';
import { createBear } from '../actors/bear.js';

const Q = new URLSearchParams(location.search);
const CAMS = {
  f1360: { pos: [3.15, 0.95, -3.95], look: [0.02, 0.58, -0.22], fov: 25 }, // the clip at 13.60: three-quarter front, low
  side: { pos: [4.2, 0.95, -0.05], look: [0, 0.62, -0.05], fov: 34 }, portrait: { pos: [0.85, 0.80, -2.05], look: [0.03, 0.74, -0.86], fov: 34 }, far25: { pos: [9, 2.2, -23.3], look: [0, 0.8, 0], fov: 40 }, rear: { pos: [2.9, 0.95, -3.9], look: [0, 1.12, 0.1], fov: 38 }, roar: { pos: [0.5, 1.25, -3.4], look: [0.02, 1.68, -0.5], fov: 18 }, // rear, roar: for clip=startle
  wide: { pos: [2.9, 1.2, -4.2], look: [0, 0.75, 0], fov: 42 }, third: { pos: [1.35, 0.85, -1.30], look: [0.0, 0.60, -0.28], fov: 62 }, // third: fills about a third of the picture, for measuring
  q34: { pos: [1.9, 1.05, -2.9], look: [0, 0.65, -0.2], fov: 38 }, front: { pos: [0, 0.95, -4.4], look: [0, 0.62, 0], fov: 26 }, back: { pos: [0.8, 1.2, 4.2], look: [0, 0.62, 0], fov: 28 }, top: { pos: [0.6, 4.4, -0.3], look: [0, 0.6, -0.05], fov: 34 },
  face: { pos: [0.72, 0.80, -2.20], look: [0, 0.815, -0.86], fov: 24 }, faceS: { pos: [1.7, 0.80, -0.98], look: [0, 0.80, -0.92], fov: 23 }, faceF: { pos: [0.04, 0.78, -2.5], look: [0, 0.81, -0.85], fov: 21 }, paw: { pos: [0.75, 0.35, -1.0], look: [0.18, 0.1, -0.42], fov: 32 },
};

export async function setup(ctx) {
  if (Q.has('empty')) return { cams: CAMS, focus: [0, 0.6, 0] };
  if (['clay', 'col', 'groom'].includes(Q.get('mode'))) return sculpt(ctx, Q.get('mode'));
  const bear = await createBear(ctx), a = bear.spawn(); a.root.position.y = ctx.groundAt(0, 0); a.sync = false; a.clips = { ...a.clips, rest: { dur: 1, loop: true, fn() {} } }; let hold = null; const clip = Q.get('clip') || 'idle';
  /** freezes a clip at t seconds */
  const pose = (name, t = 0, o = {}) => { a.play(name, { fade: 0, restart: true, phase: t, ...o }); hold = t; a.fresh = true; };
  const play = (name, o = {}) => { hold = null; a.play(name, { fade: 0, restart: true, ...o }); };
  if (Q.has('at')) pose(clip, +Q.get('at')); else play(clip, { phase: +(Q.get('phase') || 0) });
  return { cams: CAMS, focus: [0, 0.6, 0], bear, a, pose, play, versus, update: dt => { if (hold !== null) { a.t = hold; a.gait.f = hold / a.clip.dur; } a.update(hold !== null ? 0 : dt, ctx.camera); } };
}

/** the sculpt without its coat: grey clay, baked colours or the combing direction */
async function sculpt(ctx, mode) {
  const g = await ctx.loadMeshes('bear'), T = attribute('tone', 'vec4'), skin = new THREE.MeshStandardNodeMaterial(), hard = new THREE.MeshStandardNodeMaterial(), group = new THREE.Group();
  skin.colorNode = mode === 'col' ? T.rgb.mul(T.rgb) : mode === 'groom' ? attribute('groom', 'vec4').rgb : vec3(0.32, 0.30, 0.28); skin.roughnessNode = float(0.7); skin.aoNode = attribute('fur', 'vec4').y; hard.colorNode = T.rgb.mul(T.rgb); hard.roughnessNode = T.a;
  for (const [k, m] of [['skin', skin], ['parts', hard]]) { const o = new THREE.Mesh(g[k], m); o.castShadow = o.receiveShadow = true; group.add(o); } ctx.scene.add(group);
  const a = ctx.groundAt(0, -0.45), b = ctx.groundAt(0, 0.45); group.position.y = (a + b) / 2; group.rotation.x = Math.atan2(a - b, 0.9); return { cams: CAMS, focus: [0, 0.6, 0] };
}

/** GPU time of several variants taking turns: { name: () => apply } -> ms per frame, fast decile (other programs use the GPU too) and what it adds to the first variant.
 *  Every render has to be its own three.js frame, or the passes are skipped (they run once per frame id). */
async function versus(variants, rounds = 40, n = 4) {
  const D = window.__dev, R = D.gfx.renderer, q = R.backend.device.queue, names = Object.keys(variants), T = Object.fromEntries(names.map(k => [k, []])), timer = new THREE.GPUTimer(R), focus = new THREE.Vector3(0, 0.6, 0); R.frameAutoUpdate = false;
  const frame = () => { R.updateFrame(1 / 60); D.r.update(1 / 60); D.atmo.update(D.camera, focus); D.gfx.render(1 / 60); };
  for (const k of names) { variants[k](); for (let i = 0; i < 8; i++) { frame(); await q.onSubmittedWorkDone(); } }
  for (let r = 0; r < rounds; r++) for (const k of names) {
    variants[k](); frame(); await q.onSubmittedWorkDone(); timer.begin(); const t = performance.now(); for (let i = 0; i < n; i++) frame(); const end = timer.end();
    await q.onSubmittedWorkDone(); R.backend.resolveTimestamps(); const g = await Promise.race([end, new Promise(r => setTimeout(r, 400))]); T[k].push((g?.delta ?? performance.now() - t) / n);
  }
  R.frameAutoUpdate = true; const at = (k, f) => [...T[k]].sort((a, b) => a - b)[Math.floor(T[k].length * f)], out = {};
  for (const k of names) out[k] = `${at(k, 0.12).toFixed(2)} (+${(at(k, 0.12) - at(names[0], 0.12)).toFixed(2)}, median +${(at(k, 0.5) - at(names[0], 0.5)).toFixed(2)})`; return out;
}
