// Reads public/mesh/hut_light.bin (see tools/sculpt/hut_bake.mjs): light per vertex, light map atlas, light around every piece of furniture, coarse light volume for furniture that has been knocked away.
import * as THREE from 'three/webgpu';
import { VOL } from './scene.js';
import { get } from '../../core/meshio.js';
const BASE = import.meta.env?.BASE_URL ?? './';
export async function loadLight() {
  const res = await get(`${BASE}mesh/hut_light.bin`); const raw = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); const hl = new DataView(raw.buffer).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + hl))); let o = 4 + hl; const out = { head };
  for (const [name, n, ch, row] of head.maps) { // planes, each stored as difference to its left (and upper) neighbour
    const s = ch === 3 ? 4 : ch, a = new Uint8Array(n * s); for (let c = 0; c < ch; c++) { const p = raw.subarray(o, o + n); o += n; for (let i = 1; i < n; i++) p[i] = (p[i] + (row && i >= row && i % row ? (p[i - 1] + p[i - row]) >> 1 : p[i - 1])) & 255; for (let i = 0; i < n; i++) a[i * s + c] = p[i]; } if (ch === 3) for (let i = 0; i < n; i++) a[i * 4 + 3] = 255; out[name] = a;
  }
  const [w, h] = head.atlas; const t = out.map = new THREE.DataTexture(out.atlas, w, h, THREE.RGBAFormat, THREE.UnsignedByteType); t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; t.name = 'hutLight'; out.verts4 = name => { const e = head.verts.find(q => q[0] === name); return e ? out.verts.subarray(e[1] * 4, (e[1] + e[2]) * 4) : null; }; return out;
}
/** light arriving from the six directions at a point of hut space, trilinear, written as 6 x (R, G/R code, sky) bytes like the baked ones */
export function volumeAt(L, x, y, z, out, o) {
  const [nx, ny, nz] = VOL.n, fx = Math.min(nx - 1.001, Math.max(0, (x - VOL.o[0]) / VOL.c[0])), fy = Math.min(ny - 1.001, Math.max(0, (y - VOL.o[1]) / VOL.c[1])), fz = Math.min(nz - 1.001, Math.max(0, (z - VOL.o[2]) / VOL.c[2])), i = fx | 0, j = fy | 0, k = fz | 0, a = fx - i, b = fy - j, c = fz - k, V = L.vol; const q = ACC; q.fill(0);
  for (let e = 0; e < 8; e++) { const w = (e & 1 ? a : 1 - a) * (e & 2 ? b : 1 - b) * (e & 4 ? c : 1 - c); if (w < 1e-4) continue; const p = ((i + (e & 1)) + nx * ((j + ((e >> 1) & 1)) + ny * (k + (e >> 2)))) * 9; for (let m = 0; m < 9; m++) q[m] += V[p + m] * w; }
  const R = q[0] / 255, S = q[2] / 255; for (let d = 0; d < 6; d++) { const ax = d >> 1, sg = d & 1 ? -1 : 1; const fw = Math.max(0.04, 1 + sg * (q[3 + ax] / 255 * 2 - 1) * 2), fs = Math.max(0.04, 1 + sg * (q[6 + ax] / 255 * 2 - 1) * 2); out[o + d * 4] = Math.min(255, R * Math.sqrt(fw) * 255); out[o + d * 4 + 1] = q[1]; out[o + d * 4 + 2] = Math.min(255, S * Math.sqrt(fs) * 255); }
}
const ACC = new Float32Array(9);
