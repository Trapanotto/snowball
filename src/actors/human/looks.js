// Colour logic: zone ids written by the sculpts -> albedo + surface preset.
import { FAB, lin } from './parts.js';
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const SKIN = { fair: [0.52, 0.285, 0.190], pink: [0.56, 0.270, 0.185], tan: [0.40, 0.205, 0.125], olive: [0.335, 0.180, 0.110], brown: [0.165, 0.080, 0.046] };
/** faces: zone 10 skin (a1 = blood under the skin, a2 = lips), 11 eye white, 12 pupil, 13 iris, 14 limbus, 15 teeth, 16 mouth inside. Teeth are of kind skin as well: kinds are interpolated, between smooth and skin lie all the fabrics */
const S = x => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
/* stubble 0..1: shadow of a beard around mouth, chin and jaw. rosy: how much blood shows, cold air and beer do that */
export const face = ({ skin = SKIN.fair, iris = [0.045, 0.048, 0.048], lips = 1, stubble = 0, rosy = 1 } = {}) => (z, x, y, zz, red, lip) => {
  if (z === 16) return { c: [0.055, 0.014, 0.012], f: [0.4, 0, 6, 0] }; if (z === 15) return { c: [0.66, 0.61, 0.52], f: [0.25, 0, 6, 0] }; if (z === 11) return { c: [0.27, 0.24, 0.225], f: [0.20, 0, 0, 0] }; if (z === 12) return { c: [0.004, 0.004, 0.004], f: [0.10, 0, 0, 0] }; if (z === 13) return { c: iris, f: [0.12, 0, 0, 0] }; if (z === 14) return { c: iris.map(v => v * 0.35), f: [0.14, 0, 0, 0] };
  let c = mix(skin, [skin[0] * 1.02, skin[1] * 0.60, skin[2] * 0.55], Math.min(1, red * rosy)); if (stubble) c = mix(c, [c[0] * 0.40, c[1] * 0.43, c[2] * 0.50], stubble * 0.75 * S((1.630 - Math.max(0, Math.abs(x) - 0.03) * 0.25 - y) / 0.022) * S((y - 1.505) / 0.03) * S((0.012 - zz) / 0.03) * (1 - lip)); c = mix(c, [skin[0] * 0.80, skin[1] * 0.46, skin[2] * 0.50], lip * 0.85 * lips); const f = [...FAB.skin]; f[0] = 0.50 - 0.12 * lip; return { c, f }; };
export const flat = (hex, f) => { const c = Array.isArray(hex) ? hex : lin(hex); return () => ({ c, f }); };
export const zones = map => { const m = Object.fromEntries(Object.entries(map).map(([k, [h, f]]) => [k, { c: Array.isArray(h) ? h : lin(h), f }])); return z => m[z] || m.def; };

/** hair: thins out towards the hairline, so skin shines through there */
export const tress = (c, skin = SKIN.fair) => (z, x, y, zz, edge) => ({ c: mix(c, [skin[0] * 0.80, skin[1] * 0.76, skin[2] * 0.74], edge * 0.90), f: FAB.hair });

const BLACK = 0x0b0c0f, inside = c => (Array.isArray(c) ? c : lin(c)).map(v => v * 0.55); // inner side of a cloth: close to its colour, so slivers at rims stay invisible
/** zipped tops: main cloth, shoulder panel, zips, pockets, prints, lining, cords */
export const top = ({ main, yoke = main, zip = BLACK, zipLow = zip, pocket = zip, print = zip, lining = inside(main), cord = zip, cuff = main, f = FAB.shell }) => zones({ 0: [main, f], 1: [zip, FAB.matte], 8: [zipLow, zipLow === main ? f : FAB.matte], 2: [pocket, pocket === main ? f : FAB.matte], 3: [print, print === main ? f : FAB.matte], 4: [yoke, f], 5: [cuff, f], 6: [lining, FAB.twill], 7: [cord, FAB.matte] });
export const cloth = (main, f = FAB.twill, extra = {}) => zones({ 0: [main, f], 6: [inside(main), FAB.twill], def: [main, f], ...extra });
export const knit = cloth;
