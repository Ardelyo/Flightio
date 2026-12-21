import {captureBays,restoreBays} from './structures.js';
// Store rendering state instead of video. The live solver stays paused while
// a separate drawing model is scrubbed, including through random failures.
const channels = ['V','stall','cx','cy','cvx','cvy','pitch','agl','gearPos','flap','elev','spoil',
  'dead','deadT','ditched','t','mainComp','ias','alt','settledTime','evacStart','breachT','masksT','alarmX','stick'];
const particles = ['k','x','y','vx','vy','size','life','max','a','c'];
function pack(list, keys, limit = list.length) {
  const count = Math.min(limit,list.length);
  const out = new Float32Array(count*keys.length);
  let p=0;
  for(let i=0;i<count;i++) {
    const item=list[Math.floor(i*list.length/count)];
    for(const key of keys) out[p++]=item[key] ?? 0;
  }
  return out;
}
function unpack(list,keys,data) {
  list.length=data.length/keys.length;
  let p=0;
  for(let i=0;i<list.length;i++) {
    const item=list[i] ??= {};
    for(const key of keys) item[key]=data[p++];
  }
}

export class Recorder {
  constructor(a,mobile=false) {
    this.mobile=mobile;
    this.post=mobile?30:60;this.pre=mobile?120:300;
    this.frames=[];
    this.event=null;
    this.templates=new WeakMap();
    // Exclude audio, terrain and aircraft construction functions.
    const {world,fx,sim,prof,...model}=a;
    this.view=structuredClone({...model,sim:{beams:sim.beams}});
    this.view.world=Object.assign(Object.create(world),{changed:[],obst:structuredClone(world.obst)});
    this.view.fx={p:[],debris:[],rings:[],shakeAmt:0,flashAmt:0};
    this.capture(a);
  }
  capture(a) {
    if (this.event!==null && a.t-this.event>this.post) return;
    const {fx,world}=a;
    if (a.dead && this.event===null) this.event=a.waterEntry?.time ?? a.strike?.time ?? a.t;
    // Before anything happens keep a short lead-in; once the cabin is breached in
    // flight keep up to a minute so the whole sequence down to impact can be replayed.
    if (this.frames.length>=(this.event===null && a.breachT==null ? this.pre : this.pre+this.post*20+1)) this.frames.shift();
    const frame={
      rigs:a.rigs.map(r=>[r.fatal,r.out,r.hurt]),
      events:fx.events.splice(0), scrape:fx.scrapeLvl, flash:fx.flashAmt,
      weather:world.weather, tod:world.tod,
      state:{...Object.fromEntries(channels.map(k=>[k,a[k]])),rescue:a.rescue?{...a.rescue}:undefined},
      time:world.time, breaks:a.stats.breaks,
      pose:a.pose.slice(), mood:a.mood.slice(),
      dolls:(a.dolls||[]).map(d=>({id:d.id,t:d.t,state:d.state,S:d.S,face:d.face,mood:d.mood,wounds:d.wounds.map(w=>[...w]),pool:d.pool,poolX:d.poolX,cover:d.cover,dead:d.dead,inside:d.inside,burn:d.burn,pts:Float32Array.from(d.pts.flat())})),
      aisle:(a.aisle||[]).map(w=>({...w,wounds:w.wounds?.map(v=>[...v])})),
      positions:pack(a.nodes,['x','y','spin','stowed','comp','vx','vy']),
      cells:pack(a.cells,['skin','dead','crumple','soot','stage']),
      def:Float32Array.from(a.sim.beams,b=>b.def),
      gear:a.gears.map(g=>[g.broken,g.wheel.r,g.wheel.flat,g.wheel.contact,g.wheel.compression]),
      beams:Uint8Array.from(a.sim.beams,b=>b.broken),
      engines:pack(a.engines,['n','spin','alive','bent']),
      fires:a.fires.map(n=>[n.id,n.fire.size,n.fire.life,n.fire.t]),
      bays:captureBays(world),
      obstacles:world.obst.flatMap((o,i)=>o.gone||o.fall||o.scars ? [[i,o.gone,o.fall,o.fallDir,o.scars?.slice()]]:[]),
      particles:pack(fx.p,particles,this.mobile?100:280),
      foam:pack(fx.foam,['x','size','life','max']),
      ground:pack(fx.gfires,['x','size','t','life']),
      decals:fx.decals.slice(this.mobile?-32:-96).map(d=>({...d})),
      pieces:fx.debris.map(d=>{
        if (this.templates.get(d)?.kind !== d.kind) this.templates.set(d,{kind:d.kind,r:d.r,pts:d.pts,col:d.col,win:d.win,mapping:d.mapping});
        return this.templates.get(d);
      }),
      motion:pack(fx.debris,['x','y','a','rest'])
    };
    this.frames.push(frame);
  }
  get duration() {return (this.frames.length-1)*.05}
  playEvents(from,to,play){
    const t0=this.frames[0].state.t;
    for(let i=Math.floor(from*20);i<=Math.min(this.frames.length-1,Math.ceil(to*20)+1);i++)
      for(const e of this.frames[i].events){
        const t=e.tick/100-t0;
        if(t>from && t<=to) play(e);
      }
  }
  at(seconds,enabled) {
    const a=this.view, fx=a.fx;
    const cursor=Math.max(0,Math.min(this.frames.length-1,seconds*20));
    const index=Math.floor(cursor+1e-7);
    const f=this.frames[index], next0=this.frames[index+1];
    a.rigs.forEach((r,i)=>{[r.fatal,r.out,r.hurt]=f.rigs[i]});
    a.pose.set(f.pose); a.mood.set(f.mood);
    a.dolls=f.dolls.map(d=>({...d,pts:Array.from({length:d.pts.length/2},(_,i)=>[d.pts[2*i],d.pts[2*i+1]])}));
    a.aisle=f.aisle.map(w=>({...w}));
    if(next0){const u=Math.max(0,cursor-index);for(const w of a.aisle){const m=next0.aisle.find(e=>e.id===w.id);if(m&&m.st===w.st){w.u+=(m.u-w.u)*u;w.dist+=(m.dist-w.dist)*u;w.t+=(m.t-w.t)*u;}}}
    Object.assign(a,f.state); a.stats.breaks=f.breaks;
    a.world.time=f.time; a.world.weather=f.weather; a.world.tod=f.tod;
    fx.flashAmt=enabled?f.flash:0; fx.scrapeLvl=f.scrape;
    a.gears.forEach((g,i)=>{
      [g.broken,g.wheel.r,g.wheel.flat,g.wheel.contact,g.wheel.compression]=f.gear[i];
    });
    unpack(a.nodes,['x','y','spin','stowed','comp','vx','vy'],f.positions);
    // Interpolate only within a continuous structural state. Never bridge
    // a fracture with a stretched skin or interpolate between components.
    const next=this.frames[index+1];
    if (next && next.breaks===f.breaks && next.state.mainComp===a.mainComp) {
      const alpha=Math.max(0,cursor-index);
      for(const key of ['V','cx','cy','cvx','cvy','deadT','t']) a[key]+=(next.state[key]-a[key])*alpha;
      for(let j=0;j<a.pose.length;j++) a.pose[j]+=(next.pose[j]-a.pose[j])*alpha;
      // bodies move smoothly between the 20 Hz frames too
      for(const d of a.dolls){
        const m=next.dolls.find(e=>e.id===d.id);
        if(m) d.pts.forEach((p,i)=>{p[0]+=(m.pts[2*i]-p[0])*alpha;p[1]+=(m.pts[2*i+1]-p[1])*alpha;});
      }
      for(let i=0;i<a.nodes.length;i++){
        const n=a.nodes[i];
        n.x+=(next.positions[i*7]-n.x)*alpha;
        n.y+=(next.positions[i*7+1]-n.y)*alpha;
      }
    }
    unpack(a.cells,['skin','dead','crumple','soot','stage'],f.cells);
    unpack(a.engines,['n','spin','alive','bent'],f.engines);
    a.sim.beams.forEach((b,i)=>{b.broken=f.beams[i]; b.def=f.def[i];});
    restoreBays(a.world,f.bays);
    for (const o of a.world.obst) {o.gone=false;o.fall=0;o.scars=null;}
    for (const [i,gone,fall,fallDir,scars] of f.obstacles) Object.assign(a.world.obst[i],{gone,fall,fallDir,scars});
    for(const n of a.nodes) n.fire=null;
    a.fires=f.fires.map(([id,size,life,t])=>{const n=a.nodes[id]; n.fire={size,life,t}; return n;});
    fx.enabled=enabled;
    fx.debris.length=f.pieces.length;
    f.pieces.forEach((d,i)=>Object.assign(fx.debris[i] ??= {},d));
    unpack(fx.debris,['x','y','a','rest'],f.motion);
    if(next){
      const alpha=Math.max(0,cursor-index);
      for(let i=0;i<f.pieces.length;i++) if(f.pieces[i]===next.pieces[i]){
        const d=fx.debris[i],j=i*4;
        d.x+=(next.motion[j]-d.x)*alpha; d.y+=(next.motion[j+1]-d.y)*alpha;
        if(!next.motion[j+3]) d.a+=(next.motion[j+2]-d.a)*alpha;
      }
    }
    unpack(fx.p,particles,enabled?f.particles:[]);
    unpack(fx.foam ??= [],['x','size','life','max'],enabled?f.foam:[]);
    unpack(fx.gfires ??= [],['x','size','t','life'],enabled?f.ground:[]);
    fx.decals=enabled?f.decals:[];
    return a;
  }
}
