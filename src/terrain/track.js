// The endless centre line: base height, lateral wander, half width and side profile, sampled every metre and stitched from sections.
import { lerp, clamp, smooth, noise2, fbm2 } from '../core/math.js';

export class Track {
  constructor(seed = 1) { this.seed = seed; this.y = [0]; this.cx = [0]; this.w = [15]; this.right = [16]; this.left = [-9]; this.slope = [0.18]; this.sections = []; this.s = 0; }
  /** append a planned section: { length, slope, width, right, left, straight } (right/left = side hill angle in degrees) */
  append(sec) {
    const s0 = this.y.length - 1, L = Math.round(sec.length); sec.s0 = s0; sec.s1 = s0 + L; sec.length = L; this.sections.push(sec);
    const p = { slope: this.slope[s0], w: this.w[s0], r: this.right[s0], l: this.left[s0] };
    for (let i = 1; i <= L; i++) {
      const s = s0 + i, q = i, k = smooth(0, sec.blend ?? Math.min(26, L * 0.4), q); const f = v => (typeof v === 'function' ? v(q, L) : v);
      const slope = lerp(p.slope, f(sec.slope ?? 0.19), k); this.slope.push(slope); this.y.push(this.y[s - 1] - slope);
      this.w.push(lerp(p.w, f(sec.width ?? 15), k)); this.right.push(lerp(p.r, f(sec.right ?? 18), k)); this.left.push(lerp(p.l, f(sec.left ?? -8), k));
      const wander = 1 - (sec.straight ? smooth(0, 22, q) * (1 - smooth(L - 14, L, q) * (sec.straightOut ? 0 : 1)) : 0);
      const dir = sec.bend ? sec.bend(q) : (noise2(s / 170 + this.seed * 3.1, 7.7) * 0.34 + noise2(s / 71, this.seed * 1.7) * 0.12) * wander * clamp(s / 90) - this.cx[s - 1] * 0.003 * wander; /* gently back to the middle: the light plan is 192 m wide */ this.cx.push(this.cx[s - 1] + dir);
    }
    return sec;
  }
  _at(a, s) { const m = a.length - 1; if (s <= 0) return a[0] - (a === this.y ? s * this.slope[0] : 0); if (s >= m) return a[m] - (a === this.y ? (s - m) * this.slope[m] : 0); const i = Math.floor(s), t = s - i; const p0 = a[Math.max(0, i - 1)], p1 = a[i], p2 = a[i + 1], p3 = a[Math.min(m, i + 2)]; return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0))); }
  yAt(s) { return this._at(this.y, s); } cxAt(s) { return this._at(this.cx, s); } wAt(s) { return this._at(this.w, s); } slopeAt(s) { return this._at(this.slope, s); }
  rightAt(s) { return this._at(this.right, s); } leftAt(s) { return this._at(this.left, s); }
  sectionAt(s) { const a = this.sections; for (let i = a.length - 1; i >= 0; i--) if (s >= a[i].s0) return a[i]; return a[0]; }
  /** natural hill height without section features. u = metres right of the centre line */
  hill(u, s, x) {
    const w = this.wAt(s), y = this.yAt(s); const over = Math.abs(u) - w; const D = Math.PI / 180;
    let h = -0.012 * u * u / w + noise2(x / 23, s / 31) * 0.22 + noise2(x / 9.1, s / 12.7) * 0.06;
    if (over > -6) { const a = Math.tan((u > 0 ? this.rightAt(s) : this.leftAt(s)) * D); const k = 9; const ramp = (over + Math.sqrt(over * over + k * k) - (Math.sqrt(36 + k * k) - 6)) * 0.5; const e = smooth(-1, 26, over);
      h += ramp * a + e * (fbm2(x / 46, s / 46, 4) * 5.2 + fbm2(x / 13, s / 13, 3) * 0.9) + Math.exp(-(((over - 1.6) / 1.7) ** 2)) * (0.34 + 0.3 * noise2(s / 6.5, 3 + Math.sign(u) * 9)); h += smooth(60, 170, over) * (u > 0 ? 9 : -4) * (1 + noise2(x / 80, s / 90)); }
    return y + h;
  }
}
