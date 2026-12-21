// Career: progress rules, and proof that every job can be completed. A simple autopilot that
// uses only the player's controls flies each one from its real start, in its real weather.
import assert from 'node:assert/strict';
import {isMainThread, Worker, workerData, parentPort} from 'node:worker_threads';
import {availableParallelism} from 'node:os';
import {fileURLToPath} from 'node:url';
import {Aircraft, SPECS} from '../js/aircraft.js';
import {Sim} from '../js/physics.js';
import {World} from '../js/world.js';
import {FX} from '../js/fx.js';
import {BlackBox} from '../js/blackbox.js';
import {JOBS, Job, unlocked, stars, nextJob, cleanProgress} from '../js/career.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function pilot(a, job) {
  const S = a.spec, rw = a.world.runways[job.job.to], c = a.ctl, st = a.pilot ??= {i: 0};
  const heavy = Math.sqrt(a.totalMass / (S.mass.fus + S.mass.wing * 2 + S.mass.tail + S.mass.gear + S.mass.payload + S.mass.fuel + S.engine.mass * (S.engine.type === 'pod' ? 2 : 1)));
  const vapp = S.vapp * Math.max(1, heavy) * 1.04;
  const h = a.agl, ground = a.cy - h;
  if (!job.flown && !a.airborne) {
    c.brake = 0; c.throttle = 1; if (S.id === 'meridian') c.flaps = 1;
    c.stick = a.ias > S.vr * heavy ? clamp((.14 - a.pitch) * 5, -.4, .8) : 0; return;
  }
  if (!a.airborne) { c.throttle = 0; c.brake = 1; c.stick = 0; return; }
  // the height wanted here: a slope to the aim point, never closer than 120 m to the ground ahead
  const aim = rw.x0 + (job.job.id === 'hop' ? 1500 : 250), d = aim - a.cx, power = c.engine && a.engines.some(e => e.alive);
  const slope = job.job.to ? .105 : .06;
  let want = rw.y + Math.max(0, d) * slope;
  let top = -1e9;
  for (let i = 0; i <= 20; i++) { const x = a.cx + a.cvx * 1.2 * i; if (x < rw.x0 - 2400) top = Math.max(top, a.world.height(x)); }
  want = Math.max(want, top + 120);
  if (job.job.id === 'hop') want = a.cx < 1100 ? rw.y + 45 : rw.y;
  want = Math.min(want, 1010);
  const near = d < 6500, final = d < (job.job.to ? 6300 : 4200) || job.job.id === 'hop';
  c.gear = near && h < 700 || !job.flown; if (h < 200 && d < 5000) c.gear = true;
  c.flaps = final ? 3 : near ? 1 : 0;
  let vs = clamp((want - (a.cy - 2)) * .25 - (d > 0 && want > rw.y + 5 && a.cx > rw.x0 - 7000 ? a.cvx * slope * .8 : 0), -a.cvx * .14, a.cvx * .12);
  let speed = near ? vapp * (final ? 1 : 1.15) : S.vapp * (job.job.to ? 1.35 : 1.6);
  if (!power) { // glide: trade height for distance at best speed, flaps only when high
    speed = S.vapp * 1.02; c.flaps = 0;
    vs = -(a.cy - rw.y) / Math.max(8, d / Math.max(20, a.cvx));
    vs = clamp(vs, -a.cvx * .22, -1); if (vs < -5.5) c.flaps = 3;
  }
  const low = h - S.gear.len - S.R;
  const flare = S.id === 'meridian' ? 14 : S.id === 'arrow' ? 9 : 5;
  if (low < flare && d < 1500 && a.cx > rw.x0 - 200 && job.flown && (job.job.id !== 'hop' || a.cx > 1100)) {
    vs = -Math.max(.7, low * .32); speed = low < flare * .6 ? 0 : speed * .97;
  }
  // steer the flight path: error in climb angle to elevator, damped by pitch rate
  const V = Math.max(30, a.cvx), err = clamp((vs - a.vs) / V, -.12, .12);
  st.i = clamp(st.i + err * .004, -.3, .3);
  c.stick = clamp(err * 5 + st.i - a.omegaF * 2.5, -.9, .9);
  const need = (speed - a.ias) * .05 + (vs - a.vs) * .02;
  st.t = clamp((st.t ?? c.throttle) + need * .01, 0, 1);
  c.throttle = speed ? clamp(st.t + need, 0, 1) : 0;
}

export function fly(index, log) {
  const job = new Job(JOBS[index].id), world = new World(), sim = new Sim(world), fx = new FX(world);
  fx.sim = sim; fx.enabled = false;
  world.wind.speed = job.env.wind; world.wind.gust = job.env.gust; world.weather = job.env.weather; world.tod = job.env.tod;
  const a = new Aircraft(sim, world, fx, job.plane, job.start(SPECS[job.plane])), box = new BlackBox(a);
  if (job.onRunway) { a.ctl.brake = 1; a.ctl.throttle = 0; }
  let n = 0;
  for (; n < 45000 && !job.done && !job.failed; n++) {
    pilot(a, job);
    for (let j = 0; j < 6; j++) { a.applyForces(1/600); sim.step(1/600); }
    world.time += .01; a.update(.01); fx.update(.01, a.wind); box.sample(a); job.update(a, .01, box);
    a.touched = false; a.msgs.length = 0;
    if (log && n % 500 === 0) console.log((n/100).toFixed(0), 'x', a.cx.toFixed(0), 'agl', a.agl.toFixed(0), 'ias', a.ias.toFixed(0), 'vs', a.vs.toFixed(1), 'p', a.pitch.toFixed(2), 'thr', a.ctl.throttle.toFixed(2));
  }
  return {id: job.job.id, done: job.done, stars: job.result?.stars ?? 0, summary: job.result?.summary ?? 'ran out of time', seconds: Math.round(n / 100), x: Math.round(a.cx), fpm: box.grade()?.fpm};
}

if (!isMainThread) for (const i of workerData) parentPort.postMessage(fly(i));
else if (process.argv[2]) console.log(fly(+process.argv[2], true));
else {
  // ---- progress rules
  assert.ok(unlocked({}, 0) && unlocked({}, 1) && !unlocked({}, 2), 'two jobs open at the start');
  assert.ok(unlocked({mail: 1}, 2), 'any completed job opens another');
  assert.equal(nextJob({}), 0); assert.equal(nextJob({hop: 2}), 1);
  assert.deepEqual(cleanProgress({hop: 3, mail: 9, junk: 1, jet: '2'}), {hop: 3});
  assert.equal(stars({hop: 3, mail: 1}), 4);
  assert.deepEqual([...new Set(JOBS.map(j => j.plane))].sort(), Object.keys(SPECS).sort(), 'every aircraft gets work');
  for (const j of JOBS) assert.ok(j.brief.length < 120 && !/second|minute|time limit/i.test(j.brief), j.id + ' has no clock');

  // ---- every job, flown
  const lanes = Array.from({length: Math.min(4, availableParallelism())}, () => []);
  JOBS.forEach((_, i) => lanes[i % lanes.length].push(i));
  const results = (await Promise.all(lanes.map(jobs => new Promise((ok, no) => {
    const out = [], w = new Worker(fileURLToPath(import.meta.url), {workerData: jobs});
    w.on('message', r => out.push(r)); w.on('error', no); w.on('exit', () => ok(out));
  })))).flat();
  for (const r of results) console.log(r.id.padEnd(8), r.done ? '★'.repeat(r.stars) : 'FAILED', r.seconds + ' s', 'x ' + r.x, r.fpm + ' fpm', r.summary);
  assert.equal(results.length, JOBS.length);
  for (const r of results) assert.ok(r.done, `${r.id} can be completed: ${r.summary}`);
  console.log('career: progress rules and all jobs passed');
}
