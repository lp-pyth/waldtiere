// Sound: recorded nature in the background, recorded steps, digging, pig voices and jays, computed wind and squirrel calls.
export class Audio {
  start() {
    if (this.ctx) return this.ctx.resume();
    const c = (this.ctx = new AudioContext()); this.out = c.createGain(); this.out.gain.value = 0.7; this.out.connect(c.destination);
    const len = c.sampleRate * 4, b = (this.noise = c.createBuffer(1, len, c.sampleRate)), d = b.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.outside = c.createBiquadFilter(); this.outside.type = "lowpass"; this.outside.frequency.value = 18000; this.outside.connect(this.out); // muffled inside the nest
    this.beds = {}; this.clips = {};
    const load = (name) => fetch(`assets/sounds/${name.includes(".") ? name : `${name}.mp3`}`).then((r) => r.arrayBuffer()).then((a) => c.decodeAudioData(a));
    for (const name of ["finches", "birds", "rain", "crickets", "stream"]) load(name).then((buf) => { this.clips[name] = buf; this.bed(name, buf); }).catch((e) => console.error(name, e));
    for (const name of ["owl1", "owl2", "thunder", "jay1", "jay2", "crow1", "crow2", "crow-alarm", "crow-chicks", "grunt", "sow", "squeal", "eat", "step-leaves.wav", "step-wood.wav", "step-stone.wav"]) load(name).then((buf) => { this.clips[name.split(".")[0]] = buf; }).catch((e) => console.error(name, e));
    this.bed("leaves", this.rustle());
  }
  /* An endless background: the recording overlaps itself with a slow crossfade. */
  bed(name, buf) {
    const c = this.ctx, g = c.createGain(), fade = 3; g.gain.value = 0; g.connect(this.outside); this.beds[name] = g;
    const play = (at) => { const s = c.createBufferSource(), f = c.createGain(), end = at + buf.duration; s.buffer = buf; f.gain.setValueAtTime(0, at); f.gain.linearRampToValueAtTime(1, at + fade); f.gain.setValueAtTime(1, end - fade); f.gain.linearRampToValueAtTime(0, end); s.connect(f).connect(g); s.start(at); s.onended = () => { s.disconnect(); f.disconnect(); }; return end - fade; };
    let next = play(c.currentTime + 0.05); setInterval(() => { if (next < c.currentTime + 5) next = play(Math.max(next, c.currentTime + 0.05)); }, 1000);
  }
  /* Wind in dry leaves: many tiny ticks and hisses in irregular flurries, with nothing low that could pass for surf. */
  rustle() {
    const c = this.ctx, rate = c.sampleRate, n = rate * 23, b = c.createBuffer(2, n, rate); let gust = 0.3, goal = 0.3;
    const force = new Float32Array(Math.ceil(n / 256)).map((_, i) => { if (Math.random() < 0.0045) goal = Math.random() ** 2; return (gust += (goal - gust) * 0.006); });
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); let env = 0, x1 = 0, x2 = 0, lp = 0, lq = 0;
      for (let i = 0; i < n; i++) { const f = force[i >> 8]; if (Math.random() < (6 + 130 * f) / rate) env = Math.max(env, (0.2 + 0.8 * Math.random()) * (0.25 + f)); env *= 0.9991; const w = Math.random() * 2 - 1, hp = w - 1.6 * x1 + 0.68 * x2; x2 = x1; x1 = w; lp += (hp - lp) * 0.42; lq += (lp - lq) * 0.42; d[i] = lq * 1.7 * (env * 0.5 + f * f * 0.05); } }
    return b;
  }
  /* w: { sun 0..1, night 0..1, dawn 0..1, rain 0..1, wind, inside 0..1, song: how much the birds sing, leaves: how many are left, stream: loudness of the water } */
  mood(w) {
    if (!this.ctx || this.ctx.state !== "running") return; const t = this.ctx.currentTime, dry = 1 - 0.85 * w.rain, set = (n, v) => this.beds[n]?.gain.setTargetAtTime(v, t, 1.2);
    set("finches", 0.34 * w.sun * dry * w.song); set("birds", (0.3 + 0.35 * w.dawn) * (1 - w.night) * dry * w.song); set("crickets", 0.1 * w.night * dry * (w.cold ? 0 : 1)); set("rain", w.cold ? 0 : 0.75 * Math.sqrt(w.rain)); set("leaves", (0.05 + 0.13 * w.wind) * (0.35 + 0.65 * w.leaves)); set("stream", 0.8 * w.stream);
    this.outside.frequency.setTargetAtTime(18000 * Math.pow(0.055, w.inside), t, 0.25);
    if (w.night > 0.7 && w.rain < 0.3 && t > (this.nextOwl ??= t + 6)) { this.nextOwl = t + 22 + Math.random() * 40; this.clip(Math.random() < 0.5 ? "owl1" : "owl2", 0.1 + Math.random() * 0.2, Math.random() * 1.6 - 0.8); }
  }
  clip(name, gain, pan = 0, at = 0, tone = 18000) {
    const c = this.ctx, buf = this.clips?.[name]; if (!buf) return; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(); s.buffer = buf; s.playbackRate.value = 0.94 + Math.random() * 0.12; f.type = "lowpass"; f.frequency.value = tone; g.gain.value = gain; p.pan.value = pan; s.connect(f).connect(g).connect(p).connect(this.outside); s.start(c.currentTime + at);
  }
  thunder(delay) { this.clip("thunder", 1 / (0.9 + delay * 0.7), Math.random() - 0.5, delay, 5200 / (0.4 + delay)); }
  /* A short random slice of a recording, so no two are alike. */
  slice(name, gain, sec, { at = 0, rate = 1, low = 700, high = 9000 } = {}) {
    const c = this.ctx, buf = this.clips?.[name]; if (!buf) return; const t = c.currentTime + at, s = c.createBufferSource(), a = c.createBiquadFilter(), b = c.createBiquadFilter(), g = c.createGain(), from = name === "step-leaves" || name === "stream" ? Math.random() * Math.max(0, buf.duration - sec * rate) : 0;
    s.buffer = buf; s.playbackRate.value = rate; a.type = "highpass"; a.frequency.value = low; b.type = "lowpass"; b.frequency.value = high;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.012); g.gain.setTargetAtTime(0, t + sec * 0.35, sec * 0.2); s.connect(a).connect(b).connect(g).connect(this.out); s.start(t, from, sec * rate + 0.01);
  }
  /* One of several takes that lie one after another in a file, each `slot` seconds long. */
  take(name, slot, gain, rate = 1, { pan = 0, at = 0, tone = 12000 } = {}) {
    const c = this.ctx, buf = this.clips?.[name]; if (!buf || gain < 0.003) return; const t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner(), n = Math.floor(buf.duration / slot + 0.1); let k = Math.floor(Math.random() * n); if (k === this.last?.[name]) k = (k + 1) % n; (this.last ??= {})[name] = k;
    s.buffer = buf; s.playbackRate.value = rate * (0.95 + Math.random() * 0.1); f.type = "lowpass"; f.frequency.value = tone; g.gain.value = gain; p.pan.value = pan; s.connect(f).connect(g).connect(p).connect(this.out); s.start(t, k * slot, slot);
  }
  /* size 0.3 for a piglet, 1 for an adult: small animals have high voices */
  grunt(size, gain = 0.3, o) { this.take("grunt", 0.8, gain, 1.75 - 0.75 * Math.min(1, size), o); }
  sow(gain = 0.5, o) { this.take("sow", 1.4, gain, 0.92, o); }
  squeal(gain = 0.25, rate = 1.1, o) { this.take("squeal", 0.8, gain, rate, o); }
  eat(gain = 0.35) { for (let i = 0; i < 2; i++) this.take("eat", 0.4, gain, 0.9 + Math.random() * 0.3, { at: i * (0.2 + Math.random() * 0.1) }); }
  /* A hoof on leaves, mud, wood or stone; heavier animals sound lower. */
  step(kind, size, speed, wet = 0, gain = 1) {
    const g = (0.05 + 0.085 * size) * (0.7 + 0.12 * Math.min(4, speed)) * (0.7 + Math.random() * 0.5) * gain, rate = 1.3 - 0.4 * size + Math.random() * 0.2; if (g < 0.004) return;
    if (kind === "water") this.slice("stream", g * 1.6, 0.2, { rate: 1.1, low: 300, high: 5000 }); else if (kind === "rock") this.slice("step-stone", g * 0.6, 0.06, { rate, low: 400, high: 5000 }); else if (kind === "wood") this.slice("step-wood", g * 0.6, 0.07, { rate, low: 250, high: 4000 });
    else this.slice("step-leaves", g * (kind === "mud" ? 0.8 : 1 - 0.3 * wet), 0.1 + 0.06 * size + Math.random() * 0.05, { rate: rate * (kind === "mud" ? 0.55 : 1 - 0.2 * wet), low: 650 - 450 * size, high: kind === "mud" ? 1600 : 7500 - 4200 * wet });
  }
  land(size) { this.slice("step-leaves", 0.1 + 0.25 * size, 0.26, { low: 250 }); }
  /* Earth tearing open: leaves and roots on top of a dull scrape. */
  dig(size, wet = 0) { this.slice("step-leaves", 0.12 + 0.12 * size, 0.2, { rate: 0.5 + Math.random() * 0.2, low: 120, high: 2600 }); this.slice("step-leaves", 0.08 * (1 - 0.5 * wet), 0.12, { rate: 0.9 + Math.random() * 0.4, low: 900 }); if (Math.random() < 0.12) this.slice("step-stone", 0.05, 0.06, { rate: 0.8, low: 300, high: 3000 }); }
  splash() { this.slice("stream", 0.3, 0.45, { rate: 0.8, low: 120, high: 3000 }); this.slice("step-leaves", 0.12, 0.3, { rate: 0.4, low: 80, high: 1200 }); }

  /* ---------- the squirrel ---------- */
  tone(type, points, gain, pan = 0, at = 0) { // points: [time, frequency]
    const c = this.ctx; if (!c) return; const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(), end = points[points.length - 1][0];
    o.type = type; points.forEach(([s, f], i) => (i ? o.frequency.exponentialRampToValueAtTime(f, t + s) : o.frequency.setValueAtTime(f, t)));
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + Math.min(0.008, end / 4)); g.gain.exponentialRampToValueAtTime(0.0004, t + end); p.pan.value = pan; o.connect(g).connect(p).connect(this.out); o.start(t); o.stop(t + end + 0.02);
  }
  burst(freq, dur, gain, q = 1, at = 0) {
    const c = this.ctx; if (!c) return; const t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = "bandpass"; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0004, t + dur); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 3, dur + 0.02);
  }
  /* On bark claws scratch lightly, on leaves they rustle, softer and duller when wet. At a run only the push of the hind legs is heard. */
  paw(kind, speed, hind = false, wet = 0, at = 0) {
    if (kind === "water" || (speed > 1.2 && !hind)) return; const vary = 0.6 + Math.random() * 0.6, g = (0.1 + 0.035 * Math.min(4, speed)) * vary, rate = 1.05 + Math.random() * 0.35;
    if (kind === "ground") this.slice("step-leaves", g * (1 - 0.35 * wet), 0.09 + Math.random() * 0.06, { at, rate: rate * (1 - 0.2 * wet), high: 7500 - 4200 * wet });
    else if (kind === "rock") this.slice("step-stone", g * 0.3, 0.05, { at, rate: rate * 1.3, low: 900, high: 5000 });
    else { this.slice("step-leaves", g * 0.6, 0.045 + Math.random() * 0.03, { at, rate: rate * 1.15, low: 1800, high: 8000 }); this.slice("step-wood", g * 0.22, 0.05, { at, rate: rate * 1.25, low: 600, high: 3500 }); }
  }
  pounce(v, kind = "ground") { if (kind === "water") return; const g = Math.min(0.4, 0.09 * v); if (kind === "ground") this.slice("step-leaves", g, 0.26, { low: 350 }); else { this.slice("step-leaves", g * 0.4, 0.08, { low: 1500 }); this.slice(kind === "rock" ? "step-stone" : "step-wood", g * 0.5, 0.09, { low: 400, high: 3500 }); } }
  chip(gain = 0.16, pan = 0, at = 0) { const f = 5200 + Math.random() * 600; this.tone("triangle", [[0, f * 0.7], [0.012, f], [0.055, f * 0.42]], gain, pan, at); this.burst(6000, 0.03, gain * 0.4, 2, at); }
  crunch() { this.burst(2400 + Math.random() * 1800, 0.03, 0.09, 3); }
  scratch() { this.burst(900 + Math.random() * 900, 0.07, 0.1, 0.8); }
  pick() { this.burst(1300, 0.03, 0.18, 4); this.tone("sine", [[0, 520], [0.06, 780]], 0.05); }
  hawk(pan = 0) { this.tone("sawtooth", [[0, 2500], [0.12, 3300], [0.9, 1900]], 0.035, pan); this.tone("sine", [[0, 2520], [0.12, 3320], [0.9, 1910]], 0.05, pan); this.burst(3000, 0.7, 0.025, 3); }
  whoosh() { this.burst(700, 0.5, 0.3, 0.6); }
}
