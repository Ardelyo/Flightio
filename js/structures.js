// A bay spans one storey. Active pieces stay in the same horizontal
// broad-phase bucket as they fall, so collisions and drawing share bounds.
export function bays(o){
  const shed=o.kind==='hangar',cols=Math.ceil(o.w/5),rows=Math.ceil(o.h/4.5);
  const w=o.w/cols,h=(o.y1-o.y0)/rows;
  o.cols=cols;
  o.parts=[];
  for(let j=0;j<rows;j++) for(let i=0;i<cols;i++){
    const roof=j===rows-1,post=i===0||i===cols-1||i%3===0;
    const material=roof?'roof':post?'column':shed?'sheet':'glass';
    const capacity=({roof:85000,column:360000,sheet:32000,glass:58000})[material]*(shed?.62:1);
    const y0=o.y0+j*h;
    o.parts.push({parent:o,id:o.parts.length,material,capacity,damage:0,vy:0,state:0,
      x0:o.x0+i*w,x1:o.x0+(i+1)*w,y0,y1:y0+h,base:y0,height:h});
  }
  return o.parts;
}

function release(world,b,broken){
  const o=b.parent;
  world.damaged.add(o);
  b.state=1;
  if(broken) b.y1=b.y0+Math.min(.55,b.height*.14);
  world.falling.add(b);
  // A later impact can take the floor out from under settled rubble.
  for(let i=b.id+o.cols;i<o.parts.length;i+=o.cols){
    const above=o.parts[i];
    if(above.state===0) break;
    above.state=1;world.falling.add(above);
  }
}

// A floor stays up on the bay below it, or reaches one bay sideways from a neighbour on the
// same floor that is standing on its own support. Anything else falls, floor by floor.
function collapse(world,o){
  const cols=o.cols,up=i=>o.parts[i].state===0;
  for(let i=cols;i<o.parts.length;i++){
    if(!up(i) || up(i-cols)) continue;
    const held=j=>Math.floor(j/cols)===Math.floor(i/cols) && up(j) && up(j-cols);
    if(held(i-1) || held(i+1)) continue;
    release(world,o.parts[i],false);
  }
}

export function strike(sim,b,n,normalSpeed){
  if(b.state || normalSpeed<4) return false;
  const energy=.5*n.m*normalSpeed**2;
  const remaining=(1-b.damage)*b.capacity;
  b.damage+=Math.min(remaining,energy)/b.capacity;
  const o=b.parent;
  sim.world.damaged.add(o);
  if(energy<remaining) return false;
  release(sim.world,b,true);
  // Remove the work of rupture from the incoming velocity.
  const factor=Math.sqrt(Math.max(0,1-remaining/(.5*n.m*(n.vx*n.vx+n.vy*n.vy))));
  n.x=n.px+(n.x-n.px)*factor;n.y=n.py+(n.y-n.py)*factor;
  sim.events.push({type:'breach',n,part:b,sp:normalSpeed});
  collapse(sim.world,o);
  return true;
}

export function settleBays(a,dt){
  const world=a.world;
  for(const b of world.falling){
    b.vy-=9.81*dt;
    const x=(b.x0+b.x1)/2;
    let floor=world.height(x),moving=false;
    const below=b.parent.parts[b.id-b.parent.cols];
    if(below){floor=Math.max(floor,below.y1);moving=below.state===1;}
    const height=b.y1-b.y0;
    b.y0=Math.max(floor,b.y0+b.vy*dt);
    b.y1=b.y0+height;
    if(b.y0>floor || moving) continue;
    b.state=2;b.y1=floor+Math.min(.6,b.height*.14);
    if(b.vy< -2){
      a.fx.dust(x,floor+.5,0,2,2.6,3,2);
      a.fx.frag(x,floor+.4,0,3,4,'#919393',4);
      a.fx.events.push({type:'impact',tick:Math.round(a.t*100),id:'bay-'+b.x0+'-'+b.id,
        x,y:floor,vx:0,vy:b.vy,severity:Math.min(1,-b.vy/18),material:'concrete',seed:b.id});
      a.fx.audio?.event?.(a.fx.events.at(-1));
    }
    b.vy=0;world.falling.delete(b);
  }
}

export function drawBays(c,o,X,Y,z,night){
  const shed=o.kind==='hangar';
  for(const b of o.parts){
    const x=X(b.x0),y=Y(b.y1),w=(b.x1-b.x0)*z,h=(b.y1-b.y0)*z;
    if(b.state && h<z){
      c.fillStyle='#47494d';c.fillRect(x,y,w,h);
      for(let i=0;i<8;i++){
        c.fillStyle=i%2?'#838584':'#626161';
        c.beginPath();c.moveTo(x+i*w/8,y+h);
        c.lineTo(x+(i+.4)*w/8,y+Math.sin(i+b.id)*h*.39);
        c.lineTo(x+(i+1)*w/8,y+h);c.fill();
      }
      continue;
    }
    if(o.kind==='tower'){
      const glass=b.material==='glass';
      c.fillStyle=glass?(night?'#344869':'#54758a'):night?'#232d3b':'#adb8c2';
      c.fillRect(x,y,w,h+.25);
      c.fillStyle=glass?'#232934':'#455567';
      if(glass) for(let i=0;i<7;i++)c.fillRect(x+i*w/6,y,.1*z,h+.25);
      else c.fillRect(x+w*.64,y,w*.36,h);
      continue;
    }
    const roof=b.material==='roof',post=b.material==='column';
    c.fillStyle=night?'#303947':post?'#929ea5':'#b3bfc1';
    c.fillRect(x,y,w+.3,h+.3);
    c.fillStyle=night?'#141f2c':'#445969';c.fillRect(x+w*.1,y+h*.18,w*.8,h*.61);
    const lit=night && !b.state && !b.damage && (b.id*19+o.seed)%7<3;
    c.fillStyle=lit?'#ffd494':night?'#203345':'#728e9f';
    for(let i=0;i<3;i++)c.fillRect(x+w*(.12+i*.26),y+h*.21,w*.23,h*.27);
    if(shed&&!roof&&!post){
      c.fillStyle=night?'#19212a':'#72808a';c.fillRect(x,y,w,h);
      c.fillStyle='#ffffff30';for(let i=0;i<9;i++)c.fillRect(x,y+h*i/9,w,h*.025);
    }
    c.fillStyle='#283442';c.fillRect(x,y,w,roof?h*.12:h*.04);
    if(post)c.fillRect(x,y,w*.065,h);
    if(shed && roof){
      // Corrugated cap with exposed steel roof trusses.
      c.fillStyle='#263441';c.fillRect(x,y+.21*h,w,.79*h);
      c.strokeStyle='#899ba3';c.lineWidth=Math.max(.7,z*.12);c.beginPath();
      for(let i=0;i<=4;i++)c.lineTo(x+i*w/4,y+h*(i%2?.82:.25));
      c.stroke();
      c.fillStyle='#bec8c9';c.fillRect(x,y,w,.09*h);
      c.fillStyle='#717f88';c.fillRect(x,y+h*.87,w,.13*h);
    }
    if(b.damage>0 && !b.state){
      c.fillStyle='#15202a';c.beginPath();
      for(let i=0;i<18;i++){
        const angle=i*Math.PI/9,r=(.33+.1*Math.sin(i*27+b.id))*Math.sqrt(b.damage||.5);
        c.lineTo(x+w*(.5+r*Math.cos(angle)),y+h*(.5+r*Math.sin(angle)));
      }
      c.closePath();c.fill();c.strokeStyle='#d3d7cf';c.lineWidth=.05*z;c.stroke();
    }
  }
}

// Only changed bays consume frame memory. Restore original bounds on seek.
export function captureBays(world){
  const data=[];
  for(const o of world.damaged) for(const b of o.parts) if(b.damage||b.state)
    data.push(o.index,b.id,b.state,b.damage,b.y0,b.y1);
  return new Float32Array(data);
}
export function restoreBays(world,data){
  for(const b of world.changed){
    b.y0=b.base;b.y1=b.base+b.height;b.damage=b.state=0;
  }
  world.changed.length=0;
  for(let i=0;i<data.length;i+=6){
    const b=world.obst[data[i]].parts[data[i+1]];
    b.state=data[i+2];b.damage=data[i+3];b.y0=data[i+4];b.y1=data[i+5];
    world.changed.push(b);
  }
}
