// The first flight can be landed by someone who only does what the display says, late and
// clumsily. Rewinding restores the exact flight. Every kind of crash gets the right reason.
import assert from 'node:assert/strict';
import {Aircraft, SPECS} from '../js/aircraft.js';
import {Sim} from '../js/physics.js';
import {World} from '../js/world.js';
import {FX} from '../js/fx.js';
import {BlackBox} from '../js/blackbox.js';
import {FirstFlight} from '../js/first.js';
import {Rewind, restoreFlight, restoreWorld} from '../js/rewind.js';
import {verdict} from '../js/verdict.js';

const build = (world, id, start) => { const sim = new Sim(world), fx = new FX(world); fx.sim = sim; fx.enabled = false; return new Aircraft(sim, world, fx, id, start); };
const calm = () => { const w = new World(); w.wind.speed = w.wind.gust = 0; return w; };
const tick = (a, box, mode, re) => { for (let j = 0; j < 6; j++) { a.applyForces(1/600); a.sim.step(1/600); } a.world.time += .01; a.update(.01); a.fx.update(.01, a.wind); box?.sample(a); mode?.update(a, .01, box); re?.sample(a, mode, box); a.touched = false; };

// ---- novices: reaction time and how hard they pull
for (const [lag, push] of [[.25, .25], [.4, .4], [.6, .3], [.6, .5], [.8, .35]]) {
  const a = build(calm(), 'finch', new FirstFlight().start(SPECS.finch)), box = new BlackBox(a), m = new FirstFlight(), heard = [];
  let i = 0;
  for (; i < 12000 && !m.done && !m.failed; i++) {
    heard.push(m.cmd());
    const w = heard[Math.max(0, i - Math.round(lag * 100))], c = a.ctl;
    c.stick = /NOSE UP/.test(w) ? push : /NOSE DOWN/.test(w) ? -push : 0;
    if (/THROTTLE UP/.test(w)) c.throttle = Math.min(1, c.throttle + .006);
    if (/THROTTLE DOWN/.test(w)) c.throttle = Math.max(0, c.throttle - .006);
    if (/BRAKE/.test(w)) c.brake = 1;
    tick(a, box, m);
  }
  console.log(`novice ${lag}s ${push}`, m.done ? 'landed' : 'crashed', (i / 100).toFixed(0) + ' s', 'x', a.cx.toFixed(0), box.grade()?.letter, m.failed ? verdict(a, box) : '');
  assert.ok(m.done, 'following the display lands the plane');
}
// ---- hands off: nothing terrible happens before there was time to read and react
{
  const a = build(calm(), 'finch', new FirstFlight().start(SPECS.finch));
  for (let i = 0; i < 1000; i++) tick(a);
  assert.ok(!a.dead && a.airborne, 'ten seconds of grace');
}

// ---- rewind: same flight again, to the millimetre, aircraft and world both
for (const id of Object.keys(SPECS)) {
  const world = calm(); world.wind.gust = .3;
  const start = {x: 1500, alt: 260, speed: SPECS[id].vapp * 1.4, gamma: -.02, throttle: .4, fuel: .5, payload: 1};
  const drive = (a, i) => { a.ctl.stick = Math.sin(i / 70) * .15 - (i > 900 ? .7 : 0); };
  const a = build(world, id, start), box = new BlackBox(a), re = new Rewind(), path = [];
  let i = 0;
  for (; i < 6000 && !a.dead; i++) { drive(a, i); tick(a, box, null, re); path.push([a.cx, a.cy, a.pitch]); }
  assert.ok(a.dead, id + ' crashes in this test');
  for (let k = 0; k < 200; k++) tick(a);
  const s = re.pick(i / 100);
  assert.ok(i / 100 - s.t >= 10 && i / 100 - s.t < 11.1, `goes back ten seconds: ${(i / 100 - s.t).toFixed(1)}`);
  restoreWorld(world, s);
  const b = build(world, id, start); restoreFlight(b, s, null, box);
  assert.ok(!b.dead && b.stats.breaks === 0 && box.rows.every(r => r.t <= s.time + .01));
  const from = Math.round(s.t * 100);
  for (let k = from; k < from + 300; k++) {
    drive(b, k); tick(b, box);
    assert.ok(Math.hypot(b.cx - path[k][0], b.cy - path[k][1]) < .01 && Math.abs(b.pitch - path[k][2]) < .001, `${id} repeats the flight at +${k - from}: ${b.cx - path[k][0]}`);
  }
}
{ // buildings the crash broke stand again
  const world = calm(), a = build(world, 'finch', {x: 20560, alt: 12, speed: 60}), re = new Rewind();
  for (let i = 0; i < 600; i++) tick(a, null, null, re.shots.length ? null : {sample: () => re.sample(a, null, new BlackBox(a))});
  assert.ok(a.dead && world.damaged.size);
  restoreWorld(world, re.shots[0]);
  assert.equal(world.obst.flatMap(o => o.parts || []).filter(b => b.state || b.damage || b.y0 !== b.base).length, 0);
}

// ---- the reason given fits the crash
const crash = (id, start, drive = () => {}, setup = () => {}) => {
  const world = calm(), a = build(world, id, start), box = new BlackBox(a); setup(a, box);
  for (let i = 0; i < 6000 && !a.dead; i++) { drive(a, i); tick(a, box); }
  assert.ok(a.dead, 'crashed'); for (let i = 0; i < 100; i++) tick(a, box);
  const v = verdict(a, box); console.log('  ' + v); assert.ok(v.length < 125, 'short: ' + v.length); return v;
};
const M = SPECS.meridian, F = SPECS.finch;
assert.match(crash('finch', {x: 20560, alt: 12, speed: 60}), /hit (a hangar|the control tower)/);
assert.match(crash('meridian', {x: 310, alt: 60, speed: M.vapp * 1.48, gamma: -.48, gearDown: true}), /dived into the ground/);
assert.match(crash('meridian', {x: 400, alt: 3, speed: M.vapp * 1.05, gamma: -.02, throttle: 0}), /gear up/);
assert.match(crash('finch', {x: 400, alt: 90, speed: F.vapp, throttle: 0}, a => { a.assist = false; a.ctl.stick = 1; }), /stalled/);
assert.match(crash('meridian', {x: -5100, alt: 30, speed: M.vapp * 1.05, gamma: -.045, throttle: 0}), /water/);
assert.match(crash('arrow', {x: 1500, alt: 3000, speed: 300, gamma: -.5, throttle: 1}), /broke up at \d+ kt/);
assert.match(crash('finch', {x: 400, alt: 14, speed: 40, gamma: -.24, throttle: 0}), /came down at \d+ fpm/);
assert.match(crash('meridian', {x: 1000, alt: 60, speed: M.vapp * 1.4, gamma: -.4}, () => {}, (a, box) => { box.mark(a, 'fail', 'Engine out'); a.fail('engout'); }), /^After the engine failure, it /);
console.log('first flight, rewind and crash reasons passed');
