// Fetch approved CC0 photo textures from polyhaven.com (1k jpg) and shrink them to AVIF for shipping.
import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp';
const root = path.resolve(import.meta.dirname, '..'), cache = path.join(root, '.cache/ph'), out = path.join(root, 'public/tex'); for (const d of [cache, path.join(root, 'shots')]) fs.mkdirSync(d, { recursive: true });
// name in game -> polyhaven id, shipped size
const LIST = { barnwood: ['weathered_brown_planks', 1024], bark: ['pine_bark', 1024], plaster: ['white_plaster_rough_01', 512], rock: ['rock_face_03', 1024], leather: ['brown_leather', 512] };
const get = async u => { const r = await fetch(u, { headers: { 'User-Agent': 'texture-fetch' } }); if (!r.ok) throw new Error(u + ' ' + r.status); return r; };
await Promise.all(Object.entries(LIST).map(async ([name, [id, size]]) => {
  const f = await (await get(`https://api.polyhaven.com/files/${id}`)).json(); const src = {};
  for (const [k, key] of [['diff', 'Diffuse'], ['nor', 'nor_gl'], ['arm', 'arm'], ['disp', 'Displacement']]) { const e = f[key]?.['1k']?.jpg; if (!e) { console.log(name, 'missing', key); continue; } const p = path.join(cache, `${id}_${k}.jpg`); if (!fs.existsSync(p)) fs.writeFileSync(p, Buffer.from(await (await get(e.url)).arrayBuffer())); src[k] = p; }
  const sizes = [];
  await sharp(src.diff).resize(size, size).avif({ quality: 58, effort: 5 }).toFile(path.join(out, `${name}_c.avif`));
  // normal.xy + roughness + AO are packed so each material needs two fetches: N = (nx, ny, height), O = (ao, rough, -)
  const n = await sharp(src.nor).resize(size, size).removeAlpha().raw().toBuffer(), h = src.disp ? await sharp(src.disp).resize(size, size).greyscale().raw().toBuffer() : Buffer.alloc(size * size, 128); const nb = Buffer.alloc(size * size * 3); for (let i = 0; i < size * size; i++) { nb[i * 3] = n[i * 3]; nb[i * 3 + 1] = n[i * 3 + 1]; nb[i * 3 + 2] = h[i]; }
  await sharp(nb, { raw: { width: size, height: size, channels: 3 } }).avif({ quality: 68, effort: 5, chromaSubsampling: '4:4:4' }).toFile(path.join(out, `${name}_n.avif`));
  await sharp(src.arm).resize(size / 2, size / 2).avif({ quality: 50, effort: 5 }).toFile(path.join(out, `${name}_r.avif`));
  for (const s of ['c', 'n', 'r']) sizes.push(Math.round(fs.statSync(path.join(out, `${name}_${s}.avif`)).size / 1024));
  console.log(name.padEnd(10), id.padEnd(24), 'KB c/n/r', sizes.join(' / '));
}));
const tot = fs.readdirSync(out).reduce((a, f) => a + fs.statSync(path.join(out, f)).size, 0); console.log('total shipped', (tot / 1048576).toFixed(2), 'MB');
const names = Object.keys(LIST); const T = 256; const comp = []; for (let i = 0; i < names.length; i++) for (const [j, s] of ['c', 'n', 'r'].entries()) comp.push({ input: await sharp(path.join(out, `${names[i]}_${s}.avif`)).resize(T, T).toBuffer(), left: i * T, top: j * T }); await sharp({ create: { width: T * names.length, height: T * 3, channels: 3, background: '#000' } }).composite(comp).jpeg({ quality: 88 }).toFile(path.join(root, 'shots/textures.jpg'));
