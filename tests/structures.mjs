import assert from 'node:assert/strict';
import {World} from '../js/world.js';
import {Sim} from '../js/physics.js';
import {Aircraft,SPECS} from '../js/aircraft.js';
import {FX} from '../js/fx.js';
import {Recorder} from '../js/recorder.js';
import {decorate} from '../js/acdraw.js';
import {seatCabin,updateRescue} from '../js/cabin.js';
import {escapeRoute,laneAt} from '../js/routes.js';

const w=new World(),s=new Sim(w),fx=new FX(w);
fx.sim=s;
const a=new Aircraft(s,w,fx,'meridian',{x:20648,alt:12,speed:SPECS.meridian.vapp*1.1,gamma:-.04,throttle:0});
decorate(a);seatCabin(a);
const r=new Recorder(a);
for(let i=1;i<=400;i++){
  for(let j=0;j<6;j++){a.applyForces(1/600);s.step(1/600);}
  w.time+=.01;a.update(.01);fx.update(.01,a.wind);
  if(i%5===0) r.capture(a);
}
const o=w.obst.find(o=>o.x0===20700);
assert.ok(o.parts.some(b=>b.state===2));
assert.ok(o.parts.some(b=>!b.state));
assert.equal(w.falling.size,0);
for(const b of o.parts.filter(b=>b.state)){
  const support=o.parts[b.id-o.cols]?.y1??w.height((b.x0+b.x1)/2);
  assert.ok(Math.abs(b.y0-support)<.001,'rubble rests on surviving structure');
}
const states=o.parts.map(b=>b.state);
assert.deepEqual(r.at(4,true).world.obst[o.index].parts.map(b=>b.state),states);
assert.ok(r.at(0,true).world.obst[o.index].parts.every(b=>!b.state));
assert.deepEqual(o.parts.map(b=>b.state),states);
const ground=new World(),sim=new Sim(ground),effects=new FX(ground);
const plane=new Aircraft(sim,ground,effects,'meridian',{x:260});
decorate(plane);seatCabin(plane);
effects.debris.push({kind:0,x:265,r:1,rest:1});
const route=escapeRoute(plane,260,1,14);
assert.ok(laneAt(route.path,5)!==0);
effects.groundFire(266,10,1.4);
assert.equal(escapeRoute(plane,260,1,14),null);
assert.ok(escapeRoute(plane,260,-1,14));
effects.gfires.length=0;
Object.assign(plane,{dead:true,deadT:5,settledTime:1});
updateRescue(plane);
const rescue=plane.rescue;
effects.groundFire(rescue.exit+rescue.dir*5,10,1.4);
plane.t+=.3;updateRescue(plane);
assert.ok(rescue.waiting);
effects.gfires.length=0;
plane.t+=.3;updateRescue(plane);
assert.ok(!rescue.waiting);
console.log('Building support, rubble, rewind, route avoidance, hold and resume passed');

// A point beside the tower must clear the shaft. Removing a shaft storey
// takes the cab down, while an unrelated city block remains intact.
const tower=ground.obst.find(b=>b.kind==='tower');
const block=ground.obst.find(b=>b.kind==='bldg');
const shaft=tower.parts[2];
const impact=sim.node(shaft.x0-1,(shaft.y0+shaft.y1)/2,800);
impact.vx=100;impact.x=shaft.x0+.1;
sim.collide(impact,.01);
assert.ok(tower.parts.slice(2).every(b=>b.state===1));
assert.ok(tower.parts.slice(0,2).every(b=>!b.state));
assert.ok(block.parts.every(b=>!b.state));
const wall=block.parts[1];
const chip=sim.node(wall.x0-1,wall.y0+2,1);
chip.vx=6;chip.x=wall.x0+.01;
sim.collide(chip,.01);
assert.ok(!wall.state && wall.damage<1);
