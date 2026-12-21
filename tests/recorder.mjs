import {stepRigs} from '../js/occupants.js';
import assert from 'node:assert/strict';
import {Aircraft} from '../js/aircraft.js';
import {World} from '../js/world.js';
import {Sim} from '../js/physics.js';
import {FX} from '../js/fx.js';
import {Recorder} from '../js/recorder.js';
import {decorate} from '../js/acdraw.js';
import {seatCabin, updateRescue, evacuated} from '../js/cabin.js';

for(const id of ['finch','arrow','meridian']){
  const world=new World(), sim=new Sim(world), fx=new FX(world);
  fx.sim=sim;
  const a=new Aircraft(sim,world,fx,id,{x:310,alt:28,speed:90,gamma:-.48,gearDown:true,throttle:.2});
  decorate(a);seatCabin(a);
  const rec=new Recorder(a);
  const rest=a.pose.slice();
  let deflected=false;
  assert.equal(rest.length,10*a.seats.length);
  assert.ok(a.seats.length);
  for(let i=1;i<=2000;i++){
    for(let j=0;j<6;j++){a.applyForces(1/600);sim.step(1/600)}
    world.time+=.01;a.update(.01);fx.update(.01,a.wind);stepRigs(a,.01);updateRescue(a);
    assert.ok(a.pose.every(Number.isFinite));
    if(a.dead && a.pose.some((v,k)=>Math.abs(v-rest[k])>.15)) deflected=true;
    if(i%5===0)rec.capture(a);
    if(a.rescue && evacuated(a)>0) break;
  }
  assert.ok(a.dead && rec.event!=null);
  assert.ok(deflected);
  const livePose=a.pose.slice();
  const before=sim.nodes.map(n=>n.x);
  const view=rec.at(rec.duration,true);
  assert.deepEqual(view.pose,rec.frames.at(-1).pose);
  assert.equal(view.stats.breaks,a.stats.breaks);
  assert.deepEqual(view.sim.beams.map(b=>b.broken),sim.beams.map(b=>b.broken));
  assert.equal(view.fx.debris.length,fx.debris.length);
  assert.ok(view.rescue);
  assert.ok(evacuated(view)<=a.seats.length);
  rec.at(0,false);
  assert.deepEqual(view.pose,rest);
  assert.deepEqual(a.pose,livePose);
  assert.equal(view.stats.breaks,0);
  assert.equal(view.rescue,undefined);
  assert.equal(view.fx.p.length,0);
  assert.deepEqual(sim.nodes.map(n=>n.x),before);
  assert.notEqual(view.cockpit,a.cockpit);
  assert.equal(view.cockpit,view.nodes[view.cockpit.id]);
  console.log(id,'replay and response passed');
}
