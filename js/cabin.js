import {escapeRoute,laneAt} from './routes.js';
import {airlift,drawHelicopter,smooth,spacing} from './airlift.js';
import { initializeRigs, drawOccupant } from './occupants.js';
import { look, figure, fk, rig, gait, styleFor, strideLen, stand, slideSit, sitGround, crouch, kneel, hang, crawl, lerpRig, plant, hash, clamp } from './people.js';
import { bodySize, seatLift, drawDolls } from './dolls.js';
import { boardCrew, drawAisle, drawFlightDeck, isCrew } from './aisle.js';
import { survivors, schedule, drawInside, sillRise, woundsFor } from './evac.js';
// One visible longitudinal seat row in the side projection.
export function seatCabin(a) {
  const large=a.spec.id==='meridian';
  const seats=large ? a.layers.fus.filter(c=>c.win) :
    (a.spec.id==='finch'?[-.2]:[.9,2.3]).map(x=>a.layers.fus.find(c=>c.x0<=x&&c.x1>x));
  a.seats=seats.filter(Boolean);
  a.seats.forEach((c,i)=>c.seat=i);
  initializeRigs(a);
  boardCrew(a);
  a.evacStart=null;
}

export function updateRescue(a) {
  if(!a.dead) return;
  if(a.evacStart!=null){
    const r=a.rescue;
    if(a.ditched || !r.order.length) return;
    // Re-evaluate after moving hazards settle or a new fire starts.
    // Keep the original exit once the slide is in use.
    if(a.t>=(a.routeCheck??0)){
      a.routeCheck=a.t+.25;
      const route=escapeRoute(a,r.exit,r.dir,r.length);
      if(route) r.path=route.path;
      r.waiting=!route && a.t-a.evacStart<r.length/1.25+2+(r.departures.at(-1)??0);
    }
    if(r.waiting) a.evacStart+=a.t-(a.lastRouteTick??a.t);
    a.lastRouteTick=a.t;
    return;
  }
  if(a.t<(a.routeRetry??0)) return;
  // Loose metal may keep the structural solver awake after the cabin stops.
  const slow=Math.hypot(a.cvx,a.cvy)<.5 && a.nodes.some(n=>n.comp===a.mainComp && n.contact)
    && a.seats.every(b=>b.dead || b.n[0].comp!==a.mainComp || b.n.every(n=>Math.hypot(n.vx,n.vy)<1));
  if(!slow) a.slowSince=null;
  else a.slowSince??=a.t;
  const safeSpeed = a.ditched ? Math.abs(a.cvx)<3 && Math.abs(a.cvy)<1 :
    a.settledTime>.12 || (slow && a.t-a.slowSince>.8);
  if(!safeSpeed || a.deadT<1 || a.engines.some(en=>en.T>0)) return;
  // give people thrown about the cabin time to pick themselves up
  a.tidyFrom??=a.t;
  if(a.t-a.tidyFrom<9 && (a.dolls?.some(d=>d.inside && d.state==='fall') || a.aisle?.some(w=>w.st==='up'))) return;
  // Only occupants in surviving bays of the main wreck have a route
  // to this exit. The others stay on the rescue search list.
  const reachable=survivors(a), bayAt=u=>a.deck.find(b=>u>=b.x0&&u<=b.x1);
  const seatRow=reachable.filter(p=>!isCrew(p.id)), rows=(seatRow.length?seatRow:reachable).map(p=>bayAt(p.u));
  const exits=rows.length ? rows.flatMap(c=>c.n.slice(0,2)) :
    a.nodes.filter(n=>n.comp===a.mainComp);
  const left=exits.reduce((l,n)=>l.x<n.x?l:n);
  const right=exits.reduce((r,n)=>r.x>n.x?r:n);
  const heat=x=>a.fires.reduce((total,n)=>total+1/(1+Math.abs(x-n.x)),0);
  const candidate=(node,dir)=>{
    const clearance=Math.max(0,...a.nodes.filter(n=>n.comp===a.mainComp).map(n=>(n.x-node.x)*dir));
    const staging=Math.max(4,clearance+1);
    const length=staging+reachable.length*spacing(a)+1;
    const route=a.ditched?{cost:0}:escapeRoute(a,node.x,dir,length);
    return {dir,staging,length,path:route?.path,cost:route?route.cost+heat(node.x):Infinity};
  };
  const rightRoute=candidate(right,1),leftRoute=candidate(left,-1);
  const {dir,staging,length,path,cost}=rightRoute.cost<=leftRoute.cost?rightRoute:leftRoute;
  if(!Number.isFinite(cost)){a.routeRetry=a.t+.25;return;}
  const node=dir>0?right:left, exit=node.x;
  const base=Math.max(0,a.world.height(exit));
  // nearest the exit first, then the crew, the captain last of all
  const doorBay=rows.find(b=>b.n[0]===node||b.n[1]===node), exitU=doorBay?(doorBay.n[0]===node?doorBay.x0:doorBay.x1):0;
  const away=p=>Math.abs(p.u-exitU);
  const rankOf=p=>!isCrew(p.id)?0:p.id%4<2?1:p.id%4===3?2:3;
  reachable.sort((p,q)=>rankOf(p)-rankOf(q)||away(p)-away(q));
  const plan=schedule(reachable,exitU);
  a.ctl.engine=false;
  a.rescue={length,path,dir,exit,base,staging,origin:a.cx,rise:Math.min(4,Math.max(.45,node.y-base+.18)),...plan,order:reachable.map(p=>p.id),
    need:reachable.map(p=>Math.min(1,p.need)),fear:reachable.map(p=>p.fear),hurt:reachable.map(p=>Math.min(1,p.hurt)),wounds:reachable.map(p=>p.wounds??null)};
  // from here the timetable moves them
  if(a.aisle) a.aisle=a.aisle.filter(w=>!a.rescue.order.includes(w.id));
  for(const id of a.rescue.order) if(a.mood[id]===9) a.mood[id]=0;
  a.lastRouteTick=a.evacStart=a.t;
}
export function evacuated(a) {
  if(a.evacStart==null) return 0;
  let n=0;
  while(n<a.rescue.departures.length && a.t-a.evacStart>=a.rescue.departures[n]) n++;
  return n;
}
// Paint in world metres, using each bay's current floor axis.
export function drawCabin(c,V,a) {
  const z=V.z, X=x=>(x-V.x)*z+V.cw, Y=y=>(V.y-y)*z+V.ch;
  const shown=bay=>!(bay.dead || bay.n.length!==4 || (!a.xray && bay.skin<2));
  const busy=a.people && (a.aisle?.length || a.dolls?.some(d=>d.inside) || a.evacStart!=null);
  // cabin walls first, then whoever is in the aisle, then the seats in front of them
  if(busy){
    for(const bay of a.layers.fus) if(shown(bay)) drawBay(bay,true,false);
    within(()=>{drawFlightDeck(c,V,a);drawAisle(c,V,a);drawInside(c,V,a);});
  }
  for(const bay of a.layers.fus) if(shown(bay)) drawBay(bay,!busy,true);
  if(busy) within(()=>{drawInside(c,V,a,{front:true});drawDolls(c,V,a,true);});
  // only through the open or see-through parts of the hull
  function within(draw){
    const open=a.layers.fus.filter(shown); if(!open.length) return;
    c.save();c.setTransform(V.dpr,0,0,V.dpr,0,0);c.beginPath();
    for(const bay of open){bay.n.forEach((n,i)=>i?c.lineTo(X(n.x),Y(n.y)):c.moveTo(X(n.x),Y(n.y)));c.closePath();}
    c.clip();draw();c.restore();
  }
  function drawBay(bay,back,front) {
    const [l,r,tr,tl]=bay.n;
    const width=Math.hypot(r.x-l.x,r.y-l.y);
    if(width<.12) return;
    c.save();c.setTransform(V.dpr,0,0,V.dpr,0,0);
    c.beginPath();for(const n of bay.n)c.lineTo(X(n.x),Y(n.y));c.closePath();c.clip();
    c.translate(X(l.x),Y(l.y)); c.rotate(Math.atan2(l.y-r.y,r.x-l.x));c.scale(z,z);
    const height=(Math.hypot(tl.x-l.x,tl.y-l.y)+Math.hypot(tr.x-r.x,tr.y-r.y))/2;
    if(back && a.xray){
      const g=c.createLinearGradient(0,-height,0,0);
      g.addColorStop(0,'#0a1d29');g.addColorStop(.6,'#264456');g.addColorStop(1,'#0c2231');
      c.fillStyle=g;c.fillRect(-width,-2*height,width*3,height*3);
      c.fillStyle='#7aafbd';c.fillRect(0,-height,.035,height);c.fillRect(0,-.05,width,.05);
      c.fillStyle='#91dee1';c.fillRect(.08,-height*.88,width-.15,.035);
      if(bay.sub==='cabin'){
        // Recessed overhead lockers, individual latches and service strip.
        const top=-height*.98;
        c.fillStyle='#b6c6c9';c.fillRect(.02,top,width-.04,.12);
        c.fillStyle='#4a6170';c.fillRect(.02,top+.105,width-.04,.04);
        c.fillStyle='#162e3a';c.fillRect(width*.44,top+.054,width*.12,.028);
        c.fillStyle=bay.soot>.2?'#f59338':'#ffe2a6';c.fillRect(width*.6,top+.15,.09,.024);
        c.fillStyle='#afc7c8';c.fillRect(.04,-.045,width-.08,.016);
      }
      if(bay.sub==='hold'){
        for(let i=0;i<2;i++){
          c.fillStyle=i?'#a3724b':'#617ca2';c.fillRect(width*(.06+i*.47),-.7,width*.4,.63);
          c.fillStyle='#152535';c.fillRect(width*(.24+i*.47),-.7,.05,.63);
        }
      }
    }
    if(front && bay.seat!=null){
      const size=bodySize(a), lift=seatLift(a);
      c.save();
      if(lift){c.fillStyle='#22313d';c.fillRect(width*.16,-lift-size*.2,width*.5,lift+size*.2);c.translate(0,-lift);}
      c.fillStyle='#182636';c.fillRect(width*.12,-size*.84,.14,size*.84);
      c.fillRect(width*.15,-size*.32,width*.54,.16);
      c.fillStyle='#9aaab1';c.fillRect(width*.13,-size*.85,.14,.1);
      c.fillStyle='#6383a0';c.fillRect(width*.16,-size*.34,width*.5,.06);
      c.fillStyle='#d9e0e0';c.fillRect(width*.13,-size*.86,.15,.095);
      c.fillStyle='#9eaeb4';c.fillRect(width*.18,-size*.53,width*.28,.036);
      c.restore();
      if(a.people) drawOccupant(c,a,bay.seat,width,size);
    }
    if(front && bay.sub==='cockpit' && a.spec.id==='meridian' && bay.lx>14 && bay.lx<14.5){
      c.fillStyle='#6ce1c3';c.fillRect(width*.75,-.74,width*.2,.085);
    }
    c.restore();
  }
}

// Deterministic in rescue time, so replay scrubbing shows the same motion.
// Every figure uses its seat number's character model from people.js.
const plans=new WeakMap();
function planRescue(a,end,landing,rise){
  const R0=a.rescue;
  let p=plans.get(R0);
  if(p && p.end===end && p.rise===rise) return p;
  const n=R0.order.length, ditched=a.ditched;
  const target=i=>(ditched?5:R0.staging)+(n-1-i)*spacing(a);
  const info=R0.order.map((id,i)=>{
    const L=look(id), need=R0.need?.[i]??0, fear=R0.fear?.[i]??0, hurt=R0.hurt?.[i]??0, r=hash(id*5.7+.3);
    const limp=hurt>.5 && r<.6 && !L.kid && i>0 ? .75 : 0;
    const hurry=!limp && !L.old && (fear>.55 || r>.8);
    let v=(L.kid?1.35:L.old?.85:1.25)*(.88+.25*r)*(limp?.7:1)*(hurry?1.4:1);
    // the first out leads the way to the pickup point
    if(i===0) v=Math.max(v,1.45);
    v*=ditched?.75:1;
    const d=R0.departures[i], tSlide=d+.55;
    const Ls=Math.hypot(end,landing+rise), acc=ditched?3.2:4.4, Ts=Math.sqrt(2*Ls/acc);
    const tBottom=tSlide+Ts, tUp=tBottom+(ditched?.35:L.old?1.3:L.kid?.55:.8);
    return {id,L,need,hurt,limp,hurry,v,d,tSlide,Ts,Ls,acc,tBottom,tUp,r,slide:Math.floor(r*3)};
  });
  info.forEach((f,i)=>{
    const j=R0.partner[i];
    if(j>0 && i>0){const g=info[j];f.start=Math.max(f.tUp,g.tUp)+.25;f.pv=Math.max(.6,Math.min(f.v,g.v)*.9);f.helped=j<i;f.helper=j>i;}
    else {f.start=f.tUp;f.pv=f.v;}
    f.arrive=f.start+.35+(target(i)-end-.35)/f.pv;
  });
  // the medic works along the line from the truck end
  const visits=[];
  let time=8, pos=target(0)+5.5;
  for(let i=1;i<n;i++){
    const at=target(i)-.5, walk=Math.abs(pos-at)/1.35, start=Math.max(time+walk,info[i].arrive+.4);
    visits[i]={from:pos,leave:time,start,at,end:start+1.9};
    time=start+1.9;pos=at;
  }
  p={end,rise,info,target,visits,n};
  plans.set(R0,p);
  return p;
}

export function drawRescue(c,V,a) {
  if(a.evacStart==null || !a.rescue) return;
  const t=a.t-a.evacStart, R0=a.rescue, {dir,base}=R0;
  const exit=R0.exit+(a.ditched?a.cx-R0.origin:0);
  c.save();
  c.setTransform(V.dpr,0,0,V.dpr,0,0);
  c.translate((exit-V.x)*V.z+V.cw,(V.y-base)*V.z+V.ch);
  c.scale(dir*V.z,V.z);
  const ground=x=>base-Math.max(0,a.world.height(exit+dir*x));
  const rect=(color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(x,y,w,h)};
  const circle=(color,x,y,r)=>{c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()};
  const end=a.ditched?5:3, rise=sillRise(a);
  const bob=x=>a.ditched?.035*Math.sin(a.t*1.6+x*.7):0;
  const landing=a.ditched?-.45:ground(end);
  const slideY=x=>-rise+(landing+rise)*x/end;
  const groundAt=x=>x<end?slideY(x):a.ditched?-.45+bob(x):ground(x);
  if(R0.order.length){
    // the open door in the side of the hull, with whoever is on the last few steps to it
    const bay=a.deck?.find(b=>!b.dead && R0.exitU>=b.x0-.01 && R0.exitU<=b.x1+.01);
    if(a.people && !a.xray && bay && bay.skin<2){
      const big=a.spec.id==='meridian', w=big?1.05:.75, hgt=big?2.05:1.45;
      c.fillStyle='#c9d2d6';c.beginPath();c.roundRect(-w-.07,-rise-hgt-.07,w+.14,hgt+.12,.12);c.fill();
      const g=c.createLinearGradient(-w,0,0,0);g.addColorStop(0,'#15232d');g.addColorStop(1,'#2c4250');
      c.fillStyle=g;c.beginPath();c.roundRect(-w,-rise-hgt,w,hgt+.04,.09);c.fill();
      rect('rgba(255,214,140,.35)',-w+.08,-rise-hgt+.08,w-.16,.05);
      c.save();c.beginPath();c.rect(-w,-rise-hgt,w+.7,hgt+.1);c.clip();
      c.setTransform(V.dpr,0,0,V.dpr,0,0);drawInside(c,V,a,{near:1.6});c.restore();
    }
    // door sill, inflated slide with side tubes and a lit edge
    rect('#263138',-.28,-rise-.55,.6,.62);
    rect('#adeab0',-.27,-rise-.58,.58,.08);
    for(const [width,col] of [[.42,'#8f5d22'],[.34,'#e0a93a'],[.2,'#fcd459']]){
      c.lineWidth=width;c.strokeStyle=col;c.lineCap='round';c.beginPath();
      c.moveTo(0,-rise);c.lineTo(end,landing-.12);c.stroke();
    }
    c.lineWidth=.035;c.strokeStyle='#fff2b8';c.beginPath();c.moveTo(.05,-rise-.12);c.lineTo(end,landing-.24);c.stroke();
    circle('#e0a93a',end,landing-.12,.24);
  }
  const h=airlift(a);
  const pad=a.ditched?-.45:ground(h.site);
  const offset=44*(1-smooth(t/6));
  const truckX=h.site+3+offset;
  const plan=a.people && R0.order.length ? planRescue(a,end,landing,R0.rise) : null;
  // nearest fire, in this frame, for the hose crew
  let fire=null;
  for(const n of a.fires){const lx=(n.x-exit)*dir;if(fire==null||Math.abs(lx)<Math.abs(fire[0]))fire=[lx,base-n.y];}
  if(!a.ditched){
    // fire tender, parked along the slope: cab, lockers, ladder, beacons and wheels
    c.save();c.translate(truckX,ground(truckX)-.02);c.rotate(Math.atan2(ground(truckX+5.6)-ground(truckX),5.6));
    const x=0, y=0;
    rect('#992f24',x,y-2.1,5.6,1.65);rect('#d14c30',x+.15,y-2.65,1.8,2.1);
    rect('#263b47',x+.22,y-2.47,1.5,.85);rect('#f3d773',x,y-1.22,5.6,.22);
    for(let i=0;i<3;i++){rect('#acb6b6',x+2.16+i*1.1,y-1.99,.96,.63);rect('#7d878a',x+2.56+i*1.1,y-1.7,.16,.04);}
    for(const k of [.95,4.6]){circle('#202428',x+k,y-.48,.5);circle('#909ca4',x+k,y-.48,.22);circle('#3d454b',x+k,y-.48,.07)}
    rect(a.fx.enabled && Math.sin(a.t*12)>0?'#fef8d1':'#cd3431',x+.4,y-2.9,.8,.24);
    rect(a.fx.enabled && Math.sin(a.t*12)<0?'#cfe6ff':'#2a4f9a',x+1.25,y-2.9,.5,.24);
    for(let i=0;i<7;i++)rect('#738695',x+2.16,y-1.96+i*.085,3.15,.018);
    rect('#c9d0d0',x+2.1,y-2.28,3.4,.06);rect('#c9d0d0',x+2.1,y-2.42,3.4,.06);
    for(let i=0;i<9;i++)rect('#c9d0d0',x+2.15+i*.38,y-2.42,.05,.2);
    rect('#e0e7e6',x+1.19,y-2.46,.055,.78);
    rect('#fef4cb',x,y-.85,.2,.18);
    rect('#383f48',x+1.48,y-1.52,.28,.065);
    rect('#b8312a',x+2.2,y-.62,.5,.32);
    c.restore();
  } else {
    rect('#363638',4,-.25+bob(9),11,.48);
    rect('#a84b28',3.72,-.4+bob(9),11.65,.48);
    rect('#fb8029',3.7,-.55+bob(9),11.6,.53);
    rect('#ffb656',3.8,-.51+bob(9),11.48,.085);
    for(let i=0;i<5;i++){
      rect('#43302c',4+i*2.6,-.55+bob(9),.14,.53);
      rect('#f8efb8',4.3+i*2.6,-.34+bob(9),.33,.12);
    }
    for(const u of [3.8,15.27])circle('#ec6c21',u,-.27+bob(u),.29);
  }
  if(t>2 && a.fx.enabled) {
    circle(Math.sin(a.t*9)>0?'#fd5e39':'#813e36',a.ditched?4:truckX,a.ditched?-.7:ground(truckX)-2.2,.11);
  }
  drawHelicopter(c,a,h,pad,plan&&plan.info[0]&&plan.info[0].L);
  if(!plan) { c.restore(); return; }
  const SIZE=bodySize(a), {info,target,visits,n}=plan;

  // ---- crew from the tender
  function crewPose(role){
    if(a.ditched) return null;
    const L=look(role), door=truckX+.9;
    const go=(t0,goal,speed)=>{
      const tau=Math.max(0,t-t0), d=Math.max(0,speed*(tau-.3*(1-Math.exp(-tau/.3))));
      return {x:Math.max(goal,door-d),moving:t>t0 && door-d>goal,d};
    };
    if(role==='ff1'){
      if(t<6.3) return null;
      const m=go(6.3,end+1.15,2.2);
      let R;
      if(m.moving){const g=styleFor(L,{hurry:1});R=gait(L,m.d/strideLen(L,g),g);}
      else {
        const busy=info.some(f=>t>f.tBottom-.3 && t<f.tUp+.2);
        R=busy?crouch(L,a.t):stand(L,a.t,7);
        if(busy){R.ua[1]=1.25+.15*Math.sin(a.t*3);R.fa[1]=1.5;}
      }
      return {L,R,x:m.x,face:-1};
    }
    if(role==='ff2'){
      if(t<6.9) return null;
      const goal=fire&&fire[0]<end+6?Math.max(end+2.3,fire[0]+3):end+2.6;
      const m=go(6.9,goal,1.7);
      let R;
      if(m.moving){const g=styleFor(L,{hurry:1,carry:1});R=gait(L,m.d/strideLen(L,g),g);R.ua=[.9,1];R.fa=[1.35,1.45];}
      else {
        R=rig();R.th=[.32,-.22];R.sn=[.12,-.3];R.ft=[-.12,.3];R.sp=.22+.02*Math.sin(a.t*2);R.nk=-.15;
        R.ua=[.95,1.05];R.fa=[1.3,1.4];plant(R,L);
      }
      const P=fk(R,L), S=SIZE*L.h;
      const hand=[m.x-P.w[1][0]*S,groundAt(m.x)+P.w[1][1]*S];
      return {L,R,x:m.x,face:-1,hand,spraying:!m.moving && fire};
    }
    if(role==='medic'){
      if(t<8) return null;
      let seg=null;
      for(let i=1;i<n;i++){const v=visits[i];if(t<v.end){seg={...v,i};break;}}
      const g=styleFor(L,{});
      if(!seg){const v=visits[n-1];return v?{L,R:stand(L,a.t,3),x:v.at,face:-1}:null;}
      const walk=Math.abs(seg.from-seg.at)/1.35, tau=t-seg.leave;
      if(t<seg.start && tau<walk){
        const x=seg.from+(seg.at-seg.from)*Math.min(1,tau/walk);
        return {L,R:gait(L,Math.abs(x-seg.from)/strideLen(L,g)+seg.i*.37,g),x,face:Math.sign(seg.at-seg.from)||-1};
      }
      if(t<seg.start) return {L,R:stand(L,a.t,0),x:seg.at,face:1};
      const u=(t-seg.start)/1.9;
      return {L,R:u<.12||u>.9?crouch(L,a.t):kneel(L,a.t,1),x:seg.at,face:1};
    }
  }
  const drawCrew=role=>{
    const m=crewPose(role);
    if(!m) return;
    if(m.hand){
      const x=truckX+2.45,y=ground(truckX)-.46;
      c.lineWidth=.075;c.strokeStyle='#a52a22';c.lineCap='round';c.beginPath();c.moveTo(x,y);
      c.quadraticCurveTo((x+m.hand[0])/2,ground((x+m.hand[0])/2)-.03,m.hand[0],m.hand[1]);c.stroke();
    }
    c.save();c.translate(m.x,groundAt(m.x));figure(c,m.L,m.R,SIZE,m.face,{t:a.t,mood:0});c.restore();
    if(m.spraying && a.fx.enabled){
      // water: dashed parabola with drifting droplets and mist at the base of the fire
      const [hx,hy]=m.hand, [fx,fy]=fire, mx=(hx+fx)/2, my=Math.min(hy,fy)-Math.abs(hx-fx)*.28-.6;
      c.lineCap='round';
      for(const [w,al] of [[.16,.18],[.07,.55]]){
        c.strokeStyle=`rgba(214,236,255,${al})`;c.lineWidth=w;c.setLineDash([.35,.22]);c.lineDashOffset=-a.t*7;
        c.beginPath();c.moveTo(hx-.12,hy);c.quadraticCurveTo(mx,my,fx,fy-.2);c.stroke();
      }
      c.setLineDash([]);
      for(let k=0;k<7;k++){const p=(a.t*1.7+k/7)%1;circle(`rgba(232,244,255,${.5*(1-p)})`,fx+(p-.5)*1.4+Math.sin(k)*.3,fy-.2-p*.9,.12+.25*p);}
    }
  };

  // ---- evacuees
  const pos=T=>{
    const xs=[];
    for(let i=0;i<n;i++){
      const f=info[i], tau=T-f.start;
      const free=end+.35+(tau>0?f.pv*(tau-.3*(1-Math.exp(-tau/.3))):0);
      let x=Math.min(free,target(i));
      if(i>0 && !a.ditched && Math.abs(laneAt(R0.path,x)-laneAt(R0.path,xs[i-1]))<.55)
        x=Math.min(x,xs[i-1]-.43);
      // side view: walkers pass each other on separate lanes, pairs stay linked
      if(f.helped) x=Math.min(x,xs[R0.partner[i]]-.42);
      xs.push(Math.max(x,end+.35));
    }
    return xs;
  };
  const X1=pos(t), X0=pos(t-.15);
  const down=smooth((t-6)/4);
  const strop=down>=1 && t>10.6 && h.lift<.97;
  const winch=[h.x-.25,pad-h.height-.94];
  const chest=SIZE*1.0;
  const hookY=h.lift>0 ? (pad-chest)-((pad-chest)-(pad-h.height+.4))*h.lift : winch[1]+((pad-chest)-winch[1])*down;
  const sway=.1*Math.sin(a.t*1.3)*(h.lift>0?1:down);
  const hook=[winch[0]+sway,hookY];
  const anchor=(L,R,face,x,y,o)=>{
    // hang a figure by its chest from a point
    const P=fk(R,L), S=SIZE*L.h;
    c.save();c.translate(x-P.c[0]*S*face,y-P.c[1]*S);figure(c,L,R,SIZE,face,o);c.restore();
  };
  if(!a.ditched){drawCrew('ff2');}
  for(let i=n-1;i>=0;i--){
    const f=info[i], L=f.L;
    if(t<f.d) continue;
    const o={t:a.t,mood:f.hurry||f.need>.3?1:0,eyes:Math.sin(a.t*1.3+L.phase*3)>.985?0:1};
    if(a.blood!==false) o.wounds=R0.wounds?.[i]??woundsFor(f.id,f.hurt);
    o.soot=Math.min(1,Math.max(0,f.need-.35));
    // dressed once the medic has been
    if(o.wounds && visits[i] && t>visits[i].start+1) o.bandage=true;
    let R, x, y, face=1, rot=0;
    if(t<f.tSlide){
      const u=(t-f.d)/.55;
      x=-.35+.35*u;y=-rise;
      R=lerpRig(crouch(L,a.t),slideSit(L,0,f.slide),smooth(u));
      o.mood=1;
    } else if(t<f.tBottom){
      const tau=t-f.tSlide, s=Math.min(f.Ls,.5*f.acc*tau*tau);
      x=s/f.Ls*end;y=slideY(x);rot=Math.atan2(landing+rise,end);
      R=slideSit(L,tau,f.slide);R.sp-=rot*.7;R.nk+=rot*.4+.06*Math.sin(tau*19);o.mood=1;
    } else if(a.ditched){
      x=X1[i];y=-.45+bob(x);
      const mv=clamp((X1[i]-X0[i])/.15/(f.pv*.5),0,1);
      const sit=sitGround(L,a.t);
      R=mv>.02?lerpRig(sit,crawl(L,(x-end)/.55+f.r),smooth(mv*1.5)):sit;
      if(!mv && h.lower>0 && h.lift<1 && f.r>.5){R.ua[1]=2.7+.2*Math.sin(a.t*9);R.fa[1]=R.ua[1]+.3;}
    } else if(t<f.tUp && !f.helper){
      const u=(t-f.tBottom)/(f.tUp-f.tBottom);
      x=end+.35*u;y=groundAt(x);
      const sit=slideSit(L,0,f.slide);
      R=u<.5?lerpRig(sit,crouch(L,a.t),smooth(u*2)):lerpRig(crouch(L,a.t),stand(L,a.t,6),smooth(u*2-1));
    } else {
      x=X1[i];y=groundAt(x);
      const v=(X1[i]-X0[i])/.15, mv=clamp(v/(f.pv*.55),0,1);
      const g=styleFor(L,{limp:f.limp||(f.helped?.8:0),hurry:f.hurry&&t-f.start<5});
      const W=gait(L,(x-end)/strideLen(L,g)+f.r,g);
      const since=t-f.arrive;
      // idle repertoire, picked per person and by what is happening around them
      let vi=[0,1,2,3,4,6,9,7,0][L.idle];
      if(L.kid) vi=f.r>.5?9:0;
      if(since<4 && vi!==9) vi=f.hurry||f.limp?6:vi;
      if(vi===7 && !(i+1<n && t>info[i+1].arrive)) vi=0;
      const vis=visits[i], blanket=vis && t>vis.start+1.2;
      if(blanket && vi!==9) vi=8;
      if(h.lower>0 && h.lift<1 && f.r>.55 && vi!==9 && !blanket) vi=5;
      if(vis && t>vis.start && t<vis.end && vi!==9) vi=3+3*(f.r>.5);
      let idle=stand(L,a.t,vi);
      if(f.helper && t<f.start){idle=f.r>.5?crouch(L,a.t):stand(L,a.t,7);face=-1;}
      R=mv>.01?lerpRig(idle,W,smooth(mv)):idle;
      if(t>f.start && mv>.01){
        if(f.helped){R.ua[1]=1.6;R.fa[1]=1.95;o.mood=1;}
        if(f.helper){R.ua[0]=-.75;R.fa[0]=-.25;}
      }
      if(mv<.2 && t>f.start && (vi===0||vi===1)){
        const s=Math.sin(a.t*.22+f.r*6);
        const k=clamp((.72-s)*7,-1,1);
        face=Math.sign(k||1)*Math.max(.18,Math.abs(k));
      }
      if(blanket) o.blanket=1;
      if(mv<.2 && t>f.arrive) o.mood=L.calm>.45?5:o.mood;
      // the first evacuee meets the winchman
      if(i===0 && down>=1){
        if(h.lift>=.97) continue;
        if(h.lift>0){
          o.harness=1;
          anchor(look('winch'),winchHug(),-1,hook[0]+.3,hook[1]+.02,{t:a.t});
          anchor(L,hang(L,a.t-h.arrival),1,hook[0]+(x-hook[0])*Math.max(0,1-h.lift*6),hook[1],o);
          continue;
        }
        if(strop) {o.harness=1;R=stand(L,a.t,0);R.ua=[.3,.25];R.fa=[.9,.85];R=plant(R,L);}
      }
    }
    const lane=x>end?laneAt(R0.path,x):0;
    c.save();c.translate(x,y-lane*.14);c.rotate(rot);
    figure(c,L,R,SIZE*(1-.065*lane),face,o);c.restore();
  }
  function winchHug(){const W=look('winch'),R=hang(W,a.t-h.arrival+1);R.ua=[1.2,1.3];R.fa=[1.75,1.85];R.th=[R.th[0]+.2,R.th[1]+.25];return R;}
  // winch cable, hook and the winchman riding it down
  if(h.lower>0 && h.away<1){
    c.lineCap='round';
    c.strokeStyle='#16252d';c.lineWidth=.07;c.beginPath();c.moveTo(h.x,pad-h.height-1);c.lineTo(winch[0],winch[1]);c.stroke();
    if(h.lift<.97){
      c.strokeStyle='#2b3a42';c.lineWidth=.03;c.beginPath();c.moveTo(winch[0],winch[1]);c.lineTo(hook[0],hook[1]-.08);c.stroke();
      circle('#f3a825',hook[0],hook[1]-.08,.06);
      const W=look('winch');
      if(down<1) anchor(W,hang(W,a.t),-1,hook[0]+.05,hook[1],{t:a.t});
      else if(h.lift===0){
        const R=strop?stand(W,a.t,7):crouch(W,a.t);
        if(strop){R.ua=[1.1,1.25];R.fa=[1.5,1.6];}
        c.save();c.translate(hook[0]+.55,groundAt(hook[0]+.55));figure(c,W,plant(R,W),SIZE,-1,{t:a.t});c.restore();
      }
    }
  }
  if(!a.ditched){drawCrew('medic');drawCrew('ff1');}
  c.restore();
}
