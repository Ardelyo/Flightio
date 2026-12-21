// Articulated, lap-belt restrained figures. The seat is a moving reference
// frame, so a sudden change in floor velocity drives angular momentum.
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
    if(bay.dead) continue;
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
}

const shirts=['#2bafaf','#e68542','#dce3e6','#6093db','#e7b04a','#bb7cae'];
const skins=['#b9764e','#edbc91','#905a41','#d49b78'];
const hair=['#332726','#684631','#27272a','#3e2e2a','#b77942'];
export function drawOccupant(c,a,id,w,size,outside=null){
  const k=id*joints.length,q=a.pose;
  const skin=skins[id%4], shirt=shirts[id%6], dark=hair[id%5];
  c.save(); c.translate(w*.38,-.06); c.scale(size,size); c.lineCap='round';
  const line=(color,width,x,y,u,v)=>{
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
  };
  const oval=(color,x,y,rx,ry)=>{
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fill();
  };
  const stand=outside?.stand??0, stride=outside?.stride??0;
  const spine=outside ? .07+.08*(1-stand) : q[k], hip=-.36-.24*stand;
  const sx=Math.sin(spine)*.38, sy=hip-Math.cos(spine)*.38;
  for(const side of [0,1]){
    const step=side?stride:-stride;
    const thigh=outside?stand*(1.49-.39*step):q[k+6+2*side];
    const shin=outside ? .92*(1-stand)+stand*(.32*step-.09):q[k+7+2*side];
    const kneeX=.275*Math.cos(thigh),kneeY=hip+.275*Math.sin(thigh);
    const footX=kneeX+.275*Math.sin(shin),footY=Math.min(-.058,kneeY+.275*Math.cos(shin));
    const jeans=side?'#466280':'#203249';
    line(jeans,.122,0,hip,kneeX,kneeY);
    line(jeans,.098,kneeX,kneeY,footX,footY);
    line('#121b29',.078,footX-.02,footY,footX+.09,footY+.012);
    line('#c5cacc',.016,footX-.04,footY+.035,footX+.111,footY+.045);
  }
  const arm=side=>{
    const shoulder=outside ? .35-.3*stand+(side?-1:1)*stride*.42 : q[k+2+side*2];
    const elbow=shoulder+(outside ? .37+.75*(1-stand) : q[k+3+side*2]);
    const ex=sx+Math.sin(shoulder)*.192,ey=sy+Math.cos(shoulder)*.192;
    const hx=ex+Math.sin(elbow)*.19,hy=ey+Math.cos(elbow)*.19;
    line(side?shirt:'#263f54',.1,sx,sy,ex,ey);
    line(side?skin:'#995e45',.064,ex,ey,hx,hy);
    oval(skin,hx,hy,.044,.033);
  };
  arm(0);
  line('#182331',.225,0,hip,sx,sy);
  line(shirt,.20,.008,hip,sx+.008,sy);
  if(!outside || outside.harness){
  line('#112534',.045,-.075,hip-.036,.088,hip+.005);
  c.fillStyle='#e4e7df';c.fillRect(.038,hip-.03,.046,.04);
  line('#203542',.032,-.115,-.75,.062,hip-.015);
  line('#b5c0cb',.009,-.111,-.75,.068,hip-.015);
  }
  c.save();c.translate(sx,sy);c.rotate(spine+(outside?.tilt??q[k+1]));
  line(skin,.083,0,-.03,0,-.114);
  oval(skin,.012,-.16,.091,.116);
  oval(skin,.1,-.145,.022,.018);
  oval(dark,0,-.218,.096,.069);
  oval(dark,-.06,-.171,.039,.072);
  oval(skin,-.035,-.153,.021,.026);
  const mood=a.mood[id];
  if(mood===3 || Math.sin(a.t*1.9+id*5)>.995) line(dark,.011,.056,-.17,.083,-.17);
  else oval('#222b36',.071,-.169,.011,mood ? .015 : .009);
  line(dark,.011,.049,mood?-.21:-.199,.085,-.195);
  if(mood===3 || mood===1) oval('#673932',.081,-.11,.016,.019);
  else line('#753d36',.009,.059,-.106,.089,-.112);
  if(id%4===1)line(dark,.045,-.082,-.214,-.115,-.117);
  c.restore();
  arm(1);
  c.restore();
}
