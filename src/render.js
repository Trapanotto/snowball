// Zeichnet ein Bild: Schattenkarte → Szene → (ab Stufe 2) Glühen, Lichtstrahlen, Farbabstimmung.
import * as S from './shaders.js';
import { finish, buffer, texture } from './gl.js';
import { TIERS } from './quality.js';
import { MODELS } from './models.js';
import { ico, mountains } from './mesh.js';
import { phases, SLOPE } from './terrain.js';
import { mMul, mPersp, mView, cross, norm, dot, clamp } from './math.js';
const ATTR = { a: 0, aN: 1, aC: 2, aE: 3, iP: 4, iS: 5, iQ: 6, iT: 7, iA: 4, iB: 5 };
const OBJ = 14, MAXI = 2600;

export class Renderer {
  constructor(canvas, gl) {
    this.c = canvas; this.gl = gl; this.t = -1; this.scale = 1;
    this.par = gl.getExtension('KHR_parallel_shader_compile');
    const f1 = gl.getExtension('EXT_color_buffer_float'), f2 = gl.getExtension('EXT_color_buffer_half_float');
    this.hdr = f1 ? [gl.R11F_G11F_B10F, gl.RGB, gl.HALF_FLOAT] : f2 ? [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT] : null;
    this.f = new Float32Array(120); this.ubo = buffer(gl, this.f.byteLength, gl.UNIFORM_BUFFER, gl.DYNAMIC_DRAW); gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, this.ubo);
    this.VP = this.f.subarray(0, 16); this.SM = this.f.subarray(16, 32); this.P = new Float32Array(16); this.V = new Float32Array(16); this.LP = new Float32Array(16); this.LV = new Float32Array(16);
    this.inst = new Float32Array(MAXI * OBJ); this.instB = buffer(gl, this.inst.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    this.pd = new Float32Array(1400 * 8); this.pB = buffer(gl, this.pd.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    this.qd = new Float32Array(64 * 8); this.qB = buffer(gl, this.qd.byteLength, gl.ARRAY_BUFFER, gl.DYNAMIC_DRAW);
    this.todo = Object.keys(MODELS).flatMap(k => MODELS[k].lods.map((_, i) => [k, i])); this.empty = gl.createVertexArray(); this.models = {}; this.geo = {};
    // Rauschtextur und Spur
    gl.activeTexture(gl.TEXTURE0); this.noise = texture(gl, 256, 256, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null, { filter: gl.LINEAR_MIPMAP_LINEAR, wrap: gl.REPEAT });
    const fb = gl.createFramebuffer(), p = finish(gl, this.prog(S.fsVS, S.noiseFS)); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.noise, 0);
    gl.viewport(0, 0, 256, 256); gl.disable(gl.DEPTH_TEST); gl.useProgram(p.p); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.deleteFramebuffer(fb); gl.deleteProgram(p.p); gl.generateMipmap(gl.TEXTURE_2D);
    const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameteri(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    this.trail = new Float32Array(1024 * 4); gl.activeTexture(gl.TEXTURE2); this.trailT = texture(gl, 1024, 1, gl.RGBA16F, gl.RGBA, gl.FLOAT, this.trail, { wrap: gl.REPEAT });
    gl.activeTexture(gl.TEXTURE1); this.noShadow = texture(gl, 1, 1, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null, { filter: gl.NEAREST }); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    this.patches = this.grid([...Array(15)].map((_, i) => i / 7 - 1), [...Array(15)].map((_, i) => i / 7 - 1), this.qB);
  }
  prog(vs, fs, defs = '') {
    const gl = this.gl, p = gl.createProgram(), head = '#version 300 es\n' + defs + (vs.includes('precision') ? '' : 'precision highp float;\n');
    const mk = (t, s) => { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h); return h; };
    const a = mk(gl.VERTEX_SHADER, head + vs), b = mk(gl.FRAGMENT_SHADER, '#version 300 es\n' + defs + fs);
    for (const k in ATTR) if (new RegExp('in vec\\d ' + k + ';').test(vs)) gl.bindAttribLocation(p, ATTR[k], k);
    gl.linkProgram(p); return { p, a, b, u: null };
  }
  grid(xs, ys, instB) {
    const gl = this.gl, v = new Float32Array(xs.length * ys.length * 2), n = xs.length, ix = []; let k = 0;
    for (const y of ys) for (const x of xs) { v[k++] = x; v[k++] = y; }
    for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < n - 1; i++) { const p = j * n + i; ix.push(p, p + 1, p + n, p + 1, p + n + 1, p + n); }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const vb = buffer(gl, v); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const ib = buffer(gl, new Uint16Array(ix), gl.ELEMENT_ARRAY_BUFFER);
    if (instB) { gl.bindBuffer(gl.ARRAY_BUFFER, instB); for (const l of [4, 5]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, (l - 4) * 16); gl.vertexAttribDivisor(l, 1); } }
    gl.bindVertexArray(null); return { vao, n: ix.length, vb, ib };
  }
  /** Modell bauen, sobald es gebraucht wird. */
  model(name, lod) {
    const k = name + lod; if (this.models[k]) return this.models[k];
    const gl = this.gl, d = MODELS[name], g = d.lods[lod](), vao = gl.createVertexArray(); gl.bindVertexArray(vao); buffer(gl, g.v);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(1, 4, gl.BYTE, false, 24, 12); gl.vertexAttribPointer(2, 4, gl.UNSIGNED_BYTE, true, 24, 16); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, 24, 20);
    buffer(gl, g.i, gl.ELEMENT_ARRAY_BUFFER); for (let i = 0; i < 8; i++) { gl.enableVertexAttribArray(i); if (i > 3) gl.vertexAttribDivisor(i, 1); } gl.bindVertexArray(null);
    return this.models[k] = { vao, n: g.count, piv: d.piv || [0, 0, 0, 0], list: [], count: 0, off: 0 };
  }
  /** Programme einer Stufe anstoßen; der Treiber übersetzt nebenher. */
  compile(t) {
    const q = TIERS[t], post = q.post && this.hdr, d = `#define HQ ${t}\n#define SH ${q.sh}\n#define NL ${q.nl}\n${post ? '' : '#define DIRECT\n'}`, P = (v, f, x = '') => this.prog(v, f, d + x);
    const o = { terrain: P(S.terrainVS, S.snowFS), patch: P(S.patchVS, S.snowFS, '#define PATCH\n'), obj: P(S.objVS, S.objFS), ball: P(S.ballVS, S.ballFS), mount: P(S.mountVS, S.mountFS), sky: P(S.skyVS, S.skyFS), part: P(S.partVS, S.partFS), flake: P(S.flakeVS, S.flakeFS) };
    if (q.sm) { o.depth = P(S.depthVS, S.depthFS); o.ballDepth = P(S.ballDepthVS, S.depthFS); }
    if (post) { o.down = P(S.fsVS, S.downFS); o.up = P(S.fsVS, S.upFS); o.post = P(S.fsVS, S.postFS); if (q.rays) o.ray = P(S.fsVS, S.rayFS); }
    return o;
  }
  ready(set) { return !this.par || Object.values(set).every(o => this.gl.getProgramParameter(o.p, this.par.COMPLETION_STATUS_KHR)); }
  /** Auf eine übersetzte Stufe umschalten. */
  use(t, set) {
    const gl = this.gl, q = TIERS[t]; for (const k in set) finish(gl, set[k]);
    if (this.set) for (const k in this.set) gl.deleteProgram(this.set[k].p);
    this.set = set; this.t = t; this.q = q; this.post = q.post && !!this.hdr;
    // Geländegitter: vorn fein, hinten grob
    const [nx, ny] = q.grid, xs = [], ys = []; for (let i = 0; i < nx; i++) { const k = i / (nx - 1) * 2 - 1; xs.push(Math.sign(k) * (Math.abs(k) * 14 + Math.pow(Math.abs(k), 2.6) * 96)); }
    for (let i = 0; i < ny; i++) { const k = i / (ny - 1); ys.push(-22 + k * 95 + Math.pow(k, 2.6) * (q.far + 40 - 73)); }
    if (this.ter) { gl.deleteVertexArray(this.ter.vao); gl.deleteBuffer(this.ter.vb); gl.deleteBuffer(this.ter.ib); } this.ter = this.grid(xs, ys);
    if (!this.geo['b' + q.ball]) { const { v, f } = ico(q.ball), vao = gl.createVertexArray(); gl.bindVertexArray(vao); buffer(gl, new Float32Array(v.flat())); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); buffer(gl, new Uint16Array(f), gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null); this.geo['b' + q.ball] = { vao, n: f.length }; }
    const mk = t > 1 ? 'mH' : 'mL';
    if (!this.geo[mk]) { const m = t > 1 ? mountains(1080, 40) : mountains(480, 22), vao = gl.createVertexArray(); gl.bindVertexArray(vao); buffer(gl, m.v); gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12); buffer(gl, m.i, gl.ELEMENT_ARRAY_BUFFER); gl.bindVertexArray(null); this.geo[mk] = { vao, A: m.A, per: m.per }; }
    this.mt = this.geo[mk];
    if (!this.flakes) { const n = TIERS[3].flakes, a = new Float32Array(n * 4).map(() => Math.random()); this.flakes = gl.createVertexArray(); gl.bindVertexArray(this.flakes); buffer(gl, a); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
      this.parts = gl.createVertexArray(); gl.bindVertexArray(this.parts); gl.bindBuffer(gl.ARRAY_BUFFER, this.pB); for (const l of [4, 5]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, (l - 4) * 16); gl.vertexAttribDivisor(l, 1); } gl.bindVertexArray(null); }
    // Schattenkarte
    gl.activeTexture(gl.TEXTURE1); if (this.shT) { gl.deleteTexture(this.shT); gl.deleteFramebuffer(this.shF); this.shT = this.shF = null; }
    if (q.sm) { this.shT = texture(gl, q.sm, q.sm, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
      this.shF = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shF); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shT, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); }
    else gl.bindTexture(gl.TEXTURE_2D, this.noShadow);
    this.w = 0; this.resize();
  }
  resize(scale = this.scale) {
    this.scale = scale; const cw = innerWidth, ch = innerHeight, q = this.q; if (!q || !cw || !ch) return;
    const r = Math.min(devicePixelRatio || 1, q.dpr, Math.sqrt(q.mp * 1e6 / (cw * ch))) * scale, w = Math.max(2, Math.round(cw * r)), h = Math.max(2, Math.round(ch * r));
    if (w === this.w && h === this.h) return; this.w = w; this.h = h; const gl = this.gl; this.c.width = w; this.c.height = h;
    for (const o of this.rt || []) { gl.deleteFramebuffer(o.f); if (o.t) gl.deleteTexture(o.t); for (const b of o.r || []) gl.deleteRenderbuffer(b); } this.rt = [];
    if (!this.post) return;
    const target = (w, h) => { gl.activeTexture(gl.TEXTURE3); const t = texture(gl, w, h, ...this.hdr, null), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); const o = { t, f, w, h }; this.rt.push(o); return o; };
    this.main = target(w, h); const ms = { f: gl.createFramebuffer(), r: [gl.createRenderbuffer(), gl.createRenderbuffer()] }; this.ms = ms; this.rt.push(ms); gl.bindFramebuffer(gl.FRAMEBUFFER, ms.f);
    const sup = [...(gl.getInternalformatParameter(gl.RENDERBUFFER, this.hdr[0], gl.SAMPLES) || [])], n = sup.find(x => x <= q.msaa) || 0, fmts = [this.hdr[0], gl.DEPTH_COMPONENT24], at = [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT];
    ms.r.forEach((b, i) => { gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, fmts[i], w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at[i], gl.RENDERBUFFER, b); });
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) { this.hdr = null; this.post = false; this.broken = true; return; }
    this.bl = []; for (let i = 0, x = w, y = h; i < q.bloom; i++) { x = Math.max(2, x >> 1); y = Math.max(2, y >> 1); this.bl.push(target(x, y)); }
    if (q.rays) this.ray = [target(w >> 2 || 1, h >> 2 || 1), target(w >> 2 || 1, h >> 2 || 1)];
  }
  /** Instanz anmelden. */
  add(name, lod, x, y, z, sx, sy, sz, q, r, g, b, ph) {
    const m = this.models[name + lod] || this.model(name, lod), l = m.list, k = m.count++ * OBJ;
    l[k] = x; l[k + 1] = y; l[k + 2] = z; l[k + 3] = sx; l[k + 4] = sy; l[k + 5] = sz; l[k + 6] = q[0]; l[k + 7] = q[1]; l[k + 8] = q[2]; l[k + 9] = q[3]; l[k + 10] = r; l[k + 11] = g; l[k + 12] = b; l[k + 13] = ph;
  }
  begin() { for (const k in this.models) this.models[k].count = 0; this.np = this.nq = 0; }
  trailRow(row, x, w, d) { const o = row * 4, t = this.trail; t[o] = x; t[o + 1] = w; t[o + 2] = d; this.dirty = true; }

  /** v: { s, off, x, cam, fwd, up, tx, ty, ball, q, squash, P(alette), lamps, wind, turn, time, speed, hit } */
  draw(v) {
    const gl = this.gl, f = this.f, q = this.q, P = v.P, set = this.set, put = (i, a, w) => { f[i] = a[0]; f[i + 1] = a[1]; f[i + 2] = a[2]; f[i + 3] = w; };
    const fw = norm(v.fwd), rt = norm(cross(fw, v.up)), up = cross(rt, fw), bk = [-fw[0], -fw[1], -fw[2]];
    mPersp(this.P, v.tx, v.ty, .35, 1000); mView(this.V, rt, up, bk, v.cam); mMul(this.VP, this.P, this.V);
    if (q.sm) { // Schattenkasten um den Ball; das Raster haftet an der Welt, damit Schatten nicht flimmern
      const R = q.shR, L = P.dir, lr = norm(cross([0, 1, 0], L)), lu = cross(L, lr), c = [v.ball[0] * .6, -SLOPE * R * .62, -R * .72], tex = 2 * R / q.sm, abs = [c[0], c[1] + v.y0, c[2] - v.s];
      const e = [lr, lu].map(a => { const d = dot(abs, a); return Math.round(d / tex) * tex - d; }), eye = [0, 1, 2].map(i => c[i] + lr[i] * e[0] + lu[i] * e[1] + L[i] * 130);
      mView(this.LV, lr, lu, L, eye); this.LP.fill(0); this.LP[0] = this.LP[5] = 1 / R; this.LP[10] = -2 / 260; this.LP[14] = -1; this.LP[15] = 1; mMul(this.SM, this.LP, this.LV);
    }
    put(32, v.cam, v.time); put(36, P.dir, v.s % 1024); put(40, P.sun, P.sh); put(44, P.amb, P.lamp); put(48, P.gnd, P.stars); put(52, P.zen, P.aurora); put(56, P.hzS, P.exp); put(60, P.hzA, P.fog); put(64, v.ball, v.ball[3]);
    phases(f, 68, v.s); put(76, rt, v.tx); put(80, up, v.ty); put(84, fw, v.off); f[88] = 0; f[89] = P.disc; f[90] = P.cloud; f[91] = 0; put(92, [2.6, 1.25, .42], q.nl); f.set(v.lamps, 96);
    gl.bindBuffer(gl.UNIFORM_BUFFER, this.ubo); gl.bufferSubData(gl.UNIFORM_BUFFER, 0, f);
    // Instanzen in einen gemeinsamen Puffer
    let n = 0; const I = this.inst; for (const k in this.models) { const m = this.models[k]; m.count = Math.min(m.count, MAXI - n); m.off = n; const e = m.count * OBJ, l = m.list, o = n * OBJ; for (let i = 0; i < e; i++) I[o + i] = l[i]; n += m.count; }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instB); gl.bufferData(gl.ARRAY_BUFFER, I.byteLength, gl.DYNAMIC_DRAW); if (n) gl.bufferSubData(gl.ARRAY_BUFFER, 0, I, 0, n * OBJ);
    if (this.np) { gl.bindBuffer(gl.ARRAY_BUFFER, this.pB); gl.bufferData(gl.ARRAY_BUFFER, this.pd.byteLength, gl.DYNAMIC_DRAW); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.pd, 0, this.np * 8); }
    if (this.nq) { gl.bindBuffer(gl.ARRAY_BUFFER, this.qB); gl.bufferData(gl.ARRAY_BUFFER, this.qd.byteLength, gl.DYNAMIC_DRAW); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.qd, 0, this.nq * 8); }
    if (this.dirty) { this.dirty = false; gl.activeTexture(gl.TEXTURE2); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1024, 1, gl.RGBA, gl.FLOAT, this.trail); }
    const objs = (pr, sh) => {
      gl.useProgram(pr.p); gl.bindBuffer(gl.ARRAY_BUFFER, this.instB);
      for (const k in this.models) { const m = this.models[k]; if (!m.count || sh && (k === 'tree2' || k === 'cable0')) continue; gl.bindVertexArray(m.vao); const o = m.off * OBJ * 4;
        gl.vertexAttribPointer(4, 3, gl.FLOAT, false, OBJ * 4, o); gl.vertexAttribPointer(5, 3, gl.FLOAT, false, OBJ * 4, o + 12); gl.vertexAttribPointer(6, 4, gl.FLOAT, false, OBJ * 4, o + 24); gl.vertexAttribPointer(7, 4, gl.FLOAT, false, OBJ * 4, o + 40);
        gl.uniform4fv(pr.u.uM, m.piv); gl.drawElementsInstanced(gl.TRIANGLES, m.n, gl.UNSIGNED_SHORT, 0, m.count); }
    };
    const ball = pr => { const g = this.geo['b' + q.ball]; gl.useProgram(pr.p); gl.uniform4fv(pr.u.uQ, v.q); gl.uniform4f(pr.u.uL, v.squash, 1 / Math.sqrt(v.squash), 0, 0); gl.bindVertexArray(g.vao); gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_SHORT, 0); };
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    if (q.sm) {
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.noShadow); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shF); gl.viewport(0, 0, q.sm, q.sm); gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 3); objs(set.depth, true); if (v.ball[3] > 0) ball(set.ballDepth); gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindTexture(gl.TEXTURE_2D, this.shT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.post ? this.ms.f : null); gl.viewport(0, 0, this.w, this.h); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    if (v.ball[3] > 0) ball(set.ball); objs(set.obj);
    gl.useProgram(set.terrain.p); gl.bindVertexArray(this.ter.vao); gl.drawElements(gl.TRIANGLES, this.ter.n, gl.UNSIGNED_SHORT, 0);
    // Berge: nur der sichtbare Ausschnitt des Rings
    const m = this.mt, half = Math.atan(v.tx) + .12, yaw = Math.atan2(fw[0], -fw[2]) + v.turn, T = Math.PI * 2, a0 = Math.floor((yaw - half) / T * m.A), cnt = Math.min(m.A, Math.ceil(half * 2 / T * m.A) + 1);
    gl.useProgram(set.mount.p); gl.uniform2f(set.mount.u.uR, Math.cos(v.turn), -Math.sin(v.turn)); gl.bindVertexArray(m.vao);
    for (let a = ((a0 % m.A) + m.A) % m.A, left = cnt; left > 0; a = 0) { const k = Math.min(left, m.A - a); gl.drawElements(gl.TRIANGLES, k * m.per, gl.UNSIGNED_INT, a * m.per * 4); left -= k; }
    gl.useProgram(set.sky.p); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.BLEND);
    if (this.nq) { gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2); gl.useProgram(set.patch.p); gl.bindVertexArray(this.patches.vao); gl.drawElementsInstanced(gl.TRIANGLES, this.patches.n, gl.UNSIGNED_SHORT, 0, this.nq); gl.disable(gl.POLYGON_OFFSET_FILL); }
    gl.depthMask(false); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    if (this.np) { gl.useProgram(set.part.p); gl.bindVertexArray(this.parts); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.np); }
    if (P.snow > .02) { gl.useProgram(set.flake.p); gl.uniform4f(set.flake.u.uW, v.wind[0], v.wind[1], v.wind[2], this.h / v.ty); gl.bindVertexArray(this.flakes); gl.drawArrays(gl.POINTS, 0, q.flakes * P.snow | 0); }
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    if (this.post) this.finishFrame(v, fw, rt, up);
    gl.depthMask(true); gl.bindVertexArray(null);
    const j = this.todo.shift(); if (j && !(j[0] === 'tree' && !j[1] && !q.lod[0])) this.model(...j); // je Bild ein Modell auf Vorrat, damit später nichts stockt
  }
  finishFrame(v, fw, rt, up) {
    const gl = this.gl, { set, bl, main, w, h, q } = this, P = v.P;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, main.f); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.bindVertexArray(this.empty); gl.activeTexture(gl.TEXTURE3);
    const pass = (pr, src, dst, a, b, c, d) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f); gl.viewport(0, 0, dst.w, dst.h); gl.bindTexture(gl.TEXTURE_2D, src.t); gl.uniform4f(pr.u.u, a, b, c, d); gl.drawArrays(gl.TRIANGLES, 0, 3); };
    gl.useProgram(set.down.p); let src = main; bl.forEach((d, i) => { pass(set.down, src, d, .75 / src.w * (i ? 1 : 1), .75 / src.h, i ? 0 : .85 / P.exp, 0); src = d; });
    let rays = 0;
    if (q.rays) { // Lichtstrahlen aus der hellen Gegend um die Sonne
      const z = dot(P.dir, fw), sx = dot(P.dir, rt) / z / v.tx, sy = dot(P.dir, up) / z / v.ty; rays = z > 0 ? P.disc * clamp(1.7 - Math.max(Math.abs(sx), Math.abs(sy)), 0, 1) * .55 : 0;
      if (rays > .01) { gl.useProgram(set.ray.p); pass(set.ray, bl[1], this.ray[0], sx * .5 + .5, sy * .5 + .5, 1, 0); pass(set.ray, this.ray[0], this.ray[1], sx * .5 + .5, sy * .5 + .5, 1, 0); gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, this.ray[1].t); gl.activeTexture(gl.TEXTURE3); } else rays = 0;
    }
    gl.useProgram(set.up.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = bl.length - 1; i > 0; i--) pass(set.up, bl[i], bl[i - 1], 1 / bl[i].w, 1 / bl[i].h, .85, 0); gl.disable(gl.BLEND);
    gl.useProgram(set.post.p); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, bl[0].t); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, main.t); gl.uniform4f(set.post.u.u, .11, rays, v.speed, v.hit); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
