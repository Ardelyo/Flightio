// Coordinates in metres from the exit. Absolute simulation time keeps
// approach, hoist and departure identical when scrubbing a recording.
export function smooth(x){
  const v=Math.max(0,Math.min(1,x));
  return v*v*(3-2*v);
}
export function airlift(a){
  const t=a.t-a.evacStart, r=a.rescue;
  const site=(a.ditched?5:r.staging)+Math.max(0,r.order.length-1)*.56;
  const arrival=Math.max(11,site/1.25+2);
  const lift=smooth((t-arrival)/6);
  const away=smooth((t-arrival-7)/9);
  const approach=1-smooth(t/7);
  const offset=65*approach+95*away;
  const x=site+offset+.12*Math.sin(t*1.8);
  const height=9+12*approach+22*away+.14*Math.sin(t*2);
  const lower=smooth((t-6)/4)*(1-lift);
  return {t,x,height,site,lift,lower,away,arrival};
}

export function drawHelicopter(c,a,h,baseY){
  if(h.away>=1) return;
  const {x,height,t,site,lower}=h, y=baseY-height;
  const red='#e33d22', white='#ecf1ef', navy='#182f40', metal='#798c94';
  const rect=(color,...args)=>{c.fillStyle=color;c.fillRect(...args)};
  const oval=(color,u,v,w,r)=>{
    c.fillStyle=color;c.beginPath();c.ellipse(u,v,w,r,0,0,Math.PI*2);c.fill();
  };
  function shape(col,...pts){
    c.fillStyle=col;c.beginPath();
    for(let i=0;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);
    c.closePath();c.fill();
  }
  function line(col,width,...pts){
    c.strokeStyle=col;c.lineWidth=width;c.beginPath();
    for(let i=0;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);
    c.stroke();
  }
  c.save();
  const wash=smooth((15-height)/6);
  oval('rgba(10,26,34,'+(.22*wash)+')',x,baseY,4.8,.22);
  if(a.fx.enabled && wash){
    const light=c.createLinearGradient(0,y,0,baseY);
    light.addColorStop(0,'#fff7c646');light.addColorStop(1,'#fff7c608');
    shape(light,x-2.6,y+.65,x-2.3,y+.65,site+2,baseY,site-2,baseY);
    for(let i=0;i<44;i++){
      const p=(t*.88+i*.618)%1, d=i%2?1:-1;
      const u=x+d*(1+6*p), v=baseY-.08-Math.sin(Math.PI*p)*(.18+.48*Math.sin(i)**2);
      c.globalAlpha=wash*(1-p)*.62;
      line(a.ditched?'#eefbff':'#c8bba4',.035,u,v,u+d*.56,v-.06*Math.cos(i));
    }
    c.globalAlpha=1;
  }
  if(lower>0 && a.people && a.rescue.order.length){
    const u=x+(site-x)*lower, v=y+(height-(a.ditched?1.05:1.23))*lower;
    line('#16252d',.048,x,-1+y,x-.25,y-.94,u,v);
    line('#f2d775',.017,x-.25,y-.94,u,v);
    oval('#f3a825',u,v,.085,.105);
    line('#ff952c',.055,u-.2,v+.36,u,v,u+.2,v+.36);
  }
  c.translate(x,y);
  c.rotate(.055*Math.sin(t*.8)*(1-wash)+.012*Math.sin(t*1.4));
  // Tail boom and stabilizer.
  shape(white,1,-.62,6.7,-1.08,7,-.78,1,.38);
  shape(red,4,-.84,6.35,-1.06,6.8,-2.55,7.45,-2.55,7.12,-.26,6.72,-.24,6.38,-.7,4,-.23);
  shape(navy,6.76,-2.38,7.42,-2.38,7.4,-2.18,6.7,-2.18);
  for(let i=0;i<3;i++)rect(white,5.15+i*.29,-.95,.12,.36);
  oval('#18324850',6.88,-1.16,.94,.94);
  c.save();c.translate(6.88,-1.16);c.rotate(t*88);
  for(let i=0;i<4;i++){c.rotate(Math.PI/2);rect(navy,0,-.054,.93,.108);rect('#ffc632',.78,-.054,.15,.108)}
  c.restore();oval(metal,6.88,-1.16,.15,.15);
  // Skids, gearbox, twin exhausts and main rotor.
  for(const u of [-1.6,1])line(navy,.104,u,.6,u+.28,1.29);
  line('#27333b',.13,-2.54,1.1,-2.24,1.31,2.05,1.31);
  rect(metal,-.25,-1.83,.19,.76);
  rect(navy,-.43,-1.88,.57,.16);
  oval('#34475156',-.1,-1.85,6.65,.116);
  for(let i=0;i<2;i++){
    const span=6.62*Math.cos(32*t+i*Math.PI/2);
    line('#1e313c',.06,-span-.1,-1.88,span-.1,-1.88);
    for(const d of [-1,1])line('#ffcc52',.077,d*span*.93-.1,-1.88,d*span-.1,-1.88);
  }
  shape(red,-1.58,-.68,-.81,-1.36,1.31,-1.36,2.18,-.66);
  rect(navy,1.15,-1.24,.75,.32);
  for(let i=0;i<7;i++)rect(navy,-.68+i*.15,-1.23,.085,.23);
  // Moulded lower hull and cockpit glazing.
  const g=c.createLinearGradient(0,-1,0,.97);
  g.addColorStop(0,'#ffffff');g.addColorStop(.67,'#e4ebec');g.addColorStop(1,'#788891');
  c.beginPath();c.moveTo(-3.18,.18);c.quadraticCurveTo(-2.56,-.95,-1.58,-.95);
  c.lineTo(1.73,-.95);c.lineTo(2.83,-.34);c.lineTo(2.05,.54);
  c.quadraticCurveTo(1.7,.99,-1.31,.93);c.quadraticCurveTo(-3.5,.83,-3.18,.18);c.fillStyle=g;c.fill();
  shape(red,-3.15,.3,2.2,.3,1.85,.68,-2.61,.68);
  shape(navy,-3.02,.09,-2.43,-.57,-1.91,-.78,-2.12,.1);
  shape('#264958',-1.97,.09,-1.76,-.79,-.97,-.79,-.97,.08);
  line('#85b2c6',.055,-2.79,-.04,-2.36,-.5,-2.08,-.62);
  rect(navy,.99,-.73,.78,.71);rect('#53778a',1.05,-.67,.66,.2);
  rect('#293b44',-.8,-.82,1.59,1.56);
  rect('#101e28',-.66,-.68,1.36,1.31);
  if(a.people){
    oval('#ffbc51',.43,-.37,.16,.19);rect(navy,.27,-.4,.2,.09);
    rect('#f46f2b',.26,-.19,.34,.76);rect('#f9ee80',.26,.06,.34,.09);
  }
  rect('#ffb522',-.82,.65,1.63,.085);
  rect('#ad2719',-.83,-.94,1.73,.13);
  rect(white,1.96,-.43,.53,.53);rect(navy,2.15,-.38,.15,.43);rect(navy,2.01,-.24,.43,.15);
  oval('#ffeac4',-2.51,.72,.15,.1);
  oval(a.fx.enabled && Math.sin(6*t)>.64?'#fff9ac':'#b4201a',7.08,-2.58,.13,.08);
  c.restore();
}
