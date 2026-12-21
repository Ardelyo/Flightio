// The first flight of a new player: a light trainer, calm air, already lined up with the
// runway. The message display says one thing to do at a time, worked out from what the
// aircraft is doing, so any reasonable response leads to a landing.
import {heightFt} from './util.js';

const SLOPE = .055, AIM = 320;

export class FirstFlight {
  constructor() {
    this.kind = 'first'; this.lesson = 'first'; this.plane = 'finch';
    this.env = { wind: 0, gust: 0, tod: 0, weather: 'clear' };
    this.done = false; this.failed = false; this.result = null; this.t = 0; this.word = ''; this.since = 0;
  }
  start(S) { return { x: -1900, alt: 140, speed: S.vapp * 1.08, throttle: .42, gamma: -.04, gearDown: true, flaps: 2 }; }
  get title() { return 'First flight'; }
  // the most useful single instruction right now
  advise(a) {
    const rw = a.world.runways[0], h = heightFt(a) * .3048, S = a.spec;
    if (!a.airborne) return a.ctl.throttle > .1 ? 'THROTTLE DOWN ▼' : a.ctl.brake < .5 ? 'TAP BRAKE TO STOP' : 'STOPPING';
    if (a.ias < S.vapp * .84 && h > 6) return 'THROTTLE UP ▲';
    const d = rw.x0 + AIM - a.cx, over = a.cx > rw.x0 - 60;
    // height wanted here; close to the ground, a gentler and gentler descent
    const want = Math.max(0, d) * SLOPE;
    let vs = -a.cvx * SLOPE * (d > 0 ? 1 : .8) + (want - h) * .12;
    if (over) vs = h < 9 ? -Math.max(.6, h * .22) : Math.min(vs, -1.6);
    vs = Math.max(-4.2, Math.min(1, vs));
    // look a moment ahead, so the advice stops before the nose has gone too far
    const e = vs - (a.vs + a.omegaF * a.cvx * .55), band = h < 9 && over ? .7 : 1.1;
    const same = this.word.startsWith('NOSE UP') ? e > band * .45 : this.word.startsWith('NOSE DOWN') ? e < -band * .45 : false;
    if (over && h < 14 && a.ctl.throttle > .1) return 'THROTTLE DOWN ▼';
    if (same) return this.word;
    if (e > band) return 'NOSE UP · GRIP ▼';
    if (e < -band && h > 2) return 'NOSE DOWN · GRIP ▲';
    if (a.ias > S.vapp * 1.3) return 'THROTTLE DOWN ▼';
    return h < 9 && over ? 'GOOD · LET IT SETTLE' : 'GOOD · KEEP IT THERE';
  }
  cmd() { return this.word; }
  update(a, dt, box) {
    if (this.done || this.failed) return;
    this.t += dt; this.since += dt;
    if (a.dead) { this.failed = true; this.result = { summary: '' }; return; }
    // a new word stays long enough to read
    if (this.since > .35) { const w = this.advise(a); if (w !== this.word) { this.word = w; this.since = 0; } }
    if (a.stats.touchdown !== 0 && !a.airborne && Math.hypot(a.cvx, a.cvy) < 1.2 && (box?.td?.done ?? true)) {
      this.done = true;
      this.result = { summary: `Touchdown grade ${box?.grade()?.letter ?? '–'}. Next, learn to take off.` };
    }
  }
}
