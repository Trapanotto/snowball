// Tageszeiten. Sie wandern mit der gefahrenen Strecke ineinander über.
import { mix, smooth } from './math.js';
const D = Math.PI / 180;
// az: Winkel der Lichtquelle zur Fahrtrichtung, el: Höhe über dem Horizont
const KEYS = [
  { az: 21, el: 8.5, sun: [3.3, 1.55, .72], amb: [.2, .32, .62], gnd: [.13, .15, .25], zen: [.05, .13, .36], hzS: [1.35, .6, .3], hzA: [.4, .38, .58], fog: .0036, stars: .04, aurora: 0, lamp: .5, exp: .6, disc: 1, cloud: 1, snow: .25, sh: .5 },  // Abendrot
  { az: 12, el: 11, sun: [.42, .36, .52], amb: [.12, .22, .48], gnd: [.06, .1, .22], zen: [.018, .055, .19], hzS: [.62, .29, .3], hzA: [.1, .18, .38], fog: .0042, stars: .5, aurora: .1, lamp: 1, exp: 1.15, disc: .12, cloud: .8, snow: .5, sh: .4 },     // blaue Stunde
  { az: -24, el: 27, sun: [.42, .56, .88], amb: [.05, .095, .21], gnd: [.025, .045, .1], zen: [.005, .014, .045], hzS: [.09, .17, .32], hzA: [.045, .095, .2], fog: .0038, stars: 1, aurora: 1, lamp: 1.1, exp: 1.5, disc: .5, cloud: .3, snow: .3, sh: .5 }, // Nacht mit Nordlicht
  { az: -17, el: 7.5, sun: [2.9, 1.25, .9], amb: [.22, .28, .55], gnd: [.13, .13, .24], zen: [.07, .13, .36], hzS: [1.25, .56, .48], hzA: [.44, .34, .55], fog: .005, stars: .1, aurora: 0, lamp: .6, exp: .64, disc: 1, cloud: 1, snow: .7, sh: .5 },     // Morgenröte
  { az: 32, el: 25, sun: [2.9, 2.6, 2.2], amb: [.3, .48, .85], gnd: [.27, .33, .46], zen: [.06, .19, .56], hzS: [.8, .86, .98], hzA: [.5, .66, .92], fog: .0029, stars: 0, aurora: 0, lamp: .08, exp: .42, disc: 1, cloud: .7, snow: .12, sh: .55 },        // klarer Tag
];
const LEN = 750;
const out = { sun: [0, 0, 0], amb: [0, 0, 0], gnd: [0, 0, 0], zen: [0, 0, 0], hzS: [0, 0, 0], hzA: [0, 0, 0], dir: [0, 1, 0] };
export function palette(s) {
  const f = Math.max(s, 0) / LEN, i = Math.floor(f), a = KEYS[i % KEYS.length], b = KEYS[(i + 1) % KEYS.length], t = smooth(.45, 1, f - i);
  for (const k in a) if (Array.isArray(a[k])) for (let c = 0; c < 3; c++) out[k][c] = mix(a[k][c], b[k][c], t); else out[k] = mix(a[k], b[k], t);
  const az = out.az * D, el = out.el * D; out.dir[0] = Math.sin(az) * Math.cos(el); out.dir[1] = Math.sin(el); out.dir[2] = -Math.cos(az) * Math.cos(el);
  return out;
}
export const phaseName = s => Math.floor(Math.max(s, 0) / LEN) % KEYS.length;
