import assert from 'node:assert/strict';
import {World} from '../js/world.js';
import {Sim,G} from '../js/physics.js';
import {Aircraft,SPECS} from '../js/aircraft.js';
import {FX} from '../js/fx.js';
import {Motion} from '../js/motion.js';
import {Recorder} from '../js/recorder.js';
import {decorate} from '../js/acdraw.js';
import {seatCabin} from '../js/cabin.js';

const world=new World(),sim=new Sim(world);
world.wind={speed:10,gust:0};
assert.deepEqual(world.windAt(250,21,{}),world.windAt(-9000,1,{}));
const bodies=[1,1000].map(m=>sim.node(250,500,m));
for(let i=0;i<1200;i++) sim.step(1/600);
for(const n of bodies){
  assert.ok(Math.abs((500-n.y)/(2*G)-1)<.002);
  assert.ok(Math.abs(n.vy+2*G)<1e-6);
}
// A point beside the narrow shaft clears it, the wider foundation does not.
for(const [y,hit] of [[35,false],[22,true]]){
  const n=sim.node(3117,y,1);n.x=3121;n.vx=90;
  sim.collide(n,1/600);assert.equal(!!n.contact,hit);
}
const thin=sim.node(2898,24,5);thin.x=2902;thin.vx=3;
sim.collide(thin,1/600);assert.equal(thin.contact,2);
world.weather='rain';
assert.equal(world.surface(9460).name,'mud');
assert.equal(world.surface(250).name,'asphalt');

function scenario(hill,enabled){
  const w=new World(),s=new Sim(w),fx=new FX(w);
  fx.sim=s;fx.enabled=enabled;fx.maxP=enabled?800:3000;
  const a=new Aircraft(s,w,fx,'meridian',{x:hill?9460:360,alt:34,
    speed:SPECS.meridian.vapp*(hill?1.20:1.56),gamma:hill?-.19:-.28,throttle:hill?.08:.12});
  decorate(a);seatCabin(a);
  const r=new Recorder(a),motion=new Motion();
  const initial=a.nodes[0].x;
  for(let i=1;i<=360;i++){
    motion.remember(a);
    for(let j=0;j<6;j++){a.applyForces(1/600);s.step(1/600);}
    w.time+=.01;a.update(.01);fx.update(.01,a.wind);
    if(i%5===0)r.capture(a);
    const x=a.nodes[0].x;
    motion.render(a,.5,()=>{
      if(i===1)assert.ok(Math.abs(a.nodes[0].x-(initial+x)/2)<1e-7);
      if(motion.breaks!==a.stats.breaks)assert.equal(a.nodes[0].x,x);
    });
    assert.equal(a.nodes[0].x,x);
  }
  const events=[];
  r.playEvents(0,r.duration,e=>events.push(e));
  assert.ok(events.some(e=>e.type==='fracture'));
  assert.equal(events.some(e=>e.type==='separation'),s.groups.length>1);
  assert.equal(new Set(events.map(e=>e.id)).size,events.length);
  assert.ok(a.dead && a.stats.breaks>10 && a.cells.some(c=>c.stage===4));
  if(hill)assert.ok(a.mainMass<a.totalMass*.8);
  else assert.ok(fx.gfires.length>2 && events.some(e=>e.type==='ignition'));
  const view=r.at(r.duration,true);
  assert.equal(view.fx.gfires.length,fx.gfires.length);
  assert.ok(view.nodes.every(n=>Number.isFinite(n.x+n.y+n.vx+n.vy)));
  assert.ok(view.fires.every(n=>n.fire.life>n.fire.t));
  assert.ok(fx.p.length<=fx.maxP);
  return [a.cx,a.cy,a.fuel,...s.beams.map(b=>b.broken)];
}
for(const hill of [false,true]) assert.deepEqual(scenario(hill,true),scenario(hill,false));
console.log('gravity, wind, swept contacts, both incident presets, interpolation, playback and VFX independence passed');
