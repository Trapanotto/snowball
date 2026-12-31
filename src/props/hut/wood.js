// Pine for everything indoors: a board atlas grown from a log model (annual rings cut at different distances from the pith, knots that bend the grain, fibres, drying checks).
// Baked once on the GPU at start-up. u = along the grain, 3.6 m per tile. v = 8 strips of 0.30 m: 0..2 heavy timber with checks, 3..6 clean boards, 7 end grain (12 cells of 0.3 m).
import * as THREE from 'three/webgpu';
import { Fn, uv, vec2, vec3, vec4, float, floor, fract, abs, exp, max, mix, smoothstep, length, step, sin, sqrt, dot, atan, select } from 'three/tsl';
import { bakeTexture, bakeNormal, pnoise, hash22 } from '../../core/gputex.js';

export const WOOD = { len: 3.6, wid: 0.3, rows: 8 };
const N = (x, y, per) => pnoise(vec2(x, y), float(per));

/** -> vec4(late wood, knot, check, tone) for an atlas uv */
const sideGrain = Fn(([p]) => {
  const row = floor(p.y.mul(8)).toVar(), t = fract(p.y.mul(8)).sub(0.5).mul(WOOD.wid).toVar();
  const h = hash22(vec2(row.mul(3.7).add(1.3), 7.1)).toVar(), h2 = hash22(vec2(row.mul(5.1).add(0.7), 2.9)).toVar();
  const quarter = step(0.66, h.x); // most boards are flat sawn (cathedrals), some show straight lines
  const c = mix(h.y.sub(0.5).mul(0.12), float(0.17).add(h.y.mul(0.1)), quarter), d = mix(float(0.022).add(h2.x.mul(0.05)), float(0.03), quarter);
  const warp = N(p.x.mul(4), row.mul(3.3).add(t.mul(2.2)), 4).mul(0.017).add(N(p.x.mul(11), row.mul(1.7).add(t.mul(7)), 11).mul(0.0055)).add(N(p.x.mul(38), row.mul(5.3).add(t.mul(24)), 38).mul(0.0011));
  let push = float(0), knot = float(0), halo = float(0), kr = float(0);
  for (let i = 0; i < 5; i++) {
    const k = hash22(vec2(row.mul(11.3).add(i * 2.9 + 0.5), i * 5.7 + 3.1)), k2 = hash22(vec2(i * 1.9 + 8.2, row.mul(7.7).add(i)));
    const ds = fract(p.x.sub(k.x).add(0.5)).sub(0.5).mul(WOOD.len), dt = t.sub(k.y.sub(0.5).mul(0.25)); const rad = mix(float(0.0085), float(0.020), k2.x.mul(k2.x));
    const q = length(vec2(ds.mul(mix(float(0.45), float(0.9), k2.y)), dt)).div(rad).add(N(ds.mul(90), dt.mul(90).add(i), 512).mul(0.12)).toVar();
    const ex = ds.div(rad.mul(6.5)), ey = dt.div(rad.mul(2.6)); push = push.add(exp(ex.mul(ex).add(ey.mul(ey)).negate()).mul(rad).mul(1.5));
    const e = float(0.0026).div(rad); knot = max(knot, smoothstep(e.add(1), e.oneMinus(), q)); halo = max(halo, exp(q.mul(-0.5))); kr = max(kr, smoothstep(e.add(1.12), 1.0, q).mul(smoothstep(e.mul(1.6).oneMinus(), 0.98, q)).add(sin(q.mul(13)).mul(0.5).add(0.5).mul(smoothstep(1, 0.7, q)).mul(0.4)));
  }
  const r = length(vec2(t.add(c), d.add(warp))).add(push); const w = mix(float(0.0052), float(0.0082), h2.y);
  const ring = r.div(w).add(N(p.x.mul(3), r.mul(42).add(row), 3).mul(0.6)); const f = fract(ring); const yr = hash22(vec2(floor(ring), row.add(2.3))).x; // every year differs
  const late = smoothstep(0.22, 0.86, f).mul(smoothstep(1.0, 0.90, f)).mul(yr.mul(0.55).add(0.5));
  const tc = h.y.sub(0.5).mul(0.11).add(N(p.x.mul(7), row.mul(9.1), 7).mul(0.012)).add(N(p.x.mul(60), row.mul(2.1), 60).mul(0.0014)); const win = smoothstep(-0.05, 0.42, N(p.x.mul(3), row.mul(4.7).add(0.5), 3)).mul(step(row, 2.5));
  const check = smoothstep(0.0022, 0.0006, abs(t.sub(tc))).mul(win);
  return vec4(late.mul(knot.oneMinus()), knot.add(halo.mul(0.22)), check, kr);
});
const endGrain = Fn(([p]) => { // growth rings seen from the front, radial checks
  const cell = floor(p.x.mul(12)); const a = vec2(fract(p.x.mul(12)).sub(0.5), fract(p.y.mul(8)).sub(0.5)).mul(0.3); const h = hash22(vec2(cell, 3.3)); const q = a.sub(h.sub(0.5).mul(0.13)).toVar();
  const ang = atan(q.y, q.x), r = length(q).mul(N(ang.mul(1.6), cell.mul(3.1), 64).mul(0.07).add(1)); const f = fract(r.div(0.0078)); const late = smoothstep(0.2, 0.85, f).mul(smoothstep(1, 0.9, f)); let check = float(0);
  for (let i = 0; i < 4; i++) { const g = hash22(vec2(cell.mul(1.7).add(i * 3.3), i + 0.7)); const an = g.x.mul(6.283); const dir = vec2(sin(an.add(1.5708)), sin(an)); const along = dot(q, dir), off = abs(q.x.mul(dir.y).sub(q.y.mul(dir.x)).add(N(along.mul(60), cell.add(i * 7), 512).mul(0.0022))); check = max(check, smoothstep(along.mul(0.022).add(0.0004), along.mul(0.008), off).mul(step(0.004, along)).mul(step(0.4, g.y))); }
  return vec4(late, smoothstep(0.004, 0.002, r), check, 0);
});
const isEnd = p => step(7, p.y.mul(8));

export function makeWood(renderer) {
  const fibre = p => N(p.x.mul(70), p.y.mul(2300), 4096).mul(0.6).add(N(p.x.mul(260), p.y.mul(1500).add(0.3), 4096).mul(0.4));
  const color = Fn(() => {
    const p = uv().toVar(); const F = sideGrain(p).toVar(), E = endGrain(p).toVar(), e = isEnd(p); const row = floor(p.y.mul(8)); const fb = fibre(p).toVar();
    const tone = N(p.x.mul(3), row.mul(2.7).add(fract(p.y.mul(8)).mul(0.7)), 3).mul(0.10).add(N(p.x.mul(9), p.y.mul(40), 512).mul(0.05)).add(hash22(vec2(row, 9.1)).x.sub(0.5).mul(0.16)).add(1);
    const early = vec3(0.665, 0.405, 0.142), lateC = vec3(0.455, 0.205, 0.050); const s = mix(early, lateC, F.x.mul(0.78)).toVar();
    const red = smoothstep(-0.1, 0.5, N(p.x.mul(2), row.mul(1.9).add(fract(p.y.mul(8)).mul(1.3)), 2)); s.mulAssign(mix(vec3(1), vec3(0.96, 0.86, 0.72), red.mul(0.6))); // heart wood is redder than sap wood
    s.assign(mix(s, vec3(0.30, 0.115, 0.032), F.y.clamp(0, 1).mul(0.85))); s.assign(mix(s, vec3(0.085, 0.030, 0.011), F.w.clamp(0, 1).mul(0.75))); s.mulAssign(tone.mul(fb.mul(0.10).add(1))); s.assign(mix(s, vec3(0.045, 0.018, 0.007), F.z.mul(0.93)));
    const g = mix(vec3(0.53, 0.295, 0.095), vec3(0.31, 0.135, 0.036), E.x.mul(0.8)).mul(fb.mul(0.05).add(1)).toVar(); g.assign(mix(g, vec3(0.035, 0.014, 0.006), E.z.add(E.y.mul(0.6)).clamp(0, 1).mul(0.92)));
    return vec4(sqrt(mix(s, g, e).max(0)), 1);
  })();
  const c = bakeTexture(renderer, 2048, color, { name: 'hutWood:c' });
  const height = p => { const F = sideGrain(p), E = endGrain(p); const e = isEnd(p); return mix(F.x.mul(0.20).add(F.y.mul(0.25)).sub(F.z.mul(2.2)).add(fibre(p).mul(0.16)), E.x.mul(0.25).sub(E.z.mul(2.2)), e); };
  const rough = p => { const F = sideGrain(p); return float(0.56).add(F.x.mul(-0.10)).add(F.y.mul(-0.10)).add(F.z.mul(0.35)).add(N(p.x.mul(14), p.y.mul(60), 1024).mul(0.06)).add(isEnd(p).mul(0.2)).clamp(0.2, 1); };
  const n = bakeNormal(renderer, 2048, height, 0.0032, rough, 'hutWood:n'); return { c, n };
}
