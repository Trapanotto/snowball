// Look-dev for the snow groomer. Default = the situation in the game: it climbs towards the camera (yaw 180), light from the right (use az=1.9).
// URL: yaw=<deg> speed=<m/s> drive (really moves) off=1 (hide it, for timing) lights=0 fx (with powder) calls (logs draw calls and triangles)
// cams: front head side rear track track2 cab glass blade tiller deck top ... are fixed to the machine, ref575 ref640 ref700 mimic the clip (portrait, yaw=0: there it runs ahead of the ball and gets overtaken), game1..4 are the ball camera
import * as THREE from 'three/webgpu';
import { createGroomer } from '../props/groomer.js';
const Q = new URLSearchParams(location.search), num = (k, d) => (Q.has(k) ? +Q.get(k) : d);
export async function setup(ctx) {
  if (Q.has('fx')) { const { createPowder } = await import('../fx/powder.js'); ctx.fx = await createPowder(ctx); ctx.fx.setGround(ctx.groundAt); }
  const t0 = performance.now(); const g = Q.has('off') ? null : await createGroomer(ctx); console.log('groomer load ms', (performance.now() - t0).toFixed(0));
  const speed = num('speed', 0), yaw = num('yaw', 180) * Math.PI / 180, C = Math.cos(yaw), S = Math.sin(yaw), world = p => [p[0] * C + p[2] * S, p[1], -p[0] * S + p[2] * C]; let z = 0;
  const at = (x, q) => { const p = world([x, 0, q]); return ctx.groundAt(p[0], p[2]); }; const pose = d => { const y = (at(-1.4, d - 1.5) + at(1.4, d - 1.5) + at(-1.4, d + 1.5) + at(1.4, d + 1.5)) / 4, p = world([0, y, d]); return [p[0], y, p[2], yaw, Math.atan2(at(0, d - 2) - at(0, d + 2), 4), Math.atan2(at(1.5, d) - at(-1.5, d), 3)]; };
  const Y = pose(0)[1]; if (g) { g.show(true); g.place(...pose(0)); if (Q.get('lights') === '0') g.setLights(false); }
  const own = { // position and target in machine space (front = -Z)
    front: [[-4.6, 1.7, -8.2], [0, 1.35, -1], 45], front2: [[4.8, 1.5, -8.0], [0, 1.35, -1], 45], head: [[0.5, 1.3, -12], [0, 1.4, 0], 40], side: [[-9.5, 1.7, 0.2], [0, 1.35, 0.2], 50], side2: [[9.5, 1.7, 0.2], [0, 1.35, 0.2], 50], rear: [[-4.4, 2.0, 8.6], [0, 1.1, 1.2], 45], track: [[-3.3, 0.75, -0.6], [-2.0, 0.45, -1.6], 60], track2: [[-3.2, 0.95, 2.4], [-1.9, 0.75, 0.6], 60],
    cab: [[-3.0, 2.0, -4.6], [0, 2.0, -1.2], 42], glass: [[0.6, 2.1, -4.4], [0, 2.1, -1.2], 40], blade: [[-2.6, 1.15, -6.0], [-0.7, 0.7, -3.6], 50], tiller: [[-3.6, 1.5, 6.2], [-1.5, 0.6, 3.4], 48], deck: [[-2.4, 3.0, 4.4], [0, 1.5, 1.2], 48], top: [[-5, 7, -5], [0, 1, 0], 50], pass: [[-3.4, 1.2, -5.4], [-1.6, 0.9, 0], 70] };
  const cams = {}; for (const k in own) { const [p, l, fov] = own[k], a = world(p), b = world(l); cams[k] = { pos: [a[0], Y + p[1], a[2]], look: [b[0], Y + l[1], b[2]], fov }; }
  for (const [k, d, u] of [['game1', 40, -5], ['game2', 22, -5], ['game3', 11, -4.2], ['game4', 6.5, -3.9], ['far', 80, -5], ['far2', 64, -5]]) { const y = ctx.groundAt(u, d); cams[k] = { pos: [u, y + 1.25, d], look: [u + 0.4, y + 0.9, d - 10], fov: k.startsWith('far') ? 24 : 70 }; }
  for (const [k, u, z, h] of [['ref575', -1.6, 20, 1.75], ['ref640', -2.4, 8.4, 1.45], ['ref700', -3.1, -1.15, 1.0]]) { const y = ctx.groundAt(u, z) + h; cams[k] = { pos: [u, y, z], look: [u, y - 1.53, z - 10], fov: 62 }; } // distance and height measured in the clip (spacing of the beacons, horizon)
  if (Q.has('calls')) setInterval(() => { const i = ctx.renderer.info.render; console.log('calls', i.drawCalls, 'tris', i.triangles); }, 400);
  return { cams, focus: [0, Y + 1, 0], g, update(dt) { ctx.fx?.update(dt, ctx.camera, { wind: [1.2, 0, 0.3] }); if (!g) return; if (speed && Q.has('drive')) { z -= speed * dt; g.place(...pose(z)); } g.update(dt, { speed }); } };
}
