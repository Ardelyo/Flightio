// Articulated, lap-belt restrained figures. The seat is a moving reference
// frame, so a sudden change in floor velocity drives angular momentum.
import {look,figure,seated} from './people.js';
import {eject,stepDolls,seatLift} from './dolls.js';
import {stepAisle} from './aisle.js';
import {alarm} from './airport.js';
import {woundsFor,stillSeated} from './evac.js';
import {glide} from './ease.js';
import { clamp, hash as hsh } from './util.js';
// What a passenger does with their time when nothing is wrong. Moods 10+ in
// a.mood carry the activity, so the replay draws the same props.
export const ACTS=12; // read, phone, sleep, drink, talk, window, laptop, music, meal, newspaper, game, camera
const joints=[
  // angle at rest, lower and upper stops, spring, damping, effective lever
  [-.12,-.23,.88,115,12,.32], // spine
  [.14,-.33,.63,98,9,.19],    // neck, relative to spine
  [.24,-.26,1.32,38,6,.28], [.99,.22,2.26,42,7,.24], // arm, elbow
  [.30,-.26,1.29,42,7,.28], [.90,.22,2.26,46,7,.24],
  [.02,-.53,.13,81,10,.34], [.18,-.30,1.1,48,9,.34], // thigh, shin
  [.07,-.49,.13,92,11,.34], [.05,-.32,.98,51,9,.34]
];
export function initializeRigs(a){
  const count=a.seats.length;
  a.mood=new Uint8Array(count);
  a.dolls=[];
  a.pose=new Float32Array(count*joints.length);
  a.rigs=a.seats.map((bay,i)=>{
    const [l,r]=bay.n;
    const rest=joints.map(([v],k)=>v+.028*Math.sin(3*i+5*k));
    a.pose.set(rest,i*joints.length);
    const act=look(i).kid?[10,5,3][i%3]:Math.floor(hsh(i*3.7+1.3)*ACTS);
    return {rest,goal:new Float32Array(rest),fear:0,shock:0,smoke:0,alert:0,calm:30,act,actT:20+hsh(i*5.1)*60,phase:i*2.4,omega:new Float32Array(joints.length),
      vx:.6*l.vx+.4*r.vx,vy:.6*l.vy+.4*r.vy,spin:0};
  });
}
// Short-term exposure and alarm drive gestures, never injury estimates.
// Read neighbours on a separate pass so seat order cannot propagate panic
// through a whole cabin in one tick.
function perceive(a,dt){
  const imminent=a.airborne && a.vs < -6 && a.agl < -a.vs*2.4;
  for(let i=0;i<a.seats.length;i++){
    const bay=a.seats[i], r=a.rigs[i];
    if(bay.dead) continue;
    const [l,h]=bay.n, x=(l.x+h.x)/2, y=(l.y+h.y)/2+.85;
    let smoke=0;
    for(const n of a.fires){
      const dx=x-n.x, dy=y-n.y;
      const drift=clamp((a.wind.x-l.vx)*.15,-2,2)*clamp(dy,0,3);
      smoke+=n.fire.size/(1+.12*(dx-drift)**2+.16*dy*dy)*(dy<-.4?.18:1);
    }
    r.smoke+=(Math.min(1,smoke)-r.smoke)*dt*(smoke>r.smoke?1.6:.35);
    r.phase+=dt*(2.7+r.fear*4);
    r.shock=Math.max(0,r.shock-dt*.6);
    const danger=Math.max(r.shock,a.breachT!=null&&a.airborne?.3+.6*Math.exp(-(a.t-a.breachT)/25):0,imminent?1:0,a.dead ? .5 : 0,a.stall ? .45 : 0,r.smoke);
    // awareness short of fear: a jolt, a lurch, an alarm or flames out of the window
    const jolt=Math.min(1,Math.max(0,Math.abs((a.gN??1)-1)-.3)*1.8), seen=a.airborne&&a.fires.length?.7:0, alarm=a.stall||a.overspeed?.6:0;
    const notice=Math.max(jolt,seen,alarm,r.shock,danger);
    r.alert+=(notice-r.alert)*dt*(notice>r.alert?5:.25);
    r.calm=r.alert>.3?0:r.calm+dt;
    r.actT-=dt;
    if(r.actT<0){r.act=(r.act+1+Math.floor(hsh(a.t*.37+i)*(ACTS-1)))%ACTS;r.actT=45+hsh(a.t+i*9)*60;}
    r.fear+=(danger-r.fear)*dt*(danger>r.fear?6/(1+i%4):.48);
  }
}
function gesture(a,i,r){
  if(r.out){a.mood[i]=7;return;}
  if(a.mood[i]===9) return; // up and about, see aisle.js
  if(r.fatal){
    // slumped forward in the belt, head down, no breathing
    a.mood[i]=6; const g=r.goal; g.set(r.rest); g[0]=.78; g[1]=.65; return;
  }
  const phase=r.phase;
  const breath=Math.sin(phase);
  const bracing=r.shock>.38 || (!a.dead && r.fear>.56);
  const cough=r.smoke>.19 && Math.sin(phase*.61)>.32;
  const neighbour=a.seats[i+1];
  const exitIndex=a.rescue?.order.indexOf(i+1) ?? -1;
  const gone=exitIndex>=0 && a.t-a.evacStart>=a.rescue.departures[exitIndex];
  const nearby=!gone && neighbour && !neighbour.dead && neighbour.n[0].comp===a.seats[i].n[0].comp;
  const checking=nearby && a.rigs[i+1].fear>.38 && Math.sin(phase*.44)>.1;
  const mode=cough?3:bracing?2:checking?4:r.fear>.24?1:0;
  a.mood[i]=mode;
  const g=r.goal;
  g.set(r.rest);
  const place=a.evacStart!=null && a.rescue ? a.rescue.order.indexOf(i) : -1;
  if(place>=0 && !a.rescue.up[place] && a.t-a.evacStart>a.rescue.react[place]-1){
    // finds the buckle and lifts it, then leans forward to stand
    a.mood[i]=1; g[0]=.3; g[1]=.5; g[2]=g[4]=.22; g[3]=g[5]=1.1+.12*Math.sin(a.t*13); return;
  }
  // whoever has the controls flies the aeroplane
  if(!a.dead && a.spec.id!=='meridian' && i===a.seats.length-1){
    const st=a.stick||0;
    a.mood[i]=32; g[0]=.02+.02*breath; g[1]=.05+.1*Math.sin(phase*.3); g[2]=.75-.14*st; g[3]=1.0+.1*st; g[4]=.9; g[5]=.55+.05*Math.sin(phase*.5);
    if(r.fear>.5) {g[0]=.12;g[1]=-.05;} else if(Math.sin(a.t*.23+2)>.93){g[4]=1.25;g[5]=1.3;g[1]=-.25;}
    return;
  }
  g[0]+=breath*(.012+.026*r.fear);
  g[1]+=.09*Math.sin(phase*.48);
  if(mode===0 && !a.dead){
    if(r.alert>.32 || r.calm<4){
      // noticed something: look up and around, hands on the armrests
      a.mood[i]=1; g[1]=.05+.3*Math.sin(phase*.7+i); g[0]-=.06; g[2]=g[4]=.12; g[3]=g[5]=.75;
    } else if((a.airborne && a.agl<180 && a.vs<1) || (!a.airborne && a.V>22)){
      // take-off and landing: things put away, upright, watching the ground
      a.mood[i]=15; g[1]=-.16+.05*Math.sin(phase*.3+i); g[0]=.0; g[2]=g[4]=.16; g[3]=g[5]=.8;
    } else if(!fidget(a,i,r,g)) activity(a,i,r,g);
    return;
  }
  if(mode===1){g[0]+=.17;g[1]+=.19*breath;g[4]=.62;g[5]=1.65;}
  if(mode===2){g[0]=.61+.14*Math.sin(i*4);g[1]=.42+.1*breath;g[2]=g[4]=1.26;g[3]=g[5]=2.18;g[6]=g[8]=-.22;}
  if(mode===3){g[0]=.36+.11*breath;g[1]=.29;g[4]=1.26;g[5]=2.26;g[3]=1.7;}
  if(mode===4){g[0]=.38;g[1]=-.28;g[4]=1.27;g[5]=.48+.19*breath;}
}

// Every half minute or so people shift: stretch, rub the neck, scratch, look round, yawn.
function fidget(a,i,r,g){
  const T=24+hsh(i*2.9)*16, c=(a.t+hsh(i*8.1)*T)%T, len=2.8;
  if(c>len || r.act===2 || r.act===8) return false;
  const u=Math.sin(Math.PI*c/len)**.6, n=Math.floor(hsh(i*4.7+Math.floor((a.t+hsh(i*8.1)*T)/T)*3.3)*5);
  activity(a,i,r,g);
  const to=(k,v)=>{g[k]+=(v-g[k])*u;};
  if(n===0){a.mood[i]=30;to(0,-.2);to(1,-.25);to(2,1.3);to(3,1.7);to(4,1.29);to(5,1.65);}        // arms out, a long stretch
  else if(n===1){a.mood[i]=30;to(1,.35);to(4,1.25);to(5,2.2);}                                       // rubs the back of the neck
  else if(n===2){a.mood[i]=30;to(1,-.3+.3*Math.sin(c*3));to(2,.2);to(4,.2);to(3,.8);to(5,.8);}       // looks round the cabin
  else if(n===3){a.mood[i]=31;to(1,-.2);to(4,1.2);to(5,2.24);}                                       // yawns behind a hand
  else {to(6,-.12+.12*Math.sin(c*14));to(7,.3);}                                                     // jiggles a leg
  return true;
}
function activity(a,i,r,g){
  const t=a.t, ph=i*1.7, act=r.act;
  a.mood[i]=10+act;
  switch(act){
    case 0: // reading: book held in both hands, head bent, a page now and then
      g[1]=.42; g[2]=.78; g[3]=1.75; g[4]=.82; g[5]=1.72; if(Math.sin(t*.4+ph)>.97) g[5]=1.4; break;
    case 1: // phone in the near hand, thumb working
      g[1]=.5; g[4]=.72; g[5]=1.95+.04*Math.sin(t*9+ph); g[2]=.5; g[3]=1.5; break;
    case 2: // asleep: head dropped to one side, slow breathing, the odd nod
      g[0]=-.2+.015*Math.sin(t*1.1+ph); g[1]=.55+.08*Math.max(0,Math.sin(t*.13+ph))**8; break;
    case 3: { // drinking: lift the cup every few seconds
      const sip=Math.max(0,Math.sin(t*.55+ph))**6; g[4]=.55+.5*sip; g[5]=1.6+.75*sip; g[1]=.1-.25*sip; break; }
    case 4: // talking to the next row: head up, hand gesturing
      g[1]=-.05+.05*Math.sin(t*2.3+ph); g[4]=.5+.25*Math.max(0,Math.sin(t*1.7+ph)); g[5]=1.5+.3*Math.sin(t*2.9+ph); g[0]=-.05; break;
    case 5: // watching out of the window
      g[1]=-.22+.05*Math.sin(t*.3+ph); g[0]=.05; break;
    case 6: // laptop on the tray, both hands typing
      g[1]=.35; g[2]=.62; g[3]=1.55+.05*Math.sin(t*11+ph); g[4]=.66; g[5]=1.5+.05*Math.sin(t*12.3+ph+1); break;
    case 8: { // meal on the tray: fork from plate to mouth and back
      const e=Math.max(0,Math.sin(t*1.15+ph))**3; g[0]=.1; g[1]=.3-.12*e; g[4]=.55+.6*e; g[5]=1.35+.88*e; g[2]=.55; g[3]=1.35; break; }
    case 9: // newspaper held wide, a page turned and shaken out
      g[1]=.2+.05*Math.sin(t*.7+ph); g[2]=.95; g[3]=1.45; g[4]=1.0; g[5]=1.4; if(Math.sin(t*.33+ph)>.95){g[4]=.7;g[5]=1.9+.1*Math.sin(t*20);} break;
    case 10: { // handheld game: leaning with the action
      const s=Math.sin(t*2.1+ph)*Math.sin(t*.9+ph); g[0]=.12+.1*s; g[1]=.4; g[2]=.66+.05*s; g[3]=1.8+.04*Math.sin(t*15); g[4]=.72-.05*s; g[5]=1.78+.04*Math.sin(t*17); break; }
    case 11: // filming out of the window
      g[1]=-.08; g[0]=.08; g[4]=1.05; g[5]=1.55+.03*Math.sin(t*.8+ph); g[2]=.5; g[3]=1.2; break;
    case 7: // music: head bobbing to the beat
      g[1]=.12+.07*Math.sin(t*6.5+ph); g[0]=-.1; break;
  }
}

// A breach in flight. In a pressurised cabin at altitude the escaping air drags the
// nearest passengers out through the hole for the few seconds it takes the pressure
// to equalise; the cabin then sits at outside altitude and the masks drop. Below
// about 1.5 km there is no pressure difference to speak of. After that only the
// slipstream remains, and it can take only someone whose seat sits in the open gap.
function decompress(a,dt){
  if(!a.airborne || a.agl<8) return;
  let hole=-1, size=0;
  for(let j=0;j<a.seats.length;j++){
    const b=a.seats[j], open=b.dead?1.3:b.skin>=2?1:b.skin>=1?.45:0;
    if(open>size){size=open;hole=j;}
  }
  if(hole<0) return;
  const pressurised=!!a.spec.pressurised;
  if(a.breachT==null){
    a.breachT=a.t;
    // cabin altitude past ~3 km (10,000 ft): oxygen masks deploy
    if(pressurised && a.alt>3000) a.masksT=a.t;
    const b=a.seats[hole], n=b.n[0];
    for(let k=0;k<28;k++) a.fx.dust(n.x+(Math.random()-.5)*2,n.y+Math.random()*1.6,n.vx*.9+(Math.random()-.5)*8,n.vy+(Math.random()-.5)*6,.3+Math.random()*.4,1.2+Math.random(),1);
    for(const r of a.rigs) r.shock=1;
    a.say?.(pressurised && a.alt>1500 ? 'DECOMPRESSION' : 'HULL BREACH','bad');
  }
  const age=a.t-a.breachT, dp=pressurised ? clamp((a.alt-1500)/3000,0,1)*Math.exp(-age/5) : 0, wind=clamp((a.V-110)/120,0,1);
  const surge=size*dp*1.6;
  if(surge<.05 && wind<=0) return;
  const hb=a.seats[hole], hx=(hb.n[0].x+hb.n[1].x)/2;
  for(let i=0;i<a.seats.length;i++){
    const rig=a.rigs[i], bay=a.seats[i];
    if(rig.out || bay.dead) continue;
    // the slipstream only reaches a seat whose own side wall has gone
    const d=Math.abs(i-hole), open=bay.skin>=2 ? wind*.06 : 0;
    const rate=surge*(d===0?4:d===1?.7:d===2?.12:0)+open;
    if(Math.random()>=rate*dt) continue;
    // sucked out: at height and speed there is no surviving the fall or the slipstream
    rig.out=true; rig.fatal=rig.fatal||a.agl>40||a.V>90;
    const doll=eject(a,bay,i,a.pose), [l,r]=bay.n;
    // out through the hole and straight into the slipstream, which sweeps them aft
    const cx=(l.x+r.x)/2, fx=a.fwd??1, fy=a.fwdY??0, toward=clamp((hx-cx)*.8,-4,4), kick=3+5*(surge+open);
    const kx=toward-fx*kick, ky=-fy*kick-1.5-surge-open;
    for(const q of doll.prev){q[0]-=kx*.005;q[1]-=ky*.005;}
  }
}

export function stepRigs(a,dt){
  decompress(a,dt);
  perceive(a,dt);
  for(let i=0;i<a.seats.length;i++){
    const bay=a.seats[i], rig=a.rigs[i];
    if(bay.dead){
      // thrown clear when the bay breaks open, unless already on the way out to the exit
      const out=a.rescue?.order.indexOf(i);
      if(!rig.out && !(out>=0)){
        // the structure round the seat was crushed while still driving into the ground this fast
        if(a.agl<6 && Math.max(0,-rig.vy)+.2*Math.hypot(rig.vx,rig.vy)>32) rig.fatal=true;
        rig.out=true;eject(a,bay,i,a.pose);
      }
      continue;
    }
    const [l,r]=bay.n;
    const dx=r.x-l.x, dy=r.y-l.y, length=Math.max(.08,Math.hypot(dx,dy));
    const cs=dx/length, sn=dy/length;
    const vx=.6*l.vx+.4*r.vx, vy=.6*l.vy+.4*r.vy;
    const ax=(rig.vx-vx)/dt, ay=(rig.vy-vy)/dt-9.81;
    const spin=((r.vy-l.vy)*cs-(r.vx-l.vx)*sn)/length;
    const rotation=clamp((spin-rig.spin)/dt,-250,250);
    rig.vx=vx;rig.vy=vy;rig.spin=spin;
    const rawF=ax*cs+ay*sn, rawD=ax*sn-ay*cs-9.81;
    // what a body feels is the load held over a few hundredths of a second, not one spike
    const lp=Math.min(1,dt/.035);
    rig.gF=(rig.gF||0)+(rawF-(rig.gF||0))*lp; rig.gD=(rig.gD||0)+(rawD-(rig.gD||0))*lp;
    const forward=clamp(rawF,-320,320), down=clamp(rawD,-220,220);
    if(Math.hypot(forward,down)>29) rig.shock=1;
    // past these the seat holds but the body does not: about 45 g along the belt,
    // 25 g up the spine, 50 g combined
    const gf=Math.abs(rig.gF)/9.81, gd=Math.abs(rig.gD)/9.81;
    if(gf>45||gd>25||Math.hypot(gf,gd)>50) rig.fatal=true;
    // short of that they are hurt: by the load, or by the structure closing in round the seat
    if(a.dead) rig.hurt=Math.min(1,Math.max(rig.hurt||0,(Math.hypot(gf,gd)-14)/28,(bay.crumple||0)*3));
    gesture(a,i,rig);
    const start=i*joints.length;
    for(let k=0;k<joints.length;k++){
      const [,lo,hi,spring,damping,lever]=joints[k];
      const theta=a.pose[start+k];
      let angle=theta, sign=1;
      // Each joint sees the component of acceleration perpendicular to its link.
      if(k===1) angle+=a.pose[start];
      if(k>=2 && k<6){
        if(k%2) angle+=a.pose[start+k-1];
        angle=Math.PI-angle;sign=-1;
      }
      if(k>=6) {
        if(k%2===0) angle+=Math.PI/2;
        else {angle=Math.PI-angle;sign=-1;}
      }
      const torque=sign*((forward*Math.cos(angle)+down*Math.sin(angle))/lever+rotation);
      const target=rig.goal[k];
      const restoring=spring*(target-theta);
      let speed=(rig.omega[k]+(torque+restoring)*dt)/(1+damping*dt);
      const next=theta+clamp(speed,-16,16)*dt;
      if(next>hi || next<lo) speed*=-.12;
      rig.omega[k]=clamp(speed,-16,16);
      a.pose[start+k]=clamp(next,lo,hi);
    }
  }
  stepAisle(a,dt);
  alarm(a);
  stepDolls(a,dt);
}

// The same character model (people.js) is used in the seat, on the slide
// and outside, so a passenger keeps their look through the whole sequence.
// what a fatal impact does to someone held by a belt: head and chest first, then the limbs that flailed
const belted=new Map();
export function seatWounds(id){
  if(!belted.has(id)){
    const r=k=>hsh(id*6.3+k*2.9), L=[[2,.35+.6*r(1),id*7,null,r(2)<.3?2:0]];
    if(r(3)<.6) L.push([1,.3+.6*r(4),id*7+1,null,r(5)<.4?2:0]);
    L.push([r(6)<.5?10:12,.3+.6*r(7),id*7+2,null,[0,1,4,2][Math.floor(r(8)*4)]]);
    if(r(9)<.7) L.push([r(10)<.5?4:6,.3+.6*r(11),id*7+3,null,[0,4,1][Math.floor(r(12)*3)]]);
    belted.set(id,L);
  }
  return belted.get(id);
}
export function drawOccupant(c,a,id,w,size){
  if(a.mood[id]===7 || a.mood[id]===9 || !stillSeated(a,id)) return;
  const L=look(id);
  c.save(); c.translate(w*.38,-.06-.36*size-seatLift(a));
  const m=a.mood[id], gone=m===6, act=m>=10&&m<30?m-10:-1, blink=Math.sin(a.t*1.3+L.phase*3)>.985?0:1;
  const o=gone ? {mood:2,t:a.t,eyes:0,pale:a.blood!==false?.6:0,wounds:a.blood!==false ? seatWounds(id) : null}
    : act===2 ? {mood:2,t:a.t,eyes:0}
    : m>=30 ? {mood:m===31?3:0,t:a.t,eyes:blink}
    : act===10 ? {mood:Math.sin(a.t*.9+id)>.6?5:0,t:a.t,eyes:blink}
    : act===4 ? {mood:Math.sin(a.t*7+id)>.2?3:5,t:a.t,eyes:blink}
    : act===7 ? {mood:5,t:a.t,eyes:blink}
    : {mood:act>=0?0:m,t:a.t,eyes:blink};
  if(a.dead && !gone && a.blood!==false) o.wounds=woundsFor(id,a.rigs[id].hurt);
  // remembered so that standing up starts from exactly this pose
  const [l,r]=a.seats[id].n, W=Math.hypot(r.x-l.x,r.y-l.y)||1, ux=(r.x-l.x)/W, uy=(r.y-l.y)/W, hy=.06+.36*size+seatLift(a);
  const wx=l.x+ux*w*.38-uy*hy, wy=l.y+uy*w*.38+ux*hy;
  const q=glide(a,'p'+id,{x:wx,y:wy,rot:Math.atan2(uy,ux),face:1,R:seated(a.pose,id*joints.length)},a.t,[wx,wy]);
  const P=figure(c,L,q.R,size,1,o);
  if(act>=0){c.save();c.scale(size*L.h,size*L.h);prop(c,L,P,act,a.t,id);c.restore();}
  if(a.masksT!=null) mask(c,a,P,size*L.h,id);
  c.restore();
}
// oxygen mask dropped from the ceiling panel: swinging until it is pulled to the face
function mask(c,a,P,k,id){
  const age=a.t-a.masksT, on=age>2.5+hsh(id*5.3)*3 && a.mood[id]!==6;
  const top=-.95/k, sw=Math.sin(a.t*3+id)*Math.max(0,1-age/6)*.05;
  c.save();c.scale(k,k);
  const fx=on?P.hd[0]+.06:.32+sw, fy=on?P.hd[1]+.04:Math.min(-.2,top+Math.min(1,age*2)*.55);
  c.strokeStyle='#d8dde0';c.lineWidth=.012;c.beginPath();c.moveTo(.3,top);c.quadraticCurveTo(.3+sw,(top+fy)/2,fx,fy-.03);c.stroke();
  c.fillStyle='#f2c230';c.beginPath();c.ellipse(fx,fy,.035,.045,0,0,7);c.fill();
  c.strokeStyle='#e9e2c9';c.lineWidth=.008;c.beginPath();c.ellipse(fx,fy+.06,.03,.02,0,0,7);c.stroke();
  c.restore();
}
export const REST=joints.map(j=>j[0]);

// the fold-down tray with the laptop's lower half, drawn behind the arms
function prop(c,L,P,act,t,id){
  const W0=P.w[0], W1=P.w[1];
  const rr=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h);};
  switch(act){
    case 0: { // open book between the hands
      const cx=(W0[0]+W1[0])/2+.03, cy=(W0[1]+W1[1])/2-.03, col=['#7a2f2a','#2c4f7a','#2f6a4a','#c9a23a'][id%4];
      c.save();c.translate(cx,cy);c.rotate(-.9);
      rr(-.075,-.055,.15,.11,col); rr(-.068,-.05,.065,.1,'#f3eee2'); rr(.003,-.05,.065,.1,'#ebe5d6');
      c.fillStyle='rgba(60,60,60,.35)';for(let k=0;k<5;k++){c.fillRect(-.06,-.038+k*.018,.05,.004);c.fillRect(.01,-.038+k*.018,.05,.004);}
      c.restore();break;
    }
    case 1: { // phone with a lit screen
      c.save();c.translate(W1[0]+.02,W1[1]-.02);c.rotate(-1.1);
      rr(-.022,-.04,.044,.08,'#1b1e22'); rr(-.018,-.034,.036,.068,'#7fb7e8');
      c.fillStyle='rgba(255,255,255,.5)';c.fillRect(-.014,-.03,.028,.012);
      c.restore();break;
    }
    case 2: { // travel pillow round the neck
      c.strokeStyle=['#6b4f9a','#3f7f8f','#9a5a3a'][id%3];c.lineWidth=.05;c.lineCap='round';
      c.beginPath();c.moveTo(P.top[0]-.04,P.top[1]-.06);c.quadraticCurveTo(P.top[0]+.02,P.top[1]+.04,P.top[0]+.08,P.top[1]-.02);c.stroke();break;
    }
    case 3: { // paper cup in the near hand
      c.save();c.translate(W1[0]+.02,W1[1]-.03);
      c.fillStyle='#f4f1ea';c.beginPath();c.moveTo(-.022,-.05);c.lineTo(.022,-.05);c.lineTo(.016,.03);c.lineTo(-.016,.03);c.fill();
      rr(-.022,-.05,.044,.008,'#c9bfa9');rr(-.02,-.02,.04,.02,'#2f6aa8');
      c.restore();break;
    }
    case 6: { // laptop screen tilted up, lit
      const lx=Math.min(W0[0],W1[0])-.03, ly=Math.max(W0[1],W1[1])+.015;
      rr(lx,ly,.26,.022,'#5b636c'); rr(lx+.03,ly-.008,.19,.01,'#3a4048');
      c.save();c.translate(lx+.25,ly);c.rotate(-1.78);
      rr(0,-.012,.19,.014,'#2b3036');rr(.012,-.008,.166,.006,'#9fc6e6');
      c.restore();break;
    }
    case 8: { // meal tray with a hot dish, bread and a cup; the fork is in the near hand
      const x=.2,y=P.p[1]-.17; rr(x,y,.34,.018,'#8f9aa0'); rr(x+.02,y-.02,.13,.02,'#e9ecec'); rr(x+.03,y-.034,.1,.016,'#c7793a'); rr(x+.05,y-.042,.05,.01,'#6d9a4c');
      rr(x+.18,y-.025,.05,.025,'#d8a45c'); rr(x+.26,y-.05,.036,.05,'#f4f1ea'); c.strokeStyle='#dfe5e7';c.lineWidth=.008;c.beginPath();c.moveTo(W1[0]+.02,W1[1]);c.lineTo(W1[0]+.085,W1[1]+.012);c.stroke();break; }
    case 9: { // newspaper
      c.save();c.translate((W0[0]+W1[0])/2+.05,(W0[1]+W1[1])/2-.08);c.rotate(-.28);
      c.fillStyle='#e9e4d6';c.beginPath();c.moveTo(-.05,-.15);c.lineTo(.09,-.17);c.lineTo(.1,.13);c.lineTo(-.04,.15);c.fill();
      c.fillStyle='rgba(40,40,44,.75)';c.fillRect(-.03,-.135,.1,.018);c.fillStyle='rgba(60,60,66,.4)';for(let k=0;k<9;k++){c.fillRect(-.032,-.1+k*.025,.05,.006);if(k>3)c.fillRect(.03,-.1+k*.025,.05,.006);}
      c.fillStyle='rgba(70,86,100,.6)';c.fillRect(.028,-.1,.052,.075);c.restore();break; }
    case 10: { // handheld game
      c.save();c.translate((W0[0]+W1[0])/2+.03,(W0[1]+W1[1])/2-.02);c.rotate(-.7);
      c.fillStyle='#d8433a';c.beginPath();c.roundRect(-.075,-.035,.15,.07,.018);c.fill();rr(-.045,-.027,.09,.052,Math.sin(t*6+id)>0?'#8fe0c0':'#9cc7f2');c.restore();break; }
    case 11: { // phone held up to the window
      c.save();c.translate(W1[0]+.03,W1[1]-.05);c.rotate(.1);rr(-.012,-.05,.024,.1,'#1b1e22');rr(-.02,-.044,.01,.088,'#a8cbe6');c.restore();break; }
    case 7: { // over-ear headphones
      const h=P.hd,r=L.hr;c.save();c.translate(h[0],h[1]);c.rotate(P.ha);
      c.strokeStyle='#22262b';c.lineWidth=.022;c.beginPath();c.arc(0,-.01,r*1.08,Math.PI*1.05,Math.PI*1.95);c.stroke();
      c.fillStyle='#2e333a';c.beginPath();c.ellipse(-.01,.0,.032,.042,0,0,6.283);c.fill();
      c.fillStyle='#d8433a';c.beginPath();c.ellipse(-.01,.0,.012,.018,0,0,6.283);c.fill();
      c.restore();break;
    }
  }
}
