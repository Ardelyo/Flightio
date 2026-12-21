import {strike} from './structures.js';
// Soft-body structural physics: point masses joined by beams that bend, crush, stretch and tear.
// Position-based dynamics with small substeps; plasticity changes a beam's rest length, tension tears it.
export const G = 9.81;

export class Sim {
  constructor(world) {
    this.world = world;
    this.nodes = [];
    this.beams = [];
    this.tris = [];
    this.events = [];
    this.compDirty = true;
    this.time = 0;
  }

  node(x, y, m, o = {}) {
    const n = {
      id: this.nodes.length, x, y, px: x, py: y, vx: 0, vy: 0, m, w: 1 / m,
      r: o.r ?? 0.2, fx: 0, fy: 0, wheel: !!o.wheel, brake: 0, stowed: false,
      sleeping: false, contact: 0, cnx: 0, cny: 1, slip: 0, impact: 0, surf: 0, muK: o.muK ?? 1,
      buoy: o.buoy ?? 1, flood: 0, wet: 0, comp: 0, cda: o.cda ?? 0, cdn: o.cdn ?? 0,
      axn: null, aero: false, spin: 0, tag: o.tag || '', fxT: 0, links: [], fire: null,
    };
    this.nodes.push(n);
    return n;
  }

  beam(a, b, o = {}) {
    const rest = Math.hypot(b.x - a.x, b.y - a.y);
    const s = o.s ?? 1;
    const bm = {
      a, b, rest, rest0: rest, comp: o.comp ?? 0, df: o.df ?? 0.015, c: o.c ?? 0,
      yT: (o.yT ?? 0.02) * s, yC: (o.yC ?? 0.014) * s, maxT: 1 + (o.maxT ?? 0.05),
      minC: o.minC ?? 0.72, snapT: (o.snapT ?? 0.05) * Math.sqrt(s), frag: o.frag ?? 0.7, snapC: o.snapC ?? Infinity,
      pr: o.pr ?? 0.6, broken: 0, damage: 0, faces: [], tag: o.tag || '', def: 0, ref: o.ref || null,
    };
    a.links.push(bm); b.links.push(bm);
    this.beams.push(bm);
    return bm;
  }

  tri(a, b, c) {
    const A0 = 0.5 * ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
    const t = { a, b, c, A0, on: true };
    // A triangle may resist inversion only while all three edges still exist.
    for (const [u,v] of [[a,b],[b,c],[c,a]]) {
      const edge = u.links.find(e => e.a === v || e.b === v);
      if (edge) edge.faces.push(t);
    }
    this.tris.push(t);
    return t;
  }

  breakBeam(bm, v = 0) {
    if (bm.broken) return;
    bm.broken = 1;
    if (bm.a.sleeping || bm.b.sleeping) this.wake();
    for (const face of bm.faces) face.on = false;
    this.compDirty = true;
    this.events.push({ type: 'break', beam: bm, x: (bm.a.x + bm.b.x) / 2, y: (bm.a.y + bm.b.y) / 2, v });
  }

  wake() {
    for (const n of this.nodes) n.sleeping = false;
    // restart the quiet timers too, or a resting wreck drops straight back to sleep next tick
    if (this.groups) for (const g of this.groups) g.quiet = 0;
  }

  // Sleep grounded islands independently. A loose strut should not keep the
  // entire crash site moving. Use mass-weighted energy, including rotation.
  settle(dt) {
    for (const g of this.groups) {
      if (g.nodes[0].sleeping) continue;
      let speed2 = 0, mass = 0, supported = false;
      for (const n of g.nodes) {
        speed2 += n.m * (n.vx*n.vx+n.vy*n.vy);
        mass += n.m;
        if (n.contact && !n.wet && Math.abs(this.world.slope(n.x)) < .38) supported = true;
      }
      g.quiet = supported && speed2 < mass*.25 ? g.quiet+dt : 0;
      if (g.quiet < .65) continue;
      for (const n of g.nodes) {
        n.sleeping = true;
        n.fx = n.fy = n.vx = n.vy = n.slip = 0;
      }
    }
  }

  step(h) {
    const nodes = this.nodes, beams = this.beams, W = this.world, g = W?.g ?? G;
    this.time += h;
    // integrate
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.sleeping) { n.fx=n.fy=0; continue; }
      let ax = n.fx * n.w, ay = n.fy * n.w - g;
      n.fx = 0; n.fy = 0;
      if (!n.stowed && n.y < 0 && W.height(n.x) < 0) {
        const depth = -n.y, draft = n.draft || .6;
        const wet = Math.min(1,depth/draft);
        const rho = 1000;
        const area = n.waterArea ?? n.m/rho;
        const vx = n.vx, vy = n.vy, speed = Math.abs(vx);
        // Pressure drag F = 1/2 rho Cd A v². Integrate each velocity
        // component implicitly to prevent reversing even a tiny fragment.
        const breach = n.links.some(b=>b.broken);
        const entry = Math.max(0,-vy);
        const incidence = entry/(speed+entry+1);
        const drag = (n.waterCd ?? .03) + incidence*.15 + (breach ? .06 : 0);
        const k = .5*rho*area*wet*n.w;
        const planing = (n.planeLift || 0) * Math.max(0,1-wet*.9);
        const lift = k*planing*speed*speed;
        // Pressure lift is paid for by horizontal resistance. Suppress lift
        // on exit, where the surface can no longer push on the hull.
        const liftScale = Math.max(0,1-Math.max(0,vy)/3);
        n.vx /= 1+h*(k*drag*speed + wet*.36);
        n.vy /= 1+h*(k*(.65*Math.abs(vy)+.09*speed)+wet*1.8);
        n.flood = Math.min(1,n.flood+h*wet*(breach ? .22 : .012));
        const displaced = (n.volume ?? n.m/rho)*wet*(1-.97*n.flood);
        ay += g*rho*displaced*n.w + lift*liftScale;
        if (!n.wet) {
          n.wet = 1;
          if (entry>10) this.impact(n,0,.8*entry,h);
          if (speed+entry>6) this.events.push({ type:'splash',n,sp:Math.hypot(vx,vy),entry });
        }
      } else n.wet = 0;
      n.vx += ax * h; n.vy += ay * h;
      n.px = n.x; n.py = n.y;
      n.x += n.vx * h; n.y += n.vy * h;
    }
    // beams
    for (let it = 0; it < 2; it++) {
      for (let i = 0; i < beams.length; i++) {
        const bm = beams[i];
        if (bm.broken || bm.a.sleeping) continue;
        const a = bm.a, b = bm.b;
        const dx = b.x - a.x, dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1e-6;
        let C = len - bm.rest;
        const s = C / bm.rest;
        // damaged or heated metal yields sooner
        const soft = 1 - .6 * bm.damage, yT = bm.yT * soft, yC = bm.yC * soft;
        if (s > yT) {
          if (s > bm.snapT * (1 - .55 * bm.damage)) { this.breakBeam(bm, s * bm.rest / h); continue; }
          // every cycle of yielding work-hardens and cracks the member a little more
          if (it === 0) { bm.damage = Math.min(1, bm.damage + (s - yT) / bm.yT * .012); if (bm.damage >= 1) { this.breakBeam(bm, s * bm.rest / h); continue; } }
          bm.rest += (s - yT) * bm.rest * bm.pr;
          if (bm.rest > bm.rest0 * bm.maxT) { this.breakBeam(bm, s * bm.rest / h); continue; }
          bm.def = bm.rest / bm.rest0 - 1;
          C = len - bm.rest;
        } else if (-s > bm.snapC) { this.breakBeam(bm, -s * bm.rest / h); continue; }
        else if (s < -yC) {
          const lim = bm.rest0 * bm.minC;
          if (it === 0) bm.damage = Math.min(.95, bm.damage + (-s - yC) / bm.yC * .006);
          if (bm.rest > lim) {
            bm.rest = Math.max(lim, bm.rest - (-s - yC) * bm.rest * bm.pr);
            // a member crushed to its limit either jams solid or shatters
            if (bm.rest <= lim && bm.frag > 0 && bm.damage + bm.frag + Math.abs(s) >= .8) { this.breakBeam(bm, -s * bm.rest / h); continue; }
            bm.def = bm.rest / bm.rest0 - 1;
            C = len - bm.rest;
          }
        }
        const wsum = a.w + b.w + bm.comp / (h * h);
        const l = C / (wsum * len);
        a.x += dx * l * a.w; a.y += dy * l * a.w;
        b.x -= dx * l * b.w; b.y -= dy * l * b.w;
      }
    }
    // keep cells from turning inside out
    const tris = this.tris;
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i];
      if (!t.on || t.a.sleeping) continue;
      const a = t.a, b = t.b, c = t.c;
      const A = 0.5 * ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
      const min = t.A0 * 0.12;
      const C = t.A0 > 0 ? A - min : A - min;
      if (t.A0 > 0 ? C >= 0 : C <= 0) continue;
      const gax = 0.5 * (b.y - c.y), gay = 0.5 * (c.x - b.x);
      const gbx = 0.5 * (c.y - a.y), gby = 0.5 * (a.x - c.x);
      const gcx = 0.5 * (a.y - b.y), gcy = 0.5 * (b.x - a.x);
      const den = a.w * (gax * gax + gay * gay) + b.w * (gbx * gbx + gby * gby) + c.w * (gcx * gcx + gcy * gcy);
      if (den < 1e-9) continue;
      const l = -C / den * 0.5;
      a.x += gax * l * a.w; a.y += gay * l * a.w;
      b.x += gbx * l * b.w; b.y += gby * l * b.w;
      c.x += gcx * l * c.w; c.y += gcy * l * c.w;
    }
    // collisions + velocity
    const ih = 1 / h;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.sleeping) continue;
      n.contact = 0;
      if (!n.stowed) this.collide(n, h);
      n.vx = (n.x - n.px) * ih; n.vy = (n.y - n.py) * ih;
      if (n.fxT > 0) n.fxT -= h;
    }
    // damping along beams
    for (let i = 0; i < beams.length; i++) {
      const bm = beams[i];
      if (bm.broken || bm.a.sleeping) continue;
      const a = bm.a, b = bm.b;
      let dx = b.x - a.x, dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1e-6;
      dx /= len; dy /= len;
      if (bm.damage > .35 && bm.tag !== 'gear') {
        // a cracked, bent member keeps tearing while it carries load: the
        // weight of a twisted section can finish what the impact started
        const load = Math.abs(len / bm.rest - 1) / bm.yT;
        if (load > .5) {
          bm.damage += h * .35 * bm.damage * load * (1 + 4 * Math.abs(bm.def));
          if (bm.damage >= 1) { this.breakBeam(bm, 0); continue; }
        }
      }
      const vr = (b.vx - a.vx) * dx + (b.vy - a.vy) * dy;
      const ws = a.w + b.w;
      let j = bm.c ? Math.min(bm.c * h, 0.9 / ws) * vr : bm.df * vr / ws;
      a.vx += dx * j * a.w; a.vy += dy * j * a.w;
      b.vx -= dx * j * b.w; b.vy -= dy * j * b.w;
    }
  }

  // Resolve the local change of velocity along the connected load paths.
  // Specific impact energy scales with delta-v squared. Transverse loads
  // bend a joint, while axial compression shortens its stress-free length.
  impact(n, dvx, dvy, h) {
    const speed = Math.hypot(dvx, dvy);
    if (speed < 7 || n.wheel) return;
    for (const b of n.links) {
      if (b.broken || b.tag === 'gear') continue;
      const other = b.a === n ? b.b : b.a;
      const dx = other.x - n.x, dy = other.y - n.y;
      const axial = (dx*dvx + dy*dvy) / (Math.hypot(dx,dy) || 1);
      const transverse2 = Math.max(0, speed*speed - axial*axial);
      const resistance = (b.tag === 'fus' ? 39 : 30) * Math.sqrt(b.yC / .01);
      const work = (axial*axial + .32*transverse2) / (resistance*resistance);
      b.damage += Math.max(0, work - .08);
      if (b.damage >= 1) {
        this.breakBeam(b, speed);
      } else if (axial > 6 && work > .08) {
        // Bound shortening by the distance actually travelled during contact.
        const crush = Math.min(.38*axial*h/b.rest, (work-.08)*.13);
        b.rest = Math.max(b.rest0*b.minC, b.rest*(1-crush));
        b.def = b.rest/b.rest0 - 1;
      }
    }
  }

  collide(n, h) {
    const W = this.world;
    const obs = W.near(n.x);
    if (obs) {
      for (let k = 0; k < obs.length; k++) {
        const o = obs[k];
        if (o.gone || Math.max(n.px,n.x)<o.x0-n.r || Math.min(n.px,n.x)>o.x1+n.r ||
            Math.min(n.py,n.y)>o.y1+n.r || Math.max(n.py,n.y)<o.y0-n.r) continue;
        // Sweep thin walls and roof sections between solver samples.
        const dx=n.x-n.px,dy=n.y-n.py;
        const xEnter=dx?((dx>0?o.x0-n.r:o.x1+n.r)-n.px)/dx:-Infinity;
        const xExit=dx?((dx>0?o.x1+n.r:o.x0-n.r)-n.px)/dx:Infinity;
        const yEnter=dy?((dy>0?o.y0-n.r:o.y1+n.r)-n.py)/dy:-Infinity;
        const yExit=dy?((dy>0?o.y1+n.r:o.y0-n.r)-n.py)/dy:Infinity;
        if(Math.max(0,xEnter,yEnter)>Math.min(1,xExit,yExit) ||
           (xExit<=0 || yExit<=0)) continue;
        const sp = Math.hypot(n.vx, n.vy);
        if(o.material && strike(this,o,n,Math.abs(xEnter>=yEnter?n.vx:n.vy))) continue;
        if (o.brk && sp * Math.sqrt(n.m) > o.brk) {
          o.hp -= 1;
          const j = o.jolt;
          n.x = n.px + (n.x - n.px) * (1 - j); n.y = n.py + (n.y - n.py) * (1 - j);
          if (n.fxT <= 0) { n.fxT = 0.05; this.events.push({ type: 'obst', o, n, sp }); }
          if (o.hp <= 0) { o.gone = true; this.events.push({ type: 'obstGone', o, n, sp }); }
          continue;
        }
        const beforeX = n.x, beforeY = n.y;
        let d;
        if(yEnter>xEnter && dy>0 && n.py<=o.y0-n.r*.5){
          n.y=o.y0-n.r;
        } else if (xEnter>=yEnter && n.px <= o.x0 - n.r * 0.5) {
          d = n.x - (o.x0 - n.r); n.x = o.x0 - n.r;
          const dy = n.y - n.py, f = Math.min(Math.abs(dy), 0.5 * d); n.y -= Math.sign(dy) * f;
        } else if (xEnter>=yEnter && n.px >= o.x1 + n.r * 0.5) {
          d = (o.x1 + n.r) - n.x; n.x = o.x1 + n.r;
          const dy = n.y - n.py, f = Math.min(Math.abs(dy), 0.5 * d); n.y -= Math.sign(dy) * f;
        } else {
          d = (o.y1 + n.r) - n.y; n.y = o.y1 + n.r;
          const dx = n.x - n.px, f = Math.min(Math.abs(dx), 0.5 * d); n.x -= Math.sign(dx) * f;
        }
        this.impact(n, (n.x-beforeX)/h, (n.y-beforeY)/h,h);
        n.contact = 2;
        if (sp > 4 && n.fxT <= 0) { n.fxT = 0.06; this.events.push({ type: 'hit', n, sp, slip: sp, surf: 0, wall: 1, obstacle:o.parent??o }); }
      }
    }
    const gh = W.height(n.x);
    if (n.y - n.r < gh) {
      const sl = W.slope(n.x), inv = 1 / Math.hypot(sl, 1), nx = -sl * inv, ny = inv;
      const d = (gh + n.r - n.y) * ny;
      n.x += nx * d; n.y += ny * d;
      const tx = ny, ty = -nx;
      const dt = (n.x - n.px) * tx + (n.y - n.py) * ty;
      const S = W.surface(n.x);
      let maxf;
      if (n.wheel) maxf = (S.roll + (n.flat?.19:0) + n.brake * S.brake * (W.weather==="rain" && S.id===0?.68:1)) * d + S.roll * 0.004 * Math.abs(dt);
      else maxf = S.mu * n.muK * d + S.plough * Math.abs(dt);
      const f = Math.min(Math.abs(dt), maxf), sg = dt < 0 ? -1 : 1;
      n.x -= tx * sg * f; n.y -= ty * sg * f;
      if (d > 7*h) this.impact(n, (nx*d-tx*sg*f)/h, (ny*d-ty*sg*f)/h,h);
      n.contact = 1; n.cnx = nx; n.cny = ny; n.surf = S.id;
      n.slip = (dt - sg * f) / h;
      n.impact = -(n.vx * nx + n.vy * ny);
      if(n.wheel){
        n.spin+=dt/n.r*(1-.85*n.brake);
        n.compression=Math.min(.14,Math.max(0,n.impact)*.012+.026);
      }
      if (n.fxT <= 0 && (n.impact > 2.5 || (!n.wheel && Math.abs(n.slip) > 6) || (n.wheel && n.impact > 1.2 && Math.abs(n.slip) > 15))) {
        n.fxT = 0.035;
        this.events.push({ type: 'hit', n, sp: n.impact, slip: n.slip, surf: S.id });
      }
    }
  }

  // label connected components; returns count
  components() {
    const nodes = this.nodes;
    for (const n of nodes) n.comp = -1;
    let c = 0;
    const stack = [];
    for (const s of nodes) {
      if (s.comp >= 0) continue;
      s.comp = c; stack.push(s);
      while (stack.length) {
        const n = stack.pop();
        for (const bm of n.links) {
          if (bm.broken) continue;
          const o = bm.a === n ? bm.b : bm.a;
          if (o.comp < 0) { o.comp = c; stack.push(o); }
        }
      }
      c++;
    }
    this.groups = Array.from({length:c},()=>({nodes:[],quiet:0}));
    for (const n of nodes) this.groups[n.comp].nodes.push(n);
    this.compDirty = false;
    return c;
  }
}
