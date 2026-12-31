// Graphics programs. The driver has to translate each one the first time it meets it: 0.1 to 0.6 s apiece on a first visit, and asked for one after another they would keep the player waiting for a minute.
// In the running game they are only asked for. All are translated side by side in the background, and what is not ready yet is simply not drawn, so nothing ever waits for a single one.
// One-off work (baked textures, scattering) is done twice while the game loads: once to ask for its programs, once for real when they have arrived.
export const programs = {
  /** how many may be translated at the same time. In the running game only a few: the browser needs the translator too, for its own small programs, and would freeze the picture until all earlier orders are done */
  limit: 99,
  loading: false, asked: 0, done: 0, open: new Set(), _lazy: 0, _wait: null, _jobs: [], _missed: 0,
  attach(r) {
    const me = this, P = r._pipelines, B = r.backend, get = P.getForRender.bind(P), is = P.isReady.bind(P), known = new WeakSet(); let L = [];
    P.updateForRender = o => { if (!me._lazy) return get(o); get(o, L); if (L.length) { me._track(L); L = []; } };
    P.isReady = o => { const k = is(o); if (!k) me._missed++; return k; };
    const compute = r.compute.bind(r), ready = c => { const p = P.has(c) && P.get(c).pipeline; return !!p && !!B.get(p).pipeline; };
    r.compute = (n, size) => { const late = (Array.isArray(n) ? n : [n]).filter(c => !ready(c)); if (!late.length || !(me._lazy || late.some(c => known.has(c)))) return compute(n, size); me._missed++; for (const c of late) if (!known.has(c)) { known.add(c); me._track([r.compileComputeAsync(c)]); } };
    const D = B.device, line = [], keep = o => (o === null || typeof o !== 'object' || /^\[object GPU/.test(Object.prototype.toString.call(o)) ? o : Array.isArray(o) ? o.map(keep) : Object.fromEntries(Object.entries(o).map(([k, v]) => [k, keep(v)]))); /* three empties the order form right after handing it in */ let busy = 0; const next = () => { while (line.length && busy < me.limit) { const [make, d, ok, no] = line.shift(); busy++; make(d).then(ok, no).finally(() => { busy--; next(); }); } };
    for (const n of ['createRenderPipelineAsync', 'createComputePipelineAsync']) { const make = D[n].bind(D); D[n] = d => new Promise((ok, no) => { line.push([make, busy < me.limit ? d : keep(d), ok, no]); next(); }); }
    // the little programs that make the smaller copies of a texture: one for each pixel format
    const U = B.textureUtils, mips = U.generateMipmaps.bind(U), pass = U._getPassUtils(); U.generateMipmaps = (t, ...a) => { if (!me._wait) mips(t, ...a); };
    if (this.loading) for (const format of ['rgba8unorm', 'rgba8unorm-srgb', 'r8unorm', 'rg8unorm']) this._track([pass.device.createRenderPipelineAsync({ label: 'mipmap-' + format, layout: 'auto', vertex: { module: pass.mipmapShaderModule }, fragment: { module: pass.mipmapShaderModule, entryPoint: 'main_2d_array', targets: [{ format }] } }).then(p => { pass.transferPipelines[format + '-2d-array'] ??= p; }, () => {})]);
  },
  _track(list) { const p = Promise.all(list), n = list.length; this.asked += n; this.open.add(p); this._wait?.push(p); p.then(() => { this.open.delete(p); this.done += n; }); },
  /** draw or compute without waiting: what is not ready is left out */
  lazy(fn) { this._lazy++; try { return fn(); } finally { this._lazy--; } },
  /** work that is done a single time. run may be called more than once, after only when it has really happened */
  once(run, after) { if (!this.loading || this._wait) { run(); after?.(); return; } const w = this._wait = []; try { this.lazy(run); } finally { this._wait = null; } this._jobs.push({ run, after, w }); },
  /** carry out the one-off work, in its order. known: only what has been asked for until now */
  async settle(known = false) { const end = known && this._jobs[this._jobs.length - 1]; while (known ? this._jobs.includes(end) : this._jobs.length) { const j = this._jobs[0]; await Promise.all(j.w); if (this._jobs[0] !== j) continue; this._missed = 0; j.run(); if (this._missed && (this.open.size || (j.tries = (j.tries || 0) + 1) < 3)) { /* after three tries with nothing under way the driver has refused a program: go on without that picture */ await Promise.race([...this.open, new Promise(r => setTimeout(r, 50))]); continue; } this._jobs.shift(); j.after?.(); } },
  /** everything asked for until now */
  async ready() { const s = [...this.open]; await Promise.all(s); },
};
export const once = (run, after) => programs.once(run, after);
