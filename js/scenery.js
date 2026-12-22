import {hash,clamp} from './util.js';

// Stable world-space texture. All decorative geometry uses pure hashes so a
// free-camera pan never changes the simulation or the placement of details.
export function cirrus(c,V,W,H,env,world) {
  const dusk=env.tod===1,night=env.tod===2;
  const over=world.weather!=='clear';
  const col=night?'125,154,189':dusk?'255,179,136':'237,246,255';
  c.save();
  if(over){
    const g=c.createLinearGradient(0,0,0,H);
    g.addColorStop(0,night?'#10182c':'#485666');g.addColorStop(1,night?'#465066':'#c6d1d7');
    c.globalAlpha=.88;c.fillStyle=g;c.fillRect(0,0,W,H);c.globalAlpha=1;
  }
  for(let j=0;j<(V.dpr<.82?14:38);j++){
    const y=hash(j*7.74)*H*.51;
    const x=((hash(j)*W*2+env.time*world.wind.speed*.28-V.x*.035)%(W*2)+W*2)%(W*2)-.5*W;
    const w=W*(.09+hash(j+91)*.34);
    c.save();c.translate(x,y);c.scale(w,3+hash(j+67)*(over?55:16));
    const g=c.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,'rgba('+col+','+(night?.06:dusk?.19:.14)+')');
    g.addColorStop(1,'rgba('+col+',0)');
    c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();
  }
  c.restore();
}

export function verge(c,V,X,Y,world,xl,xr,night){
  const z=V.z;
  if(z<1.3) return;
  c.save();
  const step=z>10?.32:1.6;
  const end=Math.ceil(xr/step);
  for(let i=Math.floor(xl/step);i<end;i++){
    const x=i*step, surface=world.surface(x).id;
    if(surface===5) continue;
    const px=X(x),py=Y(world.height(x)),f=hash(i),k=hash(i+2.19);
    if(surface===0){
      if(i%19===0){
        c.fillStyle='#151b2499';c.fillRect(px,py+1,1,z*.49);
        c.fillStyle='#c9cbcc35';c.fillRect(px+1,py+1,1,z*.46);
      }
      c.fillStyle='#13171c66';c.fillRect(px,py+z*(.05+.35*k),z*.35*f,1);
      continue;
    }
    if(surface===1||surface===6){
      c.fillStyle=night?'#233731':k>.52?'#587733':'#819542';
      const lean=(Math.sin(world.time*2+i)*.03+world.wind.speed*.01)*z;
      c.beginPath();c.moveTo(px,py+1);c.lineTo(px+lean,py-z*(.06+f*.31));
      c.lineTo(px+.14*z,py+1);c.fill();
      if(k>.88){c.fillStyle='#e2c579';c.fillRect(px+lean,py-z*(.06+f*.31),1.5,1.5);}
    }
    c.fillStyle=f>.55?'#140e0940':'#dfc69b35';
    c.beginPath();c.ellipse(px,py+z*(.42+k*4),z*(.03+.16*f),z*.05,k-.5,0,6.284);c.fill();
  }
  c.restore();
}

export function apron(c,r,V,X,Y,xl,xr,night,wet){
  const z=V.z,y=Y(r.y);
  c.save();
  const regional=r.name==='BRAVO';
  for(let i=0;i<9;i++){
    const at=r.x0+240+i*260;
    if(at<xl-45||at>xr+45||at>r.x1) continue;
    const x=X(at);
    c.fillStyle='#292d33';c.fillRect(x-6*z,y-.22*z,12*z,.22*z);
    c.strokeStyle='#d2a542';c.lineWidth=Math.max(1,.07*z);
    c.beginPath();c.moveTo(x-12*z,y+.27*z);c.quadraticCurveTo(x,y+.23*z,x+2*z,y-.19*z);c.stroke();
    if(z>3){
      c.fillStyle='#23262a';c.fillRect(x-1.2*z,y-z,2.4*z,.79*z);
      c.fillStyle='#ffcf46';c.fillRect(x,y-z,1.2*z,.79*z);
      c.font='bold '+.55*z+'px monospace';c.textAlign='center';
      c.fillText((regional?'B':'A')+(i+1),x-.61*z,y-.4*z);
      c.fillStyle='#252833';c.fillText('↗',x+.6*z,y-.4*z);
    }
  }
  for(let m=Math.max(0,Math.floor((xl-r.x0)/30));r.x0+m*30<Math.min(r.x1,xr);m++){
    const x=X(r.x0+m*30);
    c.fillStyle='#30353a';c.fillRect(x-.09*z,y-.23*z,.18*z,.23*z);
    c.fillStyle=night?'#fff8c2':'#e0e6e7';c.fillRect(x-.13*z,y-.28*z,.26*z,.1*z);
    if(wet){
      c.fillStyle='#ffd79755';c.fillRect(x-.14*z,y,.28*z,z*.91);
    }
  }
  if(wet){c.fillStyle='#81afcc35';c.fillRect(X(r.x0),y,(r.x1-r.x0)*z,.42*z);}
  c.restore();
}

// Fog is laid between the layers of the scene, thickest near the ground, so far things fade first.
export function mist(c,W,H,ground,world,env,k){
  const fog=world.weather==='fog';
  if(!fog && world.weather!=='rain') return;
  const col=env.tod===2?'101,114,142':'207,218,225', a=k*(fog?1:.35);
  const y=Math.max(1,Math.min(H,ground)), g=c.createLinearGradient(0,0,0,y);
  g.addColorStop(0,`rgba(${col},${a*.55})`);g.addColorStop(1,`rgba(${col},${Math.min(.95,a*1.5)})`);
  c.fillStyle=g;c.fillRect(0,0,W,H);
}

// The last veil, in front of the aircraft, and the rain. The caller clips to the air.
export function atmosphere(c,V,W,H,world,env,X,Y,xl,xr){
  const rain=world.weather==='rain';
  mist(c,W,H,Y(Math.max(0,world.height(V.x))),world,env,.15);
  if(!rain) return;
  // seen from a moving aircraft the drops slant back
  const lean=clamp(world.wind.speed*.12-(env.vx||0)*.16,-16,16);
  c.strokeStyle='#c9e5f462';c.lineWidth=.95;c.beginPath();
  for(let i=0;i<W*.44;i++){
    const speed=410+hash(i)*420;
    const x=((hash(i+547)*W-V.x*.7+world.wind.speed*env.time*7)%W+W)%W;
    const y=((hash(i+3)*H+env.time*speed+V.y*.7)%H+H)%H;
    c.moveTo(x,y);c.lineTo(x+lean,y+speed*.019);
  }
  c.stroke();
  if(V.z<4) return;
  // splashes: each patch of ground is hit in turn, a flat ring and two droplets
  c.strokeStyle='#dcf0fa';c.lineWidth=.8;
  const step=Math.max(.5,(xr-xl)/160);
  for(let i=Math.floor(xl/step);i<xr/step;i++){
    const p=(env.time*2.6+hash(i)*9)%1, turn=Math.floor(env.time*2.6+hash(i)*9);
    if(p>.45) continue;
    const u=p/.45, wx=(i+hash(i*3.1+turn))*step, x=X(wx), y=Y(Math.max(0,world.height(wx))), r=1+u*.16*V.z;
    c.globalAlpha=.55*(1-u);c.beginPath();
    c.ellipse(x,y,r,Math.max(.4,r*.22),0,Math.PI,6.2832);
    const h=Math.sin(u*Math.PI)*.16*V.z;
    c.moveTo(x-r*.7,y-h);c.lineTo(x-r*.7,y-h-1.2);c.moveTo(x+r*.7,y-h*.8);c.lineTo(x+r*.7,y-h*.8-1.2);c.stroke();
  }
  c.globalAlpha=1;
}

const flames=new Map();
function paintFlame(c,drift,phase){
    const glow=c.createRadialGradient(0,0,.06,0,0,2.9);
    glow.addColorStop(0,'#ffbf57a0');glow.addColorStop(.25,'#ff681c48');glow.addColorStop(1,'#ff391000');
    c.fillStyle=glow;c.fillRect(-3,-3,6,6);
    for(let i=-3;i<=3;i++){
      const f=phase+i*14.9,x=i*.32;
      const h=(1.1+.55*Math.sin(f)+.31*Math.sin(f*1.88))*(1.5-Math.abs(x)*.6);
      const dx=drift*h*.58+Math.cos(f)*.38;
      for(let k=0;k<3;k++){
        const w=.49-k*.12,b=h*(1-k*.3);
        c.fillStyle=['#f444126a','#ff9617ae','#ffec9eca'][k];
        c.beginPath();c.moveTo(x-w,0);
        c.bezierCurveTo(x-w*1.3,-b*.36,x+dx*.84-w+.32*Math.sin(f*.68),-b*.47,x+dx,-b);
        c.bezierCurveTo(x+dx*.65+w+.18*Math.sin(f*.75),-b*.45,x+w,-b*.47,x+w,0);
        c.closePath();c.fill();
      }
    }
}

// Persistent combustion underneath the transient sprites. The luminous
// foot stays on the source while hot gases curl in the relative airflow.
export function combustion(c,V,X,Y,ac,W,H){
  const t=ac.t,z=V.z;
  function source(x,y,r,wind,seed){
    const px=X(x),py=Y(y),size=r*z;
    if(px<-size*5||px>W+size*5||py<-size||py>H+size*5||size<1) return;
    const drift=clamp(wind*.11,-3,3);
    const phase=((Math.floor((t*13+seed)*3)%38)+38)%38;
    const lean=Math.round(drift*2);
    const key=lean*100+phase;
    let sprite=flames.get(key);
    if(!sprite){
      sprite=document.createElement('canvas');
      sprite.width=192;sprite.height=128;
      const brush=sprite.getContext('2d');
      brush.setTransform(16,0,0,16,96,80);
      paintFlame(brush,lean/2,phase/3);
      flames.set(key,sprite);
    }
    c.drawImage(sprite,px-size*6,py-size*5,size*12,size*8);

  }
  for(const n of ac.fires) source(n.x,n.y,n.fire.size*.88*Math.min(1,(n.fire.life-n.fire.t)/3),ac.world.wind.speed-(n.vx||0),n.id);
  for(const f of ac.fx.gfires) source(f.x,ac.world.height(f.x),f.size*(1.3+.68*hash(f.x))*Math.min(1,(f.life-f.t)/3),ac.world.wind.speed,f.x);
}

// Background apron in terminal-local metres. Taxi traffic stays behind the
// playable strip, with a distinct small field layout at BRAVO.
export function gates(c,d,night,t){
  const regional=d.x>18000;
  c.save();
  c.fillStyle=night?'#15212e':'#45575f';
  c.fillRect(-4,-1,d.w+8,1);
  for(let x=14;x<d.w-26;x+=regional?72:96){
    c.fillStyle=night?'#243340':'#75888d';
    c.fillRect(x,-d.h-2,12,2);
    for(let k=0;k<4;k++){
      c.fillStyle='#394a54';c.fillRect(x+1+k*2.6,-d.h-1.6,1.9,1.2);
    }
    if(regional) continue;
    c.fillStyle='#323e45';c.fillRect(x+16,-7,1.8,7);
    c.fillStyle=night?'#516070':'#b6c2be';c.fillRect(x,-10,22,4);
    c.fillStyle=night?'#e9be7c':'#426072';
    for(let i=0;i<9;i++) c.fillRect(x+.6+i*2.3,-9.3,2,1.45);
    c.fillStyle='#303842';c.fillRect(x+21,-10.2,1.4,4.4);
    c.fillStyle='#eab344';c.fillRect(x+19,-6.5,3,.46);
  }
  for(let i=0;i<3;i++){
    const x=((t*(4+i)+d.w*i*.36)%(d.w+30))-14;
    c.fillStyle=i===1?'#da9534':'#d1dbdc';c.fillRect(x,-2.4,5.5,1.7);
    c.fillRect(x+3.1,-3,2,1.2);
    c.fillStyle='#2c3941';c.fillRect(x+3.4,-2.8,1.6,.94);
    for(const j of [1,4.5]){
      c.beginPath();c.arc(x+j,-.7,.65,0,6.284);c.fill();
    }
    c.fillStyle='#ffe899';c.fillRect(x+5,-1.6,.65,.6);
  }
  c.restore();
}
