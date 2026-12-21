// Synthesised sound: engine, wind, scraping metal, impacts and explosions. No audio files.
export class Sound {
  constructor() { this.ctx = null; this.muted = false; }
  start() {
    if (this.ctx) { if (this.ctx.state !== 'running' && !this.hidden) this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.8;
    const comp = c.createDynamicsCompressor(); this.master.connect(comp); comp.connect(c.destination);
    const len = c.sampleRate * 2, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    const loop = (type, freq, q) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(this.master); s.start(); return { f, g }; };
    this.wind = loop('lowpass', 500, 0.5);
    this.jet = loop('bandpass', 900, 0.8);
    this.rumble = loop('lowpass', 120, 0.7);
    this.scr = loop('bandpass', 2400, 2.5);
    this.fireN = loop('lowpass', 420, 0.4);
    this.osc = c.createOscillator(); this.osc.type = 'sawtooth'; this.osc.frequency.value = 40;
    this.oscF = c.createBiquadFilter(); this.oscF.type = 'lowpass'; this.oscF.frequency.value = 400;
    this.oscG = c.createGain(); this.oscG.gain.value = 0;
    this.osc.connect(this.oscF); this.oscF.connect(this.oscG); this.oscG.connect(this.master); this.osc.start();
    this.beep = c.createOscillator(); this.beep.type = 'square'; this.beep.frequency.value = 900;
    this.beepG = c.createGain(); this.beepG.gain.value = 0; this.beep.connect(this.beepG); this.beepG.connect(this.master); this.beep.start();
  }
  // a hidden tab stops the frame loop; stop the sound with it, iOS 'interrupted' included
  hide(h) { this.hidden = h; if (!this.ctx) return; if (h) this.ctx.suspend(); else if (this.ctx.state !== 'running') this.ctx.resume(); }
  mute(m) { this.muted = m; if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.05); }
  set(p, v, tc = 0.08) { p.setTargetAtTime(v, this.ctx.currentTime, tc); }
  frame(ac, fireLevel, t) {
    if (!this.ctx) return;
    const type = ac.spec.engine.type;
    let n = 0, cnt = 0;
    for (const e of ac.engines) { n += e.n; cnt++; }
    n /= cnt || 1;
    const far = ac.dead ? 0.5 : 1;
    if (type === 'prop') {
      this.set(this.osc.frequency, 28 + n * 70); this.set(this.oscF.frequency, 250 + n * 900); this.set(this.oscG.gain, n > 0.03 ? (0.1 + n * 0.22) * far : 0);
      this.set(this.jet.g.gain, 0); this.set(this.rumble.g.gain, n * 0.15 * far);
    } else {
      this.set(this.osc.frequency, 60 + n * 240); this.set(this.oscF.frequency, 900); this.set(this.oscG.gain, n * 0.025 * far);
      this.set(this.jet.f.frequency, 500 + n * 2600); this.set(this.jet.g.gain, n * n * 0.28 * far + (n > 0.05 ? 0.03 : 0));
      this.set(this.rumble.g.gain, n * 0.4 * far);
    }
    const v = Math.min(1, ac.V / 180);
    this.set(this.wind.f.frequency, 250 + v * 1600); this.set(this.wind.g.gain, v * v * 0.45 + (ac.stall ? 0.12 : 0));
    this.set(this.fireN.g.gain, Math.min(0.5, fireLevel * 0.05));
    const warn = ac.stall && !ac.dead ? ((t * 6 % 1) < 0.5 ? 0.05 : 0) : 0;
    this.set(this.beepG.gain, warn, 0.005);
  }
  setScrape(k) { if (this.ctx) this.set(this.scr.g.gain, Math.min(0.5, k * 0.5), 0.03); }
  burst(dur, type, f0, f1, vol, q = 0.7) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(); s.buffer = this.noise; s.loopStart = Math.random(); s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  crack(v) { this.burst(0.12 + v * 0.2, 'bandpass', 1800 + Math.random() * 2400, 300, 0.25 + v * 0.5, 1.5); }
  thud(v) { this.burst(0.25 + v * 0.3, 'lowpass', 400 + v * 500, 50, 0.4 + v * 0.6); }
  chirp(k) { this.burst(0.14, 'bandpass', 2600, 1400, 0.12 + k * 0.25, 5); }
  splash(v) { this.burst(0.7, 'bandpass', 1400, 400, 0.2 + v * 0.5, 0.6); }
  boom(v) {
    if (!this.ctx) return;
    this.burst(1.6, 'lowpass', 900, 35, 0.9 * v + 0.3, 0.4); this.burst(0.3, 'highpass', 600, 2000, 0.4 * v);
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(24, t + 0.9); g.gain.setValueAtTime(0.9 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 1.2);
  }
}
