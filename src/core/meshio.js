// Loads baked .bin meshes (tools/sculpt) and packed photo textures.
import * as THREE from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const BASE = import.meta.env?.BASE_URL ?? './'; const cache = new Map();
/** fetch that survives a short network hiccup */
export async function get(url, tries = 3) { for (let i = 1; ; i++) { try { const r = await fetch(url); if (!r.ok) throw new Error(r.status + ' ' + url); return r; } catch (e) { if (i >= tries) throw e; await new Promise(r => setTimeout(r, 400 * i * i)); } } }
export function loadMeshes(file) { if (!cache.has(file)) cache.set(file, load(file)); return cache.get(file); }
async function load(file) {
  const [res] = await Promise.all([get(`${BASE}mesh/${file}.bin`), MeshoptDecoder.ready]);
  const raw = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); const hl = new DataView(raw.buffer).getUint32(0, true); const head = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + hl))); const base = 4 + hl; const out = { meta: head.meta };
  for (const [name, p] of Object.entries(head.parts)) {
    const g = new THREE.BufferGeometry(); const dec = (b, stride) => { const t = new Uint8Array(p.verts * stride); MeshoptDecoder.decodeVertexBuffer(t, p.verts, stride, raw.subarray(base + b[0], base + b[0] + b[1])); return t; };
    { const q = new Uint16Array(dec(p.attr.position.b, 8).buffer), a = new Float32Array(p.verts * 3), k = p.ext / 65535; for (let i = 0; i < p.verts; i++) for (let j = 0; j < 3; j++) a[i * 3 + j] = p.lo[j] + q[i * 4 + j] * k; g.setAttribute('position', new THREE.BufferAttribute(a, 3)); }
    { const q = new Int8Array(dec(p.attr.normal.b, 4).buffer), a = new Float32Array(p.verts * 3); for (let i = 0; i < p.verts; i++) { const x = q[i * 4], y = q[i * 4 + 1], z = q[i * 4 + 2], l = 1 / (Math.hypot(x, y, z) || 1); a[i * 3] = x * l; a[i * 3 + 1] = y * l; a[i * 3 + 2] = z * l; } g.setAttribute('normal', new THREE.BufferAttribute(a, 3)); }
    for (const [k, a] of Object.entries(p.attr)) { if (k === 'position' || k === 'normal') continue; const d = dec(a.b, a.s); if (a.t === 'f16') { const q = new Uint16Array(d.buffer), ss = a.s / 2, f = new Float32Array(p.verts * a.n), kx = a.ext / 65535; for (let i = 0; i < p.verts; i++) for (let j = 0; j < a.n; j++) f[i * a.n + j] = a.lo + q[i * ss + j] * kx; g.setAttribute(k.replace(/^f_/, ''), new THREE.BufferAttribute(f, a.n)); } else if (a.t === 'u8i') g.setAttribute(k, new THREE.BufferAttribute(new Uint16Array(d), 4)); else g.setAttribute(k, new THREE.BufferAttribute(d, a.s, true)); }
    const ib = new Uint8Array(p.tris * 3 * 4); MeshoptDecoder.decodeIndexBuffer(ib, p.tris * 3, 4, raw.subarray(base + p.index[0], base + p.index[0] + p.index[1])); const i32 = new Uint32Array(ib.buffer); g.setIndex(new THREE.BufferAttribute(p.verts < 65536 ? new Uint16Array(i32) : i32, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); out[name] = g;
  }
  return out;
}

const texCache = new Map();
/** photo('barnwood') -> { c, n, r } textures. c = albedo (sRGB), n = normal.xy + height, r = (ao, roughness, metal). Usable at once, pixels arrive async. */
export function photo(name) {
  if (texCache.has(name)) return texCache.get(name);
  const mk = (s, cs, fill) => { const t = new THREE.Texture(blank(fill)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = cs; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; t.name = `${name}_${s}`; const p = get(`${BASE}tex/${name}_${s}.avif`).then(r => r.blob()).then(b => createImageBitmap(b, { colorSpaceConversion: 'none', imageOrientation: 'flipY' })).then(im => { t.dispose(); t.image = im; t.flipY = false; t.needsUpdate = true; }).catch(e => console.warn('texture ' + t.name + ' missing: ' + e.message)); /* the plain colour stays */ pending.push(p); return t; };
  const o = { c: mk('c', THREE.SRGBColorSpace, '#77685c'), n: mk('n', THREE.NoColorSpace, '#808080'), r: mk('r', THREE.NoColorSpace, '#ffb000') }; texCache.set(name, o); return o;
}
export const pending = []; export const texturesReady = () => Promise.all(pending);
const blank = c => { const k = document.createElement('canvas'); k.width = k.height = 4; const x = k.getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 4, 4); return k; };
