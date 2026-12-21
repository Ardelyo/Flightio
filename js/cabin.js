import {airlift,drawHelicopter,smooth} from './airlift.js';
import { initializeRigs, drawOccupant } from './occupants.js';
// One visible longitudinal seat row in the side projection.
const bodySize=a=>a.spec.id==='meridian'?1.32:1.04;
const colors=['#39b8b4','#ee9154','#d6e0ea','#698ede','#e9bc55','#bc81b1'];
export function seatCabin(a) {
  const large=a.spec.id==='meridian';
  const seats=large ? a.layers.fus.filter(c=>c.win) :
    (a.spec.id==='finch'?[-.2]:[.9,2.3]).map(x=>a.layers.fus.find(c=>c.x0<=x&&c.x1>x));
  a.seats=seats.filter(Boolean);
  a.seats.forEach((c,i)=>c.seat=i);
  initializeRigs(a);
  a.evacStart=null;
}

export function updateRescue(a) {
  if(!a.dead || a.evacStart!=null) return;
  // Loose metal may keep the structural solver awake after the cabin stops.
  const slow=Math.hypot(a.cvx,a.cvy)<.5 && a.nodes.some(n=>n.comp===a.mainComp && n.contact)
    && a.seats.every(b=>b.dead || b.n[0].comp!==a.mainComp || b.n.every(n=>Math.hypot(n.vx,n.vy)<1));
  if(!slow) a.slowSince=null;
  else a.slowSince??=a.t;
  const safeSpeed = a.ditched ? Math.abs(a.cvx)<3 && Math.abs(a.cvy)<1 :
    a.settledTime>.12 || (slow && a.t-a.slowSince>.8);
  if(!safeSpeed || a.deadT<1 || a.engines.some(en=>en.T>0)) return;
  // Only occupants in surviving bays of the main wreck have a route
  // to this exit. The others stay on the rescue search list.
  const reachable=a.seats.filter(c=>!c.dead && c.n.every(n=>n.comp===a.mainComp));
  const exits=reachable.length ? reachable.flatMap(c=>c.n.slice(0,2)) :
    a.nodes.filter(n=>n.comp===a.mainComp);
  const left=exits.reduce((l,n)=>l.x<n.x?l:n);
  const right=exits.reduce((r,n)=>r.x>n.x?r:n);
  const heat=x=>a.fires.reduce((total,n)=>total+1/(1+Math.abs(x-n.x)),0);
  const dir=heat(right.x)<=heat(left.x)?1:-1;
  const node=dir>0?right:left, exit=node.x;
  const base=Math.max(0,a.world.height(exit));
  const order=reachable.sort((u,v)=>dir*(v.n[0].x-u.n[0].x)).map(c=>c.seat);
  const clearance=Math.max(0,...a.nodes.filter(n=>n.comp===a.mainComp).map(n=>(n.x-exit)*dir));
  const staging=Math.max(4,clearance+1);
  // A steadier neighbour goes down first, then waits at the foot of
  // the slide. Keep the pair together without jumping the exit queue.
  const partner=order.map(()=>-1), departures=[];
  const need=id=>a.rigs[id].smoke+a.rigs[id].fear*.45+(a.seats[id].crumple||0);
  let time=.6;
  for(let i=0;i<order.length;i++){
    const u=order[i], v=order[i+1];
    departures.push(time);
    if(v!=null && Math.abs(u-v)===1 && Math.max(need(u),need(v))>.25){
      if(need(u)>need(v)) [order[i],order[i+1]]=[v,u];
      partner[i]=i+1;partner[i+1]=i;
      departures.push(time+.58);
      time+=1.55;
      i++;
    } else time+=.52+.3*need(u);
  }
  a.ctl.engine=false;
  a.rescue={partner,departures,dir,exit,base,staging,origin:a.cx,rise:Math.min(4,Math.max(.45,node.y-base+.18)),order};
  a.evacStart=a.t;
}
export function evacuated(a) {
  if(a.evacStart==null) return 0;
  let n=0;
  while(n<a.rescue.departures.length && a.t-a.evacStart>=a.rescue.departures[n]) n++;
  return n;
}
function person(c,x,y,h,id,pose,phase=0) {
  c.save(); c.translate(x,y); c.scale(h,h); c.lineCap='round';
  function stroke(col,w,x1,y1,x2,y2) {
    c.strokeStyle=col; c.lineWidth=w; c.beginPath(); c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();
  }
  const shirt=colors[id%colors.length], step=.17*Math.sin(phase);
  if(pose==='sit'){
    stroke('#25364a',.15,0,-.35,.29,-.34);
    stroke('#354458',.13,.29,-.34,.34,-.04);
  } else {
    for(const d of [-1,1]) stroke('#24374a',.115,0,-.39,d*(.055+step),-.045);
  }
  stroke(shirt,.245,-.055,-.68,0,-.39);
  stroke('#ebac79',.072,-.035,-.58,pose==='sit'?.22:-step,-.38);
  c.fillStyle=['#ce8966','#e7b589','#9f6448'][id%3];
  c.beginPath();c.arc(-.035,-.86,.145,0,Math.PI*2);c.fill();
  c.fillStyle='#302b2b';c.beginPath();c.arc(-.05,-.88,.147,2.7,6.15);c.fill();
  if(pose==='sit') stroke('#172532',.043,-.14,-.72,.08,-.37);
  c.restore();
}

// Paint in world metres, using each bay's current floor axis.
export function drawCabin(c,V,a) {
  const z=V.z, X=x=>(x-V.x)*z+V.cw, Y=y=>(V.y-y)*z+V.ch;
  const departed=evacuated(a);
  for(const bay of a.layers.fus) {
    if(bay.dead || bay.n.length!==4 || (!a.xray && bay.skin<2)) continue;
    const [l,r,tr,tl]=bay.n;
    const width=Math.hypot(r.x-l.x,r.y-l.y);
    if(width<.12) continue;
    c.save();c.setTransform(V.dpr,0,0,V.dpr,0,0);
    c.beginPath();for(const n of bay.n)c.lineTo(X(n.x),Y(n.y));c.closePath();c.clip();
    c.translate(X(l.x),Y(l.y)); c.rotate(Math.atan2(l.y-r.y,r.x-l.x));c.scale(z,z);
    const height=(Math.hypot(tl.x-l.x,tl.y-l.y)+Math.hypot(tr.x-r.x,tr.y-r.y))/2;
    if(a.xray){
      const g=c.createLinearGradient(0,-height,0,0);
      g.addColorStop(0,'#0a1d29');g.addColorStop(.6,'#264456');g.addColorStop(1,'#0c2231');
      c.fillStyle=g;c.fillRect(-width,-2*height,width*3,height*3);
      c.fillStyle='#7aafbd';c.fillRect(0,-height,.035,height);c.fillRect(0,-.05,width,.05);
      c.fillStyle='#91dee1';c.fillRect(.08,-height*.88,width-.15,.035);
      if(bay.sub==='hold'){
        for(let i=0;i<2;i++){
          c.fillStyle=i?'#a3724b':'#617ca2';c.fillRect(width*(.06+i*.47),-.7,width*.4,.63);
          c.fillStyle='#152535';c.fillRect(width*(.24+i*.47),-.7,.05,.63);
        }
      }
    }
    if(bay.seat!=null){
      const size=bodySize(a);
      c.fillStyle='#182636';c.fillRect(width*.12,-size*.84,.14,size*.84);
      c.fillRect(width*.15,-size*.32,width*.54,.16);
      c.fillStyle='#9aaab1';c.fillRect(width*.13,-size*.85,.14,.1);
      c.fillStyle='#6383a0';c.fillRect(width*.16,-size*.34,width*.5,.06);
      c.fillStyle='#d9e0e0';c.fillRect(width*.13,-size*.86,.15,.095);
      c.fillStyle='#9eaeb4';c.fillRect(width*.18,-size*.53,width*.28,.036);
      if(a.people && !a.rescue?.order.slice(0,departed).includes(bay.seat)) drawOccupant(c,a,bay.seat,width,size);
    }
    if(bay.sub==='cockpit' && a.spec.id==='meridian' && bay.lx>13 && bay.lx<14.5){
      if(a.people) person(c,width*.4,-.05,1.17,2,'sit');
      c.fillStyle='#6ce1c3';c.fillRect(width*.75,-.74,width*.2,.085);
    }
    c.restore();
  }
}

export function drawRescue(c,V,a) {
  if(a.evacStart==null || !a.rescue) return;
  const t=a.t-a.evacStart, {dir,base,staging}=a.rescue;
  const exit=a.rescue.exit+(a.ditched?a.cx-a.rescue.origin:0);
  c.save();
  c.setTransform(V.dpr,0,0,V.dpr,0,0);
  c.translate((exit-V.x)*V.z+V.cw,(V.y-base)*V.z+V.ch);
  c.scale(dir*V.z,V.z);
  const ground=x=>base-Math.max(0,a.world.height(exit+dir*x));
  const rect=(color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
  const circle=(color,x,y,r)=>{c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()};
  const end=a.ditched?5:3, rise=a.rescue.rise;
  if(a.rescue.order.length){
    rect('#263138',-.28,-rise-.55,.6,.62);
    rect('#adeab0',-.27,-rise-.58,.58,.08);
    for(const [width,col] of [[.34,'#9c6726'],[.22,'#fcd459']]){
      c.lineWidth=width;c.strokeStyle=col;c.beginPath();
      c.moveTo(0,-rise);c.lineTo(end,(a.ditched?-.45:ground(end))-.12);c.stroke();
    }
  }
  const h=airlift(a);
  const pad=a.ditched?-.45:ground(h.site);
  const offset=44*(1-smooth(t/6));
  if(!a.ditched){
    const x=h.site+3+offset, y=ground(x);
    rect('#992f24',x,y-2.1,5.6,1.65);rect('#d14c30',x+.15,y-2.65,1.8,2.1);
    rect('#263b47',x+.22,y-2.47,1.5,.85);rect('#f3d773',x,y-1.22,5.6,.22);
    for(let i=0;i<3;i++)rect('#acb6b6',x+2.16+i*1.1,y-1.99,.96,.63);
    for(const k of [.95,4.6]){circle('#202428',x+k,y-.48,.5);circle('#909ca4',x+k,y-.48,.22)}
    rect(a.fx.enabled && Math.sin(t*12)>0?'#fef8d1':'#cd3431',x+.4,y-2.9,.8,.24);
    for(let i=0;i<7;i++)rect('#738695',x+2.16,y-1.96+i*.085,3.15,.018);
    rect('#e0e7e6',x+1.19,y-2.46,.055,.78);
    rect('#fef4cb',x,y-.85,.2,.18);
    rect('#383f48',x+1.48,y-1.52,.28,.065);
    if(t>6 && a.people){
      person(c,x-1,y,1.72,4,'stand');
      rect('#e4fa8f',x-1.25,y-1,.43,.085);
      rect('#ffcb43',x-1.34,y-1.78,.55,.12);
    }
  } else {
    rect('#363638',4,-.25,11,.48);
    rect('#a84b28',3.72,-.4,11.65,.48);
    rect('#fb8029',3.7,-.55,11.6,.53);
    rect('#ffb656',3.8,-.51,11.48,.085);
    for(let i=0;i<5;i++){
      rect('#43302c',4+i*2.6,-.55,.14,.53);
      rect('#f8efb8',4.3+i*2.6,-.34,.33,.12);
    }
    for(const u of [3.8,15.27])circle('#ec6c21',u,-.27,.29);
  }
  if(t>2 && a.fx.enabled) {
    circle(Math.sin(t*9)>0?'#fd5e39':'#813e36',a.ditched?4:h.site+3+offset,a.ditched?-.7:ground(h.site+3+offset)-2.2,.11);
  }
  drawHelicopter(c,a,h,pad);
  if(!a.people) { c.restore(); return; }
  const {partner,departures,order}=a.rescue;
  const count=evacuated(a), speed=a.ditched?3:2.3;
  const target=i=>(a.ditched?5:staging)+(order.length-1-i)*.56;
  const landing=a.ditched?-.45:ground(end);
  const groundAt=x=>x<end ? -rise*(1-x/end)+landing*x/end : a.ditched?-.45:ground(x);
  const positions=[];
  for(let i=0;i<count;i++){
    const age=t-departures[i], other=partner[i];
    let x=age*speed;
    if(other!==-1 && x>=end){
      const together=t-departures[Math.max(i,other)]-end/speed;
      const lead=other>i ? .56 : 0;
      x=Math.min(x,end+lead+Math.max(0,together)*(a.ditched?1.7:1.25));
    }
    // Preserve space behind slower evacuees.
    positions.push(Math.min(target(i),x,i?positions[i-1]-.47:Infinity));
    x=positions[i];
    const seated=x<end||a.ditched;
    const stand=a.ditched?0:smooth((x-end)/.9);
    const waiting=other>i && (t-departures[other])*speed<end && x>=end;
    const lifting=i===0 && h.lift>0;
    const stride=x<target(i)-.01&&!waiting?Math.sin(age*10)*stand:0;
    if(!lifting || h.away<1){
      const size=bodySize(a);
      const u=lifting?x+(h.x-x)*h.lift:x;
      const v=groundAt(x)-h.lift*(i===0?h.height-.62:0);
      c.save();c.translate(u,v+.06);
      drawOccupant(c,a,order[i],0,size,{stand:stand*(lifting?1-h.lift:1),stride,tilt:waiting?-.32:.03,harness:lifting});
      c.restore();
    }
    if(i>0 && other===i-1 && x>=end-.5 && (other!==0 || h.lift===0)){
      const leader=positions[i-1], shoulder=seated?.68:.99;
      const mid=(x+leader)*.5, hand=groundAt(leader)-shoulder+.18;
      c.lineWidth=.105;c.strokeStyle='#d49b78';c.lineCap='round';
      c.beginPath();c.moveTo(x,groundAt(x)-shoulder);
      c.lineTo(mid,hand);c.lineTo(leader,groundAt(leader)-shoulder);c.stroke();
      circle('#edbc91',mid,hand,.073);
    }
  }
  c.restore();
}
