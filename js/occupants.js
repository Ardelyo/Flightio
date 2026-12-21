// Articulated, lap-belt restrained figures. The seat is a moving reference
// frame, so a sudden change in floor velocity drives angular momentum.
import {look,figure,seated} from './people.js';
import {eject,stepDolls} from './dolls.js';
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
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
    return {rest,goal:new Float32Array(rest),fear:0,shock:0,smoke:0,phase:i*2.4,omega:new Float32Array(joints.length),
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
    const danger=Math.max(r.shock,imminent?1:0,a.dead ? .5 : 0,a.stall ? .45 : 0,r.smoke);
    r.fear+=(danger-r.fear)*dt*(danger>r.fear?6/(1+i%4):.48);
  }
}
function gesture(a,i,r){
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
  g[0]+=breath*(.012+.026*r.fear);
  g[1]+=.09*Math.sin(phase*.48);
  if(mode===1){g[0]+=.17;g[1]+=.19*breath;g[4]=.62;g[5]=1.65;}
  if(mode===2){g[0]=.61+.14*Math.sin(i*4);g[1]=.42+.1*breath;g[2]=g[4]=1.26;g[3]=g[5]=2.18;g[6]=g[8]=-.22;}
  if(mode===3){g[0]=.36+.11*breath;g[1]=.29;g[4]=1.26;g[5]=2.26;g[3]=1.7;}
  if(mode===4){g[0]=.38;g[1]=-.28;g[4]=1.27;g[5]=.48+.19*breath;}
}

export function stepRigs(a,dt){
  perceive(a,dt);
  for(let i=0;i<a.seats.length;i++){
    const bay=a.seats[i], rig=a.rigs[i];
    if(bay.dead){
      // thrown clear when the bay breaks open, unless already outside
      const out=a.rescue?.order.indexOf(i);
      if(!rig.out && !(out>=0 && a.t-a.evacStart>=a.rescue.departures[out])){rig.out=true;eject(a,bay,i,a.pose);}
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
    const forward=clamp(ax*cs+ay*sn,-320,320);
    const down=clamp(ax*sn-ay*cs-9.81,-220,220);
    if(Math.hypot(forward,down)>29) rig.shock=1;
    // a deceleration this violent is not survivable even with the seat intact
    if(Math.hypot(forward,down)>370) rig.fatal=true;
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
  stepDolls(a,dt);
}

// The same character model (people.js) is used in the seat, on the slide
// and outside, so a passenger keeps their look through the whole sequence.
export function drawOccupant(c,a,id,w,size){
  const L=look(id);
  c.save(); c.translate(w*.38,-.06-.36*size);
  const gone=a.mood[id]===6;
  const o=gone ? {mood:2,t:a.t,eyes:0,wounds:a.blood!==false ? [[2,.75,id*7],[1,.6,id*7+1],[9,.5,id*7+2],[3,.4,id*7+3]] : null}
    : {mood:a.mood[id],t:a.t,eyes:Math.sin(a.t*1.3+L.phase*3)>.985?0:1};
  figure(c,L,seated(a.pose,id*joints.length),size,1,o);
  c.restore();
}
export const REST=joints.map(j=>j[0]);
