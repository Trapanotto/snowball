// Everything a scene needs, wired once: used by the game and by every look-dev page, so assets are judged in the final light.
import * as THREE from 'three/webgpu';
import { Gfx } from './gfx.js'; import { makeDetailTextures } from './gputex.js'; import { LightField } from '../env/lightfield.js'; import { Atmosphere } from '../env/atmosphere.js'; import { TrailMap } from '../terrain/trail.js'; import { makeSnowMaterial } from '../terrain/snow.js'; import { Track } from '../terrain/track.js'; import { Terrain } from '../terrain/terrain.js'; import { loadMeshes, photo, texturesReady } from './meshio.js'; import { Glows } from './glow.js';
export async function createStage(canvas, opts = {}) {
  const gfx = new Gfx(canvas, opts.gfx); await gfx.init(); const detail = makeDetailTextures(gfx.renderer), lf = new LightField(), atmo = new Atmosphere(gfx, detail, lf), trail = new TrailMap(gfx.renderer); const snow = makeSnowMaterial({ detail, trail });
  const ctx = { THREE, gfx, renderer: gfx.renderer, scene: gfx.scene, fxScene: gfx.fxScene, camera: gfx.camera, detail, lf, atmo, trail, snow, loadMeshes, photo, texturesReady, time: 0, dt: 1 / 60 }; ctx.glows = new Glows(ctx); ctx.lamps = atmo.lamps; return ctx;
}
export { Track, Terrain };
