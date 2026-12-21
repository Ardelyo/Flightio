// Keep a bounded, tick-addressed incident log. One dominant transient per
// material and 50 ms window keeps a failing bay from generating 40 voices.
export function emit(a,type,n,speed,material='metal',point=n) {
  const tick=Math.round(a.t*100), energy=.5*n.m*speed**2;
  const key=type+'/'+material, prior=a.recent.get(key);
  if(prior && tick-prior.tick<5) return;
  const id=++a.sequence;
  const event={id,tick,type,sourceId:n.id,componentId:n.comp,material,
    x:point.x,y:point.y,vx:n.vx,vy:n.vy,energy,
    severity:Math.min(1,Math.sqrt(energy/80000)+.08),seed:Math.imul(id,2654435761)>>>0};
  a.recent.set(key,event);
  a.fx.events.push(event);
  if(a.fx.events.length>128) a.fx.events.shift();
  a.fx.audio?.event?.(event);
}
