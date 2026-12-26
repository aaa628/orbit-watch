// Three days of near misses on one strip. Taller, redder marks are closer passes.
export class Timeline {
  constructor(canvas, cat, { onScrub, onPick, onHover }) {
    Object.assign(this, { canvas, cat, onScrub, onPick, onHover, hover: null, t: cat.start, chosen: null });
    new ResizeObserver(() => { this.size(); this.draw(); }).observe(canvas);
    let down = null;
    const x = e => e.clientX - canvas.getBoundingClientRect().left;
    canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); down = { x: x(e), moved: false }; });
    canvas.addEventListener('pointermove', e => {
      if (down && (down.moved || Math.abs(x(e) - down.x) > 4)) { down.moved = true; onScrub(this.timeAt(x(e))); this.setHover(null); } else if (!down) this.setHover(this.near(x(e)), x(e));
    });
    canvas.addEventListener('pointerup', e => { if (down && !down.moved) { const p = this.near(x(e)); p ? onPick(p) : onScrub(this.timeAt(x(e))); } down = null; });
    canvas.addEventListener('pointercancel', () => { down = null; });
    canvas.addEventListener('pointerleave', () => this.setHover(null));
    canvas.addEventListener('keydown', e => {
      const step = { ArrowRight: 6e5, ArrowLeft: -6e5, PageUp: 36e5, PageDown: -36e5 }[e.key];
      if (step) { e.preventDefault(); onScrub(Math.max(cat.start, Math.min(cat.end, this.t + step))); }
    });
  }
  size() {
    const r = Math.min(2, devicePixelRatio || 1); this.w = this.canvas.clientWidth; this.h = this.canvas.clientHeight;
    this.canvas.width = this.w * r; this.canvas.height = this.h * r; this.r = r; this.back = null;
  }
  xOf(t) { return (t - this.cat.start) / (this.cat.end - this.cat.start) * this.w; }
  timeAt(x) { return this.cat.start + Math.max(0, Math.min(1, x / this.w)) * (this.cat.end - this.cat.start); }
  tall(p) { return Math.max(0.06, Math.min(1, -Math.log10(p.km) / 1.75)); }
  near(x) {
    let best = null;
    for (const p of this.cat.passes) if (Math.abs(this.xOf(p.t) - x) < 5 && (!best || p.km < best.km)) best = p;
    return best;
  }
  setHover(p, x) { if (p !== this.hover) { this.hover = p; this.draw(); } this.onHover(p, x); }
  marks() {
    const c = document.createElement('canvas'); c.width = this.canvas.width; c.height = this.canvas.height;
    const g = c.getContext('2d'); g.scale(this.r, this.r);
    const base = this.h - 22;
    g.font = "13px 'B612', sans-serif"; g.fillStyle = '#a9b0be';
    const hour = this.w < 640 ? 24 : 12, d = new Date(this.cat.start); d.setHours(Math.ceil((d.getHours() + 0.01) / hour) * hour, 0, 0, 0);
    for (; d < this.cat.end; d.setHours(d.getHours() + hour)) {
      const x = this.xOf(+d), text = d.getHours() ? d.toLocaleTimeString([], { hour: 'numeric' }) : d.toLocaleDateString([], { weekday: 'long' });
      g.globalAlpha = 0.25; g.fillRect(x, base, 1, 7); g.globalAlpha = 1;
      if (x > 4 && x + g.measureText(text).width < this.w) g.fillText(text, x + 5, this.h - 4);
    }
    g.globalAlpha = 0.25; g.fillRect(0, base, this.w, 1); g.globalAlpha = 1;
    for (const p of [...this.cat.passes].sort((a, b) => b.km - a.km)) {
      const h = this.tall(p) * (base - 6), hot = p.km < 0.1;
      g.fillStyle = hot ? '#ff2e4d' : '#dfe5ee'; g.globalAlpha = hot ? 1 : 0.16 + 0.5 * this.tall(p);
      g.fillRect(this.xOf(p.t) - (hot ? 1 : 0.5), base - h, hot ? 2 : 1, h);
    }
    return c;
  }
  draw() {
    if (!this.w) return;
    this.back ??= this.marks();
    const g = this.canvas.getContext('2d'), base = this.h - 22;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.canvas.width, this.canvas.height); g.drawImage(this.back, 0, 0); g.scale(this.r, this.r);
    const p = this.hover ?? this.chosen;
    if (p) { const h = this.tall(p) * (base - 6); g.fillStyle = '#ff2e4d'; g.fillRect(this.xOf(p.t) - 1.5, base - h, 3, h); g.beginPath(); g.arc(this.xOf(p.t), base - h, 4.5, 0, 7); g.fill(); }
    const x = this.xOf(this.t); g.fillStyle = '#fff'; g.fillRect(x - 1, 0, 2, base + 1); g.beginPath(); g.moveTo(x - 6, 0); g.lineTo(x + 6, 0); g.lineTo(x, 8); g.fill();
  }
}
