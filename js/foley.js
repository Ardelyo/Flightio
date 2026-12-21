// Original procedural sample bank. Each resonator is struck by a short
// excitation train. Detuned modes and different decay times distinguish
// sheet metal, glass chimes, gravel and low-frequency fuselage impacts.
const profiles={
  tear:[.49,11,.44,219,488,1177,2940],
  buckle:[.63,6,.23,74,122,279,578],
  glass:[.74,18,.09,1453,2493,3677,5110],
  gravel:[.54,40,.9,94,187,393],
  thump:[.87,3,.17,41,69,142,227],
  roar:[1.4,9,.55,35,62,117],
  click:[.24,2,.14,293,827,1620],
  spray:[.86,20,.94,196,450],
  tire:[.28,1,.18,497,869,1204]
};
function sample(ctx,[duration,count,noise,...modes],seed) {
  const rate=22050, buf=ctx.createBuffer(1,Math.ceil(duration*rate),rate);
  const out=buf.getChannelData(0);
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let j=0;j<count;j++){
    const start=j?Math.floor(rand()**2*out.length*.72):0;
    const amp=j?.25+rand()*.45:1, pitch=.88+rand()*.25;
    const decay=duration*(j?.07:.22);
    let bass=0;
    for(let i=start;i<out.length;i++){
      const t=(i-start)/rate;
      const white=rand()*2-1;
      bass+=(white-bass)*.08;
      let value=noise*(modes[0]<200?bass*3:white)*Math.exp(-t/(decay*.65));
      for(let k=0;k<modes.length;k++){
        const phase=6.283185*modes[k]*pitch*(t+.002*(1-Math.exp(-t*100)));
        value+=Math.sin(phase)*Math.exp(-t*(1+k*.6)/decay)*(.48-noise*.43);
      }
      out[i]+=amp*value*Math.min(1,t*1200);
    }
  }
  let max=.01;
  for(const v of out) max=Math.max(max,Math.abs(v));
  for(let i=0;i<out.length;i++) out[i]=out[i]/max*Math.min(1,(out.length-i)/400);
  return buf;
}

export class Foley {
  constructor(ctx,bus){
    this.ctx=ctx;this.bus=bus;this.voices=new Set();this.bank={};
    this.limit=40;
    let seed=271;
    for(const [name,p] of Object.entries(profiles))
      this.bank[name]=[sample(ctx,p,seed++),sample(ctx,p,seed++)];
  }
  clear(){
    for(const s of this.voices) s.stop();
    this.voices.clear();
  }
  play(e,listener,rate=1) {
    const {type,material,severity,seed}=e;
    const soft=['grass','snow','sand','mud'].includes(material);
    const sound=({fracture:material==='gear'?'click':'tear',buckle:'buckle',
      separation:'thump',impact:soft?'gravel':'thump',slide:soft?'gravel':'tear',
      splash:'spray',ignition:'roar',leak:'spray',extinguish:'spray',settled:'click',
      tire:'tire',blowout:'thump',shatter:'glass',debris:'click',blast:'roar',gear:'click'})[type];
    if(!sound || this.voices.size>=this.limit) return;
    const dx=e.x-listener.x,dy=e.y-listener.y,dist=Math.hypot(dx,dy);
    const c=this.ctx,s=c.createBufferSource(),g=c.createGain(),pan=c.createStereoPanner();
    s.buffer=this.bank[sound][seed%2];
    const radial=(e.vx*dx+e.vy*dy)/Math.max(1,dist);
    s.playbackRate.value=(.92+(seed%19)*.01)*Math.sqrt(rate)*343/(343+Math.max(-80,Math.min(80,radial)));
    g.gain.value=(.06+.54*severity)/(1+dist/75);
    pan.pan.value=Math.tanh(dx/36);
    const filter=c.createBiquadFilter();
    filter.frequency.value=18000/(1+dist/70);
    s.connect(filter).connect(g).connect(pan).connect(this.bus);
    this.voices.add(s); s.onended=()=>this.voices.delete(s);s.start();
  }
}
