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
  a.pose=new Float32Array(count*joints.length);
  a.rigs=a.seats.map((bay,i)=>{
    const [l,r]=bay.n;
    const rest=joints.map(([v],k)=>v+.028*Math.sin(3*i+5*k));
    a.pose.set(rest,i*joints.length);
    return {rest,omega:new Float32Array(joints.length),
      vx:.6*l.vx+.4*r.vx,vy:.6*l.vy+.4*r.vy,spin:0};
  });
}
export function stepRigs(a,dt){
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
      const target=rig.rest[k];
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
export function drawOccupant(c,a,id,w,size){
  const k=id*joints.length,q=a.pose;
  const skin=skins[id%4], shirt=shirts[id%6], dark=hair[id%5];
  c.save(); c.translate(w*.38,-.06); c.scale(size,size); c.lineCap='round';
  const line=(color,width,x,y,u,v)=>{
    c.strokeStyle=color;c.lineWidth=width;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
  };
  const oval=(color,x,y,rx,ry)=>{
    c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fill();
  };
  const spine=q[k], hip=-.36;
  const sx=Math.sin(spine)*.38, sy=hip-Math.cos(spine)*.38;
  for(const side of [0,1]){
    const thigh=q[k+6+2*side], shin=q[k+7+2*side];
    const kneeX=.275*Math.cos(thigh),kneeY=hip+.275*Math.sin(thigh);
    const footX=kneeX+.275*Math.sin(shin),footY=Math.min(-.058,kneeY+.275*Math.cos(shin));
    const jeans=side?'#466280':'#203249';
    line(jeans,.122,0,hip,kneeX,kneeY);
    line(jeans,.098,kneeX,kneeY,footX,footY);
    line('#121b29',.078,footX-.02,footY,footX+.09,footY+.012);
    line('#c5cacc',.016,footX-.04,footY+.035,footX+.111,footY+.045);
  }
  const arm=side=>{
    const shoulder=q[k+2+side*2],elbow=q[k+3+side*2]+shoulder;
    const ex=sx+Math.sin(shoulder)*.192,ey=sy+Math.cos(shoulder)*.192;
    const hx=ex+Math.sin(elbow)*.19,hy=ey+Math.cos(elbow)*.19;
    line(side?shirt:'#263f54',.1,sx,sy,ex,ey);
    line(side?skin:'#995e45',.064,ex,ey,hx,hy);
    oval(skin,hx,hy,.044,.033);
  };
  arm(0);
  line('#182331',.225,0,hip,sx,sy);
  line(shirt,.20,.008,hip,sx+.008,sy);
  line('#112534',.045,-.075,hip-.036,.088,hip+.005);
  c.fillStyle='#e4e7df';c.fillRect(.038,hip-.03,.046,.04);
  line('#203542',.032,-.115,-.75,.062,hip-.015);
  line('#b5c0cb',.009,-.111,-.75,.068,hip-.015);
  arm(1);
  c.translate(sx,sy);c.rotate(spine+q[k+1]);
  line(skin,.083,0,-.03,0,-.114);
  oval(skin,.012,-.16,.091,.116);
  oval(skin,.1,-.145,.022,.018);
  oval(dark,0,-.218,.096,.069);
  oval(dark,-.06,-.171,.039,.072);
  oval(skin,-.035,-.153,.021,.026);
  oval('#222b36',.071,-.169,.01,.009);
  if(id%4===1)line(dark,.045,-.082,-.214,-.115,-.117);
  c.restore();
}
