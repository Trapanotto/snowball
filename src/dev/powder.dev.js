// Look-dev for the powder FX: a real ball rolling down real terrain, filmed by the game camera or from the reference angles.
// ?m=powder&cam=chase|side|close|left|top|f0250|f0360|f1430|f2650|gun   mode=roll|burst|explosion|skier|snowgun|groomer|smoke|ice|wood   r=0.2|0.5|1  v=8|16|26  amount=1  wind=x,y,z  snow=0..1
//   burst / explosion: at=seconds until it happens, kind=snow|cloud|ice|wood|explosion, bs=speed, ba=amount, br=radius   floor=wood|ice lays planks or an ice sheet
//   fx=0 switches the module off, late=1 creates it after the first frames have been drawn (as the game does), tune=layer.field*2;layer.field=0.3 changes recipes
//   atlas=1 shows the baked puffs (la, le: light angles, raw=k|e).   __dev.r.cost() measures what the module costs
import * as THREE from 'three/webgpu';
import { Fn, texture, screenUV, vec2, vec3, vec4, float, exp, max, mix, dot } from 'three/tsl';
import { bakePuffAtlas, TAU_MAX } from '../fx/atlas.js'; import { createPowder } from '../fx/powder.js'; import { Ball } from '../ball/ball.js'; import { damp } from '../core/math.js'; import { photoMaterial } from '../core/materials.js';
const Q = new URLSearchParams(location.search), num = (k, d) => (Q.has(k) ? +Q.get(k) : d), str = (k, d) => Q.get(k) || d;

export async function setup(ctx) {
  if (Q.has('atlas')) return atlasView(ctx);
  const cam = str('cam', 'chase'), mode = str('mode', 'roll'), floor = str('floor', mode === 'ice' || mode === 'wood' ? mode : ''), r = num('r', 0.5), v = num('v', 16), wind = str('wind', '1.6,0,0.4').split(',').map(Number), surf = str('surf', floor || 'groomed'), amount = num('amount', 1), T = ctx.terrain, H = (x, z) => (lay ? lay(x, z) : T.heightAt(x, z)); let lay = null; // height of what the ball rolls on
  if (num('late', 0)) for (let i = 0; i < 4; i++) { ctx.camera.position.set(0, 2, 5); ctx.camera.lookAt(0, 0, -5); ctx.camera.updateMatrixWorld(); ctx.atmo.update(ctx.camera, new THREE.Vector3()); ctx.gfx.render(1 / 60); await new Promise(f => requestAnimationFrame(f)); }
  let fx = null; if (num('fx', 1)) { const t0 = performance.now(); fx = await createPowder(ctx); ctx.fx = fx; console.log('powder create ms', (performance.now() - t0).toFixed(0)); if (!floor) fx.setGround(H); fx.tune = tuner(str('tune', '')); fx.snowfall(num('snow', 0)); }
  if (floor) { const m = floor === 'wood' ? photoMaterial(ctx, { tex: 'barnwood', mode: 'tri', size: 2.4 }) : new THREE.MeshStandardNodeMaterial({ color: new THREE.Color(0.035, 0.09, 0.13), roughness: 0.16 }); const o = new THREE.Mesh(new THREE.BoxGeometry(14, 0.24, 380), m); const h0 = T.heightAt(0, -10), h1 = T.heightAt(0, -370); o.position.set(0, (h0 + h1) / 2, -190); o.rotation.x = Math.atan((h1 - h0) / 360); lay = (x, z) => h0 + (h1 - h0) * (z + 10) / -360 + 0.12; o.receiveShadow = true; ctx.scene.add(o); }
  if (cam === 'gun' || Q.has('forest')) { const w = new THREE.Mesh(new THREE.PlaneGeometry(260, 26), new THREE.MeshStandardNodeMaterial({ color: new THREE.Color(0.02, 0.035, 0.03), roughness: 1 })); w.position.set(0, H(0, -120) + 9, -120); ctx.scene.add(w); }
  const ball = new Ball(ctx.detail); ctx.scene.add(ball.group); const pos = new THREE.Vector3(num('x', 0), 0, -40), vel = new THREE.Vector3(0, 0, -v), n = new THREE.Vector3(), last = new THREE.Vector3(), eye = new THREE.Vector3(), look = new THREE.Vector3(), w = new THREE.Vector3(); let first = true, fired = false, t = 0;
  const trailUp = ctx.trail.update.bind(ctx.trail), atmoUp = ctx.atmo.update.bind(ctx.atmo); ctx.trail.update = () => trailUp(pos.x, pos.z); ctx.atmo.update = c => atmoUp(c, still ? K : w.copy(pos).add({ x: 0, y: 0, z: -8 }));
  const at = num('at', 0.9), still = cam === 'f2650' || cam === 'gun'; if (still) { vel.set(0, 0, 0); pos.set(0, 0, -30); } const K = new THREE.Vector3(0, H(0, -60), -60); // still: fixed camera in front of the point K, the ball waits behind it
  const place = dt => { // camera
    const dist = 1.35 + r * 3.9, h = 0.28 + r * 1.5; let fov = 68; const set = (dx, dy, dz, lx, ly, lz, f) => { eye.set(pos.x + dx, H(pos.x + dx, pos.z + dz) + dy, pos.z + dz); look.set(pos.x + lx, H(pos.x + lx, pos.z + lz) + ly, pos.z + lz); fov = f; };
    if (cam === 'gun') { eye.set(K.x - 2, K.y + 1.6, K.z + 26); look.set(K.x + 1, K.y + 3.2, K.z); fov = 55; } else if (still) { eye.set(K.x + num('ex', 0), K.y + num('ey', 1.0), K.z + num('dist', 7.5)); look.set(K.x, K.y + num('ly', 2.4), K.z); fov = 62; }
    else if (cam === 'f0250') set(0.0, 3.4, 7.4, 0.1, 0.2, -2.2, 88); else if (cam === 'f0360') set(-0.9, 1.35, 3.5, -0.35, 0.55, -2, 88); else if (cam === 'side') set(4.5 * Math.max(1, r * 1.6), 1.1 + r, 3.2, 0, 0.4, 1.6, 60); else if (cam === 'close') set(-0.5 * r, r * 1.5 + 0.2, r * 3 + 0.6, 0, r * 0.4, -0.5, 60); else if (cam === 'left') set(-5, 2.2, 3.5, 0, 0.2, 1.8, 60); else if (cam === 'top') set(0, 9, 5, 0, 0, 1, 70);
    else { look.set(pos.x + vel.x * 0.28, 0, pos.z - 9); const want = w.set(pos.x - vel.x * 0.12, 0, pos.z + dist); want.y = Math.max(H(want.x, want.z) + 0.35 + r * 0.8, pos.y - r + h + 0.12 * dist); if (first) eye.copy(want); eye.x = damp(eye.x, want.x, 9, dt); eye.z = want.z; eye.y = damp(eye.y, want.y, 10, dt); look.y = pos.y + r * 0.55 - 9 * 0.17; if (cam === 'f1430') fov = 84; }
    const c = ctx.camera; c.position.copy(eye); c.up.set(0, 1, 0); c.lookAt(look); c.fov = num('fov', fov); c.updateProjectionMatrix(); c.updateMatrixWorld();
  };
  let tick = 0; const jets = {}, events = dt => {
    if (!fired && t > at) { fired = true; const o = (p, dir, s, a, R, kind) => fx.burst({ pos: p, dir: str('dir', '') ? str('dir').split(',').map(Number) : dir, speed: num('bs', s), amount: num('ba', a), radius: num('br', R), kind: str('kind', kind) });
      if (mode === 'burst') o([pos.x + r * 0.9, pos.y - r * 0.2, pos.z - r * 0.5], [0.55, 0.65, -0.55], v * 0.7, 1.5, 0.35 + r * 0.6, 'snow'); if (mode === 'explosion') o(still ? [K.x, K.y + num('py', 2.2), K.z] : [pos.x, pos.y + 0.6, pos.z - 6], [0, 0.5, -0.2], 12, 2, 1.8, 'explosion'); }
    if (mode === 'skier' && ++tick % 5 === 0) { const s = Math.sin(t * 2.2), x = pos.x + 1.8 + s * 1.2, z = pos.z - 5; fx.burst({ pos: [x, H(x, z), z], dir: [Math.sign(Math.cos(t * 2.2)) * 0.8, 0.45, 0.5], speed: 3.2, amount: num('ba', 0.06 + Math.abs(s) * 0.26), radius: 0.4, kind: 'snow' }); } // the way the game sprays snow from a skier's edges
    if (mode === 'snowgun') { const g = [K.x + 7, K.y + 2.2, K.z]; if (tick++ === 0) fx.plume('gun', { pos: g, dir: [-0.86, 0.42, 0.2], speed: num('bs', 15), size: num('br', 0.6), rate: num('ba', 46) }); }
    if (mode === 'groomer') { if (tick++ === 0) for (const s of [-1, -0.3, 0.3, 1]) fx.plume('g' + s, { pos: (jets[s] = [K.x + s * 2, 0, 0]), dir: [s * 0.4, 0.4, 0.8], speed: 1.6, size: 0.48, rate: 8 }); for (const s in jets) { const p = jets[s]; p[2] = K.z + 6 - ((t * 3) % 14); p[1] = H(p[0], p[2]) + 0.3; } } // drives away from the camera
    if (mode === 'smoke' && tick++ === 0) fx.plume('s', { pos: [K.x, K.y + 2, K.z], dir: [0, 1, 0], speed: 2, size: 0.1, rate: 14, dirt: 0.8 });
  };
  const update = dt => {
    t += dt; if (!still) vel.x = damp(vel.x, Math.sin(t * 1.3) * num('weave', 1.2), 3, dt); last.copy(pos); pos.addScaledVector(vel, dt); T.update(-pos.z); T.normalAt(pos.x, pos.z, n); pos.y = H(pos.x, pos.z) + r * 0.96 / Math.max(n.y, 0.6); ball.set(pos, r); ball.roll(vel, n, dt); if (!first && !floor) ctx.trail.stamp(last.x, last.z, pos.x, pos.z, r * 0.52, r * 0.17, r * 0.05);
    place(dt); const vy = (H(pos.x, pos.z) - H(last.x, last.z)) / Math.max(dt, 1e-4);
    if (fx) { if (!still) fx.roll({ pos: [pos.x, pos.y - r * 0.96, pos.z], vel: [vel.x, first ? 0 : vy, vel.z], radius: r, normal: [n.x, n.y, n.z], amount, surface: surf }, dt); events(dt); fx.update(dt, ctx.camera, { wind }); }
    first = false;
  };
  // __dev.r.cost(12): what the module and its parts cost in ms. Time stands still; every variant is drawn in batches of 8 frames without a pause (a GPU that has to wait clocks down and every number is wrong), in turns, so other
  // programs on the same GPU disturb all of them alike. passes: compute passes and shadow map on their own. cpu: one update()
  const cost = async (n = 12, m = 8) => {
    const R = ctx.renderer, q = R.backend.device.queue, P = fx.puffs, G = fx.grains, light = fx.light.render.bind(fx.light), up = fx.update.bind(fx), cpu = [], T = {}, wait = [], D = {}; let c0 = 0; fx.update = (...a) => { const c = performance.now(); up(...a); c0 = performance.now() - c; };
    const modes = { all: [1, 1, 1], puffs: [0, 1, 1], grains: [1, 0, 1], work: [1, 1, 0], none: [0, 0, 0] }, M = Object.keys(modes), frame = () => { update(0); ctx.trail.update(); ctx.atmo.update(ctx.camera); ctx.gfx.render(1 / 60); };
    for (let i = 0; i < n + 1; i++) for (let j = 0; j < M.length; j++) { const k = M[(i + j) % M.length], [a, b, c] = modes[k]; P.mesh.visible = fx.flakes.mesh.visible = !!a; for (const o of G.meshes) o.visible = !!b; fx.debug = c ? null : L => { L.length = 0; }; fx.light.render = c ? light : () => {}; const t = new THREE.GPUTimer(R); t.begin(); for (let f = 0; f < m; f++) { frame(); if (k === 'all' && i) cpu.push(c0); } const e = t.end(); R.backend.resolveTimestamps(); const d = (await e).delta / m; await q.onSubmittedWorkDone(); if (i) (D[k] ||= []).push(d); }
    const name = new Map([[P.sim, 'puffs'], [P.rank, 'sort'], [G.sim, 'grains']]), time = (k, f) => { const t = new THREE.GPUTimer(R); t.begin(); f(); wait.push(t.end().then(r => (T[k] ||= []).push(r.delta))); }; for (const o of fx.meshes) o.visible = true; fx.debug = L => { for (const c of L) time(name.get(c), () => R.compute(c)); L.length = 0; }; fx.light.render = () => time('shadowMap', light); for (let i = 0; i < n * 2; i++) { frame(); R.backend.resolveTimestamps(); await q.onSubmittedWorkDone(); } await Promise.all(wait); // (single passes: one frame at a time)
    fx.debug = null; delete fx.light.render; fx.update = up; const low = a => { a.sort((x, y) => x - y); const k = Math.max(1, a.length >> 2); return +(a.slice(0, k).reduce((x, y) => x + y, 0) / k).toFixed(3); }, mid = k => +D.all.map((x, i) => x - D[k][i]).sort((x, y) => x - y)[D.all.length >> 1].toFixed(2);
    return { total: mid('none'), softPowder: mid('puffs'), grains: mid('grains'), simulation: mid('work'), frame: +[...D.all].sort((x, y) => x - y)[D.all.length >> 1].toFixed(2), passes: Object.fromEntries(Object.entries(T).map(([k, v]) => [k, low(v)])), cpu: low(cpu), puffs: P.mesh.geometry.instanceCount, flying: G.meshes.slice(0, 3).map(o => o.geometry.instanceCount) };
  };
  return { cams: { [cam]: { pos: [0, 2, 5], look: [0, 0, 0], fov: 68 } }, update, cost };
}

/** tune=curtain.density*0.5;veil.rate=0 : multiplies or sets numbers of a recipe layer */
function tuner(spec) {
  if (!spec) return null; const L = spec.split(';').map(s => /^(\w+)\.(\w+)([*=])(.+)$/.exec(s)).filter(Boolean); return (name, o) => { for (const [, layer, key, op, val] of L) if (layer === name) { const v = val.split(',').map(Number), old = o[key]; o[key] = Array.isArray(old) ? (op === '*' ? old.map(q => q * v[0]) : v) : op === '*' ? old * v[0] : v[0]; } };
}

async function atlasView(ctx) {
  const t0 = performance.now(); const at = bakePuffAtlas(ctx.renderer); const t1 = performance.now(); await ctx.renderer.backend.device.queue.onSubmittedWorkDone(); console.log('atlas ms', (t1 - t0).toFixed(0), '+ gpu', (performance.now() - t1).toFixed(0));
  const a = num('la', 20) * Math.PI / 180, e = num('le', 20) * Math.PI / 180; const l = vec3(Math.cos(a) * Math.cos(e), Math.sin(a) * Math.cos(e), Math.sin(e)); const z = num('zoom', 1), ox = num('ox', 0), oy = num('oy', 0);
  ctx.gfx.pipeline.outputNode = Fn(() => {
    const p = vec2(screenUV.x, screenUV.y.oneMinus()).div(z).add(vec2(ox, oy)); const A = texture(at.A, p), B = texture(at.B, p); const w = l.mul(l); const pos = max(l, 0).sign(), neg = max(l.negate(), 0).sign(); const k = dot(w.mul(pos), A.rgb).add(dot(w.mul(neg), B.rgb)); const tau = A.a.mul(A.a).mul(TAU_MAX).mul(num('gain', 1)); const al = float(1).sub(exp(tau.negate()));
    const amb = A.g.mul(0.5).add(A.b.mul(0.25)).add(0.35); const c = vec3(0.96, 0.65, 0.19).mul(k.mul(0.62)).add(vec3(0.04, 0.15, 0.36).mul(amb)); const o = mix(vec3(0.02, 0.06, 0.13), Q.has('raw') ? (Q.get('raw') === 'e' ? vec3(B.a) : vec3(k)) : c, al); return vec4(o.max(0.0001).pow(vec3(1 / 2.2)), 1); })();
  ctx.gfx.pipeline.needsUpdate = true; return { cams: { default: { pos: [0, 1.6, 5], look: [0, 1, 0], fov: 50 } } };
}
