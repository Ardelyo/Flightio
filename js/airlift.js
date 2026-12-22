// Coordinates in metres from the exit. Absolute simulation time keeps
// approach, hoist and departure identical when scrubbing a recording.
import {look,figure,rig,kneel,sitGround} from './people.js';
import {bodySize} from './dolls.js';
import {glide} from './ease.js';
export function smooth(x){
  const v=Math.max(0,Math.min(1,x));
  return v*v*(3-2*v);
}
// spacing of the waiting line: rafts are crowded, open ground is not
export const spacing=a=>a.ditched?.44:.74;
export function airlift(a,at=a.t){
  const t=at-a.evacStart, r=a.rescue;
  const site=(a.ditched?5:r.staging)+Math.max(0,r.order.length-1)*spacing(a);
  // the pickup waits for the first one out, who has to get up and walk to the door
  const arrival=Math.max(11.5,(r.departures?.[0]??0)+6+site/1.3);
  const lift=smooth((t-arrival)/6);
  const away=smooth((t-arrival-7)/9);
  // flies in from out of sight and brakes to a hover; leaves gathering speed
  const left=1-Math.min(1,t/8), gone=Math.max(0,t-arrival-7);
  const offset=240*left**2.4+3.1*gone*gone;
  const x=site+offset+.12*Math.sin(t*1.8);
  const height=9+26*left**1.6+22*away+.14*Math.sin(t*2);
  const down=smooth((t-7)/3), lower=down*(1-lift);
  // nose -x on the way in; it yaws round after the pickup and leaves nose first
  const turn=smooth((t-arrival-5.6)/2.8);
  return {t,x,height,site,lift,lower,down,away,arrival,turn};
}

const TAU=Math.PI*2;
function seatedPose(t,reach){
  const R=rig();
  R.th=[1.5,1.42];R.sn=[.18,.1];R.ft=[-.05,-.1];
  R.sp=.12+.015*Math.sin(t*1.3);R.nk=.08*Math.sin(t*.4);
  R.ua=[1.05+.04*Math.sin(t*2.1),.95+reach];R.fa=[1.3,1.2+reach];
  R.y=-.36;
  return R;
}

export function drawHelicopter(c,a,h,baseY,rescued){
  if(h.away>=1) return;
  const {x,height,t,site,lower,lift,turn}=h, y=baseY-height;
  const red='#e33d22', white='#ecf1ef', navy='#182f40', metal='#798c94';
  const rect=(color,...args)=>{c.fillStyle=color;c.fillRect(...args)};
  const oval=(color,u,v,w,r,rot=0)=>{
    c.fillStyle=color;c.beginPath();c.ellipse(u,v,w,r,rot,0,TAU);c.fill();
  };
  function path(...pts){c.beginPath();for(let i=0;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);c.closePath();}
  function shape(col,...pts){c.fillStyle=col;path(...pts);c.fill();}
  function line(col,width,...pts){
    c.strokeStyle=col;c.lineWidth=width;c.beginPath();
    for(let i=0;i<pts.length;i+=2)c.lineTo(pts[i],pts[i+1]);
    c.stroke();
  }
  const fx=a.fx.enabled, S=bodySize(a);
  // velocity and acceleration from the scripted path give the attitude
  const P0=airlift(a,a.t-.25), P1=airlift(a,a.t+.25);
  const vx=(P1.x-P0.x)/.5, ax=(P1.x-2*x+P0.x)/(.25*.25);
  const facing=Math.cos(Math.PI*turn);            // 1: nose -x, -1: nose +x
  const dir=facing>=0?1:-1, fwd=-vx*dir, acc=-ax*dir;
  const pitch=Math.max(-.32,Math.min(.3,-.011*fwd-.035*acc));
  const bank=Math.sin(Math.PI*turn);               // body seen end-on mid turn
  c.save();
  const wash=smooth((15-height)/6);
  // ---- rotor wash on the surface below
  oval('rgba(10,26,34,'+(.22*wash)+')',x,baseY,4.8,.22);
  if(fx && wash>0){
    if(a.ditched){
      // expanding ripple rings, a disc of spray and blown spindrift
      c.lineWidth=.05;
      for(let i=0;i<5;i++){
        const p=(t*.7+i/5)%1, r=1.2+8*p;
        c.strokeStyle=`rgba(236,248,255,${wash*.55*(1-p)})`;
        c.beginPath();c.ellipse(x,baseY+.05,r,.18+.12*p,0,0,TAU);c.stroke();
      }
      for(let i=0;i<18;i++){
        const p=(t*.55+i*.137)%1, d=i%2?1:-1, u=x+d*(1.5+7.5*p), v=baseY-.1-.9*Math.sin(Math.PI*p)*(.5+.5*Math.sin(i*2.1)**2);
        const g=c.createRadialGradient(u,v,0,u,v,.5+1.3*p);
        g.addColorStop(0,`rgba(240,250,255,${.42*wash*(1-p)})`);g.addColorStop(1,'rgba(240,250,255,0)');
        c.fillStyle=g;c.fillRect(u-2,v-2,4,4);
      }
    } else {
      // grass combed flat away from the centre and dust rolling outwards
      c.lineCap='round';
      for(let i=-16;i<=16;i++){
        if(!i) continue;
        const u=x+i*.42, d=Math.sign(i), k=Math.max(0,1-Math.abs(i)/16)*wash;
        const lean=d*(.12+.5*k)+.06*Math.sin(t*14+i);
        line('#5d7a3a',.035,u,baseY,u+lean*.36,baseY-.3*(1-.6*k));
      }
      for(let i=0;i<14;i++){
        const p=(t*.62+i*.173)%1, d=i%2?1:-1, u=x+d*(1+7*p), v=baseY-.15-.8*p*(.4+.6*Math.sin(i*1.7)**2);
        const g=c.createRadialGradient(u,v,0,u,v,.35+1.1*p);
        g.addColorStop(0,`rgba(196,180,150,${.33*wash*(1-p)})`);g.addColorStop(1,'rgba(196,180,150,0)');
        c.fillStyle=g;c.fillRect(u-1.6,v-1.6,3.2,3.2);
      }
    }
    for(let i=0;i<44;i++){
      const p=(t*.88+i*.618)%1, d=i%2?1:-1;
      const u=x+d*(1+6*p), v=baseY-.08-Math.sin(Math.PI*p)*(.18+.48*Math.sin(i)**2);
      c.globalAlpha=wash*(1-p)*.62;
      line(a.ditched?'#eefbff':'#c8bba4',.035,u,v,u+d*.56,v-.06*Math.cos(i));
    }
    c.globalAlpha=1;
  }
  // ---- searchlight cone, aimed at the pickup point
  const sky=a.world, lamp=sky.tod===2?1:sky.tod===1||sky.weather==='fog'||sky.weather==='rain'?.45:0; // no beam in daylight
  if(fx && lamp && h.away<.6){
    const lx=x-2.5*facing, ly=y+.7, tx=lift>0?site:site+.3*Math.sin(t*.7);
    // nested faint cones: the edge fades instead of ending in a line
    const light=c.createLinearGradient(0,ly,0,baseY);
    light.addColorStop(0,lamp===1?'#fff7c655':'#fff7c61c');light.addColorStop(1,lamp===1?'#fff7c612':'#fff7c604');
    c.globalAlpha=lamp;
    for(let k=1;k<=6;k++)shape(light,lx-.03*k,ly,lx+.03*k,ly,tx+.42*k,baseY,tx-.42*k,baseY);
    const pool=c.createRadialGradient(tx,baseY,0,tx,baseY,2.4);
    pool.addColorStop(0,'#fff6c63a');pool.addColorStop(1,'#fff6c600');
    c.fillStyle=pool;c.fillRect(tx-2.4,baseY-.5,4.8,1);
    c.globalAlpha=1;
  }
  c.translate(x,y);
  c.rotate(pitch*dir+.012*Math.sin(t*1.4));
  c.scale(facing>=0?Math.max(.08,facing):Math.min(-.08,facing),1);
  // ---- tail boom, fin, stabilizer and tail rotor
  shape(white,1,-.62,6.7,-1.08,7,-.78,1,.38);
  shape(red,4,-.84,6.35,-1.06,6.8,-2.55,7.45,-2.55,7.12,-.26,6.72,-.24,6.38,-.7,4,-.23);
  shape(navy,6.76,-2.38,7.42,-2.38,7.4,-2.18,6.7,-2.18);
  shape(navy,4.7,-.42,5.9,-.46,5.95,-.3,4.7,-.28);           // horizontal stabilizer
  for(let i=0;i<3;i++)rect(white,5.15+i*.29,-.95,.12,.36);
  line('#9aa6ad',.03,1.4,-.6,6.4,-.98);                      // tail rotor drive cover seam
  oval('#18324838',6.88,-1.16,.94,.94);
  c.save();c.translate(6.88,-1.16);c.rotate(t*88);
  for(let i=0;i<4;i++){c.rotate(Math.PI/2);rect(navy,0,-.054,.93,.108);rect('#ffc632',.78,-.054,.15,.108)}
  c.restore();oval(metal,6.88,-1.16,.15,.15);oval('#3a4a52',6.88,-1.16,.07,.07);
  // ---- skids and steps
  for(const u of [-1.6,1])line(navy,.104,u,.6,u+.28,1.29);
  line('#27333b',.13,-2.54,1.1,-2.24,1.31,2.05,1.31);
  line('#27333b',.13,-2.54,1.1,-2.75,.95);
  rect('#3c4a52',-.95,.9,.55,.06);
  // ---- engine deck, intakes, exhausts and rotor head
  shape(red,-1.58,-.68,-.81,-1.36,1.31,-1.36,2.18,-.66);
  shape('#c32e1a',-.7,-1.36,1.2,-1.36,1.28,-1.2,-.78,-1.2);
  rect(navy,1.15,-1.24,.75,.32);
  for(let i=0;i<7;i++)rect(navy,-.68+i*.15,-1.23,.085,.23);
  shape('#33393d',1.9,-1.2,2.42,-1.06,2.38,-.86,1.86,-.94);   // exhaust stack
  if(fx){
    for(let i=0;i<4;i++){
      const p=(t*1.6+i/4)%1;
      oval(`rgba(120,128,134,${.18*(1-p)})`,2.6+p*1.8,-1.05-p*.3,.12+.35*p,.08+.2*p);
    }
  }
  rect(metal,-.25,-1.83,.19,.76);
  rect(navy,-.43,-1.88,.57,.16);
  rect('#5f727c',-.34,-1.72,.37,.06);                        // swashplate
  // rotor disc: a blurred ellipse, then the blades as streaks with their tips
  const disc=c.createLinearGradient(-6.7,0,6.7,0);
  disc.addColorStop(0,'#2a3c4600');disc.addColorStop(.1,'#2a3c4630');disc.addColorStop(.5,'#2a3c4618');
  disc.addColorStop(.9,'#2a3c4630');disc.addColorStop(1,'#2a3c4600');
  oval(disc,-.1,-1.85,6.7,.18);
  for(let i=0;i<4;i++){
    const ph=32*t+i*Math.PI/2, span=6.62*Math.cos(ph), depth=.1*Math.sin(ph);
    line('#1e313c',.06,-.1,-1.88,span-.1,-1.88+depth);
    line('#ffcc52',.077,span*.93-.1,-1.88+depth*.93,span-.1,-1.88+depth);
  }
  oval('#24343c',-.15,-1.92,.22,.09);
  // ---- lower hull
  const g=c.createLinearGradient(0,-1,0,.97);
  g.addColorStop(0,'#ffffff');g.addColorStop(.67,'#e4ebec');g.addColorStop(1,'#788891');
  c.beginPath();c.moveTo(-3.18,.18);c.quadraticCurveTo(-2.56,-.95,-1.58,-.95);
  c.lineTo(1.73,-.95);c.lineTo(2.83,-.34);c.lineTo(2.05,.54);
  c.quadraticCurveTo(1.7,.99,-1.31,.93);c.quadraticCurveTo(-3.5,.83,-3.18,.18);c.fillStyle=g;c.fill();
  shape(red,-3.15,.3,2.2,.3,1.85,.68,-2.61,.68);
  // ---- cockpit: interior, two pilots, then the glazing over them
  const screen=()=>path(-3.02,.09,-2.43,-.57,-1.91,-.78,-1.0,-.79,-.97,.08);
  c.save();screen();c.fillStyle='#16242e';c.fill();c.clip();
  rect('#283740',-2.9,-.1,.8,.25);                             // instrument panel
  for(let i=0;i<4;i++)rect(i%2?'#6fd1a0':'#f2b35a',-2.82+i*.17,-.06,.09,.06);
  if(a.people){
    for(const [role,u,reach] of [['hfo',-1.25,.15],['hpilot',-1.62,-.05]]){
      const L=look(role);
      c.save();c.translate(u,.62);
      const R=seatedPose(t+L.phase,reach);
      if(role==='hpilot') R.nk+= .25*smooth((15-height)/6)*(lower>0?1:0);   // looks down at the hoist
      figure(c,L,R,S,-1,{t,mood:0});
      c.restore();
    }
  }
  c.restore();
  c.save();screen();
  const glass=c.createLinearGradient(-3,-.8,-1,.1);
  glass.addColorStop(0,'#9fd0e866');glass.addColorStop(.45,'#4b86a033');glass.addColorStop(1,'#1a3a4a55');
  c.fillStyle=glass;c.fill();c.restore();
  line('#85b2c6',.055,-2.79,-.04,-2.36,-.5,-2.08,-.62);
  line(navy,.06,-1.97,.09,-1.86,-.79);                      // windscreen pillar
  line(navy,.05,-3.02,.09,-.97,.09);
  // ---- cabin: sliding door, interior, hoist operator and the rescued
  const open=smooth((t-5.8)/1.2)*(1-smooth((t-h.arrival-6.4)/1.2));
  rect('#293b44',-.8,-.82,1.59,1.56);
  c.save();c.beginPath();c.rect(-.75,-.77,1.49,1.46);c.clip();
  const cab=c.createLinearGradient(0,-.77,0,.7);
  cab.addColorStop(0,'#2a3a44');cab.addColorStop(1,'#0e1820');
  c.fillStyle=cab;c.fillRect(-.75,-.77,1.49,1.46);
  rect('#3a4b55',-.75,.6,1.49,.09);                          // floor
  rect('#43535c',.35,-.1,.3,.7);rect('#e8692a',.37,-.12,.26,.12); // seat with a red headrest
  rect('#c8d0d4',-.7,-.72,1.39,.04);                         // ceiling light strip
  rect('#d1452a',-.62,-.55,.2,.28);                          // first-aid pack
  if(a.people){
    // carried in rescue coordinates, so people swing in from the hoist without a break
    const ride=(key,L,R,u,face,o)=>{
      const q=glide(a,key,h.world({x:x+u,y:y+.67,face,R}),t+a.evacStart,h.world({x,y}).at), p=h.local(q);
      c.save();c.translate(p.x-x,p.y-y);figure(c,L,q.R,S,p.face,o);c.restore();
    };
    const W=look('winch');
    // the winchman waits by the door in harness, and sits there again with the first evacuee
    if(h.down<=0 || lift>=.97 || h.away>0) ride('winch',W,kneel(W,t,.3),.45,-1,{t,harness:1});
    if(rescued && (lift>=.97 || h.away>0)) ride('p'+rescued.id,rescued.L,sitGround(rescued.L,t),-.35,1,{t,mood:0,harness:lift<1,blanket:smooth((t-h.arrival-6.5)/.8)});
    // the hoist operator kneels at the sill, hand on the cable, looking down
    const C=look('chief'), R=kneel(C,t,1);
    const busy=lower>0||(lift>0&&lift<.97);
    if(busy){R.sp=.55+.04*Math.sin(t*1.1);R.nk=.6;R.ua=[1.25,1.75+.1*Math.sin(t*2)];R.fa=[1.6,2.1];}
    ride('chief',C,R,busy?.2:.5,-1,{t});
  }
  c.restore();
  // door panel slides aft on its rails
  line('#566a74',.04,-.8,-.86,1.9,-.86);line('#566a74',.04,-.8,.74,1.9,.74);
  const dx=-.82+1.6*open;
  c.save();
  const dg=c.createLinearGradient(dx,0,dx+1.63,0);dg.addColorStop(0,'#f4f8f7');dg.addColorStop(1,'#d5dcdd');
  c.fillStyle=dg;c.fillRect(dx,-.84,1.63,1.58);
  rect('#24404f',dx+.28,-.66,S,.52);rect('#5d8aa0',dx+.32,-.62,.87,.14);
  rect('#ffb522',dx,.6,1.63,.085);rect('#ad2719',dx,-.84,1.63,.1);
  rect('#8a969b',dx+1.45,-.06,.1,.18);                       // handle
  c.restore();
  if(open<.3){rect(navy,.99,-.73,.78,.71);rect('#53778a',1.05,-.67,.66,.2);}
  // ---- hoist boom over the door with its pulley and motor
  if(open>.05){
    const out=open;
    line('#58666e',.09,.25,-1.0,.25-.55*out,-1.0);
    rect('#c1272d',.05,-1.13,.38,.18);rect('#eef0ee',.1,-1.09,.2,.05);
    oval('#1e2a31',.25-.5*out,-.97,.07,.07);
  }
  // ---- markings, lights and antennas
  rect(white,1.96,-.43,.53,.53);rect(navy,2.15,-.38,.15,.43);rect(navy,2.01,-.24,.43,.15);
  c.save();c.translate(-2.2,.5);c.scale(1,1);c.fillStyle='#fff';c.font='bold .24px sans-serif';
  if(Math.abs(facing)>.5){c.scale(Math.sign(facing)*h.dir,1);c.textAlign='center';c.fillText('RESCUE',0,0);}
  c.restore();
  line('#2a3a44',.03,-.6,S,-.75,1.15);                       // belly antenna
  line('#2a3a44',.03,.9,-1.36,1.1,-1.6);
  oval('#ffeac4',-2.51,.72,.15,.1);
  const blink=Math.sin(6*t)>.64, strobe=(t*1.1)%1<.06;
  oval(fx&&blink?'#fff9ac':'#b4201a',7.08,-2.58,.13,.08);
  oval(fx&&strobe?'#ffffff':'#c9d3d6',1.2,-1.42,.08,.05);
  oval('#2fd06a',-.9,.32,.06,.05);
  if(fx&&strobe){const s=c.createRadialGradient(1.2,-1.42,0,1.2,-1.42,1.2);s.addColorStop(0,'#ffffffaa');s.addColorStop(1,'#ffffff00');c.fillStyle=s;c.fillRect(0,-2.6,2.4,2.4);}
  c.restore();
}
