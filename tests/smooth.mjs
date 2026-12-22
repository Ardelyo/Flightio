// Nobody and nothing changes pose, place or direction in a single frame during a rescue. Plays the
// whole evacuation at 60 frames a second and compares every figure as drawn with the frame before.
import assert from 'node:assert/strict';
import {Aircraft} from '../js/aircraft.js';
import {World} from '../js/world.js';
import {Sim} from '../js/physics.js';
import {FX} from '../js/fx.js';
import {decorate} from '../js/acdraw.js';
import {seatCabin,updateRescue,drawCabin,drawRescue} from '../js/cabin.js';
import {stepRigs} from '../js/occupants.js';
import {shown,glide} from '../js/ease.js';
import {stand,look} from '../js/people.js';
import {readyAt} from '../js/evac.js';

const noop=()=>{},paint={addColorStop:noop};
const canvas=()=>new Proxy({globalAlpha:1,getTransform:()=>({a:60,b:0,c:0,d:60,e:0,f:0}),createLinearGradient:()=>paint,createRadialGradient:()=>paint,measureText:()=>({width:1})},
  {get:(o,k)=>k in o?o[k]:noop,set:(o,k,v)=>(o[k]=v,true)});
const LIMIT=i=>i<2?.2:i===2?.55:i===3?.35:i<6?.1:.6;
for(const [name,id,start] of [
  ['airliner','meridian',{x:900,alt:5,speed:62,gamma:-.03,flaps:3,throttle:0,gearDown:false}],
  ['sea','meridian',{x:-3000,alt:5,speed:60,gamma:-.02,flaps:3,throttle:0,gearDown:false}],
  ['arrow','arrow',{x:900,alt:3,speed:36,gamma:-.05,throttle:0}],
  ['finch','finch',{x:900,alt:3,speed:26,gamma:-.05,throttle:0}]]){
  const world=new World(),sim=new Sim(world),fx=new FX(world);fx.sim=sim;
  const a=new Aircraft(sim,world,fx,id,start);decorate(a);seatCabin(a);a.people=true;a.xray=true;
  for(let i=0;i<4000&&a.evacStart==null;i++){
    for(let j=0;j<6;j++){a.applyForces(1/600);sim.step(1/600);}
    world.time+=.01;a.update(.01);fx.update(.01,a.wind);stepRigs(a,.01);updateRescue(a);
    if(i===400&&!a.dead) a.dead=true;
  }
  assert.ok(a.evacStart!=null,name+' never started an evacuation');
  const R=a.rescue,t0=a.t,before=new Map(),first='p'+R.order[0];
  assert.equal(a.ditched,name==='sea');
  // the door is open and the slide is hard before the first person goes
  assert.ok(R.departures[0]>=readyAt(a)-.01);
  let figures=0;
  for(let t=0;t<R.departures.at(-1)+18;t+=1/60){
    a.t=t0+t;const V={x:R.exit,y:R.base+3,z:30,cw:4000,ch:2000,dpr:1},c=canvas();drawCabin(c,V,a);drawRescue(c,V,a);
    for(const [k,s] of shown(a)){
      if(k==='jet') continue;
      const was=before.get(k),inHelicopter=k==='winch'||k==='chief'||k===first&&t>15;
      // the crew ride in on the tender and people leave aboard the helicopter; nobody else comes or goes
      if(s.t!==a.t){assert.ok(inHelicopter,`${name}: ${k} vanished at ${t.toFixed(2)}`);continue;}
      if(!was) assert.ok(t<.05,`${name}: ${k} appeared at ${t.toFixed(2)}`);
      else for(let i=0;i<s.out.length;i++){
        if(i<2 && (inHelicopter || t<8.1)) continue;
        const d=Math.abs(s.out[i]-was[i]);
        assert.ok(d<LIMIT(i),`${name}: ${k} value ${i} jumped ${d.toFixed(2)} at ${t.toFixed(2)}`);
      }
      before.set(k,s.out.slice());figures++;
    }
  }
  assert.ok(figures>1000);
}
// a jump in time, as when dragging the replay, shows the exact pose at once
{
  const a={},L=look(1),at=(t,v)=>glide(a,'x',{x:0,y:0,rot:0,face:1,R:stand(L,0,v)},t).R.ua[1];
  const calm=at(0,0);at(.016,0);const next=at(.032,2);
  assert.ok(Math.abs(next-calm)<.2);
  assert.ok(Math.abs(at(9,2)-stand(L,0,2).ua[1])<1e-9);
  assert.ok(Math.abs(at(3,0)-calm)<1e-9);
}
console.log('Rescue continuity, readiness of the slide and replay jumps passed');
