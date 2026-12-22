// The people who keep the place running: cabin crew, passengers in the aisle, the airport.
import assert from 'node:assert/strict';
import {Aircraft} from '../js/aircraft.js';
import {World} from '../js/world.js';
import {Sim} from '../js/physics.js';
import {FX} from '../js/fx.js';
import {Recorder} from '../js/recorder.js';
import {decorate} from '../js/acdraw.js';
import {seatCabin,updateRescue,drawCabin,drawRescue} from '../js/cabin.js';
import {stepRigs} from '../js/occupants.js';
import {isCrew,deckAt} from '../js/aisle.js';
import {indoor,place,sillRise,sillShift} from '../js/evac.js';
import {look,figure,stand,drawWounds,dragCrawl,fk} from '../js/people.js';
import {drawAirport} from '../js/airport.js';

function fly(start,id='meridian'){
  const world=new World(),sim=new Sim(world),fx=new FX(world);fx.sim=sim;
  const a=new Aircraft(sim,world,fx,id,start);decorate(a);seatCabin(a);
  const run=(n,each)=>{for(let i=0;i<n;i++){for(let j=0;j<6;j++){a.applyForces(1/600);sim.step(1/600)}world.time+=.01;a.update(.01);fx.update(.01,a.wind);stepRigs(a,.01);updateRescue(a);each?.(i);}};
  return {world,sim,fx,a,run};
}
// Canvas that records every call and rejects a number that is not finite.
function canvas(){
  const calls=[],g={addColorStop(){}};
  return new Proxy({calls},{get:(t,k)=>k==='calls'?calls:k in t?t[k]:(...v)=>{for(const n of v) if(typeof n==='number') assert.ok(Number.isFinite(n),`${String(k)}(${v})`);calls.push([k,...v]);return g;},set:(t,k,v)=>{calls.push([k,v]);return true;}});
}

const V={x:0,y:0,z:90,cw:900,ch:500,dpr:1};

// Parked: the crew give the safety demonstration. Only the airliner has crew.
{
  const {a,run}=fly({x:260});
  assert.equal(a.aisle.length,4);assert.ok(a.aisle.every(w=>isCrew(w.id)));
  let demo=false;run(900,()=>{demo||=a.aisle.some(w=>w.st==='demo');});assert.ok(demo);
  assert.equal(fly({x:260},'finch').a.aisle.length,0);
}
// Cruise: trolley service, belt checks, and passengers who walk to the lavatory and come back.
{
  const {a,run}=fly({x:600,alt:3000,speed:180,gamma:0,throttle:.7}), rec=new Recorder(a), seen=new Set(), trips=new Map();
  let ended=0;a.nextWalk=6;
  run(9000,i=>{
    if(i%5===0) rec.capture(a);
    for(const w of a.aisle){seen.add(w.st);assert.ok(Number.isFinite(w.u)&&deckAt(a,w.u));if(!isCrew(w.id)) trips.set(w.id,1);}
    for(const id of [...trips.keys()]) if(!a.aisle.some(w=>w.id===id)&&a.mood[id]!==9&&a.mood[id]!==7){trips.delete(id);ended++;}
  });
  assert.ok(seen.has('serve')||seen.has('check'),[...seen].join());
  assert.ok(seen.has('walk'));assert.ok(ended>0||trips.size>0,'nobody got up');
  // the replay shows the same people in the same places
  const now=a.aisle.map(w=>[w.id,w.st]);
  const view=rec.at(rec.duration,true);assert.deepEqual(view.aisle.map(w=>[w.id,w.st]),now);
  a.xray=true;const c=canvas(),m=a.seats[3].n[0];drawCabin(c,{...V,x:m.x,y:m.y},a);assert.ok(c.calls.length>500);
}
// A violent jolt throws standing people about inside the cabin; belts hold the rest. They get up.
{
  const {a,run,sim}=fly({x:600,alt:3000,speed:180,gamma:0,throttle:.7});
  a.nextWalk=1e9;run(700);assert.ok(a.aisle.every(w=>w.st!=='belt'));
  for(const n of sim.nodes) n.vy-=9;
  let thrown=0,out=0;
  run(60,()=>{thrown=Math.max(thrown,a.dolls.length);});
  assert.ok(thrown>0,'nobody lost their footing');assert.ok(a.dolls.every(d=>isCrew(d.id)||d.inside));
  run(2500,()=>{for(const d of a.dolls){assert.ok(d.pts.flat().every(Number.isFinite));if(!d.inside) out++;}});
  assert.equal(out,0,'left the cabin through a sound hull');
  assert.ok(a.dolls.every(d=>d.dead),JSON.stringify(a.dolls.map(d=>[d.id,d.slow,d.still])));assert.ok(a.aisle.length+a.dolls.length>=2);
}
// Crash: injuries are of several kinds, sit on real body points, and bodies stay in one piece.
{
  const {a,run}=fly({x:3000,alt:20,speed:90,gamma:-.12,flaps:3,throttle:0}), kinds=new Set(), states=new Set();
  run(3500,()=>{for(const d of a.dolls){states.add(d.state);for(const w of d.wounds){kinds.add(w[4]);assert.ok(w[0]>=0&&w[0]<13&&w[1]>=0&&w[1]<=1);}}});
  assert.ok(kinds.size>=3,[...kinds].join());assert.ok(states.has('rest'),[...states].join());
  for(const d of a.dolls){const [p,q,h]=d.pts;assert.ok(Math.hypot(p[0]-q[0],p[1]-q[1])<1.2*d.S&&Math.hypot(h[0]-q[0],h[1]-q[1])<1.2*d.S);}
}
// Nobody teleports: from the seat to the foot of the slide every step is a step.
for(const [id,start] of [['meridian',{x:900,alt:5,speed:62,gamma:-.03,flaps:3,throttle:0,gearDown:false}],['arrow',{x:900,alt:3,speed:36,gamma:-.05,throttle:0}],['finch',{x:900,alt:5,speed:30,gamma:-.15,throttle:0}]]){
  const {a,run,world}=fly({...start},id);
  for(let k=0;k<30&&a.evacStart==null;k++){run(100);if(k>3&&!a.dead) a.dead=true;}
  assert.ok(a.evacStart!=null,id+' never started an evacuation');
  const R=a.rescue,n=R.order.length;assert.ok(n>0);
  assert.equal(new Set(R.order).size,n);
  if(id==='meridian'){
    // crew after passengers, the captain last
    const at=R.order.findIndex(isCrew);assert.ok(at>0&&R.order.slice(at).every(isCrew));
    if(R.order.includes(902)) assert.equal(R.order.at(-1),902);
  }
  const t0=a.t;
  for(let i=0;i<n;i++){
    let was=null,seen=new Set();
    for(let t=0;t<R.departures[i];t+=.05){
      const m=indoor(a,i,t),p=place(a,m);seen.add(m.st);
      assert.ok(Number.isFinite(p.x)&&Number.isFinite(p.y));
      if(was) assert.ok(Math.hypot(p.x-was.x,p.y-was.y)<.3,`${id} ${R.order[i]} jumped ${Math.hypot(p.x-was.x,p.y-was.y)} at ${t}`);
      was=p;
    }
    assert.ok(seen.has('walk')&&(R.up[i]||seen.has('rise')),`${id} ${R.order[i]}: ${[...seen]}`);
    // the last step is on the sill, where the slide begins
    assert.ok(Math.hypot(was.x-(R.exit+(sillShift(a)-.35)*R.dir),was.y-R.base-sillRise(a))<.15);
    if(i) assert.ok(R.departures[i]-R.departures[i-1]>=.58);
  }
  a.xray=true;for(let t=0;t<R.departures.at(-1)+20;t+=1.3){a.t=t0+t;const c=canvas(),b=a.seats[0].n[0];drawCabin(c,{...V,x:b.x,y:b.y},a);drawRescue(c,{...V,x:R.exit,y:b.y},a);}
}
// Pilots: in their seats at work, thrown out as ragdolls when the cockpit goes, killed by a hard enough hit.
{
  const {a,run}=fly({x:600,alt:300,speed:150,gamma:-.8,throttle:.5});
  assert.deepEqual(a.aisle.filter(w=>w.st==='fly').map(w=>w.id),[902,903]);
  run(1500);
  for(const id of [902,903]) assert.ok(a.dolls.some(d=>d.id===id)||a.aisle.some(w=>w.id===id&&w.fatal),'pilot '+id+' unhurt by a dive into the ground');
}
// Every kind of wound, bandaged or not, draws with finite numbers on every body point.
for(const kind of [0,1,2,3,4]) for(const bandage of [false,true]) for(let i=0;i<13;i++){
  const L=look(i),c=canvas();drawWounds(c,fk(stand(L,1,0),L),[[i,.8,i*3.1,0,kind]],true,30,L,bandage);
  figure(c,L,dragCrawl(L,i/13),200,1,{px:200,wounds:[[i,.8,i,0,kind]],pale:.6,soot:.8,bandage,t:9});
}
// The airport is a function of the clock, so a replay shows the same scene; a crash changes it.
{
  const world=new World(),env={tod:1},ac={dead:false,cx:300,cy:22,cvx:0,V:0,people:true,engines:[{n:1}]};
  const shot=(o={},t=50)=>{world.time=t;const c=canvas();drawAirport(c,{...V,x:380,y:26,z:9},x=>(x-380)*9+450,y=>250-(y-26)*9,world,env,{...ac,...o});return JSON.stringify(c.calls);};
  const calm=shot();assert.ok(calm.length>5000);assert.equal(shot(),calm);assert.notEqual(shot({},51),calm);
  const crash=shot({dead:true,deadT:4,alarmX:340});assert.notEqual(crash,calm);assert.equal(shot({dead:true,deadT:4,alarmX:340}),crash);
  assert.ok(shot({people:false}).length<calm.length*.8,'people switched off');
  for(let t=0;t<40;t+=1.7) shot({dead:true,deadT:t,alarmX:380},50+t);
  for(const x of [218,298,400,640,1010]){world.time=77;drawAirport(canvas(),{...V,x,z:40},u=>u*40,y=>-y*40,world,{tod:2},{...ac,cx:x,V:60});}
}
console.log('Cabin crew, aisle walkers, jolts, injuries by kind, airport life and its reaction to a crash passed');
