import assert from 'node:assert/strict';
import {look,gait,styleFor,strideLen,stand,fk,plant,rig} from '../js/people.js';
import {Aircraft} from '../js/aircraft.js';
import {World} from '../js/world.js';
import {Sim} from '../js/physics.js';
import {FX} from '../js/fx.js';
import {Recorder} from '../js/recorder.js';
import {decorate} from '../js/acdraw.js';
import {seatCabin,updateRescue} from '../js/cabin.js';
import {stepRigs} from '../js/occupants.js';

// Appearance is fixed per seat, so a passenger looks the same everywhere.
assert.deepEqual(look(4),look(4));
assert.ok(new Set(Array.from({length:19},(_,i)=>look(i).topC+look(i).hair)).size>10);
// Planted feet touch the ground through a full stride, for every build.
for(let id=0;id<12;id++){
  const L=look(id);
  for(const o of [{},{hurry:1},{limp:.8},{smoke:1}]){
    const g=styleFor(L,o);
    assert.ok(strideLen(L,g)>.3);
    for(let p=0;p<1;p+=.05){
      const P=fk(gait(L,p,g),L);
      const low=Math.max(P.a[0][1]+.04,P.a[1][1]+.04,P.t[0][1]+.025,P.t[1][1]+.025,P.hl[0][1]+.025,P.hl[1][1]+.025);
      assert.ok(Math.abs(low)<1e-9);
    }
  }
  for(let v=0;v<11;v++) assert.ok(Object.values(fk(stand(L,1,v),L)).flat(2).every(n=>typeof n!=='number'||Number.isFinite(n)));
}

// A hull that splits throws its occupants clear; moderate cases get up and walk.
const world=new World(),sim=new Sim(world),fx=new FX(world);fx.sim=sim;
const a=new Aircraft(sim,world,fx,'meridian',{x:3000,alt:20,speed:90,gamma:-.12,flaps:3,throttle:0});
decorate(a);seatCabin(a);
const rec=new Recorder(a);
for(let i=1;i<=2500;i++){
  for(let j=0;j<6;j++){a.applyForces(1/600);sim.step(1/600)}
  world.time+=.01;a.update(.01);fx.update(.01,a.wind);stepRigs(a,.01);updateRescue(a);
  if(i%5===0) rec.capture(a);
}
assert.ok(a.dolls.length>0);
assert.ok(a.dolls.every(d=>d.pts.every(p=>p.every(Number.isFinite))));
assert.ok(a.dolls.every(d=>d.pts.every(p=>p[1]>world.height(p[0])-.05)));
assert.ok(a.dolls.some(d=>d.state==='walk'||d.state==='idle'));
const view=rec.at(rec.duration,true);
assert.equal(view.dolls.length,a.dolls.length);
assert.deepEqual(view.dolls[0].pts.map(p=>p.map(v=>Math.fround(v))),a.dolls[0].pts.map(p=>p.map(v=>Math.fround(v))));
assert.ok(a.dolls.some(d=>d.wounds.length>0));
assert.deepEqual(view.dolls[0].wounds,a.dolls[0].wounds);
assert.ok(a.dolls.filter(d=>d.state==='walk'||d.state==='idle').every(d=>!d.dead));

// A steep impact kills: casualties stay down and a pool forms where they lie.
{
  const world=new World(),sim=new Sim(world),fx=new FX(world);fx.sim=sim;
  const a=new Aircraft(sim,world,fx,'meridian',{x:600,alt:300,speed:150,gamma:-.8,throttle:.5});
  decorate(a);seatCabin(a);
  for(let i=1;i<=3500;i++){
    for(let j=0;j<6;j++){a.applyForces(1/600);sim.step(1/600)}
    world.time+=.01;a.update(.01);fx.update(.01,a.wind);stepRigs(a,.01);updateRescue(a);
  }
  const dead=a.dolls.filter(d=>d.dead);
  assert.ok(dead.length>0);
  assert.ok(dead.every(d=>d.state==='rest'&&d.mood===2));
  assert.ok(dead.some(d=>d.pool>.3));
}
// A violent impact with the hull intact is fatal in the seats too: those
// passengers slump and are left out of the evacuation.
{
  const world=new World(),sim=new Sim(world),fx=new FX(world);fx.sim=sim;
  const a=new Aircraft(sim,world,fx,'meridian',{x:600,alt:120,speed:120,gamma:-.35,throttle:.4});
  decorate(a);seatCabin(a);
  for(let i=1;i<=1500;i++){
    for(let j=0;j<6;j++){a.applyForces(1/600);sim.step(1/600)}
    world.time+=.01;a.update(.01);fx.update(.01,a.wind);stepRigs(a,.01);updateRescue(a);
  }
  const fatal=a.rigs.map((r,i)=>r.fatal&&!r.out?i:-1).filter(i=>i>=0);
  assert.ok(fatal.length>0);
  assert.ok(fatal.every(i=>a.mood[i]===6));
  if(a.rescue) assert.ok(fatal.every(i=>!a.rescue.order.includes(i)));
}
// Calm cruise: passengers keep to their own activities. A hull breach at altitude
// pulls the passengers by the hole out into the slipstream, and the fall kills them.
{
  const world=new World(),sim=new Sim(world),fx=new FX(world);fx.sim=sim;
  const a=new Aircraft(sim,world,fx,'meridian',{x:600,alt:3000,speed:180,gamma:0,throttle:.7});
  decorate(a);seatCabin(a);
  const run=n=>{for(let i=0;i<n;i++){for(let j=0;j<6;j++){a.applyForces(1/600);sim.step(1/600)}world.time+=.01;a.update(.01);fx.update(.01,a.wind);stepRigs(a,.01);updateRescue(a);}};
  run(500);
  assert.ok(Array.from(a.mood).every(m=>m>=10));
  a.fail('breach');
  run(9000);
  const out=a.rigs.filter(r=>r.out);
  assert.ok(out.length>=1 && out.length<a.seats.length/2);
  // they fall all the way: nobody comes to rest in mid-air
  // on land they lie still, in water they float; anyone merely knocked over in the aisle is not counted
  const fallen=a.dolls.filter(d=>!d.inside && d.id<900);
  assert.ok(fallen.length===out.length && fallen.every(d=>d.dead && (d.state==='rest'||d.state==='float')),
    out.length+' out: '+JSON.stringify(a.dolls.map(d=>[d.id,d.inside,d.dead,d.state,d.t])));
  assert.ok(fallen.every(d=>d.pts[0][1]<Math.max(0,world.height(d.pts[0][0]))+1.5));
}
console.log('Character model, gait contact, ragdoll ejection, recovery, injuries, casualties, activities, decompression and replay passed');
