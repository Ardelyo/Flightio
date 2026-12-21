// Landing gear validation: each aircraft dropped level onto asphalt and grass at a normal,
// a firm and a destructive sink rate. Normal and firm touchdowns must not break the gear or
// throw the aircraft back up; a sink far beyond certification must collapse it.
import assert from 'node:assert/strict';
import {Aircraft, SPECS} from '../js/aircraft.js';
import {Sim} from '../js/physics.js';
import {World} from '../js/world.js';
import {FX} from '../js/fx.js';

function drop(id, x, sink) {
  const world = new World(), sim = new Sim(world), fx = new FX(world);
  fx.sim = sim; fx.enabled = false; world.wind.speed = world.wind.gust = 0;
  const a = new Aircraft(sim, world, fx, id, {x});
  a.ctl.brake = 1;
  const step = () => { for (let j = 0; j < 6; j++) { a.applyForces(1/600); sim.step(1/600); } a.update(.01); };
  for (let i = 0; i < 150; i++) step();
  const rest = a.cy;
  for (const n of a.nodes) { n.y += .05; n.vy = -sink; n.py = n.y + sink / 600; }
  let rebound = 0, settled = null;
  for (let i = 0; i < 400; i++) {
    step();
    if (i > 20) rebound = Math.max(rebound, a.cy - rest);
    if (settled == null && i > 60 && Math.abs(a.cvy) < .05 && Math.abs(a.cy - rest) < .05) settled = i / 100;
  }
  return { broken: a.gears.some(g => g.broken), rebound, settled, surface: world.surface(x).name };
}

for (const id of Object.keys(SPECS)) {
  for (const [x, surface] of [[600, 'asphalt'], [3460, 'grass']]) {
    for (const sink of [1.5, 3]) {
      const r = drop(id, x, sink);
      assert.equal(r.surface, surface);
      assert.ok(!r.broken, `${id} ${sink} m/s on ${surface}: gear holds`);
      assert.ok(r.rebound < .2, `${id} ${sink} m/s on ${surface}: rebound ${r.rebound.toFixed(2)} m`);
      assert.ok(r.settled != null && r.settled < 3.5, `${id} ${sink} m/s on ${surface}: settles (${r.settled})`);
    }
    assert.ok(drop(id, x, 9).broken, `${id} on ${surface}: gear collapses at 9 m/s`);
  }
}
console.log('landing gear: normal and firm touchdowns hold and settle, destructive ones collapse');
