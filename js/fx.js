import { rnd } from './util.js';
// Effects: particles, tumbling debris, ground scars, fires and explosions.
export const K = { SMOKE: 0, FIRE: 1, SPARK: 2, DIRT: 3, DUST: 4, DROP: 5 };

const CLOTH = ['#d8443a', '#2f62b8', '#f1d45a', '#ffffff', '#3c8b5a', '#e48ab0', '#2b2d33', '#9b6fd0', '#f0a24a'];

export class FX {
  constructor(world) {
    this.world = world; this.sim = null; this.audio = null;
    this.enabled = true;
    this.maxP = 3000; this.maxDebris=350;
    this.clear();
  }
  clear() {
    this.replaceIndex=0; this.events=[]; this.foam = []; this.p = []; this.debris = []; this.decals = []; this.gfires = []; this.smolders = []; this.falls = []; this.rings = [];
    this.shakeAmt = 0; this.flashAmt = 0; this.sparkN = 0; this.fireLevel = 0; this.scrapeLvl = 0; this.clatterAt=0;
  }
  add(o) {
    if (!this.enabled) return;
    if (this.p.length >= this.maxP) this.p[(this.replaceIndex++)%this.maxP] = o; else this.p.push(o);
  }
  smoke(x, y, vx, vy, size, life, shade = 0, a = 0.6) { this.add({ k: 0, x, y, vx, vy, size, life, max: life, grow: size * 0.52, a, c: shade }); }
  fire(x, y, vx, vy, size, life) { this.add({ k: 1, x, y, vx, vy, size, life, max: life, grow: -size * 0.5, a: 1, c: 0 }); }
  spark(x, y, vx, vy, life) { if (this.sparkN > 160) return; this.sparkN++; this.add({ k: 2, x, y, vx, vy, size: 0.06, life, max: life, grow: 0, a: 1, c: 0 }); }
  dirt(x, y, vx, vy, size, c = 0) { this.add({ k: 3, x, y, vx, vy, size, life: 3, max: 3, grow: 0, a: 1, c }); }
  blood(x, y, vx, vy) { this.add({ k: 7, x, y, vx, vy, size: rnd(.03, .07), life: 2, max: 2, grow: 0, a: 1, c: 0 }); }
  fluff(x, y, vx, vy) { const l = rnd(4, 9); this.add({ k: 6, x, y, vx, vy, size: rnd(.05, .13), life: l, max: l, grow: 0, a: rnd(6.28), c: Math.random() < .7 ? 0 : 1 }); }
  dust(x, y, vx, vy, size, life, c = 0) { this.add({ k: 4, x, y, vx, vy, size, life, max: life, grow: size * 1.2, a: 0.45, c }); }
  wake(bow,stern,vx,radius) {
    if (!this.enabled) return;
    const magnitude = Math.min(1,Math.abs(vx)/55);
    const life = 1.5 + 2*magnitude;
    this.foam.push({x:stern, size:radius*(.7+magnitude), life, max:life});
    for (let i=0;i<5;i++) {
      const x = i<3 ? bow : stern;
      const t = rnd(.25,.8);
      this.add({k:5,x:x+rnd(-.4,.4)*radius,y:.08,vx:vx*rnd(.12,.64),
        vy:rnd(1,3+6*magnitude),size:rnd(.04,.15),life:t,max:t,a:.85});
    }
    this.smoke(stern,.2,vx*.32,1,radius*(.32+.45*magnitude),.58,1,.34*magnitude);
  }

  splash(x, y, sp, vx) {
    const n = Math.min(26, 4 + sp * 0.5 | 0);
    for (let i = 0; i < n; i++) this.add({ k: 5, x: x + rnd(-1, 1), y: 0.1, vx: vx * 0.25 + rnd(-6, 6), vy: rnd(2, 4 + sp * 0.35), size: rnd(0.1, 0.35), life: 3, max: 3, grow: 0, a: 0.9, c: 0 });
    this.smoke(x, 0.5, vx * 0.1, 2 + sp * 0.05, 1 + sp * 0.06, 1.4, 1, 0.5);

  }
  shake(a) { if(this.enabled) this.shakeAmt = Math.min(1.5, Math.max(this.shakeAmt, a)); }
  flash(a) { if(this.enabled) this.flashAmt = Math.min(0.23, Math.max(this.flashAmt, a)); }
  snap(x, y, vol) { this.shake(vol * 0.35); }
  // impacts arrive by the dozen in one tick: play the loudest once per window
  scrape(k) { this.scrapeLvl = Math.max(this.scrapeLvl, k); }

  panel(pts, vx, vy, col, win, skin) {
    let cx = 0, cy = 0;
    for (const p of pts) { cx += p[0] / pts.length; cy += p[1] / pts.length; }
    let r = 0;
    // Preserve the pre-fracture texture coordinates on both halves.
    let mapping;
    if(skin?.paint){
      const [a,b,c,d]=skin.points;
      const u=[b[0]-a[0],b[1]-a[1]], v=[(d||c)[0]-a[0],(d||c)[1]-a[1]];
      if(d) for(let i=0;i<2;i++){
        u[i]=(u[i]+c[i]-d[i])/2;
        v[i]=(v[i]+c[i]-b[i])/2;
      }
      const origin=d?a.map((_,i)=>(a[i]+b[i]+c[i]+d[i])/4-(u[i]+v[i])/2):a;
      mapping={matrix:[...u,...v,origin[0]-cx,origin[1]-cy],paint:skin.paint,creases:skin.creases};
    }
    const loc = pts.map(p => { const dx = p[0] - cx, dy = p[1] - cy; r = Math.max(r, Math.hypot(dx, dy)); return [dx, dy]; });
    const sp = Math.hypot(vx, vy);
    this.debris.push({ kind: 0, pts: loc, x: cx, y: cy, vx: vx + rnd(-1, 1) * (3 + sp * 0.08), vy: vy + rnd(-0.3, 1) * (3 + sp * 0.08), a: 0, va: rnd(-6, 6), col, mapping, win, r, drag: 0.06 / Math.max(0.3, r), rest: 0, age: 0 });
    this.trim();
  }
  frag(x, y, vx, vy, n, col, spread = 6) {
    if (!this.enabled) return;
    for (let i = 0; i < n; i++) {
      const s = rnd(0.08, 0.4), a = rnd(6.28);
      const pts = [[-s, -s * rnd(0.2, 0.6)], [s * rnd(0.5, 1), -s * 0.3], [s * rnd(0.2, 0.9), s * rnd(0.2, 0.7)], [-s * rnd(0.4, 1), s * 0.3]];
      this.debris.push({ kind: 1, pts, x: x + rnd(-0.5, 0.5), y: y + rnd(-0.5, 0.5), vx: vx + Math.cos(a) * rnd(spread), vy: vy + Math.sin(a) * rnd(spread) + 1, a: rnd(6.28), va: rnd(-14, 14), col, r: s, drag: 0.12, rest: 0, age: 0 });
    }
    this.trim();
  }
  item(kind, x, y, vx, vy) {
    const seat = kind === 'seat', part = { bin: 6, cart: 7, duct: 8 }[kind]; // locker door, galley cart, air duct
    if (part) { this.debris.push({ kind: part, pts: null, x, y, vx: vx + rnd(-4, 4), vy: vy + rnd(0, 6), a: rnd(6.28), va: rnd(-8, 8), col: '#c4cdd1', r: part === 7 ? .5 : .42, drag: .03, rest: 0, age: 0 }); this.trim(); return; }
    this.debris.push({ kind: seat ? 2 : 3, pts: null, x, y, vx: vx + rnd(-4, 4), vy: vy + rnd(0, 6), a: rnd(6.28), va: rnd(-8, 8), col: seat ? '#2f5fa8' : ['#7a4b2a', '#2d2f36', '#a33b3b', '#2e6b4f'][Math.random() * 4 | 0], r: seat ? .64 : .34, drag: 0.02, rest: 0, age: 0 });
    this.trim();
  }
  cloth(x, y, vx, vy, col) {
    const w = rnd(.14, .3), h = rnd(.1, .22);
    const pts = [[-w, -h], [w * rnd(.6, 1), -h * rnd(.7, 1.1)], [w, h * rnd(.6, 1)], [-w * rnd(.5, .9), h]];
    this.debris.push({ kind: 4, pts, x, y, vx: vx + rnd(-3, 3), vy: vy + rnd(1, 5), a: rnd(6.28), va: rnd(-8, 8), col, r: w, drag: .9, rest: 0, age: 0 });
  }
  burst(d, sp) {
    // a suitcase splits open on impact and throws out its contents
    d.kind = 5;
    const n = 3 + (sp > 14) * 2 + (Math.random() * 2 | 0);
    for (let i = 0; i < n; i++) this.cloth(d.x, d.y + .25, d.vx * .5, Math.abs(d.vy) * .2 + 2, CLOTH[Math.random() * CLOTH.length | 0]);
  }
  trim() {
    const d = this.debris;
    // Discard sleeping shavings before moving ones. Never evict a
    // recognizable panel, seat or suitcase for another cosmetic shard.
    while(d.length>this.maxDebris) {
      let i=d.findIndex(p=>p.kind===1 && p.rest);
      if(i<0) i=d.findIndex(p=>p.kind===1);
      if(i<0) break;
      d.splice(i,1);
    }
  }
  decal(x, w, kind, a) {
    if (!this.enabled) return;
    const l = this.decals;
    for (let i = l.length - 1, c = 0; i >= 0 && c < 8; i--, c++) {
      const d = l[i];
      if (d.kind === kind && Math.abs(d.x - x) < (d.w + w) * 0.5) { d.a = Math.min(0.9, d.a + a * 0.25); const left = Math.min(d.x-d.w/2,x-w/2), right = Math.max(d.x+d.w/2,x+w/2);
        if (right-left > 14) break;
        d.x = (left+right)/2; d.w = right-left; return; }
    }
    if (kind === 'blood') {
      // blood has its own small budget so it never pushes out gouges, skids and scorch
      let n = 0, near = null, best = 1e9;
      for (const d of l) if (d.kind === 'blood') { n++; const e = Math.abs(d.x - x); if (e < best) { best = e; near = d; } }
      if (n >= 90 && near) { near.a = Math.min(0.9, near.a + a * 0.15); return; }
    }
    l.push({ x, w, kind, a: Math.min(0.9, a) });
    if (l.length > 500) l.splice(0, 60);
  }
  groundFire(x, life, size) {
    if(this.world.height(x)<0) return;
    const existing=this.gfires.find(f=>Math.abs(f.x-x)<3.5);
    if(existing){
      existing.size=Math.min(1.45,Math.hypot(existing.size,size));
      existing.life=Math.max(existing.life,life+existing.t);
      return;
    }
    this.gfires.push({ x, t: 0, life, size }); this.decal(x, 6 + size * 8, 'scorch', 0.8); }
  smolder(n, life) { if (this.smolders.length < 30) this.smolders.push({ n, t: 0, life }); }

  explosion(x, y, pw, vx = 0, vy = 0) {
    this.sim?.wake();
    const nf = 24 * pw | 0;
    for (let i = 0; i < nf; i++) {
      const a = rnd(6.28), s = rnd(2, 16) * pw;
      this.fire(x + Math.cos(a) * rnd(1.5) * pw, y + Math.sin(a) * rnd(1.5) * pw, vx * 0.5 + Math.cos(a) * s, vy * 0.5 + Math.sin(a) * s * 0.7 + 4, rnd(2.5, 5.5) * pw, rnd(0.5, 1.4));
    }
    // rolling fireball core that lifts and darkens into the smoke column
    for (let i = 0; i < 6 * pw; i++) this.fire(x + rnd(-1, 1) * pw, y + rnd(0, 1.5) * pw, vx * 0.3 + rnd(-3, 3), vy * 0.3 + rnd(3, 8), rnd(5, 8) * pw, rnd(0.6, 1.1));
    for (let i = 0; i < 12 * pw; i++) {
      const a = rnd(6.28), s = rnd(1, 8) * pw;
      this.smoke(x + rnd(-2, 2) * pw, y + rnd(-1, 2) * pw, vx * 0.4 + Math.cos(a) * s, vy * 0.3 + Math.sin(a) * s * 0.5 + 4, rnd(3, 6) * pw, rnd(4, 8), rnd(0, 0.15), 0.85);
    }
    for (let i = 0; i < 26 * pw; i++) { const a = rnd(6.28), s = rnd(8, 40); this.spark(x, y, vx * 0.5 + Math.cos(a) * s, vy * 0.5 + Math.sin(a) * s + 5, rnd(0.4, 1.6)); }
    this.frag(x, y, vx * 0.6, vy * 0.6, 8 * pw | 0, '#30333a', 22 * pw);
    if (this.enabled) this.rings.push({ x, y, r: 1, v: 110, a: 0.7 });
    this.flash(0.35 + 0.3 * pw); this.shake(0.6 + 0.5 * pw);

    const R = 13 * pw + 4;
    if (this.sim) for (const n of this.sim.nodes) {
      const dx = n.x - x, dy = n.y - y, d = Math.hypot(dx, dy);
      if (d > R || d < 0.01) continue;
      const dv = 16 * pw * (1 - d / R) / Math.max(1, Math.sqrt(n.m / 60));
      n.vx += dx / d * dv; n.vy += dy / d * dv + dv * 0.3;
    }
    for (const d of this.debris) {
      const dx = d.x - x, dy = d.y - y, l = Math.hypot(dx, dy);
      if (l < R && l > 0.01) { d.vx += dx / l * 20 * pw * (1 - l / R); d.vy += dy / l * 20 * pw * (1 - l / R) + 4; d.rest = 0; }
    }
    if (y - this.world.height(x) < 10) this.decal(x, 8 + 10 * pw, 'scorch', 0.8);
  }

  obstHit(o, n, sp) {
    const tree = o.kind === 'tree' || o.kind === 'pine';
    if (tree) { this.frag(n.x, n.y, n.vx * 0.3, n.vy * 0.3 + 2, 2, Math.random() < 0.6 ? '#2f6b34' : '#5b4226', 6);  }
    else { for (let i = 0; i < 4; i++) this.spark(n.x, n.y, n.vx * 0.4 + rnd(-5, 5), rnd(0, 8), rnd(0.2, 0.6)); }
    this.shake(Math.min(0.6, sp / 80));
  }
  obstFall(o, n) {
    o.fallDir = n.vx >= 0 ? 1 : -1; o.fallV = 0.6 + Math.abs(n.vx) * 0.02;
    this.falls.push(o);

  }

  update(dt, wind) {
    const W = this.world, p = this.p;
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 2.2);
    this.flashAmt = Math.max(0, this.flashAmt - dt * 1.8);
    this.audio?.setScrape(this.scrapeLvl); this.scrapeLvl = Math.max(0, this.scrapeLvl - dt * 5);
    this.sparkN = 0;
    for (let i = p.length - 1; i >= 0; i--) {
      const q = p[i];
      if (q.k === 2) this.sparkN++;
      q.life -= dt;
      if (q.life <= 0) { p[i] = p[p.length - 1]; p.pop(); continue; }
      const k = q.k;
      if (k === 0) {
        // Gusts change over seconds. Stagger wind samples while
        // integrating turbulence and particle motion every fixed tick.
        if(q.windUntil==null || q.windUntil<=W.time){
          const local=W.windAt(q.x,q.y,this.air ??= {});
          q.windUntil=W.time+.09+.04*(q.max%1);
          q.windX=local.x;q.windY=local.y;
        }
        const eddy=Math.sin(q.x*.39+q.y*.46-W.time*1.8+q.max);
        q.vx += (q.windX+eddy*1.8 - q.vx) * Math.min(1, dt * 1.2); q.vy += (3.8 + q.windY + eddy*.9 - q.vy) * Math.min(1, dt * 0.9); q.size += q.grow * dt; }
      else if (k === 1) { q.vx += (wind.x-q.vx) * Math.min(1, dt * 2.5); q.vy += (5 - q.vy) * Math.min(1, dt * 2.5); q.size = Math.max(0.1, q.size + q.grow * dt); }
      else if (k === 6) { q.vx += (wind.x + 1.2 * Math.sin(q.life * 3 + q.a) - q.vx) * Math.min(1, dt * 2); q.vy += (-.7 + .5 * Math.cos(q.life * 2.3 + q.a) - q.vy) * Math.min(1, dt * 2); if (q.y < W.height(q.x) + .03) { q.vx = q.vy = 0; q.y = Math.max(W.height(q.x), 0) + .03; } }
      else if (k === 4) { q.vx += (wind.x - q.vx) * Math.min(1, dt * 1.5); q.vy -= q.vy * Math.min(1, dt * 1.5); q.size += q.grow * dt; }
      else {
        q.vy -= 9.81 * dt;
        if (k !== 2) { q.vx -= q.vx * dt * 0.6; }
        const gh = Math.max(W.height(q.x), k === 5 ? 0 : -1e9);
        if (q.y < gh) {
          if (k === 2 && q.vy < -3) { q.y = gh; q.vy *= -0.35; q.vx *= 0.5; q.life *= 0.5; } else { if (k === 7 && gh >= 0) this.decal(q.x, .3, 'blood', .3); q.life = 0; }
        }
      }
      q.x += q.vx * dt; q.y += q.vy * dt;
      if(k===0 || k===1 || k===4){
        const floor=Math.max(0,W.height(q.x));
        if(q.y<floor){q.y=floor;q.vy=Math.max(0,q.vy);}
      }
    }
    for(let i=this.foam.length-1;i>=0;i--) {
      const f = this.foam[i];
      f.life -= dt;
      if (f.life<=0) this.foam.splice(i,1);
    }
    // debris
    let plumeBudget=2, wisp=3;
    for (const d of this.debris) {
      if (d.char > 0.3 && d.rest && !d.old && wisp > 0 && Math.random() < dt * 1.5 * d.char) { wisp--; this.smoke(d.x, d.y + 0.2, wind.x * 0.3, 1, 0.4 + d.r * 0.5, rnd(3, 6), rnd(0, 0.4), 0.35); }
      if (d.rest) { d.age += dt; continue; }
      const rx = d.vx - wind.x, ry = d.vy - wind.y, sp = Math.hypot(rx, ry);
      let ax = -d.drag * sp * rx, ay = -d.drag * sp * ry - 9.81;
      if ((d.kind === 0 || d.kind === 4) && sp > 1) {
        // flat panels flutter: lift swings with their angle to the airflow
        const l = d.drag * sp * sp * 0.8 * Math.sin(2 * (d.a - Math.atan2(ry, rx)));
        ax += -ry / sp * l; ay += rx / sp * l;
        d.va += Math.cos(d.a - Math.atan2(ry, rx)) * sp * 0.35 * dt;
      }
      d.va -= d.va * dt * 0.8;
      d.vx += ax * dt; d.vy += ay * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.a += d.va * dt;
      const gh = W.height(d.x);
      // Support the rotated outline at its lowest corner, including slopes.
      const support = () => {
        const cs = Math.cos(d.a), sn = Math.sin(d.a);
        if (!d.pts) {
          const extent=(x,y)=>W.height(d.x+cs*x-sn*y)-gh-sn*x-cs*y;
          const corners=d.kind===2?[[-.22,-.49],[-.22,.58],[-.06,.58],[.38,-.08],[.38,-.24]]:d.kind===7?[[-.2,-.42],[-.2,.42],[.2,-.42],[.2,.42]]:d.kind===6?[[-.42,-.07],[-.42,.07],[.42,-.07],[.42,.07]]:[[-.28,-.18],[-.28,.18],[.28,-.18],[.28,.18]];
          return Math.max(...corners.map(([x,y])=>extent(x,y)));
        }
        let bottom = -Infinity;
        for (const [x,y] of d.pts) {
          bottom = Math.max(bottom, W.height(d.x+cs*x-sn*y)-sn*x-cs*y);
        }
        return bottom-gh;
      };
      if (gh < 0 && d.y < 0) {
        if(this.enabled && d.kind===0 && d.vy< -4 && d.y-d.vy*dt>=0 && plumeBudget-- > 0){
          for(let j=0;j<7;j++) this.add({k:5,x:d.x,y:.04,vx:d.vx*.24+rnd(-3,3),vy:rnd(1,Math.min(9,-d.vy)),size:.07,life:1.6,max:1.6,a:1});
        }
        d.vx *= 1 - Math.min(1, dt * 4); d.vy *= 1 - Math.min(1, dt * 6); d.vy += (d.kind === 1 ? 5 : 12) * dt;
        if (Math.abs(d.vy) < 0.5 && d.y > -0.4) { d.rest = 2; d.y = -0.05; d.a = 0; }
      } else if (d.y - d.r*1.3 < gh && d.y < gh + support()) {
        d.y = gh + support();
        const sl = W.slope(d.x);
        if (Math.hypot(d.vx, d.vy) < 2.5) { d.rest = 1; d.a = Math.atan(sl) + (Math.cos(d.a) < 0 ? Math.PI : 0); d.y = gh + support(); d.vx = d.vy = d.va = 0; }
        else { const norm = Math.hypot(1,sl);
          const vn = (d.vy-sl*d.vx)/norm, vt = (d.vx+sl*d.vy)/norm;
          if(d.kind!==1 && vn< -3 && W.time>this.clatterAt){
            this.clatterAt=W.time+.085;
            const e={type:'debris',tick:Math.round(W.time*100),x:d.x,y:d.y,
              id:-Math.round(W.time*100),vx:d.vx,vy:d.vy,seed:Math.abs(Math.floor(d.x*10)),
              material:W.surface(d.x).name,severity:Math.min(.55,-vn*d.r*.07)};
            this.events.push(e);this.audio?.event?.(e);
          }
          if (d.kind === 3 && vn < -7 && this.enabled) this.burst(d, -vn);
          if(this.enabled && d.kind===0 && vn< -3 && plumeBudget-- > 0){
            const surface=W.surface(d.x).id;
            const energy=Math.min(1,(-vn+.22*Math.abs(vt))*d.r/18);
            if(surface===0 || surface===3){
              for(let i=0;i<Math.floor(energy*7);i++)
                this.spark(d.x,gh+.04,d.vx*rnd(.25,.8)+rnd(-2,2),rnd(1,2+energy*5),rnd(.09,.38));
            } else this.dust(d.x,gh+.1,d.vx*.13,energy*3,.3+energy,1.25,surface===4?3:surface===2?1:0);
          }
          const bounce = Math.max(0,-vn) * (d.kind === 0 ? .15 : .28);
          const slide = Math.sign(vt)*Math.max(0,Math.abs(vt)-W.surface(d.x).mu*Math.abs(vn)*1.3);
          d.vy = (bounce+sl*slide)/norm; d.vx = (slide-sl*bounce)/norm; d.va = -d.vx / Math.max(0.3, d.r) * 0.5 + rnd(-3, 3); }
      }
    }
    // Share the emission budget across long burning trails.
    const emission=Math.min(1,Math.min(this.maxP,2200)*(this.density??1)/(140*Math.max(1,this.gfires.length)));
    // fires on the ground
    for (let i = this.gfires.length - 1; i >= 0; i--) {
      const g = this.gfires[i];
      g.t += dt;
      if (g.t > g.life) { this.gfires.splice(i, 1); continue; }
      const k = Math.min(1, (g.life - g.t) / 6), gy = W.height(g.x), wd = 3 + g.size * 5;
      if (gy < 0) { this.gfires.splice(i, 1); continue; }
      if(Math.random()<dt*9*k*emission) this.spark(g.x+rnd(-wd,wd),gy+.4,wind.x+rnd(-3,3),rnd(5,11),rnd(.5,1.4));
      if (Math.random() < dt * 30 * k * emission) this.fire(g.x + rnd(-wd, wd), gy + rnd(0.2, 1), rnd(-1, 1) + wind.x * 0.2, rnd(2, 5), rnd(1, 2.4) * (0.6 + g.size * 0.5), rnd(0.4, 0.9));
      if (Math.random() < dt * 12 * k * emission) this.smoke(g.x + rnd(-wd, wd), gy + 2, wind.x * 0.5 + rnd(-1, 1), rnd(3, 6), rnd(2, 4) * (0.6 + g.size * 0.4), rnd(4, 8), rnd(0, 0.15), 0.8);
      // wreckage lying in the fire chars and keeps smoking
      for (const d of this.debris) if (d.kind < 2 && Math.abs(d.x - g.x) < wd && d.y - gy < 3) d.char = Math.min(1, (d.char || 0) + dt * 0.12 * k);
    }
    for (let i = this.smolders.length - 1; i >= 0; i--) {
      const s = this.smolders[i];
      s.t += dt;
      if (s.t > s.life) { this.smolders.splice(i, 1); continue; }
      if (Math.random() < dt * 5) this.smoke(s.n.x, s.n.y + 0.3, rnd(-0.5, 0.5), rnd(1, 2.5), rnd(0.6, 1.2), rnd(2, 4), rnd(0.15, 0.4), 0.4);
    }
    for (let i = this.falls.length - 1; i >= 0; i--) {
      const o = this.falls[i];
      o.fallV += dt * 2.5; o.fall += o.fallV * dt;
      if (o.fall > 1.5) { o.fall = 1.5; this.falls.splice(i, 1); this.dust((o.x0 + o.x1) / 2 + o.fallDir * o.h * 0.6, o.y0 + 1.5, 0, 1, 2.5, 1.6, 0); }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.r += r.v * dt; r.a -= dt * 1.6;
      if (r.a <= 0) this.rings.splice(i, 1);
    }
  }
}
