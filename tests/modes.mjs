// Saves, custom starts, Flight School, precision scoring, black box and damage inspector.
import assert from 'node:assert/strict';
import {Aircraft, SPECS} from '../js/aircraft.js';
import {Sim} from '../js/physics.js';
import {World} from '../js/world.js';
import {FX} from '../js/fx.js';
import {load, store, migrate, VERSION} from '../js/save.js';
import {BlackBox, health} from '../js/blackbox.js';
import {Mode, AIM} from '../js/modes.js';
import {FT} from '../js/util.js';

// ---- versioned save with backup
class Mem { constructor(){this.m=new Map()} getItem(k){return this.m.has(k)?this.m.get(k):null} setItem(k,v){this.m.set(k,String(v))} }
{
  const s = new Mem();
  s.setItem('flightio', JSON.stringify({plane:'finch', wind: 4}));
  let d = load(s);
  assert.equal(d.v, VERSION); assert.equal(d.cfg.plane, 'finch'); assert.deepEqual(d.best, {});
  assert.ok(store({cfg: d.cfg, best: {'precision:finch': 80}}, s));
  assert.ok(store({cfg: {...d.cfg, wind: 6}, best: {'precision:finch': 82}}, s));
  s.setItem('flightio', '{"v":2,"cfg":{"pla');          // a half-written save
  d = load(s);
  assert.ok(d.recovered, 'restored from backup');
  assert.equal(d.best['precision:finch'], 80);
  assert.deepEqual(d.career, {}, 'a save from before Career still loads');
  assert.ok(store({cfg: d.cfg, best: d.best, career: {hop: 3}}, s));
  assert.deepEqual(load(s).career, {hop: 3}, 'career stars are saved');
  assert.equal(migrate({v: 99, cfg: {}}), null, 'unknown newer format is not guessed at');
  assert.equal(load(new Mem()).cfg.plane, undefined);
}

function create(id, start, g = 9.81) {
  const world = new World(), sim = new Sim(world), fx = new FX(world);
  fx.sim = sim; fx.enabled = false; world.g = g;
  world.wind.speed = world.wind.gust = 0;
  return new Aircraft(sim, world, fx, id, start);
}
function tick(a, box, mode) {
  for (let j = 0; j < 6; j++) { a.applyForces(1/600); a.sim.step(1/600); }
  a.world.time += .01; a.update(.01); a.fx.update(.01, a.wind);
  box?.sample(a); mode?.update(a, .01, box);
  a.touched = false;
  assert.ok(Number.isFinite(a.cx + a.cy + a.V));
}

// ---- custom start: fuel and payload change the mass, gravity changes the fall
{
  const full = create('meridian', {x: 260, fuel: 1, payload: 1.5}), light = create('meridian', {x: 260, fuel: .1, payload: 0});
  const S = SPECS.meridian.mass;
  assert.ok(Math.abs((full.totalMass - light.totalMass) - (S.fuelMax * .9 + S.payload * 1.5)) < 1, 'mass follows the load');
  assert.equal(SPECS.meridian.mass.fuel, 9000, 'shared spec untouched');
  const drop = g => { const w = new World(), s = new Sim(w); w.g = g; const n = s.node(0, 500, 1, {r: .1}); for (let i = 0; i < 600; i++) s.step(1/600); return 500 - n.y; };
  assert.ok(Math.abs(drop(1.62) - .81) < .02 && Math.abs(drop(9.81) - 4.905) < .05, 'gravity setting');
}

// ---- Flight School, lesson 1, flown by a simple autopilot
for (const id of Object.keys(SPECS)) {
  const a = create(id, {x: 260}), box = new BlackBox(a), m = new Mode('school', 'takeoff');
  a.ctl.brake = 1;
  for (let i = 0; i < 9000 && !m.done && !m.failed; i++) {
    const s = m.step;
    if (s === 0) a.ctl.brake = 0;
    if (s === 1) a.ctl.throttle = 1;
    if (s >= 2 && s <= 4) a.ctl.stick = a.ias >= a.spec.vr && a.pitch < .16 ? .6 : a.pitch > .22 ? -.3 : 0;
    if (s === 5) a.ctl.gear = false;
    if (s === 6) { a.ctl.throttle = .7; a.ctl.stick = Math.max(-.6, Math.min(.6, -a.vs * .08 - (a.pitch - .03) * 2)); }
    tick(a, box, m);
  }
  assert.ok(m.done && !m.failed, id + ' takeoff lesson completes, stopped at step ' + m.step);
  assert.ok(box.rows.length > 100 && box.rows.at(-1).agl > 250);
  assert.ok(health(a).every(p => p.hp > 90), id + ' intact after lesson');
}

// ---- precision landing: touch down near the marker, stop, score
{
  const s = SPECS.finch, rw = new World().runways[0];
  const a = create('finch', {x: rw.x0 + AIM - 25, alt: s.R + s.gear.len + 1.2, speed: s.vapp * 1.05, gamma: -.04, gearDown: true, flaps: 3});
  const box = new BlackBox(a), m = new Mode('precision');
  for (let i = 0; i < 6000 && !m.done && !m.failed; i++) {
    if (!a.airborne) { a.ctl.throttle = 0; a.ctl.brake = 1; }
    tick(a, box, m);
  }
  assert.ok(m.done, 'precision run scored');
  const g = box.grade();
  assert.ok(g && g.letter !== 'F' && Math.abs(g.x - (rw.x0 + AIM)) < 120, 'touchdown graded near the aim point');
  assert.ok(m.result.score > 50, m.result.summary);
}

// ---- inspector falls after an impact; black box marks it
{
  const s = SPECS.meridian;
  const a = create('meridian', {x: 310, alt: 28, speed: s.vapp * 1.48, gamma: -.48, gearDown: true, throttle: .2});
  const box = new BlackBox(a);
  const before = health(a);
  assert.ok(before.length >= 9 && before.every(p => p.hp === 100), 'undamaged airframe reads 100%');
  for (let i = 0; i < 400; i++) tick(a, box);
  const after = health(a);
  assert.ok(after.some(p => p.hp < 60), 'damage shows');
  assert.ok(box.events.some(e => e.type === 'impact'));
  assert.ok(box.rows.some(r => r.stress > 50), 'stress recorded');
}
console.log('modes, saves, custom start, black box and inspector passed');
