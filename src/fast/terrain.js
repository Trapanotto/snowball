// Der Hang ist eine Formel. Dieselbe Formel steht als GLSL in shaders.js (hgt), deshalb
// braucht das Gelände weder Speicher noch Nachladen und ruckelt nie.
// x = quer, s = zurückgelegte Strecke. Weltachse z = -s.
const { sin, abs, min, max } = Math, TAU = Math.PI * 2;
export const W = 9;            // halbe Breite der Bahn
export const EDGE = W - .3;    // so weit lässt sich lenken: nie an den Hindernissen vorbei
export const SLOPE = 0.18;
const K = [.011, .023, .05, .021, .31, .006, .083, .19], P = [.4, 1.3, 0, 2, .7, 0, 1.1, 2.7];
export const center = s => 12 * sin(K[0] * s + P[0]) + 6 * sin(K[1] * s + P[1]);
export function height(x, s) {
  const u = x - center(s), t = max(abs(u) - W, 0);
  const b = .2 + .8 * (.5 + .5 * sin(K[5] * s + P[5] + (u > 0 ? 2.4 : 0))), e = min(t * .1, 1);
  return -SLOPE * s + 1.6 * sin(K[2] * s + P[2]) + 2.5 * sin(K[3] * s + P[3])
    + .16 * sin(K[4] * s + P[4] + x * .2) * sin(x * .37)
    + t * t / (t + 14) * b * .95
    + e * (1.6 * sin(K[6] * s + P[6] + x * .06) * sin(x * .11) + .6 * sin(K[7] * s + P[7] - x * .23));
}
/** Phasen für die GPU, mit doppelter Genauigkeit gerechnet: auch nach 100 km zittert nichts. */
export const phases = (o, i, s0) => { for (let k = 0; k < 8; k++) o[i + k] = (K[k] * s0 + P[k]) % TAU; };
