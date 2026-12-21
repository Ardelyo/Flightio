// The world between free flights: damage carries over, wrecks off the runway are solid,
// loose pieces on a runway burst tyres, and a repair puts everything back.
// Also the cockpit warning sounds, which are pure functions of time.
import assert from 'node:assert/strict';
import {Aircraft, SPECS} from '../js/aircraft.js';
import {Sim} from '../js/physics.js';
import {World} from '../js/world.js';
import {FX} from '../js/fx.js';
import {Recorder} from '../js/recorder.js';
import {decorate} from '../js/acdraw.js';
import {seatCabin} from '../js/cabin.js';
import {Aftermath, runOver, MAX_WRECKS, MAX_PIECES} from '../js/aftermath.js';
import {alarmTone, ALARMS} from '../js/alarms.js';

const world = new World(), fx = new FX(world);
world.wind.speed = world.wind.gust = 0;
const create = (id, start) => { const sim = new Sim(world); fx.sim = sim; const a = new Aircraft(sim, world, fx, id, start); return a; };
const tick = (a, n) => { for (let i = 0; i < n; i++) { for (let j = 0; j < 6; j++) { a.applyForces(1/600); a.sim.step(1/600); } world.time += .01; a.update(.01); fx.update(.01, a.wind); } };
const next = (mem, a) => { mem.collect(a, fx); const kept = world.take(); world.reset(); world.give(kept); fx.clear(); mem.place(world, fx); };

// ---- a crash into the BRAVO hangar, then the next flight
const mem = new Aftermath();
let a = create('finch', {x: 20640, alt: 9, speed: 62, gamma: -.03});
tick(a, 700);
assert.ok(a.dead);
const broken = () => world.obst.flatMap(o => o.parts || []).filter(b => b.state || b.damage).length;
const before = broken(), n0 = world.obst.length;
assert.ok(before > 0, 'the hangar is damaged');
next(mem, a);
assert.ok(broken() >= before, 'damage is still there');
assert.equal(world.falling.size, 0, 'nothing left hanging in the air');
assert.ok(mem.wrecks.length === 1 && fx.decals.every(d => d.kind !== 'blood'));
const solid = world.obst.filter(o => o.kind === 'wreck');
assert.ok(solid.length > 0 && world.obst.length === n0 + solid.length, 'the wreck off the runway is solid');
assert.ok(solid.every(o => world.near(o.x0 + 1).includes(o)));

// an aircraft rolling into an old wreck on open grass is stopped by it
{
  const m = new Aftermath(); world.reset(); fx.clear();
  tick(a = create('finch', {x: 3380, alt: 14, speed: 40, gamma: -.8}), 500); next(m, a);
  const boxes = world.obst.filter(o => o.kind === 'wreck'), w = boxes.reduce((m, o) => o.x0 < m.x0 ? o : m);
  const run = () => { const b = create('finch', {x: w.x0 - 14}); for (const n of b.nodes) n.vx = 25; tick(b, 90); return b; };
  const hit = run();
  boxes.forEach(o => o.gone = true); const free = run(); boxes.forEach(o => o.gone = false);
  assert.ok(hit.dead && !free.dead, 'the old wreck is solid');
  decorate(hit); seatCabin(hit); const rec = new Recorder(hit); tick(hit, 5); rec.capture(hit); rec.at(0, true); // replay over a damaged world
}

// ---- many crashes stay within the limits, and wrecks never pile up twice
for (let i = 0; i < MAX_WRECKS + 2; i++) {
  a = create('finch', {x: 3700 + i * 40, alt: 12, speed: 55, gamma: -.5});
  tick(a, 350); next(mem, a);
}
assert.ok(mem.wrecks.length <= MAX_WRECKS && mem.pieces.length <= MAX_PIECES);
const boxes = world.obst.filter(o => o.kind === 'wreck').length;
mem.place(world, fx);
assert.equal(world.obst.filter(o => o.kind === 'wreck').length, boxes, 'placing twice adds nothing');

// ---- a wreck on the runway is towed clear, its loose pieces are not
{
  const m = new Aftermath(); world.reset(); fx.clear();
  a = create('meridian', {x: 600, alt: 28, speed: 105, gamma: -.48, throttle: .2});
  tick(a, 900); next(m, a);
  assert.ok(m.wrecks.length === 1);
  assert.ok(m.wrecks[0].groups.filter(g => g.x1 < 2860).every(g => !g.solid), 'no solid hull on the runway');
  assert.ok(m.pieces.length > 0);
  // roll a trainer over one large piece
  fx.clear(); fx.debris.push({kind: 0, pts: [[-.6,-.05],[.6,-.05],[.6,.05]], x: 640, y: 20.05, vx: 0, vy: 0, a: 0, va: 0, r: .6, rest: 1, old: true, drag: .1, age: 0});
  const b = create('finch', {x: 600});
  for (const n of b.nodes) n.vx = 30;
  let burst = false;
  for (let i = 0; i < 200 && !burst; i++) { tick(b, 1); burst = runOver(b); }
  assert.ok(burst && b.gears.some(g => g.wheel.flat), 'debris bursts a tyre');
  m.clear(); assert.ok(m.empty);
  world.reset(); fx.clear(); m.place(world, fx);
  assert.ok(broken() === 0 && !world.obst.some(o => o.kind === 'wreck' || o.gone), 'repair restores the world');
}

// ---- warning sounds
for (const k of ALARMS) for (let t = 0; t < 12; t += .01) {
  const o = alarmTone(k, t);
  assert.ok(Number.isFinite(o.g) && o.g >= 0 && o.g < .14 && (o.g === 0 || o.f > 200 && o.f < 2000), k);
}
const share = (k, a, b) => { let on = 0, n = 0; for (let t = a; t < b; t += .005) { n++; if (alarmTone(k, t).g > .005) on++; } return on / n; };
const loud = (k, a, b) => { let m = 0; for (let t = a; t < b; t += .005) m = Math.max(m, alarmTone(k, t).g); return m; };
assert.equal(share('stall', 0, 3), 1, 'stall horn is steady');
assert.ok(share('gear', 0, 4) > .4 && share('gear', 0, 4) < .7, 'gear horn pulses');
assert.equal(share('chime', 1, 20), 0, 'a caution sounds once');
assert.ok(loud('fire', 10, 12) < loud('fire', 0, 2) * .5, 'a long warning quietens down');
assert.equal(alarmTone('', 1).g, 0);
console.log('aftermath, runway debris, repair and warning sounds passed');
