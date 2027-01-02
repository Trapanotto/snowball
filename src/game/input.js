// Keyboard, mouse, touch and gamepad, reduced to: steer -1..1, a hop, a "go".
const STEER = /^(Key[AD]|Arrow(Left|Right))$/, HOP = ['Space', 'ArrowUp', 'KeyW', 'Enter'];
const unit = v => Math.max(-1, Math.min(1, v));

export class Input {
  constructor(el) {
    this.k = new Set(); this.steer = 0; this.hop = this.go = this.pauseHit = this.muteHit = false;
    this.mx = 0; this.mt = -9; this.m0 = null; // where the mouse is (-1..1) and when it last moved; below 0 it does not steer
    this.touch = null; this.pads = true; this.any = null; // any: called on every real user action, browsers only allow sound after one

    addEventListener('keydown', e => {
      if (e.target.tagName === 'BUTTON' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return; this.k.add(e.code);
      if (HOP.includes(e.code)) { this.hop = this.go = true; e.preventDefault(); }
      if (e.code === 'KeyP' || e.code === 'Escape') this.pauseHit = true;
      if (e.code === 'KeyM') this.muteHit = true;
      if (e.code.startsWith('Arrow')) e.preventDefault();
      if (STEER.test(e.code)) this.still(); // whoever steers with keys does not want the mouse to pull
      this.any?.();
    });
    addEventListener('keyup', e => this.k.delete(e.code)); addEventListener('blur', () => this.k.clear());

    el.addEventListener('contextmenu', e => e.preventDefault());
    el.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return; this.any?.(); this.go = true;
      if (e.pointerType !== 'touch' || (this.touch && this.touch.id !== e.pointerId)) { this.hop = true; return; } // a click, or a second finger
      this.touch = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, t: performance.now() };
    });
    addEventListener('pointermove', e => {
      if (e.pointerType !== 'touch') { if (this.mt < 0 && Math.abs(e.clientX - (this.m0 ??= e.clientX)) < 24) return; this.m0 = null; this.mx = (e.clientX / innerWidth) * 2 - 1; this.mt = performance.now(); return; }
      const t = this.touch; if (t?.id !== e.pointerId) return; t.dx = e.clientX - t.x; if (Math.abs(t.dx) > 90) t.x = e.clientX - Math.sign(t.dx) * 90;
      if (t.y - e.clientY > 46) { this.hop = true; t.y = e.clientY; } else if (e.clientY > t.y) t.y = e.clientY; // a flick upwards hops
    });
    const up = e => { this.any?.(); const t = this.touch; if (t?.id !== e.pointerId) return; if (e.type === 'pointerup' && performance.now() - t.t < 220 && Math.abs(t.dx) < 12) this.hop = true; /* a short tap */ this.touch = null; };
    addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  /** the mouse only steers again after it has really been moved */
  still() { this.mt = -9; this.m0 = null; }
  _pad() { if (!this.pads) return null; try { for (const g of navigator.getGamepads?.() || []) if (g?.connected && g.mapping === 'standard') return g; /* pedals and other odd devices would steer all the time */ } catch { this.pads = false; /* not allowed inside a frame */ } return null; }
  poll() {
    const k = this.k; let s = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    if (!s && this.touch) s = unit(this.touch.dx / 70);
    if (!s && this.mt > 0 && !this.touch) { const m = Math.abs(this.mx) < 0.06 ? 0 : this.mx - Math.sign(this.mx) * 0.06; s = unit(m * 1.9); }
    const g = this._pad(); if (g) { // stick or cross steers, any of the four face buttons hops, Start pauses
      const on = i => !!g.buttons[i]?.pressed, x = g.axes[0] || 0, cross = (on(15) ? 1 : 0) - (on(14) ? 1 : 0); if (cross) s = cross; else if (Math.abs(x) > 0.14) s = unit((x - Math.sign(x) * 0.14) / 0.8);
      const b = on(0) || on(1) || on(2) || on(3), st = on(9); if (cross || Math.abs(x) > 0.14) this.still(); if (b && !this.gb) { this.hop = this.go = true; this.any?.(); } if (st && !this.gs) this.pauseHit = true; this.gb = b; this.gs = st;
    }
    this.steer = s; const r = { steer: s, hop: this.hop, go: this.go, pause: this.pauseHit, mute: this.muteHit }; this.hop = this.go = this.pauseHit = this.muteHit = false; return r;
  }
}
