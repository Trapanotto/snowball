// Times every render / compute pass of the page (tile based chips overlap their passes, so a pass counts from the end of the one before it) (loaded into the page by tools/passes.mjs). __gpu.run(n) draws n frames and returns the mean per pass.
window.__gpu = (() => {
  const d = __dev.gfx.renderer.backend.device, N = 4096, set = d.createQuerySet({ type: 'timestamp', count: N }), res = d.createBuffer({ size: N * 8, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }), out = d.createBuffer({ size: N * 8, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  let on = false, k = 0, names = []; const views = new WeakMap(), cv = GPUTexture.prototype.createView; GPUTexture.prototype.createView = function (...a) { const v = cv.apply(this, a); views.set(v, this); return v; };
  const E = GPUCommandEncoder.prototype, br = E.beginRenderPass, bc = E.beginComputePass, stamp = (name, desc) => { if (!on || k + 2 > N) return desc; names.push(name); const w = { querySet: set, beginningOfPassWriteIndex: k, endOfPassWriteIndex: k + 1 }; k += 2; return { ...desc, colorAttachments: desc.colorAttachments, depthStencilAttachment: desc.depthStencilAttachment, timestampWrites: w }; };
  E.beginRenderPass = function (desc) { const c = [...(desc.colorAttachments || [])].filter(Boolean), v = c[0]?.view || desc.depthStencilAttachment?.view, t = v instanceof GPUTexture ? v : views.get(v); return br.call(this, stamp(`${c.length ? c.length + 'x ' + (t?.format || '?') : 'depth'} ${t ? t.width + 'x' + t.height : '?'} ${(t?.label || '').slice(0, 34)}`, desc)); };
  E.beginComputePass = function (desc) { return bc.call(this, stamp('compute ' + (desc?.label || '').slice(0, 40), desc || {})); };
  return { async run(n = 30, step = 1 / 60) {
    const { gfx, game } = __dev, q = d.queue, sum = new Map(); let total = 0, frames = 0; for (let i = 0; i < 24; i++) { gfx.renderer.updateFrame(); __dev.frame(step); } await q.onSubmittedWorkDone();
    for (let f = 0; f < n; f++) {
      k = 0; names = []; on = true; gfx.renderer.updateFrame(); __dev.frame(step); on = false; if (!k) continue; const e = d.createCommandEncoder(); e.resolveQuerySet(set, 0, k, res, 0); e.copyBufferToBuffer(res, 0, out, 0, k * 8); q.submit([e.finish()]); await out.mapAsync(GPUMapMode.READ, 0, k * 8); const T = [...new BigUint64Array(out.getMappedRange(0, k * 8))].map(x => Number(x) / 1e6); out.unmap();
      let a = Infinity, b = 0; const seen = {}, L = []; names.forEach((m, i) => { const s = T[i * 2], z = T[i * 2 + 1]; if (!s || !z || z < s) return; a = Math.min(a, s); b = Math.max(b, z); const id = m + (seen[m] = (seen[m] || 0) + 1, seen[m] > 1 ? ' #' + seen[m] : ''); L.push([id, s, z]); }); L.sort((x, y) => x[2] - y[2]); let end = 0; for (const [id, s, z] of L) { (sum.get(id) || sum.set(id, []).get(id)).push(z - Math.max(end, s)); end = z; } total += b - a; frames++; // begin to end of the whole picture
    }
    const med = L => L.sort((x, y) => x - y)[L.length >> 1]; return { total: +(total / frames).toFixed(2), passes: [...sum].map(([m, L]) => [m, +med(L).toFixed(2)]) };
  } };
})(); 'ok'
