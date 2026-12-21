import {bays} from './structures.js';
// Terrain, surfaces, obstacles and wind.
const X0 = -9000, X1 = 40000, DX = 2;
// [x, height, roughness]
const KEYS = [
  [-9000, -60, 0], [-4200, -40, 0], [-2600, -6, 0.15], [-2000, 20, 0.2], [-1400, 20, 0], [3600, 20, 0],
  [4600, 45, 1], [5800, 110, 1], [6600, -14, 0.15], [7300, -14, 0.15], [8200, 90, 1], [9500, 260, 1.5],
  [11000, 620, 2.2], [12200, 880, 2.5], [13200, 520, 2.2], [14800, 240, 1.5], [16500, 60, 0.3],
  [17200, 60, 0], [23400, 60, 0], [24400, 90, 1], [26500, 30, 0.6], [28000, -8, 0.15], [30000, -50, 0], [40000, -60, 0],
];
export const SURF = [
  { id: 0, name: 'asphalt', mu: 0.42, roll: 0.012, brake: 0.55, plough: 0.0006 },
  { id: 1, name: 'grass', mu: 0.55, roll: 0.06, brake: 0.38, plough: 0.006 },
  { id: 2, name: 'sand', mu: 0.6, roll: 0.14, brake: 0.4, plough: 0.012 },
  { id: 3, name: 'rock', mu: 0.6, roll: 0.1, brake: 0.5, plough: 0.003 },
  { id: 4, name: 'snow', mu: 0.3, roll: 0.09, brake: 0.2, plough: 0.009 },
  { id: 5, name: 'bed', mu: 0.5, roll: 0.2, brake: 0.3, plough: 0.012 },
  {id:6,name:'mud',mu:.66,roll:.16,brake:.25,plough:.014},
];

export const TOWER={base:1.4,shaft:.56,deck:1.6,roof:1.5};
function towerParts(o){
  const x=(o.x0+o.x1)/2,y=o.y0+1,h=o.y1-y;
  const part=(width,y0,y1)=>({x0:x-width/2,x1:x+width/2,y0,y1,parent:o});
  const parts=[part(TOWER.base*o.w,o.y0,y+3.5),
    ...Array.from({length:6},(_,i)=>{
      const step=(h*.8-4)/6;
      return part(TOWER.shaft*o.w,y+3.5+i*step,y+3.5+(i+1)*step);
    }),
    part(TOWER.deck*o.w,y+h*.8-.5,y+h*.8),
    ...Array.from({length:7},(_,i)=>part(o.w*(1+.4*(i+.5)/7),y+h*(.8+i*.02),y+h*(.82+i*.02))),
    part(TOWER.roof*o.w,y+h*.94,o.y1),part(.6,o.y1,o.y1+6)];
  o.cols=1;
  o.parts=parts.map((b,id)=>{
    const material=id<7?'column':id===7||id>=15?'roof':'glass';
    return Object.assign(b,{id,material,damage:0,vy:0,state:0,base:b.y0,height:b.y1-b.y0,
      capacity:material==='column'?1250000:material==='glass'?35000:85000});
  });
  return o.parts;
}

function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

function gen(x) {
  let i = 0;
  while (i < KEYS.length - 2 && x > KEYS[i + 1][0]) i++;
  const a = KEYS[i], b = KEYS[i + 1];
  let t = (x - a[0]) / (b[0] - a[0]); t = t < 0 ? 0 : t > 1 ? 1 : t;
  const s = t * t * (3 - 2 * t);
  const base = a[1] + (b[1] - a[1]) * s, rough = a[2] + (b[2] - a[2]) * s;
  const n = 18 * Math.sin(x / 310 + 1.3) + 9 * Math.sin(x / 127 + 4.1) + 4 * Math.sin(x / 53 + 0.7) + 1.2 * Math.sin(x / 19 + 2.2);
  return base + n * rough;
}

export class World {
  constructor() {
    this.n = ((X1 - X0) / DX | 0) + 1;
    this.h = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) this.h[i] = gen(X0 + i * DX);
    this.g = 9.81;
    this.runways = [{ x0: 0, x1: 2800, y: 20, name: 'ALFA' }, { x0: 18000, x1: 20400, y: 60, name: 'BRAVO' }];
    this.wind = { speed: 3, gust: 0.3 };
    this.time = 0;
    this.reset();
  }

  reset() {
    this.damaged=new Set(); this.falling=new Set(); this.obst = []; this.decor = []; this.buckets = new Map();
    this.populate();
  }

  // The damageable part of the world, so a job can fly in a fresh one and give this one back.
  take() { const { damaged, falling, obst, decor, buckets } = this; return { damaged, falling, obst, decor, buckets }; }
  give(state) { Object.assign(this, state); }
  // Forget the solid parts of earlier wrecks; buildings and trees keep their damage.
  removeWrecks() {
    const gone = new Set(this.obst.filter(o => o.kind === 'wreck'));
    if (!gone.size) return;
    // wrecks are always added last, so every other obstacle keeps its index
    this.obst = this.obst.filter(o => !gone.has(o));
    for (const [k, l] of this.buckets) this.buckets.set(k, l.filter(o => !gone.has(o)));
  }

  height(x) {
    let f = (x - X0) / DX;
    if (f < 0) f = 0; else if (f > this.n - 2) f = this.n - 2;
    const i = f | 0;
    return this.h[i] + (this.h[i + 1] - this.h[i]) * (f - i);
  }
  slope(x) {
    let f = (x - X0) / DX;
    if (f < 0) f = 0; else if (f > this.n - 2) f = this.n - 2;
    const i = f | 0;
    return (this.h[i + 1] - this.h[i]) / DX;
  }
  surface(x) {
    for (const r of this.runways) if (x >= r.x0 - 60 && x <= r.x1 + 60) return SURF[0];
    const h = this.height(x);
    if(this.weather==="rain" && h>=3 && h<480) return SURF[6];
    return SURF[h < 0 ? 5 : h < 3 ? 2 : h > 700 ? 4 : h > 480 ? 3 : 1];
  }
  near(x) { return this.buckets.get(Math.floor(x / 64)); }

  blocked(x,r=.35){
    return this.height(x)<-.1 || Math.abs(this.slope(x))>.65 ||
      this.near(x)?.some(o=>!o.gone && x+r>o.x0 && x-r<o.x1 && o.y0<this.height(x)+1.7);
  }

  // wind vector at a point (m/s): steady flow with a ground boundary layer plus turbulence
  windAt(x, y, out) {
    const agl = Math.max(0, y - Math.max(0,this.height(x)));
    const prof = Math.min(1.6, 0.35 + 0.65 * Math.pow(Math.min(agl, 600) / 60, 0.25));
    const t = this.time, g = this.wind.gust * (2 + Math.abs(this.wind.speed) * 0.35);
    out.x = this.wind.speed * prof + g * (Math.sin(t * 0.9 + x * 0.004) + 0.6 * Math.sin(t * 2.3 + x * 0.011 + 1.7));
    out.y = g * 0.7 * (Math.sin(t * 1.3 + x * 0.006 + 0.5) + 0.5 * Math.sin(t * 3.1 + x * 0.013));
    return out;
  }

  add(o) {
    o.gone = false; o.fall = 0;
    o.index=this.obst.length; this.obst.push(o);
    for(const shape of o.kind==='tower'?towerParts(o):['hangar','bldg'].includes(o.kind)?bays(o):[o]) this.indexShape(shape);
  }
  indexShape(o){
    for (let b = Math.floor((o.x0 - 2) / 64); b <= Math.floor((o.x1 + 2) / 64); b++) {
      let l = this.buckets.get(b);
      if (!l) this.buckets.set(b, l = []);
      l.push(o);
    }
  }
  box(kind, x, w, h, extra = {}) {
    const y0 = Math.min(this.height(x), this.height(x + w)) - 1;
    this.add({ kind, x0: x, x1: x + w, y0, y1: Math.max(this.height(x), this.height(x + w)) + h, w, h, ...extra });
  }

  populate() {
    const R = rng(7);
    // airport ALFA
    for (let x = -900; x <= -150; x += 150) this.box('pole', x, 0.5, 3 + (-x) / 300, { brk: 120, hp: 3, jolt: 0.1 });
    this.box('hangar', -1320, 70, 15, { seed: 1 });
    this.box('light', -2350, 7, 30);
    this.box('tower', 3120, 11, 40);
    this.box('tank', 3260, 22, 11, {});
    this.box('tank', 3290, 22, 11, {});
    this.box('pole', 2900, 0.5, 8, { brk: 150, hp: 3, jolt: 0.12, sock: 1 });
    this.decor.push({ kind: 'terminal', x: 700, w: 520, h: 22 }, { kind: 'hangars', x: 1500, w: 400, h: 18 }, { kind: 'terminal', x: 18700, w: 240, h: 12 }, {kind:'hangars',x:19040,w:400,h:14 });
    // airport BRAVO
    for (let x = 17250; x <= 17850; x += 150) this.box('pole', x, 0.5, 3 + (18000 - x) / 300, { brk: 120, hp: 3, jolt: 0.1 });
    this.box('tower', 20620, 11, 46);
    this.box('hangar', 20700, 80, 17, { seed: 2 });
    // city
    for (let x = 20900; x < 23300;) {
      const w = 18 + R() * 30, h = 14 + R() * R() * 80;
      this.box('bldg', x, w, h, { seed: (R() * 1e6) | 0 });
      x += w + 6 + R() * 40;
    }
    this.box('mast', 5795, 2.2, 62, { brk: 1400, hp: 6, jolt: 0.3 });
    // forests
    for (const [a, b, dens] of [[3850, 5700, 1], [7500, 9400, 1], [14900, 16400, 0.8], [23500, 26600, 1], [-1900, -1450, 0.6]]) {
      for (let x = a; x < b;) {
        const h = 6 + R() * 9, pine = R() < 0.45 || this.height(x) > 180;
        if (Math.abs(this.slope(x)) < 0.6 && Math.abs(x - 5795) > 14)
          this.box(pine ? 'pine' : 'tree', x, 0.7, h, { brk: 380, hp: 5, jolt: 0.22, seed: R() });
        x += (5 + R() * R() * 60) / dens;
      }
    }
  }
}
