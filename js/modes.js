// Game modes on top of free flight: Flight School lessons and two scored challenges.
// Each mode picks its own start and checks the live aircraft every tick.
import { clamp, KT, FPM, heightFt as ftAgl } from './util.js';

export const MODES = [
  ['free', 'Free flight', 'any aircraft, any start'],
  ['school', 'Flight School', 'learn takeoff and landing'],
  ['career', 'Career', 'ten jobs, harder each time'],
  ['precision', 'Precision landing', 'hit the aim point softly'],
  ['emergency', 'Emergency landing', 'a random failure on approach'],
];
export const AIM = 400; // aim point, metres past the ALFA threshold

const deg = r => r * 180 / Math.PI;
const stopped = a => !a.airborne && Math.hypot(a.cvx, a.cvy) < 1.2;

// Steps: text, check(a, state, dt) -> true when done. `hold` keeps a condition for some seconds.
function hold(sec, cond) {
  return (a, s, dt) => { s.held = cond(a) ? (s.held || 0) + dt : 0; return s.held >= sec; };
}
export const LESSONS = {
  takeoff: {
    title: 'Lesson 1 · Takeoff',
    start: 'runway',
    steps: [
      ['Release the brakes: tap BRAKE (or press B).', a => a.ctl.brake < .5, 'TAP BRAKE TO RELEASE'],
      ['Push the throttle lever on the right all the way up.', a => a.ctl.throttle > .9, 'THROTTLE FULL ▲'],
      [a => `Keep straight and let the speed build to ${Math.round(a.spec.vr * KT)} kt.`, a => a.ias >= a.spec.vr, a => `WAIT FOR ${Math.round(a.spec.vr * KT)} KT`],
      ['Drag the left grip DOWN to raise the nose and lift off.', a => a.airborne && a.agl > 3, 'ROTATE · GRIP DOWN ▼'],
      ['Hold a gentle climb, about 10° nose up, through 300 ft.', a => ftAgl(a) > 300, a => `CLIMB · ${Math.round(ftAgl(a))} / 300 FT`],
      ['Raise the gear: tap GEAR.', a => a.spec.gear.fixed || a.gearPos < .1, 'GEAR UP'],
      ['Bring the throttle back to about 70% and level off (V/S near 0) for 4 seconds.',
        hold(4, a => a.ctl.throttle < .82 && Math.abs(a.vs * FPM) < 400 && a.agl > 60), 'THROTTLE 70% · LEVEL OFF'],
    ],
    next: 'landing',
  },
  landing: {
    title: 'Lesson 2 · Landing',
    start: 'final',
    steps: [
      [a => `You are on final with gear and flaps down. Hold ${Math.round(a.spec.vapp * KT)} kt (±10) for 4 seconds with the throttle.`,
        hold(4, a => Math.abs(a.ias - a.spec.vapp) * KT < 10), a => `HOLD ${Math.round(a.spec.vapp * KT)} KT`],
      ['Keep descending toward the runway lights, about −700 fpm.', a => ftAgl(a) < 400, 'DESCEND −700 FPM'],
      ['Below 50 ft, pull back gently to flare and slow the descent.', a => ftAgl(a) < 50, a => `FLARE AT 50 FT · ${Math.round(ftAgl(a))}`],
      ['Let the main wheels touch down.', a => !a.airborne && a.stats.touchdown !== 0, 'HOLD IT OFF · TOUCH DOWN'],
      ['Throttle to idle and hold BRAKE until you stop.', a => a.ctl.throttle < .1 && stopped(a), 'IDLE · BRAKE TO STOP'],
    ],
  },
};

export class Mode {
  constructor(kind, lesson = 'takeoff', rand = Math.random) {
    this.kind = kind; this.lesson = lesson; this.step = 0; this.state = {}; this.done = false; this.failed = false;
    this.result = null; this.t = 0; this.rand = rand;
    if (kind === 'emergency') {
      this.failure = ['engout', 'engfire', 'gear', 'fuel'][Math.floor(rand() * 4)];
      this.failAt = 5 + rand() * 10;
    }
  }
  // the start for reset(): a named start or a spawn object
  start(S) {
    if (this.kind === 'school') return LESSONS[this.lesson].start;
    if (this.kind === 'precision') return 'final';
    if (this.kind === 'emergency') return { x: -9000, alt: 750, speed: S.vapp * 1.45, throttle: 0.5, gamma: -0.01 };
    return null;
  }
  get title() {
    return this.kind === 'school' ? LESSONS[this.lesson].title : this.kind === 'precision' ? 'Precision landing' : 'Emergency landing';
  }
  text(a) {
    if (this.kind === 'school') {
      const L = LESSONS[this.lesson];
      if (this.failed) return 'The aircraft was damaged. Tap Try again to repeat the lesson.';
      if (this.done) return L.next ? 'Well done. Next, the landing lesson.' : 'Lesson complete: you can take off and land.';
      const t = L.steps[this.step][0];
      return `${this.step + 1}/${L.steps.length} · ` + (typeof t === 'function' ? t(a) : t);
    }
    if (this.done || this.failed) return this.result?.summary || '';
    if (this.kind === 'precision') {
      return `Touch down on the yellow marker ${AIM} m past the ALFA threshold, softly, then stop on the runway.`;
    }
    return this.failAt != null ? 'Fly toward runway ALFA. Something is going to fail.' :
      'Emergency! Land anywhere you can and bring the aircraft to a stop.';
  }
  // a short command for the cockpit message display
  cmd(a) {
    if (this.kind === 'school') {
      const st = LESSONS[this.lesson].steps[this.step];
      if (!st) return '';
      const c = st[2] ?? '';
      return `${this.step + 1}/${LESSONS[this.lesson].steps.length} ` + (typeof c === 'function' ? c(a) : c);
    }
    const rw = a.world.runways[0], d = rw.x0 + (this.kind === 'precision' ? AIM : 0) - a.cx;
    const dist = d > 0 ? ` · ${(d / 1000).toFixed(1)} KM` : '';
    if (this.kind === 'precision') return 'LAND ON AIM' + dist;
    return this.failAt != null ? 'FLY TO ALFA' + dist : 'LAND AND STOP';
  }
  update(a, dt, box) {
    if (this.done || this.failed) return;
    this.t += dt;
    if (this.kind === 'emergency' && this.failAt != null && this.t >= this.failAt) {
      this.failAt = null;
      a.fail(this.failure);
      box?.mark(a, 'fail', 'Failure');
    }
    if (a.dead) {
      this.failed = true;
      if (this.kind === 'emergency') this.finish(a, box);
      else if (this.kind === 'precision') this.result = { score: 0, summary: 'Crashed · score 0' };
      return;
    }
    if (this.kind === 'school') {
      const L = LESSONS[this.lesson];
      if (L.steps[this.step][1](a, this.state, dt)) { this.step++; this.state = {}; }
      if (this.step >= L.steps.length) {
        this.done = true;
        // stopped on the runway there is room for a card; after takeoff you are still flying
        if (!L.next) this.result = { summary: this.text(a) };
      }
      return;
    }
    if (a.stats.touchdown !== 0 && stopped(a) && (box?.td?.done ?? true)) this.finish(a, box);
  }
  finish(a, box) {
    const g = box?.grade();
    const rw = a.world.runways[0];
    if (this.kind === 'precision') {
      const err = g ? Math.abs(g.x - (rw.x0 + AIM)) : 9999;
      const onRunway = a.cx > rw.x0 && a.cx < rw.x1;
      const aim = Math.round(clamp(40 - err / 10, 0, 40)), soft = g ? Math.round(g.score * .5) : 0, stop = onRunway ? 10 : 0;
      const score = aim + soft + stop;
      this.result = { score, summary: `Score ${score} · ${Math.round(err)} m from the marker (${aim}/40) · touchdown ${g?.letter ?? '–'} (${soft}/50) · ${onRunway ? 'stopped on runway (10/10)' : 'ran off the runway (0/10)'}` };
      this.done = true;
    } else {
      const rigs = a.rigs || [], alive = rigs.length ? rigs.filter(r => !r.fatal).length / rigs.length : 1;
      const score = a.dead ? Math.round(30 * alive) : Math.round(60 + (g ? g.score * .3 : 0) + (a.cx > rw.x0 && a.cx < rw.x1 ? 10 : 0));
      const what = { engout: 'engine failure', engfire: 'engine fire', gear: 'gear jam', fuel: 'fuel exhaustion' }[this.failure];
      this.result = { score, summary: a.dead ? `Crashed after ${what} · ${Math.round(alive * 100)}% survived · score ${score}` :
        `Landed after ${what} · touchdown ${g?.letter ?? '–'} · score ${score}` };
      if (!a.dead) this.done = true;
    }
  }
}
