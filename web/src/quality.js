// Quality levels. "Auto" starts with the best one and steps down while frames take too long.
export const LEVELS = {
  smooth: { scale: 1, view: 0.65, detail: 0.6, carpet: 0.45, shells: 0.6, every: 3, taps: 6 },
  balanced: { scale: 1.25, view: 0.85, detail: 0.8, carpet: 0.75, shells: 0.8, every: 2, taps: 10 },
  best: { scale: 1.5, view: 1, detail: 1, carpet: 1, shells: 1, every: 2, taps: 14 },
}; // scale: pixels per CSS pixel, view: plant distance, detail: tree distance, carpet: litter and grass, every: frames per near shadow, taps: background blur
const ORDER = Object.keys(LEVELS), KEY = "waldtiere-quality";

export class Quality {
  constructor(select, apply) {
    this.apply = apply; this.mode = localStorage.getItem(KEY) || "auto"; if (!LEVELS[this.mode]) this.mode = "auto"; this.name = this.mode === "auto" ? "best" : this.mode; this.reset();
    select.value = this.mode; select.addEventListener("change", () => { this.mode = select.value; localStorage.setItem(KEY, this.mode); this.name = this.mode === "auto" ? "best" : this.mode; this.reset(); apply(); });
  }
  reset() { this.slow = 0; this.patience = 300; this.factor = 1; }
  get now() { return LEVELS[this.name]; }
  get scale() { return Math.max(Math.min(devicePixelRatio, 1), Math.min(devicePixelRatio, this.now.scale) * this.factor); }
  /* Watches the frame time: resolution first, then the level. Going back up needs a long calm stretch. */
  watch(ms) {
    if (ms > 200 || this.mode !== "auto") return; this.slow = ms > 19 ? Math.max(0, this.slow) + 1 : Math.min(this.slow, 40) - 0.5; const i = ORDER.indexOf(this.name);
    if (this.slow > 45) { this.slow = 0; this.patience = Math.min(this.patience * 1.7, 6000); if (this.factor > 0.85) this.factor -= 0.15; else if (i) { this.name = ORDER[i - 1]; this.factor = 1; } else return; this.apply(); }
    else if (this.slow < -this.patience) { this.slow = 0; if (this.factor < 1) this.factor = 1; else if (i < 2) this.name = ORDER[i + 1]; else return; this.apply(); }
  }
}
