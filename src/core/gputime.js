// How long the graphics card really works on one picture. Every pass notes when it begins and when it ends; the gaps in between, where the card waits for the processor, do not count.
// Asked every few pictures only and read back without waiting. Where the browser does not offer the clock, `ms` stays 0.
export class GpuTime {
  constructor(renderer, count = 160) {
    const back = renderer.backend, d = (this.device = back.device); this.count = count; this.k = 0; this.on = this.busy = false; this.last = []; this.ms = 0; if (!d.features.has('timestamp-query')) return;
    this.set = d.createQuerySet({ type: 'timestamp', count }); const size = count * 8, U = GPUBufferUsage; this.res = d.createBuffer({ size, usage: U.QUERY_RESOLVE | U.COPY_SRC }); this.out = d.createBuffer({ size, usage: U.COPY_DST | U.MAP_READ });
    back.initTimestampQuery = (_, desc) => { if (!this.on || this.k + 2 > count) { desc.timestampWrites = undefined; return; } desc.timestampWrites = { querySet: this.set, beginningOfPassWriteIndex: this.k, endOfPassWriteIndex: this.k + 1 }; this.k += 2; };
  }
  /** forget what was measured: the number of pixels has changed */
  clear() { this.last.length = 0; this.ms = 0; this.stale = this.busy; }
  begin() { if (!this.set || this.busy) return; this.on = true; this.k = 0; }
  end() {
    if (!this.on) return; this.on = false; if (!this.k) return; this.busy = true; const n = this.k, e = this.device.createCommandEncoder(); e.resolveQuerySet(this.set, 0, n, this.res, 0); e.copyBufferToBuffer(this.res, 0, this.out, 0, n * 8); this.device.queue.submit([e.finish()]);
    this.out.mapAsync(GPUMapMode.READ, 0, n * 8).then(() => {
      const T = new BigUint64Array(this.out.getMappedRange(0, n * 8)), P = []; for (let i = 0; i < n; i += 2) if (T[i] && T[i + 1] > T[i]) P.push([Number(T[i] - T[0]) / 1e6, Number(T[i + 1] - T[0]) / 1e6]); this.out.unmap(); this.busy = false; if (this.stale) return void (this.stale = false);
      P.sort((a, b) => a[0] - b[0]); let sum = 0, end = -1e9; for (const [a, b] of P) { sum += Math.max(0, b - Math.max(a, end)); end = Math.max(end, b); } // overlapping passes count once
      if (!(sum > 0 && sum < 500)) return; this.last.push(sum); if (this.last.length > 5) this.last.shift(); this.ms = [...this.last].sort((a, b) => a - b)[this.last.length >> 1];
    }).catch(() => { this.busy = false; });
  }
}
