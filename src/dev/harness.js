// Look-dev page: /dev.html?m=<name> loads src/dev/<name>.dev.js and shows it on real snow, in the real light, through the real post pipeline.
// The module exports `async setup(ctx)` returning { cams: { name: { pos:[x,y,z], look:[x,y,z], fov } }, update?(dt, t), focus?:[x,y,z] }.
// URL: cam=<name> t=<seconds simulated before the shot> flood=0..2 tint=0..1 sky=0..1 warm=0..1 az=<rad> el=<rad> slope=<0..0.4> ground=0 scale=<res scale> orbit=<deg> view=<debug buffer>
import * as THREE from 'three/webgpu';
import { createStage, Track, Terrain } from '../core/stage.js';
const Q = new URLSearchParams(location.search), num = (k, d) => (Q.has(k) ? +Q.get(k) : d);
async function boot() {
  const ctx = await createStage(document.getElementById('c'), { gfx: { scale: num('scale', 0.85) } }); const { gfx, scene, camera, lf, atmo, trail } = ctx;
  const flood = num('flood', 1), tint = num('tint', 0.2), sky = num('sky', 1), warm = num('warm', 0); lf.paint(-512, 512, () => [flood, tint, sky, warm]); atmo.setKey(num('az', 1.15), num('el', 0.3));
  if (num('ground', 1)) { const track = new Track(1); track.append({ length: 400, slope: num('slope', 0), width: 60, right: 0, left: 0, straight: true }); ctx.track = track; ctx.terrain = new Terrain({ scene, material: ctx.snow, track, sectionSurface: (u, s, x, o) => { o[0] = num('groomed', 0.6); o[1] = 0.15; o[2] = 0.2; o[3] = 0; } }); ctx.terrain.ahead = 160; ctx.terrain.update(0, Infinity); ctx.groundAt = (x, z) => ctx.terrain.heightAt(x, z); } else ctx.groundAt = () => 0;
  const mod = await import(/* @vite-ignore */ new URL(`./${Q.get('m')}.dev.js`, import.meta.url).href); const r = (await mod.setup(ctx)) || {}; await ctx.texturesReady();
  const cams = r.cams || { default: { pos: [0, 1.6, 5], look: [0, 1, 0], fov: 50 } }; const setCam = n => { const c = cams[n] || Object.values(cams)[0]; const p = new THREE.Vector3(...c.pos), l = new THREE.Vector3(...c.look); if (Q.has('orbit')) p.sub(l).applyAxisAngle(new THREE.Vector3(0, 1, 0), num('orbit', 0) * Math.PI / 180).add(l); camera.position.copy(p); camera.lookAt(l); camera.fov = num('fov', c.fov || 50); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); focus.copy(r.focus ? new THREE.Vector3(...r.focus) : l); };
  const focus = new THREE.Vector3(); setCam(Q.get('cam')); let t = 0;
  const step = dt => { t += dt; ctx.time = t; ctx.dt = dt; r.update?.(dt, t); trail.update(focus.x, focus.z); atmo.update(camera, focus); };
  const settle = async () => { const q = gfx.renderer.backend.device.queue; await q.onSubmittedWorkDone(); await new Promise(f => requestAnimationFrame(() => requestAnimationFrame(f))); };
  const dev = window.__dev = { ctx, r, gfx, atmo, lf, camera, THREE, cams: Object.keys(cams), async advance(sec, dt = 1 / 60, last = 30) { const N = Math.max(1, Math.round(sec / dt)); for (let i = 0; i < N; i++) { step(dt); if (i >= N - last) { gfx.render(dt); await new Promise(f => requestAnimationFrame(f)); } } await settle(); }, async cam(n, sec = 0.5) { setCam(n); await dev.advance(sec); },
    async bench(n = 60) { const q = gfx.renderer.backend.device.queue; for (let i = 0; i < 10; i++) { step(1 / 60); gfx.render(1 / 60); } await q.onSubmittedWorkDone(); const cpu = []; const t0 = performance.now(); for (let i = 0; i < n; i++) { const a = performance.now(); step(1 / 60); gfx.render(1 / 60); cpu.push(performance.now() - a); if (i % 3 === 2) await q.onSubmittedWorkDone(); } await q.onSubmittedWorkDone(); cpu.sort((a, b) => a - b); return { msPerFrame: +((performance.now() - t0) / n).toFixed(2), cpuMedian: +cpu[n >> 1].toFixed(2), cams: Object.keys(cams) }; } };
  if (!Q.has('live')) { await dev.advance(num('t', 0.6)); window.__ready = true; return; }
  let prev = performance.now(); gfx.renderer.setAnimationLoop(() => { const n = performance.now(), dt = Math.min(0.05, (n - prev) / 1000); prev = n; step(dt); gfx.render(dt); }); window.__ready = true;
}
boot().catch(e => { console.error(e); window.__error = e.stack || String(e); });
