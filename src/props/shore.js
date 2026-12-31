// Outline and banks of the frozen lake. Kept apart from lake.js: the scene shapes its ground with it at once, the lake itself is loaded later.
import { lerp, smooth, noise2, fbm2 } from '../core/math.js';

/** outline: a rounded, wobbling oval inside the rectangle. < 1 inside. x across, q = metres from the near shore */
const OVAL = 2.4; export const outline = (x, q, W, L, sx, sz) => { const a = W / 2 - 2.6, b = L / 2 - 2.2, X = Math.abs(x) / a, Y = Math.abs(q - L / 2) / b; return Math.pow(Math.pow(X, OVAL) + Math.pow(Y, OVAL), 1 / OVAL) + (noise2((x + sx) / 31, (q + sz) / 31) * 1.3 + noise2((x + sx) / 12, (q + sz) / 12) * 0.4 + noise2((x + sx) / 4.2, (q + sz) / 4.2) * 0.2 + noise2((x + sx) / 1.5, (q + sz) / 1.5) * 0.13 + noise2((x + sx) / 0.6, (q + sz) / 0.6) * 0.05) / Math.min(a, b); };
/** the same line for whoever shapes the ground around it. o: what `place` gets. -> (metres right of the middle, metres from the near shore) => metres outside of the ice, negative on it */
export const shoreOf = ({ x, z, length: L, width: W }) => { const sx = (x * 0.37) % 97, sz = (z * 0.29) % 89, a = W / 2 - 2.6, b = L / 2 - 2.2; return (X, q) => { const U = Math.abs(X) / a, V = Math.abs(q - L / 2) / b, r = Math.max(Math.pow(Math.pow(U, OVAL) + Math.pow(V, OVAL), 1 / OVAL), 0.05); return (outline(X, q, W, L, sx, sz) - 1) / Math.hypot(Math.pow(U / r, OVAL - 1) / a, Math.pow(V / r, OVAL - 1) / b); }; };
/** height of the snow above the ice, e metres outside of the line: a thick lumpy lip that people shovelled off the ice, behind it a soft rise. gate 0..1: trodden flat where one gets on and off */
export function bankAt(e, x, z, gate = 0) {
  if (e <= 0) return Math.max(e * 0.09, -0.3); const mid = noise2(x / 1.9, z / 1.9), fine = noise2(x / 0.62, z / 0.62), lump = fbm2(x / 5.2, z / 5.2, 2) * 0.5 + 0.5;
  const lip = (0.15 + 0.06 * mid + 0.04 * fine) * smooth(0, 0.3, e), heap = (0.16 + 0.32 * lump + 0.06 * mid) * smooth(0.15, 1.8, e) + 0.40 * smooth(1.2, 9, e), low = (0.06 + 0.035 * mid + 0.02 * fine) * smooth(0, 0.35, e) + 0.02 * smooth(0.4, 2, e); return lerp(lip + heap, low, gate);
}
