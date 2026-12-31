// World-space "light plan": where flood lights reach, how much sky a place sees (forest = dark), where warm interior light spills.
// One tiny scrolling texture that every material reads, so lighting is authored per track section at almost no cost.
import * as THREE from 'three/webgpu';
import { texture, vec2, positionWorld } from 'three/tsl';
import { clamp } from '../core/math.js';

export class LightField {
  constructor() {
    this.W = 128; this.H = 1024; this.xr = 192; this.sr = 1024; // metres covered: 1.5 m x 1 m texels
    this.data = new Uint8Array(this.W * this.H * 4);
    for (let i = 0; i < this.W * this.H; i++) { this.data[i * 4] = 0; this.data[i * 4 + 1] = 0; this.data[i * 4 + 2] = 255; this.data[i * 4 + 3] = 0; }
    const t = this.tex = new THREE.DataTexture(this.data, this.W, this.H, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; t.name = 'lightField';
    this.painted = 0;
  }
  /** r = flood light (x2), g = flood tint (0 amber .. 1 neutral), b = sky visibility, a = warm interior fill */
  at(pos = positionWorld) { return texture(this.tex, vec2(pos.x.div(this.xr).add(0.5), pos.z.negate().div(this.sr))); }
  /** fn(x, s) -> [flood 0..2, tint, sky, warm] ; rows are metres along the track (s = -z) */
  paint(s0, s1, fn, cx = () => 0) {
    const { W, H, data } = this;
    for (let s = Math.floor(s0); s < Math.ceil(s1); s++) { const row = ((s % H) + H) % H; for (let i = 0; i < W; i++) { const x = ((i + 0.5) / W - 0.5) * this.xr; const v = fn(x, s + 0.5); const o = (row * W + i) * 4; data[o] = clamp(v[0] * 0.5) * 255; data[o + 1] = clamp(v[1]) * 255; data[o + 2] = clamp(v[2]) * 255; data[o + 3] = clamp(v[3] || 0) * 255; } }
    this.tex.needsUpdate = true;
  }
  sample(x, s) { const { W, H, data } = this; const i = clamp(Math.round((x / this.xr + 0.5) * W - 0.5), 0, W - 1), row = ((Math.floor(s) % H) + H) % H, o = (row * W + i) * 4; return { flood: data[o] / 127.5, tint: data[o + 1] / 255, sky: data[o + 2] / 255, warm: data[o + 3] / 255 }; }
}
