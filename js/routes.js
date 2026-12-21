// A half-metre ground strip with three lateral lanes projected into the
// side view. A wall blocks every lane. Loose parts can be passed in depth.
const lanes=3,step=.5;
export function escapeRoute(a,exit,dir,length){
  const count=Math.ceil(length/step)+1;
  const risk=new Float32Array(count*lanes);
  const cover=(x,r,cost,all)=>{
    const d=(x-exit)*dir;
    for(let i=Math.max(0,Math.ceil((d-r)/step));i<count && i*step<=d+r;i++){
      risk[i*lanes+1]+=cost;
      if(all){risk[i*lanes]+=cost;risk[i*lanes+2]+=cost;}
    }
  };
  for(const f of a.fx.gfires){
    cover(f.x,2+f.size*4,9,true);
    cover(f.x,f.size*2,Infinity,f.size>1);
  }
  for(const f of a.fires) if(f.y-a.world.height(f.x)<5){
    cover(f.x,2,4,true);cover(f.x,1,Infinity,false);
    cover(f.x+Math.sign(a.world.wind.speed)*2,2,.7,true);
  }
  for(const p of a.fx.debris) if(p.rest && p.kind!==1)
    cover(p.x,p.r+.3,p.r>.5?Infinity:.9,false);
  for(const n of a.nodes) if(n.comp!==a.mainComp && n.contact) cover(n.x,n.r+.25,Infinity,false);
  const back=new Int8Array(risk.length);
  let last=[1,0,1],next=[0,0,0];
  for(let i=0;i<count;i++){
    const at=exit+dir*i*step;
    if(a.world.blocked(at)) return null;
    for(let lane=0;lane<lanes;lane++){
      let best=Infinity;
      for(let prev=Math.max(0,lane-1);prev<=Math.min(2,lane+1);prev++){
        const cost=last[prev]+(prev===lane?0:.9);
        if(cost<best){best=cost;back[i*lanes+lane]=prev;}
      }
      next[lane]=best+risk[i*lanes+lane]+(lane===1?0:.09);
    }
    [last,next]=[next,last];
  }
  const cost=Math.min(...last);
  if(!Number.isFinite(cost)) return null;
  let lane=last.indexOf(cost);
  const path=new Int8Array(count);
  for(let i=count-1;i>=0;i--){
    path[i]=lane-1;lane=back[i*lanes+lane];
  }
  return {path,cost};
}
export function laneAt(path,x){
  if(!path) return 0;
  const f=Math.max(0,Math.min(path.length-1,x/step)),i=Math.floor(f);
  return path[i]+((path[i+1]??path[i])-path[i])*(f-i);
}
