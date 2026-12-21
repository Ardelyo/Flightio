// Career: ten jobs, each harder than the last. No aircraft is ever locked and there is no
// clock: difficulty comes from the aircraft, its load, the weather and failures.
// Every job here is flown to a safe landing by the autopilot in tests/career.mjs.
export const ALFA = 0, BRAVO = 1;
const HOP = 30; // metres above the ground that count as having flown

// Over the sea toward ALFA, `km` out, at a height that gives a normal descent.
const inbound = (km, alt, k, extra) => S => ({ x: -km * 1000, alt, speed: S.vapp * k, throttle: .5, ...extra });
const runway = extra => () => ({ x: 260, ...extra });

export const JOBS = [
  { id: 'hop', name: 'First hop', plane: 'finch', to: ALFA, onRunway: true,
    brief: 'Take off, climb above 100 ft, then land ahead on the same runway.',
    env: { wind: -2, gust: .05, tod: 0, weather: 'clear' }, start: runway() },
  { id: 'mail', name: 'Evening mail', plane: 'finch', to: ALFA,
    brief: 'Heavy mail sacks and a headwind. Bring them in over the sea to ALFA.',
    env: { wind: -5, gust: .25, tod: 3, weather: 'clear' }, start: inbound(4, 230, 1.35, { payload: 1.4 }) },
  { id: 'shuttle', name: 'Morning shuttle', plane: 'meridian', to: ALFA,
    brief: 'A full cabin. Slow down, gear and flaps, and give them a soft landing at ALFA.',
    env: { wind: -2, gust: .1, tod: 3, weather: 'clear' }, start: inbound(8.5, 480, 1.4, { payload: 1 }) },
  { id: 'jet', name: 'Jet transfer', plane: 'arrow', to: BRAVO, onRunway: true,
    brief: 'Half tanks, over the ridge to BRAVO. It climbs to 2,900 ft just before the field.',
    env: { wind: 3, gust: .15, tod: 0, weather: 'overcast' }, start: runway({ fuel: .5 }) },
  { id: 'night', name: 'Night arrival', plane: 'arrow', to: ALFA,
    brief: 'On final for ALFA in the dark. Trust the two gauges and the lights.',
    env: { wind: 0, gust: .15, tod: 2, weather: 'clear' }, start: inbound(5.2, 285, 1.15, { throttle: .42, gamma: -.05, gearDown: true, flaps: 3 }) },
  { id: 'freight', name: 'Heavy freight', plane: 'meridian', to: BRAVO,
    brief: 'Half as much cargo again. The hill makes the approach to BRAVO steep, and the runway is 400 m shorter.',
    env: { wind: -4, gust: .15, tod: 0, weather: 'overcast' },
    start: S => ({ x: 14900, alt: 170, speed: S.vapp * 1.2, throttle: .2, gamma: -.06, gearDown: true, flaps: 3, payload: 1.5, fuel: .4 }) },
  { id: 'fog', name: 'Fog', plane: 'arrow', to: ALFA,
    brief: 'Fog on the coast. You will see the runway late: fly the height and distance.',
    env: { wind: -2, gust: .15, tod: 0, weather: 'fog' }, start: inbound(7, 400, 1.4) },
  { id: 'rain', name: 'Storm approach', plane: 'meridian', to: ALFA,
    brief: 'Heavy rain, gusts and a strong headwind. The runway is wet, so brake early.',
    env: { wind: -9, gust: .6, tod: 1, weather: 'rain' }, start: inbound(7, 400, 1.3) },
  { id: 'fire', name: 'Fire on board', plane: 'meridian', to: ALFA,
    brief: 'A routine leg to ALFA. Be ready for anything.', anywhere: true,
    env: { wind: -3, gust: .2, tod: 0, weather: 'clear' }, start: inbound(8.5, 600, 1.5, { payload: 1 }), failure: 'engfire', failAt: 12 },
  { id: 'glide', name: 'Dead stick', plane: 'finch', to: ALFA,
    brief: 'The engine is about to stop. You get one approach: glide to ALFA.', anywhere: true,
    env: { wind: 0, gust: .1, tod: 0, weather: 'clear' }, start: inbound(3.6, 620, 1.3), failure: 'engout', failAt: 6 },
];

const done = progress => JOBS.filter(j => progress[j.id] > 0).length;
// Two jobs are always open beyond the ones completed, so one hard job never blocks the rest.
export function unlocked(progress, i) { return i <= done(progress) + 1 || progress[JOBS[i].id] > 0; }
export function stars(progress) { return JOBS.reduce((s, j) => s + (progress[j.id] || 0), 0); }
// The job to offer next: the first open one not completed yet.
export function nextJob(progress) {
  const i = JOBS.findIndex((j, i) => !progress[j.id] && unlocked(progress, i));
  return i < 0 ? 0 : i;
}
// Saved progress may come from a damaged or edited file: keep known jobs, 1 to 3 stars.
export function cleanProgress(p) {
  const out = {};
  if (p && typeof p === 'object') for (const j of JOBS) if ([1, 2, 3].includes(p[j.id])) out[j.id] = p[j.id];
  return out;
}

const stopped = a => !a.airborne && Math.hypot(a.cvx, a.cvy) < 1.2;
const on = (rw, x) => x > rw.x0 && x < rw.x1;

export class Job {
  constructor(id) {
    this.kind = 'career';
    this.index = Math.max(0, JOBS.findIndex(j => j.id === id)); this.job = JOBS[this.index];
    this.plane = this.job.plane; this.env = this.job.env; this.onRunway = !!this.job.onRunway;
    this.done = false; this.failed = false; this.result = null; this.t = 0; this.flown = false;
    this.failAt = this.job.failAt ?? null;
  }
  start(S) { return this.job.start(S); }
  get title() { return `Job ${this.index + 1} · ${this.job.name}`; }
  // One short command for the cockpit display. Empty on the ground before takeoff, where the
  // normal takeoff guide speaks.
  cmd(a) {
    const rw = a.world.runways[this.job.to], d = rw.x0 - a.cx;
    if (!this.flown) return a.airborne ? 'CLIMB ABOVE 100 FT' : '';
    if (!a.airborne) return a.ctl.brake > .5 && a.ctl.throttle < .1 ? 'STOPPING' : on(rw, a.cx) ? 'IDLE · BRAKE TO STOP' : 'BRAKE TO STOP';
    if (d > 0) return `${rw.name} ${(d / 1000).toFixed(1)} KM`;
    return a.cx < rw.x1 ? `LAND · ${Math.round((rw.x1 - a.cx) / 100) * 100} M LEFT` : `PAST ${rw.name} · LAND SAFELY`;
  }
  update(a, dt, box) {
    if (this.done || this.failed) return;
    this.t += dt;
    if (a.airborne && a.agl > HOP) this.flown = true;
    if (this.failAt != null && this.t >= this.failAt) {
      this.failAt = null;
      box?.mark(a, 'fail', 'Failure');
      a.fail(this.job.failure);
    }
    if (a.dead) return this.fail('The aircraft was lost');
    if (this.flown && stopped(a) && (box?.td?.done ?? true)) this.finish(a, box);
  }
  fail(why) { this.failed = true; this.result = { stars: 0, summary: why }; }
  finish(a, box) {
    const rw = a.world.runways[this.job.to], there = on(rw, a.cx), g = box?.grade();
    if (!there && !this.job.anywhere) {
      this.fail(a.world.runways.some(r => on(r, a.cx)) ? `Safe, but the job is at ${rw.name}` : `Safe, but off the runway at ${rw.name}`);
      return;
    }
    const soft = g?.score ?? 0;
    const n = there && soft >= 75 ? 3 : there && soft >= 50 || !there && soft >= 75 ? 2 : 1;
    this.done = true;
    const next = n === 3 ? '' : there ? ' · touch down softer for more stars' : ` · reach ${rw.name} for more stars`;
    this.result = { stars: n, summary: `${there ? 'Landed at ' + rw.name : 'Safe landing off the runway'} · touchdown ${g?.letter ?? '–'}${next}` };
  }
}
