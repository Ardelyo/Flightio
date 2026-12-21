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

// Run in a standalone Node process so the seeded random stream stays local.
let seed=42;
Math.random=()=> (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2**32;
const world=new World(), sim=new Sim(world);
const masses=[1,1000].map(m=>sim.node(250,500,m));
for(let i=0;i<1200;i++) sim.step(1/600);
for(const n of masses) console.log('fall',n.m,500-n.y,n.vy);
world.wind={speed:10,gust:0};
for(const x of [250,-9000]) console.log('wind',x,world.windAt(x,Math.max(0,world.height(x))+1,{}));
for(const [id,s] of Object.entries(SPECS)){
  const a=create(id,{x:310,alt:28,speed:s.vapp*1.48,gamma:-.48,gearDown:true,throttle:.2});
  a.fx.enabled=false;
  let split=0, peak=0, previous=a.mainMass;
  for(let i=0;i<300;i++){
    tick(a);
    if(a.boxA.comp!==a.boxB.comp) split++;
    if(a.mainMass<previous*.95) peak=Math.max(peak, a.gTot);
    previous=a.mainMass;
  }
  console.log(id,{nodes:a.nodes.length,beams:a.sim.beams.length,breaks:a.stats.breaks,splitTicks:split,peakDuringMassLoss:peak,mainFraction:a.mainMass/a.mass});
}
