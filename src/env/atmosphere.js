// Blue hour: sky dome, image based ambient light, warm flood key light with shadows, aerial haze.
import * as THREE from 'three/webgpu';
import { Fn, uniform, vec2, vec3, vec4, float, mix, smoothstep, dot, normalize, positionLocal, positionWorld, positionView, texture, normalWorld, uniformArray, exp, max, min, abs, length, fog, time, pow, fract, sin, floor, clamp, step, atan, Loop, int } from 'three/tsl';
import { damp } from '../core/math.js';
import { makeSoftShadow, softShadow } from './softshadow.js';
import { bakeSkyLight } from './skylight.js';

export const COL = {
  zenith: [0.017, 0.100, 0.290], upper: [0.024, 0.140, 0.372], low: [0.036, 0.168, 0.402], horizon: [0.064, 0.196, 0.405],
  ground: [0.046, 0.150, 0.315], haze: [0.018, 0.075, 0.195],
  amber: [1.0, 0.655, 0.07], neutral: [1.0, 0.76, 0.44], warmFill: [0.52, 0.205, 0.048],
};

/** Local lamps (sconces, beacons, headlights): register as many as you like, the few that matter most near the action light every material. */
export class Lamps {
  constructor(slots = 6) { this.slots = slots; this.list = new Set(); const v = () => Array.from({ length: slots }, () => new THREE.Vector4(0, -1e4, 0, 1)); this.P = uniformArray(v(), 'vec4'); this.C = uniformArray(v(), 'vec4'); this.D = uniformArray(v(), 'vec4'); for (const c of this.C.array) c.set(0, 0, 0, 0); this.used = uniform(0, 'int'); }
  /** pos/dir: THREE.Vector3 (kept by reference, move them freely). color linear rgb, power ~ radiance on a white wall at 1 m, range = metres until zero. cone: cos of half angle for spots (-1 = omni) */
  add({ pos, color = [1, 0.52, 0.17], power = 1, range = 7, dir = null, cone = -1 }) { const l = { pos, color, power, range, dir, cone }; this.list.add(l); return l; }
  remove(l) { this.list.delete(l); }
  update(focus) { const a = _rank; a.length = 0; for (const l of this.list) { const d = Math.max(0, l.pos.distanceTo(focus) - l.range * 0.5); if (d < 60) { l._k = (l.power * l.range) / (1 + d * d * 0.02); a.push(l); } } a.sort((p, q) => q._k - p._k); this.used.value = Math.min(a.length, this.slots); for (let i = 0; i < this.slots; i++) { const l = a[i], P = this.P.array[i], C = this.C.array[i], D = this.D.array[i]; if (!l) { C.set(0, 0, 0, 0); continue; } P.set(l.pos.x, l.pos.y, l.pos.z, 1 / l.range); C.set(l.color[0] * l.power, l.color[1] * l.power, l.color[2] * l.power, 0); if (l.dir) D.set(l.dir.x, l.dir.y, l.dir.z, l.cone); else D.set(0, 0, 0, -1); } }
  /** irradiance / PI at the shaded point */
  node() { this._fn ??= Fn(([pos, nor]) => { const s = vec3(0).toVar(); Loop({ start: int(0), end: this.used, type: 'int', condition: '<' }, ({ i }) => { const P = this.P.element(i), D = this.D.element(i); const d = P.xyz.sub(pos).toVar(); const l2 = dot(d, d).toVar(); const l = l2.sqrt().toVar(); const L = d.div(l.max(0.01)); const w = l.mul(P.w); const f = max(w.mul(w).mul(w).oneMinus(), 0); const spot = smoothstep(D.w, D.w.add(0.22), dot(L.negate(), D.xyz).add(D.w.add(1).mul(0.0001))); const s1 = mix(float(1), spot, step(-0.999, D.w)); s.addAssign(this.C.element(i).rgb.mul(f.mul(f)).mul(s1).mul(dot(nor, L).add(0.18).div(1.18).max(0)).div(l2.add(0.35))); }); return s; }).setLayout({ name: 'lampLight', type: 'vec3', inputs: [{ name: 'pos', type: 'vec3' }, { name: 'nor', type: 'vec3' }] }); return this._fn(positionWorld, normalWorld); }
}
const _rank = [];

export class Atmosphere {
  constructor(gfx, detail, lightField) {
    this.gfx = gfx; this.lf = lightField; const { scene } = gfx;
    const u = this.u = { keyIntensity: uniform(3.35), ambient: uniform(1.22), skyGain: uniform(new THREE.Vector3(1, 1, 1)), amb: uniform(new THREE.Vector3(1, 1, 1)), moonDir: uniform(new THREE.Vector3(-0.34, 0.46, -1).normalize()), moon: uniform(1), hazeDensity: uniform(1 / 2600), interior: uniform(0), fillDir: uniform(new THREE.Vector3(1, 0, 0)), fill: uniform(0.13) };
    const V = c => vec3(...c);
    const skyColor = Fn(([d]) => {
      const e = max(d.y, 0); // gradient measured from the reference footage
      const c = mix(V(COL.horizon), V(COL.low), smoothstep(0.0, 0.13, e)).toVar();
      c.assign(mix(c, V(COL.upper), smoothstep(0.10, 0.42, e))); c.assign(mix(c, V(COL.zenith), smoothstep(0.36, 0.95, e)));
      const glow = pow(max(dot(normalize(vec3(d.x, 0, d.z)), normalize(vec3(-0.35, 0, -1))), 0), 3); // where the sun went down
      c.mulAssign(glow.mul(0.30).mul(smoothstep(0.7, 0.0, e)).add(0.92));
      return c;
    });
    this.skyColor = skyColor;
    const cloudy = Fn(([d]) => {
      const c = skyColor(d).toVar(); const az = atan(d.x, d.z.negate()).div(6.2831853), el = d.y.add(az.mul(0.22)); // streaks along the horizon, slightly tilted
      const w = texture(detail.noise, vec2(az.mul(4).add(time.mul(0.0004)), el.mul(1.3))).rg.sub(0.5);
      const a = texture(detail.noise, vec2(az.mul(3).add(time.mul(0.0005)), el.mul(1.15).add(0.31)).add(w.mul(vec2(0.10, 0.07)))).r;
      const b = texture(detail.noise, vec2(az.mul(8), el.mul(4.2)).add(w.mul(0.12)).add(0.7)).r;
      const veil = smoothstep(0.44, 0.74, a.mul(0.72).add(b.mul(0.28))); const lowBand = smoothstep(0.0, 0.05, d.y).mul(smoothstep(0.55, 0.1, d.y));
      c.assign(mix(c, c.mul(1.26).add(vec3(0.020, 0.030, 0.034)), veil.mul(lowBand).mul(0.42)));
      c.mulAssign(mix(float(1), float(0.93), smoothstep(0.5, 0.3, a).mul(lowBand)));
      return c;
    });
    const dome = this.dome = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 32), new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false }));
    dome.name = 'sky'; dome.renderOrder = -10; dome.frustumCulled = false;
    dome.material.colorNode = Fn(() => {
      const d = normalize(positionLocal); const c = cloudy(d).mul(u.skyGain).toVar();
      const m = u.moonDir; const md = dot(d, m); const r = 0.0098;
      // moon: slightly gibbous disc with maria, plus faint halo
      const right = normalize(vec3(m.z.negate(), 0, m.x)); const up = normalize(right.cross(m)); const q = vec2(dot(d, right), dot(d, up)).div(r); const rr = dot(q, q);
      const disc = smoothstep(1.0, 0.90, rr).mul(smoothstep(0.0, 0.01, md)); const nz = max(rr.oneMinus(), 0).sqrt(); const lit = smoothstep(-0.12, 0.5, dot(vec3(q, nz), normalize(vec3(0.62, 0.25, 0.75))));
      const maria = texture(detail.noise, q.mul(0.11).add(0.37)).r; const moon = vec3(0.86, 0.87, 0.84).mul(mix(float(0.62), float(1.0), smoothstep(0.36, 0.6, maria)));
      c.assign(mix(c, moon.mul(lit.mul(0.95).add(0.05)).add(c.mul(0.4)), disc.mul(u.moon)));
      c.addAssign(vec3(0.20, 0.30, 0.42).mul(pow(max(md, 0), 2600).mul(0.35).add(pow(max(md, 0), 160).mul(0.05))).mul(u.moon));
      const sp = d.mul(210); const sc = floor(sp); const sh = fract(sin(dot(sc, vec3(12.9898, 78.233, 37.719))).mul(43758.5453)); const sd = length(fract(sp).sub(0.5));
      c.addAssign(vec3(0.6, 0.72, 0.9).mul(smoothstep(0.9965, 1.0, sh)).mul(smoothstep(0.16, 0.02, sd)).mul(smoothstep(0.25, 0.7, d.y)).mul(0.35));
      return c;
    })();
    scene.add(dome);

    // --- image based ambient: sky + snow ground, prefiltered once -----------------------------------------------------
    this.sky = bakeSkyLight(gfx.renderer, d => { const g = V(COL.ground).mul(mix(float(1), float(0.72), smoothstep(0, -0.8, d.y))); return mix(g, skyColor(d), smoothstep(-0.03, 0.03, d.y)); });
    const lf = this.lfNode = lightField.at(positionWorld);
    const keyTint = mix(V(COL.amber), V(COL.neutral), lf.g);
    const bounce = keyTint.mul(lf.r).mul(normalWorld.y.mul(-0.5).add(0.5)).mul(0.17);
    // the other lamps along the slope: weak light from the side that gives upright and round things their shape where a shadow keeps the main light away; flat ground gets none of it
    const across = vec3(normalWorld.x, 0, normalWorld.z), fill = keyTint.mul(u.fill).mul(smoothstep(0.0, 0.11, lf.r)).mul(length(across).add(dot(across, u.fillDir)).mul(0.5));
    // cool sky light, dimmed by canopy; warm fill inside / near buildings; a touch of warm bounce off flood-lit snow
    const cool = mix(vec3(1.75, 1.16, 1.0), vec3(1.03, 0.93, 0.90), smoothstep(0.12, 0.5, lf.r)); // a camera set for flood light sees the sky light in the shadows bluer
    const share = k => Fn(b => b.material?.userData?.[k] || float(1))(); // the snowball takes sky light and lamp light in shares of its own, tuned scene by scene (see ball.js)
    const warm = V(COL.warmFill).mul(lf.a).mul(normalWorld.y.mul(0.16).add(0.9)).add(bounce).add(fill).add((this.lamps = new Lamps()).node());
    scene.environmentNode = this.sky.node().mul(cool).mul(u.amb).mul(share('skyShare')).mul(u.ambient).mul(lf.b).add(warm.mul(share('lampShare')));

    // --- flood light --------------------------------------------------------------------------------------------------
    const key = this.key = new THREE.DirectionalLight(0xffffff, 1); key.castShadow = true;
    key.colorNode = keyTint.mul(lf.r).mul(2).mul(u.keyIntensity);
    key.shadow.mapSize.set(4096, 3072); const c = key.shadow.camera; c.near = 1; c.far = 190; c.left = -34; c.right = 34; c.top = 25; c.bottom = -25;
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.035; if (!/hardshadow/.test(location.search)) key.shadow.filterNode = makeSoftShadow(key.shadow, lf.r);
    scene.add(key, key.target);
    this.azimuth = 1.15; this.elevation = 0.30; this._dir = new THREE.Vector3(); this.setKey(this.azimuth, this.elevation);

    scene.fogNode = fog(mix(V(COL.haze), V(COL.low).mul(0.62), smoothstep(0.0, 0.25, positionView.normalize().y.abs())), exp(length(positionView).mul(u.hazeDensity).negate()).oneMinus().mul(0.94));
    for (const n of [scene.environmentNode, scene.fogNode]) { const k = n.getCacheKey(); n.getCacheKey = () => k; } // they never change. Without this every material that contains one of them gives it another key, and three translates everything on screen again
  }
  /** azimuth: 0 = from ahead, PI/2 = from the right, PI = from behind the camera */
  setKey(az, el) { this.azimuth = az; this.elevation = el; this._dir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)); const b = az < 0 ? -2.2 : 2.2; this.u.fillDir.value.set(Math.sin(b), 0, -Math.cos(b)); } // same side as the key light, but from behind the camera
  /** keep dome on camera and shadow box snapped to texels around the action */
  update(camera, focus) {
    softShadow.frame.value = (softShadow.frame.value + 1) % 64;
    this.dome.position.copy(camera.position); this.lamps.update(focus);
    const { key, _dir: d } = this; const sh = key.shadow, cam = sh.camera;
    const z = d, x = _x.set(0, 1, 0).cross(z).normalize(), y = _y.copy(z).cross(x);
    const tx = (cam.right - cam.left) / sh.mapSize.x, ty = (cam.top - cam.bottom) / sh.mapSize.y;
    const px = Math.round(focus.dot(x) / tx) * tx, py = Math.round(focus.dot(y) / ty) * ty, pz = focus.dot(z);
    _c.set(0, 0, 0).addScaledVector(x, px).addScaledVector(y, py).addScaledVector(z, pz);
    key.target.position.copy(_c); key.position.copy(_c).addScaledVector(z, 110); key.target.updateMatrixWorld(); key.updateMatrixWorld();
  }
}
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _c = new THREE.Vector3();
