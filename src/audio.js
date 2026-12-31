// Alle Geräusche entstehen aus Rauschen und Sinustönen; es wird keine Tondatei geladen.
export class Audio {
  constructor() { this.on = true; }
  start() {
    if (this.a) { if (this.a.state !== 'running') this.a.resume?.(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; let a; try { a = this.a = new C({ latencyHint: 'interactive' }); } catch { return; } a.resume?.();
    const n = a.sampleRate * 2, b = this.noise = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; l = l * .6 + w * .4; d[i] = l; }
    for (let i = 0; i < 2000; i++) d[i] = d[i] * i / 2000 + d[n - 2000 + i] * (1 - i / 2000);
    this.out = a.createGain(); this.out.gain.value = this.on ? .8 : 0; const c = a.createDynamicsCompressor(); this.out.connect(c); c.connect(a.destination);
    const loop = (type, f, q) => { const s = a.createBufferSource(), F = a.createBiquadFilter(), g = a.createGain(); s.buffer = b; s.loop = true; F.type = type; F.frequency.value = f; F.Q.value = q; g.gain.value = 0; s.connect(F); F.connect(g); g.connect(this.out); s.start(0, Math.random()); return { s, F, g }; };
    this.roll = loop('lowpass', 240, .8); this.hiss = loop('bandpass', 2600, .5); this.wind = loop('bandpass', 520, .7);
  }
  set(on) { this.on = on; if (this.a) this.out.gain.setTargetAtTime(on ? .8 : 0, this.a.currentTime, .04); }
  sleep(v) { if (this.a) v ? this.a.suspend() : this.a.resume(); }
  update(v, r, ground, ice, live) {
    if (!this.a) return; const t = this.a.currentTime, k = Math.min(v / 30, 1.2), s = (g, x) => g.setTargetAtTime(x, t, .06);
    s(this.roll.g.gain, live && ground ? (ice ? .25 : .75) * k * (.6 + r * .35) : 0); s(this.roll.F.frequency, 130 + 260 * k / (.5 + r)); s(this.roll.s.playbackRate, .5 + k * .5 / (.6 + r * .5));
    s(this.hiss.g.gain, live && ground ? (ice ? .14 : .07) * k : 0); s(this.hiss.F.frequency, ice ? 4200 : 2100); s(this.wind.g.gain, .02 + .16 * k * k); s(this.wind.F.frequency, 320 + 500 * k + 60 * Math.sin(t * .7));
  }
  burst(f, dur, vol, type = 'lowpass', to = f * .4) { if (this.a?.state !== 'running') return; const a = this.a, t = a.currentTime, s = a.createBufferSource(), F = a.createBiquadFilter(), g = a.createGain(); s.buffer = this.noise; F.type = type; F.frequency.setValueAtTime(f, t); F.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); s.connect(F); F.connect(g); g.connect(this.out); s.start(t, Math.random() * 1.5, dur + .05); }
  tone(f, dur, vol, type = 'sine', to = f, at = 0) { if (this.a?.state !== 'running') return; const a = this.a, t = a.currentTime + at, o = a.createOscillator(), g = a.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + .008); g.gain.exponentialRampToValueAtTime(.0005, t + dur); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur + .05); }
  hit(k = 1) { this.tone(120, .28, .7 * k, 'sine', 38); this.burst(1400, .3, .9 * k); }
  smash(k, wood) { this.tone(90, .2, .45, 'sine', 40); this.burst(wood ? 2600 : 1700, .22 + k * .1, .8, wood ? 'bandpass' : 'lowpass'); if (wood) this.tone(230 + Math.random() * 90, .09, .25, 'square', 110); }
  puff() { this.burst(900, .35, .5, 'lowpass', 200); this.tone(260, .16, .09, 'sine', 420); }
  jump() { this.burst(700, .16, .28, 'bandpass', 1500); } land(k) { this.burst(500, .2, .35 * k); this.tone(85, .14, .3 * k, 'sine', 45); }
  chime(i) { for (const [k, m] of [[0, 1], [1, 1.5]]) this.tone((i ? 880 : 784) * m, .5, .1, 'sine', (i ? 880 : 784) * m, k * .06); }
  best() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, .7, .11, 'sine', f, i * .09)); }
}
