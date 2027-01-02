// Baukasten für Gitter: Drehkörper, Kapseln, Quader, Profile. Format je Ecke 24 Byte:
// Ort (3 float) | Normale + Körperteil (4 int8) | Farbe + Schnee (4 uint8) | Leuchten, Holz, Einfärben, Durchscheinen (4 uint8)
import { cross, norm, seeded, TAU, qRot } from './math.js';
const VB = new Float32Array(15 * 8192), IB = new Uint16Array(32768); // gemeinsamer Arbeitsspeicher, immer nur ein Gitter im Bau
export class Mesh {
  constructor() { this.k = 0; this.n = 0; this.set([.8, .8, .8]); this.q = null; this.o = [0, 0, 0]; }
  /** Material für alles Folgende. */
  set(c, { snow = 0, glow = 0, wood = 0, tint = 0, sss = 0, part = 0 } = {}) { this.c = c; this.m = { snow, glow, wood, tint, sss, part }; return this; }
  /** Lage für alles Folgende. */
  at(o = [0, 0, 0], q = null) { this.o = o; this.q = q; return this; }
  vert(p, n, dark = 1) {
    if (this.q) { p = qRot(this.q, p); n = qRot(this.q, n); }
    const m = this.m, c = this.c, o = this.o, i = this.n * 15;
    VB[i] = p[0] + o[0]; VB[i + 1] = p[1] + o[1]; VB[i + 2] = p[2] + o[2]; VB[i + 3] = n[0]; VB[i + 4] = n[1]; VB[i + 5] = n[2]; VB[i + 6] = m.part;
    VB[i + 7] = c[0] * dark; VB[i + 8] = c[1] * dark; VB[i + 9] = c[2] * dark; VB[i + 10] = m.snow; VB[i + 11] = m.glow; VB[i + 12] = m.wood; VB[i + 13] = m.tint; VB[i + 14] = m.sss;
    return this.n++;
  }
  tri(a, b, c) { const k = this.k; IB[k] = a; IB[k + 1] = b; IB[k + 2] = c; this.k = k + 3; }
  /** Drehkörper um y: Profil [[Radius, Höhe], …]. */
  lathe(prof, seg = 12, sx = 1, sz = 1) {
    const base = this.n, R = prof.length;
    for (let j = 0; j < R; j++) {
      const a = prof[Math.max(j - 1, 0)], b = prof[Math.min(j + 1, R - 1)], dr = b[0] - a[0], dy = b[1] - a[1];
      for (let k = 0; k <= seg; k++) { const t = k / seg * TAU, c = Math.cos(t), s = Math.sin(t); this.vert([prof[j][0] * c * sx, prof[j][1], prof[j][0] * s * sz], norm([dy * c / sx, -dr, dy * s / sz])); }
    }
    for (let j = 0; j < R - 1; j++) for (let k = 0; k < seg; k++) { const p = base + j * (seg + 1) + k, q = p + seg + 1; this.tri(p, q, p + 1); this.tri(p + 1, q, q + 1); }
    return this;
  }
  ball(c, r, seg = 12) {
    const [rx, ry, rz] = Array.isArray(r) ? r : [r, r, r], base = this.n, R = Math.max(4, seg * .6 | 0);
    for (let j = 0; j <= R; j++) for (let k = 0; k <= seg; k++) {
      const a = j / R * Math.PI, t = k / seg * TAU, n = [Math.sin(a) * Math.cos(t), -Math.cos(a), Math.sin(a) * Math.sin(t)];
      this.vert([c[0] + n[0] * rx, c[1] + n[1] * ry, c[2] + n[2] * rz], norm([n[0] / rx, n[1] / ry, n[2] / rz]));
    }
    for (let j = 0; j < R; j++) for (let k = 0; k < seg; k++) { const p = base + j * (seg + 1) + k, q = p + seg + 1; this.tri(p, q, p + 1); this.tri(p + 1, q, q + 1); }
    return this;
  }
  /** Rundstab oder Glied von a nach b, vorn und hinten gerundet. */
  limb(a, b, ra, rb = ra, seg = 8, round = true) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d), w = norm(d), u = norm(cross(Math.abs(w[1]) > .9 ? [1, 0, 0] : [0, 1, 0], w)), v = cross(w, u), base = this.n;
    const rings = round ? [[-ra * .95, ra * .3, -.95], [-ra * .6, ra * .8, -.6], [0, ra, 0], [L, rb, 0], [L + rb * .6, rb * .8, .6], [L + rb * .95, rb * .3, .95]] : [[0, 0, -1], [0, ra, -1], [0, ra, 0], [L, rb, 0], [L, rb, 1], [L, 0, 1]];
    for (const [h, r, nz] of rings) for (let k = 0; k <= seg; k++) {
      const t = k / seg * TAU, c = Math.cos(t), s = Math.sin(t), nr = Math.sqrt(1 - nz * nz), x = u.map((_, i) => u[i] * c + v[i] * s);
      this.vert([0, 1, 2].map(i => a[i] + w[i] * h + x[i] * r), [0, 1, 2].map(i => x[i] * nr + w[i] * nz));
    }
    for (let j = 0; j < rings.length - 1; j++) for (let k = 0; k < seg; k++) { const p = base + j * (seg + 1) + k, q = p + seg + 1; this.tri(p, p + 1, q); this.tri(p + 1, q + 1, q); }
    return this;
  }
  box(c, s) {
    const h = s.map(x => x / 2);
    for (let ax = 0; ax < 3; ax++) for (const sg of [-1, 1]) {
      const n = [0, 0, 0]; n[ax] = sg; const u = (ax + 1) % 3, v = (ax + 2) % 3, id = [];
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [0, 0, 0]; p[ax] = sg * h[ax]; p[u] = a * h[u]; p[v] = b * h[v]; id.push(this.vert([p[0] + c[0], p[1] + c[1], p[2] + c[2]], n)); }
      this.tri(id[0], id[1], id[2]); this.tri(id[0], id[2], id[3]);
    }
    return this;
  }
  /** Profil in xy, gezogen von z0 bis z1. */
  extrude(poly, z0, z1) {
    const n = poly.length;
    for (let k = 0; k < n; k++) {
      const a = poly[k], b = poly[(k + 1) % n], N = norm([b[1] - a[1], a[0] - b[0], 0]);
      const i = [[...a, z0], [...b, z0], [...b, z1], [...a, z1]].map(p => this.vert(p, N)); this.tri(i[0], i[1], i[2]); this.tri(i[0], i[2], i[3]);
    }
    for (const [z, s] of [[z0, -1], [z1, 1]]) { const i = poly.map(p => this.vert([...p, z], [0, 0, s])); for (let k = 1; k < n - 1; k++) this.tri(i[0], i[k], i[k + 1]); }
    return this;
  }
  pack() {
    const N = this.n, b = new ArrayBuffer(N * 24), f = new Float32Array(b), s = new Int8Array(b), u = new Uint8Array(b);
    for (let k = 0; k < N; k++) {
      const q = k * 15, o = k * 24; f[k * 6] = VB[q]; f[k * 6 + 1] = VB[q + 1]; f[k * 6 + 2] = VB[q + 2];
      for (let i = 0; i < 3; i++) s[o + 12 + i] = Math.round(VB[q + 3 + i] * 127); s[o + 15] = VB[q + 6];
      for (let i = 0; i < 8; i++) u[o + 16 + i] = Math.min(255, Math.max(0, VB[q + 7 + i] * 255 + .5));
    }
    return { v: b, i: IB.slice(0, this.k), count: this.k };
  }
}

/** Kugel aus gleichmäßigen Dreiecken. */
export function ico(level) {
  const t = (1 + Math.sqrt(5)) / 2; let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
  let f = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
  while (level--) {
    const m = new Map(), g = [], mid = (a, b) => { const k = a < b ? a * 1e5 + b : b * 1e5 + a; if (!m.has(k)) { m.set(k, v.length); v.push(norm([v[a][0] + v[b][0], v[a][1] + v[b][1], v[a][2] + v[b][2]])); } return m.get(k); };
    for (let i = 0; i < f.length; i += 3) { const [a, b, c] = [f[i], f[i + 1], f[i + 2]], x = mid(a, b), y = mid(b, c), z = mid(c, a); g.push(a, x, z, b, y, x, c, z, y, x, y, z); }
    f = g;
  }
  return { v, f };
}

// ---------- Rauschen ----------
const S = 256;
function lattice(seed) { const r = seeded(seed), a = new Float32Array(S * S); for (let i = 0; i < a.length; i++) a[i] = r(); return a; }
/** Bergring: Grate aus gefaltetem Rauschen, 360 Grad, damit sich das Panorama mit der Fahrt drehen kann. */
export function mountains(A, R) {
  const L = lattice(21), g = (x, y) => L[(y & 255) * S + (x & 255)];
  const vn = (x, y) => { const a = Math.floor(x), b = Math.floor(y); let u = x - a, v = y - b; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const p = g(a, b), q = g(a, b + 1); return p + (g(a + 1, b) - p) * u + ((q + (g(a + 1, b + 1) - q) * u) - (p + (g(a + 1, b) - p) * u)) * v; };
  const H = (x, z) => {
    const r = Math.hypot(x, z); let f = .5, a = .55, s = 0, w = 1;
    for (let o = 0; o < 7; o++) { let n = 1 - Math.abs(vn(x * f + 40 + o * 9.7, z * f + 40 - o * 5.3) * 2 - 1); n *= n * w; s += n * a; w = Math.min(1, n * 1.7); f *= 2.07; a *= .5; }
    const m = Math.min(1, Math.max(0, (r - 2.6) / 2.6)), big = .55 + .9 * vn(x * .33 + 9, z * .33 + 5); return -1.15 + m * m * (3 - 2 * m) * (.3 + s * 1.35 * big);
  };
  const v = new Float32Array((A + 1) * R * 6), idx = new Uint32Array(A * (R - 1) * 6); let k = 0, q = 0;
  for (let a = 0; a <= A; a++) for (let j = 0; j < R; j++) {
    const t = a / A * TAU, r = 2.6 + 7 * Math.pow(j / (R - 1), 1.25), x = Math.sin(t) * r, z = -Math.cos(t) * r, h = H(x, z);
    v[k] = x; v[k + 1] = h; v[k + 2] = z; k += 6;
  }
  // Normalen aus den Nachbarpunkten
  const V = (a, j) => ((a + A) % A * R + j) * 6;
  for (let a = 0; a <= A; a++) for (let j = 0; j < R; j++) {
    const p = V(a - 1, j), t = V(a + 1, j), l = V(a, Math.max(j - 1, 0)), m = V(a, Math.min(j + 1, R - 1)), o = (a * R + j) * 6;
    const ax = v[t] - v[p], ay = v[t + 1] - v[p + 1], az = v[t + 2] - v[p + 2], bx = v[m] - v[l], by = v[m + 1] - v[l + 1], bz = v[m + 2] - v[l + 2];
    let nx = by * az - bz * ay, ny = bz * ax - bx * az, nz = bx * ay - by * ax; const q = (ny < 0 ? -1 : 1) / (Math.hypot(nx, ny, nz) || 1); v[o + 3] = nx * q; v[o + 4] = ny * q; v[o + 5] = nz * q;
  }
  for (let a = 0; a < A; a++) for (let j = 0; j < R - 1; j++) { const p = a * R + j; idx.set([p, p + 1, p + R, p + 1, p + R + 1, p + R], q); q += 6; }
  return { v, i: idx, A, per: (R - 1) * 6 };
}
