// Career: a sequence of jobs flown east from ALFA to BRAVO. No aircraft is ever locked;
// a job opens once the one before it has been completed. Difficulty comes from the
// aircraft, its load, the weather and failures, never from a timer.
import { clamp, KT } from './util.js';

const BRAVO = 1;
const final = (rw, S) => ({ x: rw.x0 - 5200, alt: 285, speed: S.vapp * 1.12, throttle: .42, gamma: -.052, gearDown: true, flaps: 3 });

export const JOBS = [
  { id: 'ferry', name: 'Ferry flight', plane: 'finch', brief: 'Take off from ALFA and land at BRAVO, 18 km east.',
    env: { wind: 2, gust: .1, tod: 0, weather: 'clear' }, start: () => ({ x: 260 }), onRunway: true },
  { id: 'mail', name: 'Evening mail', plane: 'finch', brief: 'Extra mail sacks aboard and a headwind. Land at BRAVO before dark.',
    env: { wind: -5, gust: .3, tod: 3, weather: 'clear' }, start: S => ({ x: 10000, alt: 600, speed: S.vapp * 1.5, throttle: .6, payload: 1.4 }) },
  { id: 'jet', name: 'Jet transfer', plane: 'arrow', brief: 'Move the jet trainer to BRAVO on half tanks.',
    env: { wind: 3, gust: .2, tod: 0, weather: 'overcast' }, start: () => ({ x: 260, fuel: .5 }), onRunway: true },
  { id: 'night', name: 'Night arrival', plane: 'arrow', brief: 'You are on final for BRAVO at night. Follow the approach lights.',
    env: { wind: 0, gust: .15, tod: 2, weather: 'clear' }, start: (S, w) => final(w.runways[BRAVO], S) },
  { id: 'shuttle', name: 'Morning shuttle', plane: 'meridian', brief: 'A full cabin from ALFA to BRAVO. BRAVO is 400 m shorter.',
    env: { wind: 3, gust: .2, tod: 3, weather: 'clear' }, start: () => ({ x: 260, payload: 1, fuel: .6 }), onRunway: true },
  { id: 'freight', name: 'Heavy freight', plane: 'meridian', brief: 'Fifty percent over the usual payload. Expect a long takeoff roll and a fast approach.',
    env: { wind: 2, gust: .25, tod: 0, weather: 'overcast' }, start: () => ({ x: 260, payload: 1.5, fuel: .7 }), onRunway: true },
  { id: 'rain', name: 'Rain approach', plane: 'meridian', brief: 'Heavy rain, gusts and a strong headwind on final to BRAVO. The runway is wet.',
    env: { wind: -8, gust: .7, tod: 1, weather: 'rain' }, start: (S, w) => final(w.runways[BRAVO], S) },
  { id: 'fog', name: 'Fog', plane: 'arrow', brief: 'Fog over BRAVO. Use the instruments: height, vertical speed and distance.',
    env: { wind: -2, gust: .2, tod: 0, weather: 'fog' }, start: S => ({ x: 12000, alt: 500, speed: S.vapp * 1.4, throttle: .5 }) },
  { id: 'fire', name: 'Fire on board', plane: 'meridian', brief: 'A routine leg to BRAVO. Be ready for anything.',
    env: { wind: 3, gust: .3, tod: 0, weather: 'clear' }, start: S => ({ x: 9000, alt: 900, speed: S.vapp * 1.5, throttle: .5, payload: 1 }),
    failure: 'engfire', failAt: 18, anywhere: true },
  { id: 'glide', name: 'Dead stick', plane: 'finch', brief: 'The engine will stop. Glide to BRAVO or the best field you can find.',
    env: { wind: 0, gust: .15, tod: 0, weather: 'clear' }, start: S => ({ x: 11500, alt: 900, speed: S.vapp * 1.4, throttle: .6 }),
    failure: 'engout', failAt: 6, anywhere: true },
];

export function unlocked(progress, i) { return i === 0 || (progress[JOBS[i - 1].id] ?? 0) > 0; }
export function stars(progress) { return JOBS.reduce((s, j) => s + (progress[j.id] ?? 0), 0); }

const stopped = a => !a.airborne && Math.hypot(a.cvx, a.cvy) < 1.2;

export class Job {
  constructor(index) {
    this.kind = 'career'; this.index = index; this.job = JOBS[index];
    this.plane = this.job.plane; this.env = this.job.env;
    this.done = false; this.failed = false; this.result = null; this.t = 0; this.failAt = this.job.failAt ?? null;
  }
  start(S, world) { return this.job.start(S, world); }
  get title() { return `Career ${this.index + 1}/${JOBS.length} · ${this.job.name}`; }
  text(a) {
    if (this.done || this.failed) return this.result?.summary || '';
    const rw = a.world.runways[BRAVO], d = rw.x0 - a.cx;
    const where = d > 0 ? `BRAVO ${(d / 1000).toFixed(1)} km` : a.cx < rw.x1 ? 'over BRAVO' : 'past BRAVO';
    return `${this.job.brief}  ·  ${where}`;
  }
  cmd(a) {
    const rw = a.world.runways[BRAVO], d = rw.x0 - a.cx;
    return d > 0 ? `BRAVO ${(d / 1000).toFixed(1)} KM` : a.cx < rw.x1 ? 'LAND · STOP ON BRAVO' : 'PAST BRAVO';
  }
  update(a, dt, box) {
    if (this.done || this.failed) return;
    this.t += dt;
    if (this.failAt != null && this.t >= this.failAt) {
      this.failAt = null;
      box?.mark(a, 'fail', 'Failure');
      a.fail(this.job.failure);
    }
    if (a.dead) {
      this.failed = true;
      this.result = { stars: 0, summary: 'The aircraft was destroyed. Tap Retry to fly the job again.' };
      return;
    }
    // a touchdown away from any runway that stops intact still counts for the emergency jobs
    if (a.stats.touchdown !== 0 && stopped(a) && (box?.td?.done ?? true)) this.finish(a, box);
  }
  finish(a, box) {
    const rw = a.world.runways[BRAVO], g = box?.grade();
    const atBravo = a.cx > rw.x0 && a.cx < rw.x1;
    const atAlfa = a.cx > a.world.runways[0].x0 && a.cx < a.world.runways[0].x1;
    if (!atBravo && !this.job.anywhere) {
      if (atAlfa && this.job.onRunway && a.t < 60) return; // still on the departure runway
      this.failed = true;
      this.result = { stars: 0, summary: atAlfa ? 'You stopped back at ALFA. The job is at BRAVO: tap Retry.' : 'Landed safely, but not at BRAVO. Tap Retry.' };
      return;
    }
    let s = 1;
    if (g && g.score >= 60) s = 2;
    if (g && g.score >= 75 && atBravo) s = 3;
    if (this.job.anywhere && !atBravo) s = Math.min(s, 2);
    this.done = true;
    const fuel = Math.round(100 * a.fuel / a.spec.mass.fuelMax);
    this.result = { stars: s, score: s, summary: `${'★'.repeat(s)}${'☆'.repeat(3 - s)}  ${atBravo ? 'Landed at BRAVO' : 'Safe landing off-airport'} · touchdown ${g?.letter ?? '–'} · ${fuel}% fuel left` };
  }
}
export { clamp, KT };
