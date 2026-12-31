// average colour of small patches in an image. usage: node tools/probe.mjs img x,y,label x,y,label ...
import sharp from 'sharp';
const [img, ...pts] = process.argv.slice(2);
const { data, info } = await sharp(img).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
for (const p of pts) { const [x, y, l] = p.split(','); let s = [0, 0, 0], n = 0; for (let j = -6; j <= 6; j++) for (let i = -6; i <= 6; i++) { const X = +x + i, Y = +y + j; if (X < 0 || Y < 0 || X >= info.width || Y >= info.height) continue; const o = (Y * info.width + X) * 3; for (let c = 0; c < 3; c++) s[c] += data[o + c]; n++; } s = s.map(v => v / n); const L = s.map(lin); console.log((l || '').padEnd(22), 'sRGB', s.map(v => Math.round(v).toString().padStart(3)).join(' '), ' lin', L.map(v => v.toFixed(3)).join(' '), ' luma', (0.2126 * L[0] + 0.7152 * L[1] + 0.0722 * L[2]).toFixed(3)); }
