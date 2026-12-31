// Small math + seeded noise toolkit shared by the whole game (CPU side).
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, x) => clamp((x - a) / (b - a));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const smoother = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (t * 6 - 15) + 10); };
/** 1 inside [a,b], fading to 0 over `f` metres on both ends. */
export const band = (x, a, b, f) => smooth(a - f, a, x) * (1 - smooth(b, b + f, x));
export const damp = (cur, target, lambda, dt) => lerp(target, cur, Math.exp(-lambda * dt));
export const TAU = Math.PI * 2;

export function rng(seed = 1) {
  let a = (seed * 2654435761) >>> 0 || 1;
  const f = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.int = (lo, hi) => Math.floor(f.range(lo, hi + 1));
  f.pick = arr => arr[Math.floor(f() * arr.length)];
  f.sign = () => (f() < 0.5 ? -1 : 1);
  f.gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += f(); return (u - 3) / 0.7071; };
  return f;
}

export const hash2 = (x, y) => { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// 2D gradient noise, output roughly [-1, 1]
const G = new Float32Array(512); for (let i = 0; i < 256; i++) { const a = (i / 256) * TAU * 7.13; G[i * 2] = Math.cos(a); G[i * 2 + 1] = Math.sin(a); }
const P = new Uint8Array(512); { const r = rng(1337); const p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) P[i] = p[i & 255]; }
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const a = P[P[X] + Y] * 2, b = P[P[X + 1] + Y] * 2, c = P[P[X] + ((Y + 1) & 255)] * 2, d = P[P[X + 1] + ((Y + 1) & 255)] * 2;
  const n00 = G[a] * xf + G[a + 1] * yf, n10 = G[b] * (xf - 1) + G[b + 1] * yf, n01 = G[c] * xf + G[c + 1] * (yf - 1), n11 = G[d] * (xf - 1) + G[d + 1] * (yf - 1);
  return (n00 + (n10 - n00) * u + (n01 + (n11 - n01) * u - (n00 + (n10 - n00) * u)) * v) * 1.5;
}
export function fbm2(x, y, oct = 4, lac = 2.03, gain = 0.5) { let s = 0, a = 1, n = 0; for (let i = 0; i < oct; i++) { s += a * noise2(x, y); n += a; x = x * lac + 17.3; y = y * lac - 9.1; a *= gain; } return s / n; }
export function ridge2(x, y, oct = 4) { let s = 0, a = 1, n = 0; for (let i = 0; i < oct; i++) { const v = 1 - Math.abs(noise2(x, y)); s += a * v * v; n += a; x = x * 2.07 + 5.1; y = y * 2.07 + 3.7; a *= 0.5; } return s / n; }
