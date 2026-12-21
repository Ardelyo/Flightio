// Vibration: what the airframe does, felt through the phone. Android browsers only; Safari
// has no way to do it. A stronger event may interrupt a weaker one, never the other way round.
//   stall      quick shudder for as long as the wing is stalled, like a stick shaker
//   touchdown  one thump, longer the harder it is
//   impact     a long hit, then short knocks while pieces keep breaking
//   detent     a tick for flaps, gear and brake
export const canVibrate = () => typeof navigator !== 'undefined' && 'vibrate' in navigator;
export const thump = fpm => Math.round(Math.min(160, 18 + Math.max(0, Math.abs(fpm) - 60) * .16));

export class Haptics {
  constructor(out = p => { try { navigator.vibrate(p); } catch { /* refused before the first touch */ } }) {
    this.out = out; this.on = true; this.until = 0; this.level = 0;
  }
  play(pattern, level, now) {
    if (!this.on || now < this.until && level <= this.level) return;
    this.level = level; this.until = now + [].concat(pattern).reduce((a, b) => a + b, 0);
    this.out(pattern);
  }
  detent(now) { this.play(12, 0, now); }
  stall(now) { this.play([30, 30, 30, 30, 30, 30], 1, now); }
  touchdown(fpm, now) { this.play(thump(fpm), 2, now); }
  knock(n, now) { this.play(Math.min(70, 20 + n * 4), 3, now); }
  impact(kt, now) { this.play([Math.min(320, 90 + kt * 1.4) | 0, 50, 60], 4, now); }
  stop() { if (this.until) { this.until = this.level = 0; this.out(0); } }
}
