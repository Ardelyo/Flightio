import assert from 'node:assert/strict';
import {Aircraft, SPECS} from '../js/aircraft.js';
import {Sim} from '../js/physics.js';
import {World} from '../js/world.js';
import {FX} from '../js/fx.js';

function create(id, start) {
  const world = new World(), sim = new Sim(world), fx = new FX(world);
  fx.sim = sim;
  world.wind.speed = world.wind.gust = 0;
  return new Aircraft(sim, world, fx, id, start);
}

function tick(a) {
  for (let j = 0; j < 6; j++) {
    a.applyForces(1/600);
    a.sim.step(1/600);
  }
  a.world.time += .01;
  a.update(.01);
  a.fx.update(.01, a.wind);
  assert.ok(Number.isFinite(a.cx + a.cy + a.V));
}

for (const [id,s] of Object.entries(SPECS)) {
  const a = create(id, {x:260});
  a.ctl.brake = 1;
  for (let i=0; i<150; i++) tick(a);
  assert.ok(a.engines.every(e=>!e.rev), 'no reverse thrust when parked');
  a.ctl.brake = 0;
  a.ctl.throttle = a.ctl.flaps = 1;
  for (let i=0; i<3500 && a.agl<25; i++) {
    a.ctl.stick = a.ias >= s.vr && a.pitch < .12 ? .6 : 0;
    tick(a);
  }
  assert.ok(a.agl >= 25 && !a.stats.breaks, id+' takeoff');

  const approach = create(id, {x:300,alt:s.R+s.gear.len+1,speed:s.vapp*1.12,gamma:-.045,gearDown:true,flaps:2});
  for (let i=0; i<200; i++) tick(approach);
  assert.ok(approach.stats.touchdown < 0 && !approach.stats.breaks, id+' touchdown');

  const impact = create(id, {x:310,alt:28,speed:s.vapp*1.48,gamma:-.48,gearDown:true,throttle:.2});
  impact.fx.enabled = false;
  for(let i=0; i<300; i++) tick(impact);
  assert.equal(impact.fx.p.length,0);
  assert.ok(impact.stats.breaks && impact.cells.some(c=>c.crumple>.02),id+' damage');
  for (const b of impact.sim.beams) if(b.broken) assert.ok(b.faces.every(t=>!t.on));
  if (id==='meridian') assert.ok(impact.mainMass < impact.totalMass*.9 && impact.fx.debris.length);
  console.log(id, 'takeoff, touchdown and impact passed');
}

for (const id of ['arrow','meridian']) {
  const a = create(id,{x:-3000,alt:900,speed:SPECS[id].vapp*1.7,throttle:.55});
  for (const down of [true,false]) {
    a.ctl.gear = down;
    for(let i=0; i<410; i++) tick(a);
    assert.equal(a.stats.breaks,0,id+' gear transition');
    assert.equal(a.gearPos, Number(down));
    for(const g of a.gears) {
      assert.equal(g.wheel.stowed,!down);
      if(down) assert.ok(g.wheel.y < g.beams[0].b.y);
    }
  }
  console.log(id,'gear cycle passed');
}
