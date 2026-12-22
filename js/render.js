import {drawBays} from './structures.js';
import {gates,cirrus,verge,apron,atmosphere,combustion,mist,strata} from './scenery.js';
import {TOWER} from './world.js';
import { drawCabin, drawRescue } from "./cabin.js";
import { drawDolls } from "./dolls.js";
import { drawAirport } from "./airport.js";
// World, effects and instrument rendering.
import { drawAircraft, drawLights, panelPaint } from './acdraw.js';
import { clamp, hash, KT, FT, FPM, heightFt } from './util.js';

const SKY = [
  { top: '#2263a2', mid: '#519bd5', low: '#cfe6f6', amb: null, sun: '#fffdf2', cloud: 'day', haze: '#b9d5ea' },
  { top: '#403a68', mid: '#ee9275', low: '#ffe8b1', amb: 'rgba(70,30,60,0.12)', sun: '#fff0cf', cloud: 'dusk', haze: '#d99a86' },
  { top: '#02040b', mid: '#081226', low: '#14233f', amb: 'rgba(3,7,22,0.66)', sun: '#dfe8ff', cloud: 'night', haze: '#1a2a44' },
  {top:'#486187',mid:'#ffc891',low:'#ffe0ae',amb:'rgba(245,150,54,.075)',sun:'#ffedbd',cloud:'dusk',haze:'#f5c5ab'},
];
const GROUND = ['#5f8f48', '#4f8b3d', '#d6c48d', '#807c79', '#eef2f6', '#4a5a4c','#69533a'];
const DIRTC = ['#4a3220', '#c9b47e', '#6d6a66', '#f3f6f9'];

function sprite(inner, outer, hard = 0.0) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, inner); gr.addColorStop(hard || 0.35, inner.replace(/[\d.]+\)$/, m => (parseFloat(m) * 0.75) + ')')); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return c;
}

// Billowing smoke puff: overlapping lumps, lit from above and shaded underneath, with a soft outer edge.
function puff(r, g, b, seed) {
  const c = document.createElement('canvas'); c.width = c.height = 96;
  const x = c.getContext('2d');
  let s = seed * 7919 + 13; const R = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 16; i++) {
    const a = R() * 6.283, d = Math.pow(R(), 0.7) * 25, bx = 48 + Math.cos(a) * d, by = 50 + Math.sin(a) * d * 0.85, br = 13 + R() * 15;
    const L = 1 + (50 - by) / 50 * 0.45 + (R() - 0.5) * 0.08, f = v => Math.min(255, v * L + (L - 1) * 40) | 0;
    const col = `${f(r)},${f(g)},${f(b)}`, gr = x.createRadialGradient(bx, by - br * 0.3, 0, bx, by, br);
    gr.addColorStop(0, `rgba(${col},0.85)`); gr.addColorStop(0.55, `rgba(${col},0.6)`); gr.addColorStop(1, `rgba(${col},0)`);
    x.fillStyle = gr; x.beginPath(); x.arc(bx, by, br, 0, 6.283); x.fill();
  }
  x.globalCompositeOperation = 'destination-in';
  const m = x.createRadialGradient(48, 48, 0, 48, 48, 48);
  m.addColorStop(0, 'rgba(0,0,0,1)'); m.addColorStop(0.6, 'rgba(0,0,0,0.85)'); m.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = m; x.fillRect(0, 0, 96, 96);
  return c;
}
// Flame tongue: rounded hot base narrowing to a flickering tip, colour cooling with height.
function flame(stops, lean, split) {
  const c = document.createElement('canvas'); c.width = 48; c.height = 96;
  const x = c.getContext('2d');
  const gr = x.createLinearGradient(0, 96, 0, 0);
  gr.addColorStop(0, stops[0]); gr.addColorStop(0.3, stops[1]); gr.addColorStop(0.65, stops[2]); gr.addColorStop(1, stops[3]);
  x.fillStyle = gr;
  const tx = 24 + lean * 14;
  // three passes, widest and faintest first, give the tongue a soft glowing edge
  for (const [k, a] of [[1.22, 0.22], [1.1, 0.4], [1, 1]]) {
    x.save(); x.globalAlpha = a; x.translate(24, 80); x.scale(k, 1 + (k - 1) * 0.5); x.translate(-24, -80);
    x.beginPath(); x.moveTo(tx, 2);
    if (split) {
      // a forked tongue: two licks of flame torn apart by turbulence
      x.bezierCurveTo(tx + 4, 24, 40, 40, 38, 30); x.bezierCurveTo(37, 18, 46, 46, 42, 72);
    } else x.bezierCurveTo(30 + lean * 6, 30, 44, 50, 42, 72);
    x.bezierCurveTo(41, 90, 7, 90, 6, 72);
    x.bezierCurveTo(4, 52, 20 + lean * 8, 34, tx, 2);
    x.fill(); x.restore();
  }
  // bright, narrow inner core rising through the lower half
  const ig = x.createLinearGradient(0, 92, 0, 30);
  ig.addColorStop(0, stops[0]); ig.addColorStop(1, 'rgba(255,255,255,0)');
  x.globalAlpha = 0.7; x.fillStyle = ig; x.beginPath(); x.moveTo(24 + lean * 6, 30); x.quadraticCurveTo(34, 64, 30, 84); x.lineTo(18, 84); x.quadraticCurveTo(14, 64, 24 + lean * 6, 30); x.fill();
  return c;
}

// The night tint darkens the moon with everything else. Dodge the bright disc back up, above
// the ridges only. It gives way when the aircraft passes across.
function moonlight(ctx, W, H, skyline, ac, X, Y) {
  const mx = W * .69, my = H * .245;
  let near = 1e9;
  if (ac) for (const n of ac.nodes) near = Math.min(near, Math.hypot(X(n.x) - mx, Y(n.y) - my));
  const k = clamp((near - 24) / 40, 0, 1);
  if (!k) return;
  const g = ctx.createRadialGradient(mx, my, 0, mx, my, 60);
  g.addColorStop(0, `rgba(190,195,205,${k})`); g.addColorStop(.25, `rgba(190,195,205,${k})`); g.addColorStop(.3, `rgba(120,130,160,${k * .5})`); g.addColorStop(1, 'rgba(60,70,110,0)');
  ctx.save(); ctx.beginPath(); ctx.moveTo(mx - 64, -1); // only where the sky shows above the ridges
  for (let i = Math.max(0, mx - 64 >> 2); i <= Math.min(mx + 64 >> 2, W >> 2); i++) ctx.lineTo(i * 4, skyline[i] ?? H);
  ctx.lineTo(mx + 64, -1); ctx.clip();
  ctx.globalCompositeOperation = 'color-dodge'; ctx.fillStyle = g; ctx.fillRect(mx - 60, my - 60, 120, 120);
  // three faint seas
  ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = `rgba(120,132,160,${.3 * k})`; ctx.beginPath();
  for (const [x, y, r] of [[-4, -3, 4], [4, 1, 3], [-1, 6, 2.4]]) { ctx.moveTo(mx + x + r, my + y); ctx.arc(mx + x, my + y, r, 0, 6.2832); }
  ctx.fill(); ctx.restore();
}

export class Renderer {
  constructor(canvas, world, fx) {
    this.cv = canvas; this.ctx = canvas.getContext('2d', { alpha: false });
    this.world = world; this.fx = fx;
    this.V = { x: 0, y: 0, z: 6, cw: 0, ch: 0, dpr: 1 };
    this.spr = {
      smoke: [[30, 28, 27], [112, 110, 112], [226, 228, 232]].map(([r, g, b], i) => [0, 1, 2].map(v => puff(r, g, b, i * 3 + v + 1))),
      flame: [
        ['rgba(255,250,215,1)', 'rgba(255,206,80,0.95)', 'rgba(255,120,24,0.7)', 'rgba(220,60,10,0)'],
        ['rgba(255,205,90,1)', 'rgba(255,140,30,0.9)', 'rgba(230,70,12,0.6)', 'rgba(150,30,6,0)'],
        ['rgba(255,150,50,0.9)', 'rgba(230,80,20,0.7)', 'rgba(160,40,12,0.35)', 'rgba(90,20,8,0)'],
      ].map(st => [-1, 0, 1, -0.4, 0.4].map((l, i) => flame(st, l * 0.5, i > 2))),
      soot: sprite('rgba(14,11,9,1)', 'rgba(14,11,9,0)', 0.45),
      glow: sprite('rgba(255,150,60,1)', 'rgba(255,90,10,0)'),
      dust: [sprite('rgba(120,96,66,1)', 'rgba(120,96,66,0)'), sprite('rgba(214,196,150,1)', 'rgba(214,196,150,0)'), sprite('rgba(140,138,134,1)', 'rgba(140,138,134,0)'), sprite('rgba(244,247,250,1)', 'rgba(244,247,250,0)')],
      fire: [sprite('rgba(150,30,8,1)', 'rgba(90,10,0,0)'), sprite('rgba(255,120,20,1)', 'rgba(200,40,0,0)'), sprite('rgba(255,225,130,1)', 'rgba(255,110,10,0)')],
      cloud: { day: sprite('rgba(255,255,255,1)', 'rgba(255,255,255,0)', 0.5), dusk: sprite('rgba(255,200,170,1)', 'rgba(230,140,130,0)', 0.5), night: sprite('rgba(40,50,72,1)', 'rgba(30,38,58,0)', 0.5) },
    };
    const R = (() => { let s = 99; return () => { s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; return ((s ^ s >>> 13) >>> 0) / 4294967296; }; })();
    this.clouds = [];
    for (let i = 0; i < 130; i++) {
      const w = 150 + R() * 500, c = { x: -9000 + R() * 49000, y: 450 + R() * R() * 5200, puffs: [] };
      for (let k = 0; k < 6; k++) c.puffs.push([(R() - 0.5) * w, (R() - 0.5) * w * 0.14, w * (0.22 + R() * 0.25)]);
      this.clouds.push(c);
    }
    this.stars = Array.from({ length: 90 }, () => [R(), R() * 0.7, 0.4 + R()]);
  }

  // quality < 1 renders fewer pixels on phones that cannot keep up (see main.js)
  resize() {
    const dpr = Math.max(.55, Math.min(window.devicePixelRatio || 1, 2) * (this.quality ?? 1)), w = window.innerWidth, h = Math.ceil(this.viewHeight || window.innerHeight);
    // setting a canvas size wipes it, so leave it alone when nothing changed
    const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (this.cv.width !== cw || this.cv.height !== ch) { this.cv.width = cw; this.cv.height = ch; this.blank = true; }
    this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px';
    this.W = w; this.H = h; this.V.dpr = dpr;
  }

  draw(ac, cam, env) {
    const ctx = this.ctx, V = this.V, W = this.W, H = this.viewHeight || this.H, world = this.world, fx = this.fx;
    this.blank = false;
    const clear = world.weather === 'clear';
    const sk = SKY[env.tod], night = env.tod === 2 ? 1 : env.tod === 1 ? 0.35 : 0;
    const sh = fx.shakeAmt * fx.shakeAmt * 9 / Math.max(2, cam.z) * (+env.shake || 0);
    V.z = cam.z; V.x = cam.x + (Math.random() - 0.5) * sh; V.y = cam.y + (Math.random() - 0.5) * sh; V.cw = W / 2 + (cam.ox || 0); V.ch = cam.cy;
    const X = x => (x - V.x) * V.z + V.cw, Y = y => (V.y - y) * V.z + V.ch;
    ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
    // ---- sky
    const hz = env.tod===3?.52:env.tod===1?.44:clamp(Y(0) / H, 0.25, 1);
    // Reuse the vertical sky ramp and sun until the lighting or horizon changes.
    const key=[W,H,env.tod,Math.round(hz*100),env.tod===2?Math.floor(env.time*2):0,clear].join('/');
    if(this.skyKey!==key){
      const sky=this.sky??=document.createElement('canvas');
      sky.width=Math.ceil(W);sky.height=Math.ceil(H);
      const ctx=sky.getContext('2d',{alpha:false});
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, sk.top); g.addColorStop(hz * 0.72, sk.mid); g.addColorStop(hz, sk.low); g.addColorStop(1, env.tod === 1 ? '#e2a98a' : sk.low);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      if (env.tod === 2 && clear) { ctx.fillStyle = '#fff'; for (const s of this.stars) { ctx.globalAlpha = 0.7 + 0.3 * hash(s[0] * 90 + Math.floor(env.time * 2 + s[2] * 7)); const d = .7 + s[2] * 1.1; ctx.beginPath(); ctx.arc(s[0] * W, s[1] * H, d / 2 + .25, 0, 6.2832); ctx.fill(); } ctx.globalAlpha = 1; }
      const sunX = W * .69, sunY = H * .245;
      // rain, fog and overcast hide the sun and the moon
      if (clear) { const sy2 = env.tod === 1 ? H*.255 : sunY, r = env.tod === 2 ? 15 : 24;
        const sg = ctx.createRadialGradient(sunX, sy2, 0, sunX, sy2, r * 6); const halo = ['255,251,236', '255,214,160', '200,215,255', '255,240,205'][env.tod], k = [.5, .55, .14, .6][env.tod]; sg.addColorStop(0, sk.sun); sg.addColorStop(0.15, sk.sun); sg.addColorStop(0.172, `rgba(${halo},${k})`); sg.addColorStop(.4, `rgba(${halo},${k * .3})`); sg.addColorStop(.7, `rgba(${halo},${k * .07})`); sg.addColorStop(1, `rgba(${halo},0)`);
        ctx.fillStyle = sg; ctx.fillRect(sunX - r * 6, sy2 - r * 6, r * 12, r * 12); }
      this.skyKey=key;
    }
    ctx.drawImage(this.sky,0,0,W,H);
    cirrus(ctx,V,W,H,env,world);
    // ---- distant ridges
    const skyline = [];
    for (let l = 0; l < 3; l++) {
      const par = [0.03, 0.07, 0.16][l], base = V.ch + V.y * V.z * par * 0.6 + [10, 4, 0][l], amp = [70, 46, 30][l] * Math.min(1.4, 0.6 + V.z * 0.08);
      if (base - amp * 1.6 > H) continue;
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let px = 0; px <= W + 12; px += 4) {
        const wx = V.x * par + (px - W / 2) * (0.9 + l * 0.5) + l * 977;
        const hh = (Math.sin(wx * 0.004) * 0.5 + Math.sin(wx * 0.0093 + 1.7) * 0.3 + Math.sin(wx * 0.023 + 0.4) * 0.12 + .036*Math.sin(wx*.084)+.019*Math.sin(wx*.153)+.011*Math.cos(wx*.31)+.66) * amp - Math.abs(Math.sin(wx * .021 + l * 2)) * amp * [.34, .26, .16][l] + amp * .12;
        ctx.lineTo(px, base - hh);
        skyline[px >> 2] = Math.min(skyline[px >> 2] ?? H, base - hh);
      }
      ctx.lineTo(W, H);
      ctx.fillStyle = env.tod === 2 ? ['#0a1426', '#0b172a', '#0c1a2b'][l] : env.tod === 1 ? ['#c5877e', '#875971', '#493951'][l] : ['#96b2be', '#698e97', '#3e696a'][l];
      ctx.fill();
    }
    mist(ctx,W,H,Y(0),world,env,.5);
    // ---- clouds
    const cs = this.spr.cloud[sk.cloud];
    const cloudPass = (front) => {
      ctx.globalAlpha = front ? 0.3 : env.tod === 2 ? 0.55 : 0.7;
      for (let i = front ? 1 : 0; i < this.clouds.length; i += 2) {
        const c = this.clouds[i], x = X(c.x), y = Y(c.y);
        if (x < -900 * V.z || x > W + 900 * V.z || y < -400 * V.z || y > H + 400 * V.z) continue;
        for (const p of c.puffs) { const r = p[2] * V.z; ctx.drawImage(cs, x + p[0] * V.z - r, y - p[1] * V.z - r * 0.55, r * 2, r * 1.1); }
      }
      ctx.globalAlpha = 1;
    };
    cloudPass(false);
    // Distant apron, with slower parallax than the runway.
    for (const runway of world.runways) {
      if(V.x<runway.x0-200 || V.x>runway.x1+200) continue;
      const y=Y(runway.y);
      if(y>H+250) continue;
      const scale=Math.min(1.35,W/670,H/395)*Math.min(1,V.z/4);
      const shift=(V.x-runway.x0-260)*.22*V.z;
      ctx.save();ctx.translate(0,y);ctx.scale(scale,scale);
      for(let i=Math.floor(shift/scale/9)-1;i<(W+shift)/scale/9+2;i++){
        const x=i*9-shift/scale,h=7+hash(i)*14;
        ctx.fillStyle=night?'#1a2831':i%2?'#24584b':'#32654f';
        ctx.beginPath();ctx.moveTo(x-9,0);ctx.lineTo(x,-h);ctx.lineTo(x+9,0);ctx.fill();
      }
      ctx.translate((W*.115-shift)/scale,0);
      const rect=(x,y,w,h,col)=>{ctx.fillStyle=col;ctx.fillRect(x,y,w,h)};
      const concrete=night?'#494655':'#9eafb2', glass=night?'#e5b375':'#355567';
      rect(-120,-26,195,26,concrete);rect(-122,-28,198,3,'#647481');
      for(let i=-116;i<70;i+=11)rect(i,-21,9,8,glass);
      rect(-9,-90,18,90,concrete);rect(2,-90,7,90,'#71818a');
      rect(-17,-87,34,6,'#516372');rect(-20,-103,40,16,concrete);
      for(let i=-18;i<20;i+=9)rect(i,-102,8,11,glass);
      rect(-23,-106,46,4,'#455665');rect(-11,-111,22,5,concrete);
      rect(3,-136,1.5,25,'#495762');rect(2,-136,3,3,'#fd6551');
      rect(-6,-124,1,13,'#495762');
      ctx.restore();
    }
    // ---- background airport buildings
    const xl = V.x - V.cw / V.z - 20, xr = V.x + V.cw / V.z + 20;
    for (const d of world.decor) {
      const scale = Math.min(3.2,V.z*.19), x0 = V.cw + (d.x-V.x)*scale;
      const width = d.w*scale;
      if (x0+width<0 || x0>W) continue;
      const y=Y(world.height(d.x));
      ctx.save();
      ctx.translate(x0,y);
      ctx.scale(scale,scale);
      const terminal = d.kind==='terminal';
      const wall=ctx.createLinearGradient(0,-d.h,0,0);
      wall.addColorStop(0,night?'#384551':'#adbcbd');
      wall.addColorStop(1,night?'#1c2935':'#71878e');
      ctx.fillStyle=wall;ctx.fillRect(0,-d.h,d.w,d.h);
      ctx.fillStyle=night?'#17202a':'#536a73';ctx.fillRect(-1,-d.h,d.w+2,1.5);
      for(let x=0;x<d.w;x+=terminal?24:80){
        ctx.fillStyle=night?'#242c35':'#617781';ctx.fillRect(x,-d.h,1,d.h);
        if(terminal){
          for(let k=0;k<4;k++){
            ctx.fillStyle=night ? (hash(x+k)>.55?'#f0bf7b':'#2f3d4d') : '#405f71';
            ctx.fillRect(x+1+k*5.6,-d.h*.79,5.25,d.h*.32);
          }
          ctx.fillStyle='#314a57';ctx.fillRect(x+4,-6,15,6);
          ctx.fillStyle='#bac5c5';ctx.fillRect(x,-8,24,1);
        } else {
          ctx.fillStyle='#455763';ctx.fillRect(x+10,-13,60,13);
          ctx.fillStyle='#879aa0';
          for(let k=0;k<8;k++) ctx.fillRect(x+11+k*7,-12,6.6,12);
        }
      }
      if(terminal) gates(ctx,d,night,env.time);
      ctx.restore();
    }
    mist(ctx,W,H,Y(world.height(V.x)),world,env,.34);
    // ---- terrain
    const step = Math.max(2, Math.ceil(3 / V.z / 2) * 2), xs = Math.floor(xl / step) * step;
        {
      // earth cross-section, then a surface layer coloured by what grows or lies on it
      const dkk = env.tod === 2;
      ctx.beginPath(); ctx.moveTo(X(xs), H + 2);
      for (let x = xs; x <= xr + step; x += step) ctx.lineTo(X(x), Y(world.height(x)));
      ctx.lineTo(X(xr + step), H + 2); ctx.closePath();
      const gy = Y(world.height(V.x)), sg = ctx.createLinearGradient(0, gy, 0, gy + Math.max(120, 10 * V.z));
      sg.addColorStop(0, dkk ? '#2a221b' : '#485353'); sg.addColorStop(1, dkk ? '#120e0b' : '#20282d');
      ctx.fillStyle = sg; ctx.fill();
      strata(ctx,V,X,Y,H,world,xs,xr,step,dkk);
      const th = Math.max(3, 1.3 * V.z);
      let run = -1, pts = [];
      const flush = () => {
        if (pts.length < 2) return;
        ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1] - 0.5);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1] - 0.5);
        for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1] + th);
        ctx.closePath(); ctx.fillStyle = GROUND[run]; ctx.fill();
      };
      for (let x = xs; x <= xr + step; x += step) {
        const s = world.surface(x).id, p = [X(x), Y(world.height(x))];
        if (s !== run) { pts.push(p); flush(); run = s; pts = []; }
        pts.push(p);
      }
      flush();
    }
    // everything above the surface: smoke, fire light, rain and fog stop here, and never spill over the cut-away earth
    const air = new Path2D(); air.moveTo(-2, -2); air.lineTo(X(xs), -2);
    for (let x = xs; x <= xr + step; x += step) air.lineTo(X(x), Y(Math.max(0, world.height(x))) + 1.5);
    air.lineTo(X(xr + step), -2); air.closePath();
    // ---- runways
    for (const r of world.runways) {
      if (r.x1 + 80 < xl || r.x0 - 80 > xr) continue;
      const y = Y(r.y), th = Math.max(2, 0.5 * V.z);
      ctx.fillStyle = '#33363b'; ctx.fillRect(X(r.x0 - 60), y - 0.5, (r.x1 - r.x0 + 120) * V.z, th + 1);
      ctx.fillStyle = '#42494e';
      ctx.fillRect(X(r.x0-60),y+th,(r.x1-r.x0+120)*V.z,Math.max(4,V.z*.86));
      ctx.fillStyle = '#e9ecef';
      const mh = Math.max(1.2, 0.16 * V.z);
      for (let x = Math.max(r.x0 + 60, Math.floor(xl / 60) * 60); x < Math.min(r.x1 - 60, xr); x += 60) ctx.fillRect(X(x), y - 0.5, 30 * V.z, mh);
      for (const [a, b] of [[r.x0, r.x0 + 45], [r.x1 - 45, r.x1]]) ctx.fillRect(X(a), y - 0.5, (b - a) * V.z, mh * 1.6);
      ctx.fillStyle = '#f2c230';
      for (const m of [300, r.x1 - r.x0 - 300]) ctx.fillRect(X(r.x0 + m), y - 0.5, 22 * V.z, mh * 1.4);
      if (V.z > 2.5) { ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = `600 ${Math.max(8, 1.5 * V.z)}px Panel,sans-serif`; ctx.textAlign = 'center'; ctx.fillText(r.name, X(r.x0 - 30), y + th + Math.max(10, 2 * V.z)); }
    }
    verge(ctx,V,X,Y,world,xl,xr,night);
    for(const r of world.runways) if(xr>=r.x0 && xl<=r.x1)
      apron(ctx,r,V,X,Y,xl,xr,night,world.weather==='rain');
    drawAirport(ctx,V,X,Y,world,env,ac,env.quality??1);
    // ---- scars on the ground
    for (const d of fx.decals) {
      if (d.x + d.w < xl || d.x - d.w > xr) continue;
      if (d.kind === 'scorch') {
        // soot: soft blots of uneven size that thin out towards both ends
        const n = Math.max(2, Math.ceil(d.w / 1.9));
        for (let k = 0; k <= n; k++) {
          const f = k / n * 2 - 1, x = d.x + f * d.w * .46, q = hash(d.x * 3.1 + k * 7.7), w = (1.5 + 1.3 * q) * V.z, h = Math.max(1.5, (.2 + .2 * q) * V.z);
          if (x < xl - 4 || x > xr + 4) continue;
          ctx.globalAlpha = Math.min(1, d.a * (1 - .75 * f * f) * (.45 + .55 * hash(k * 3.3 + d.x)));
          ctx.drawImage(this.spr.soot, X(x) - w, Y(world.height(x)) - h * .3, w * 2, h * 2);
        }
        ctx.globalAlpha = 1;
        continue;
      }
      ctx.lineCap = 'round';
      if (d.kind === 'blood') {
        if (ac && ac.blood === false) continue;
        // splatter: a main stain with smaller drops flung either side
        const gx = X(d.x), gy = Y(world.height(d.x)), hw = Math.max(1.5, d.w * .5 * V.z), th = Math.max(1, .05 * V.z), sd = d.x * 7.31;
        ctx.fillStyle = `rgba(98,6,10,${d.a})`; ctx.beginPath(); ctx.ellipse(gx, gy + .03 * V.z, hw, th, 0, 0, 6.2832);
        if (V.z > 4) for (let k = 0; k < 5; k++) { const o = (hash(sd + k) - .5) * hw * 3.2, rr = hw * (.08 + .14 * hash(sd + k * 3)); ctx.moveTo(gx + o + rr, gy + .03 * V.z); ctx.ellipse(gx + o, gy + .03 * V.z, rr, th * .7, 0, 0, 6.2832); }
        ctx.fill();
        continue;
      }
      const a = d.x - d.w / 2, b = d.x + d.w / 2;
      ctx.strokeStyle = d.kind === 'gouge' ? `rgba(62,40,22,${d.a})` : `rgba(12,12,14,${d.a})`;
      ctx.lineWidth = Math.max(1.5, (d.kind === 'gouge' ? 0.5 : 0.22) * V.z);
      ctx.beginPath(); ctx.moveTo(X(a), Y(world.height(a)) + ctx.lineWidth * 0.4);
      if (d.w > 6) ctx.lineTo(X(d.x), Y(world.height(d.x)) + ctx.lineWidth * 0.4);
      ctx.lineTo(X(b), Y(world.height(b)) + ctx.lineWidth * 0.4); ctx.stroke();
    }
    ctx.lineCap = 'butt';
    // ---- obstacles
    for (const o of world.obst) { if (o.x1 < xl - 30 || o.x0 > xr + 30) continue; this.obstacle(ctx, o, X, Y, V.z, env); }
    this.aftermath?.draw(ctx,V,W);
    // ---- shadow
    if (ac) {
      this.shadows(ctx,ac,X,Y,V.z,env.tod);
      drawAircraft(ctx, V, ac);
      drawCabin(ctx,V,ac);
    }
    ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
    // ---- debris
    const kz = V.z * V.dpr;
    for (const d of fx.debris) {
      if (d.x < xl || d.x > xr || d.r * V.z < 0.6) continue;
      const c = Math.cos(d.a), s = Math.sin(d.a);
      ctx.setTransform(kz * c, -kz * s, -kz * s, -kz * c, X(d.x) * V.dpr, Y(d.y) * V.dpr);
      if (d.kind < 2) {
        const p = d.pts; ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); for (let i = 1; i < p.length; i++) ctx.lineTo(p[i][0], p[i][1]); ctx.closePath();
        ctx.fillStyle = d.col; ctx.fill();
        // panels too small on screen to show paint and sheen are drawn flat
        if (d.kind === 0 && d.r * V.z > 5) {
          ctx.save(); ctx.clip();
          // the sheen is in panel coordinates, so one gradient serves every frame
          if (!d.sheen) {
            d.sheen = ctx.createLinearGradient(0,-d.r,0,d.r);
            d.sheen.addColorStop(0,'#101a2880'); d.sheen.addColorStop(.7,'#faffff30'); d.sheen.addColorStop(1,'#28374366');
          }
          ctx.fillStyle=d.sheen;ctx.fill();
          ctx.lineWidth=.055;ctx.strokeStyle='#798590';ctx.stroke();
          ctx.lineWidth=.018;ctx.strokeStyle='#dfe5e8';ctx.stroke();
          ctx.fillStyle='#39455288';ctx.fillRect(-d.r,-.04,d.r*2,.04);
          if(d.mapping) panelPaint(ctx,d.mapping);
          else if (d.win) {
            ctx.fillStyle='#95a1aa';ctx.fillRect(-.18,-.23,.36,.46);
            ctx.fillStyle='#1a2531';ctx.fillRect(-.15,-.2,.3,.4);
          }
          ctx.restore();
        }
        if (d.char > 0.05) { ctx.fillStyle = `rgba(20,16,13,${Math.min(0.85, d.char)})`; ctx.fill(); }
      } else if (d.kind === 2) {
        ctx.fillStyle='#8c989e';ctx.fillRect(-.22,-.49,.09,.43);ctx.fillRect(-.22,-.49,.38,.035);
        ctx.fillStyle='#182636';ctx.fillRect(-.22,-.24,.16,.82);ctx.fillRect(-.21,-.24,.59,.16);
        ctx.fillStyle='#6383a0';ctx.fillRect(-.12,-.13,.5,.055);
        ctx.fillStyle='#d9e0e0';ctx.fillRect(-.22,.48,.16,.1);
        ctx.fillStyle='#a6b1ba';ctx.fillRect(-.14,.13,.38,.039);
      } else if (d.kind === 4) {
        // loose clothing: soft outline with a fold and a seam
        const p = d.pts; ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]);
        for (let i = 1; i <= p.length; i++) { const a = p[i - 1], b = p[i % p.length]; ctx.quadraticCurveTo(a[0] * 1.1, a[1] * 1.1, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
        ctx.closePath(); ctx.fillStyle = d.col; ctx.fill();
        ctx.strokeStyle = '#00000033'; ctx.lineWidth = .025; ctx.beginPath(); ctx.moveTo(p[0][0] * .6, p[0][1] * .2); ctx.lineTo(p[2][0] * .5, p[2][1] * .5); ctx.stroke();
        ctx.strokeStyle = '#ffffff44'; ctx.beginPath(); ctx.moveTo(p[0][0] * .8, p[0][1] * .8); ctx.lineTo(p[1][0] * .8, p[1][1] * .8); ctx.stroke();
      } else if (d.kind === 6) {
        // locker door: pale moulding, hinge arm and latch
        ctx.fillStyle='#9aa7ad';ctx.fillRect(-.42,-.07,.84,.14);ctx.fillStyle='#e6ecee';ctx.fillRect(-.41,-.03,.82,.095);
        ctx.fillStyle='#6d7a81';ctx.fillRect(-.06,-.02,.12,.03);ctx.fillRect(-.38,-.12,.03,.09);ctx.fillRect(.35,-.12,.03,.09);
      } else if (d.kind === 7) {
        // galley cart, dented, with a drawer half out
        ctx.fillStyle='#7f8b91';ctx.fillRect(-.2,-.42,.4,.84);ctx.fillStyle='#c4cdd1';ctx.fillRect(-.18,-.39,.36,.79);
        for(let i=0;i<4;i++){ctx.fillStyle='#98a4aa';ctx.fillRect(-.16+(i===2?.12:0),-.35+i*.19,.32,.16);ctx.fillStyle='#4c585f';ctx.fillRect(-.04+(i===2?.12:0),-.29+i*.19,.08,.025);}
        ctx.fillStyle='#20272c';ctx.fillRect(-.17,-.46,.08,.06);ctx.fillRect(.09,-.46,.08,.06);
      } else if (d.kind === 8) {
        // crushed length of ribbed air duct
        ctx.fillStyle='#a9aeb0';ctx.fillRect(-.28,-.1,.56,.2);ctx.fillStyle='#6d7478';for(let i=0;i<7;i++)ctx.fillRect(-.26+i*.08,-.1,.025,.2);ctx.fillStyle='#d5dadc';ctx.fillRect(-.28,.03,.56,.03);
      } else if (d.kind === 5) {
        // burst suitcase: shell, lid hinged open, lining and spilled contents
        ctx.fillStyle=d.col;ctx.fillRect(-.28,-.18,.56,.2);
        ctx.fillStyle='#d7c7a6';ctx.fillRect(-.25,-.01,.5,.05);
        ctx.fillStyle='#c94d3f';ctx.fillRect(-.2,.02,.16,.07);ctx.fillStyle='#3a62a8';ctx.fillRect(-.02,.02,.2,.06);
        ctx.save();ctx.translate(-.28,.02);ctx.rotate(1.9);ctx.fillStyle=d.col;ctx.fillRect(0,-.05,.56,.07);ctx.fillStyle='#bba98a';ctx.fillRect(0,0,.56,.025);ctx.restore();
        ctx.fillStyle='#151d2688';for(const x of [-.19,.14])ctx.fillRect(x,-.18,.047,.2);
      } else {
        ctx.fillStyle=d.col;ctx.fillRect(-.28,-.18,.56,.36);
        ctx.fillStyle='#151d2688';for(const x of [-.19,.14])ctx.fillRect(x,-.18,.047,.36);
        ctx.fillStyle='#dbc594';ctx.fillRect(.04,-.07,.13,.09);
      }
    }
    ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
    // ---- water
    { const wy = Y(0);
      if (wy < H) {
        let a = null;
        for (let x = xs; x <= xr + step; x += step) {
          const wet = world.height(x) < 0;
          if (wet && a === null) a = x;
          if ((!wet || x + step > xr + step) && a !== null) {
            const x0 = X(a - step), x1 = X(wet ? x : x), wg = ctx.createLinearGradient(0, wy, 0, wy + 30 * V.z);
            const c = env.tod === 2 ? '8,20,44' : env.tod === 1 ? '70,60,110' : '20,89,153';
            wg.addColorStop(0, `rgba(${c},0.48)`);
            wg.addColorStop(.16, `rgba(${c},0.79)`); wg.addColorStop(1, `rgba(${c},0.93)`);
            ctx.fillStyle = wg; ctx.fillRect(x0, wy, x1 - x0, H - wy);
            ctx.fillStyle = 'rgba(200,237,255,0.48)';
            ctx.fillRect(x0,wy,x1-x0,1);
            for (let k = Math.floor((a - step) / 9); k * 9 < x; k++) { const wx = k * 9 + Math.sin(env.time * 0.8 + k) * 2; if (wx > a - step && wx < x - 4) ctx.fillRect(X(wx), wy + (1 + Math.abs(k % 3)) * 0.25 * V.z, 3.5 * V.z, Math.max(1, 0.08 * V.z)); }
            a = null;
          }
        }
      } }
    if (fx.enabled) for (const f of fx.foam) {
      const t=f.life/f.max, x=X(f.x), width=f.size*V.z*(1.5-t*.6);
      if(x < -width || x>W+width || world.height(f.x)>0) continue;
      ctx.fillStyle = `rgba(215,245,255,${.52*t})`;
      ctx.beginPath();
      ctx.ellipse(x,Y(0)+1,width,Math.max(1,width*.08*t),0,0,Math.PI*2);
      ctx.fill();
      ctx.fillRect(x-width*.48,Y(0)+width*.14,width*.6,1);
    }
    drawRescue(ctx,V,ac);
    if (ac) drawDolls(ctx,V,ac);
    // ---- soft particles
    const P = fx.p, spr = this.spr;
    const budget=(this.quality??1);
    const skip=budget<.72 && P.length>450;
    // Composite the large translucent puffs once at reduced resolution.
    // Small opaque fragments, flame cores and sparks stay at native scale.
    if(P.length){
      const layer=this.haze ??= document.createElement('canvas');
      const scale=[.25,.5,.75][env.quality??1]*(this.quality??1);
      const w=Math.ceil(W*scale),h=Math.ceil(H*scale);
      if(layer.width!==w || layer.height!==h){layer.width=w;layer.height=h;}
      const haze=layer.getContext('2d');
      haze.setTransform(scale,0,0,scale,0,0);
      haze.clearRect(0,0,W+2,H+2);
      const thin=(this.quality??1)<.8 && P.length>500;
      for(const q of P){
        if(q.k!==0 && q.k!==4) continue;
        const x=X(q.x),y=Y(q.y),r=q.size*V.z;
        if(x<-r || x>W+r || y<-r || y>H+r) continue;
        if(thin && ((q.max*997)|0)%(skip?4:2)) continue;
        const t=Math.max(0,q.life/q.max);
        haze.globalAlpha=Math.min(1,q.a*(skip?2.6:thin?1.6:1))*(q.k===4?t:Math.min(1,t*1.6)*Math.min(1,(1-t)*8+.2));
        const sprite=q.k===4?spr.dust[q.c]:spr.smoke[q.c<.25?0:q.c<.75?1:2][(q.max*97|0)%3];
        if(q.k===4) haze.drawImage(sprite,x-r,y-r,r*2,r*2);
        else {
          // turned and stretched, so neighbours merge into one column instead of a row of balls
          const a=(q.max*211)%6.283, u=scale*r*1.45;
          haze.setTransform(Math.cos(a)*u,Math.sin(a)*u*.8,-Math.sin(a)*u,Math.cos(a)*u*.8,x*scale,y*scale);
          haze.drawImage(sprite,-1,-1,2,2);
          haze.setTransform(scale,0,0,scale,0,0);
        }
      }
      ctx.save();ctx.clip(air);ctx.drawImage(layer,0,0,W,H);ctx.restore();
    }
    for (let i = 0; i < P.length; i++) {
      const q = P[i], k = q.k;
      if (k<3 || k===4) continue;
      const x = X(q.x), y = Y(q.y), r = q.size * V.z;
      if (x < -r || x > W + r || y < -r || y > H + r) continue;
      const t = q.life / q.max;
      if (k === 7) {
        // a drop stretched along its flight, dark core and a tiny wet glint
        if (ac && ac.blood === false) continue;
        const sp = Math.hypot(q.vx, q.vy), s = Math.max(1.1, r), st = 1 + Math.min(2.2, sp * .12), an = Math.atan2(-q.vy, q.vx);
        ctx.globalAlpha = 1; ctx.fillStyle = '#7d0910'; ctx.beginPath(); ctx.ellipse(x, y, s * st * .8, s * .75, an, 0, 6.2832); ctx.fill();
        ctx.fillStyle = '#a3121a'; ctx.beginPath(); ctx.arc(x + Math.cos(an) * s * st * .35, y + Math.sin(an) * s * st * .35, s * .7, 0, 6.2832); ctx.fill();
        if (s > 2) { ctx.fillStyle = 'rgba(255,200,200,.5)'; ctx.fillRect(x - s * .2, y - s * .45, s * .35, s * .25); }
      }
      else if (k === 6) { ctx.globalAlpha = Math.min(1, t * 3) * .7; ctx.fillStyle = q.c ? '#d4b04a' : '#cfc8b4'; const s = Math.max(.8, r * .8), ro = q.a + q.life * 2; ctx.beginPath(); ctx.ellipse(x, y, s, s * .6, ro, 0, 6.2832); ctx.ellipse(x + Math.cos(ro) * s * .7, y + Math.sin(ro) * s * .7, s * .55, s * .45, -ro, 0, 6.2832); ctx.fill(); }
      else if (k === 3) { ctx.globalAlpha = 1; ctx.fillStyle = DIRTC[q.c]; const s = Math.max(1.2, r); ctx.beginPath();ctx.ellipse(x,y,s*.56,s*.31,q.life*7+q.vx,0,6.29);ctx.fill(); }
      else { ctx.globalAlpha = .8*t; ctx.fillStyle = '#e0f5ff';
        // spray: round drops drawn out along their path, a few large and most of them fine
        const s = Math.max(.7, r * (.22 + .5 * ((q.max * 613) % 1) ** 2)), st = 1 + Math.min(1.6, Math.hypot(q.vx, q.vy) * .07);
        ctx.beginPath(); ctx.ellipse(x, y, s * st, s * .8, Math.atan2(-q.vy, q.vx), 0, 6.2832); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    cloudPass(true);
    // ---- night tint, then everything that emits light
    if (sk.amb) { ctx.fillStyle = sk.amb; ctx.fillRect(0, 0, W, H); }
    if (env.tod === 2 && clear) moonlight(ctx, W, H, skyline, ac, X, Y);
    ctx.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.clip(air);
    for (let i = 0; i < P.length; i++) {
      const q = P[i];
      if(q.k!==1 && q.k!==2 || q.x<xl || q.x>xr) continue;
      if (q.y < 0 && world.height(q.x) < 0) continue;
      if (q.k === 1) {
        if(skip && ((q.max*997)|0)%2) continue;
        const x = X(q.x), y = Y(q.y), r = Math.max(1.5, q.size * V.z), t = q.life / q.max;
        if (x < -r * 2 || x > W + r * 2 || y < -r * 3 || y > H + r) continue;
        if(t<.18) continue;
        const fl = 0.75 + 0.4 * Math.sin(q.life * 23 + q.max * 50), w = r * 0.75 * (1.15 - 0.3 * fl), h = r * 1.9 * fl;
        const lean = q.vx > 1.2 ? 2 : q.vx < -1.2 ? 0 : [1, 3, 4][(q.max * 131 | 0) % 3];
        // soft burning gas first; only young, hot gas has a flame shape, so nothing hangs in the air as a loose teardrop
        ctx.globalAlpha = Math.min(1, t * 2.2) * .5;
        ctx.drawImage(spr.fire[t > .7 ? 2 : t > .35 ? 1 : 0], x - r * .85, y - r * 1.15, r * 1.7, r * 1.9);
        // a tongue needs something under it; higher up only the soft gas is left
        if (t < .5 || q.y - Math.max(0, world.height(q.x)) > q.size * 1.3) continue;
        ctx.globalAlpha = Math.min(1, (t - .5) * 5) * (0.35 + 0.5 * t);
        ctx.drawImage(spr.flame[t > 0.62 ? 0 : t > 0.3 ? 1 : 2][lean], x - w / 2, y - h * 0.8, w, h);
      } else if (q.k === 2) {
        const t=q.life/q.max;
        const x = X(q.x), y = Y(q.y);
        ctx.globalAlpha = .6 * Math.min(1, q.life * 4); ctx.strokeStyle = t>.8?'#fff0b8':t>.4?'#ffad45':'#e8571c'; ctx.lineWidth = Math.max(.75, 0.03 * V.z);
        const sl = Math.min(0.016 * V.z, 30 / (Math.hypot(q.vx, q.vy) + 1e-3));
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - q.vx * sl, y + q.vy * sl); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    if(fx.enabled) {
      ctx.globalCompositeOperation='source-over';
      combustion(ctx,V,X,Y,ac,W,H);
    }
    ctx.globalCompositeOperation='lighter';
    // fire light on the scene
    if (fx.enabled) {
      const illuminate = (x,y,size) => {
        const r = size * V.z, px = X(x), py = Y(y);
        if (px < -r || px > W+r || py < -r || py > H+r) return;
        ctx.globalAlpha=.07+night*.14;
        ctx.drawImage(spr.glow,px-r,py-r,r*2,r*2);
      };
      for (const n of ac.fires) illuminate(n.x,n.y,4*n.fire.size);
      for (const f of fx.gfires) illuminate(f.x,world.height(f.x),7*f.size);
    }
    ctx.restore();
    ctx.globalCompositeOperation='lighter';
    ctx.globalAlpha=1;
    for (const r of fx.rings) { ctx.strokeStyle = `rgba(255,235,200,${r.a * 0.5})`; ctx.lineWidth = Math.max(1, 0.5 * V.z); ctx.beginPath(); ctx.arc(X(r.x), Y(r.y), r.r * V.z, 0, 6.2832); ctx.stroke(); }
    // airfield lighting
    const la = 0.35 + night * 0.65, lr = Math.max(2.5, Math.min(4,0.155 * V.z)) * (1 + night);
    const dot = (x, y, rgb, a = la, r = lr) => { ctx.fillStyle = `rgba(${rgb},${a * 0.35})`; ctx.beginPath(); ctx.arc(x, y, r * 2.2, 0, 6.2832); ctx.fill(); ctx.fillStyle = `rgba(${rgb},${a})`; ctx.beginPath(); ctx.arc(x, y, r * 0.7, 0, 6.2832); ctx.fill(); };
    for (const r of world.runways) {
      if (r.x1 + 400 < xl || r.x0 - 400 > xr) continue;
      const y = Y(r.y) - 0.5 * V.z;
      for (let x = Math.max(r.x0, Math.ceil(xl / 60) * 60); x <= Math.min(r.x1, xr); x += 60) dot(X(x), y, x - r.x0 < 60 ? '80,255,120' : r.x1 - x < 300 ? '255,70,60' : '255,244,214');
      // PAPI: four lamps, white when above the 3 degree path
      if (ac) {
        const px = r.x0 + 300, ang = Math.atan2(ac.cy - r.y, Math.abs(px - ac.cx)) * 57.3;
        [3.5, 3.17, 2.83, 2.5].forEach((lim, i) => dot(X(px + i * 4), y - 1.2 * V.z, ang > lim ? '255,255,255' : '255,40,40', 0.95, lr * 1.15));
      }
    }
    if (night > 0) for (const o of world.obst) {
      if (o.gone || o.x1 < xl || o.x0 > xr) continue;
      if (o.kind === 'pole' && !o.sock) dot(X(o.x0), Y(o.y1), '255,250,220');
      else if (o.kind === 'mast' || o.kind === 'tower') { if (!o.parts?.some(b=>b.state) && (env.time % 2) < 1) dot(X((o.x0 + o.x1) / 2), Y(o.y1 + (o.kind === 'tower' ? 6 : 0)), '255,50,40', 1, lr * 1.3); }
      else if (o.kind === 'light') { const x = X((o.x0 + o.x1) / 2), y = Y(o.y1 - 3), a = env.time * 1.3, L = 400 * V.z, c = Math.cos(a); const bg = ctx.createLinearGradient(x, y, x + c * L, y); bg.addColorStop(0, `rgba(255,250,210,${0.5 * Math.abs(c)})`); bg.addColorStop(1, 'rgba(255,250,210,0)'); ctx.fillStyle = bg; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + c * L, y - L * 0.04); ctx.lineTo(x + c * L, y + L * 0.04); ctx.fill(); dot(x, y, '255,250,210', 1, lr * 1.6); }
    }
    ctx.globalCompositeOperation = 'source-over';
    if (ac) drawLights(ctx, V, ac, night, env.time);
    ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
    if(fx.enabled) { ctx.save(); ctx.clip(air); atmosphere(ctx,V,W,H,world,env,X,Y,xl,xr); ctx.restore(); }
    if (env.flash && fx.enabled && fx.flashAmt > 0.01) { ctx.fillStyle = `rgba(255,230,190,${fx.flashAmt})`; ctx.fillRect(0, 0, W, H); }
  }

  obstacle(ctx, o, X, Y, z, env) {
    const dk = env.tod === 2;
    const x0 = X(o.x0), x1 = X(o.x1), yb = Y(o.y0 + 1), yt = Y(o.y1), w = x1 - x0, h = yb - yt, cx = (x0 + x1) / 2;
    if (o.fall) { ctx.save(); ctx.translate(cx, yb); ctx.rotate(o.fall * o.fallDir); ctx.translate(-cx, -yb); }
    switch (o.kind) {
      case 'tree': case 'pine': {
        const tw = Math.max(1.5, 0.45 * z);
        ctx.fillStyle = dk ? '#2a2018' : '#5b4226'; ctx.fillRect(cx - tw / 2, yt + h * 0.3, tw, h * 0.7 + 2);
        if (o.kind === 'pine') {
          ctx.fillStyle = dk ? '#12301c' : '#22643a';
          for (let i = 0; i < 3; i++) { const ty = yt + h * (0.02 + i * 0.22), bw = h * (0.16 + i * 0.07); ctx.beginPath(); ctx.moveTo(cx, ty); ctx.lineTo(cx + bw, ty + h * 0.36); ctx.lineTo(cx - bw, ty + h * 0.36); ctx.fill(); }
        } else {
          const r = h * 0.3;
          ctx.fillStyle = dk ? '#153318' : '#2f7a36'; ctx.beginPath(); ctx.arc(cx - r * 0.5, yt + r * 1.15, r * 0.8, 0, 6.2832); ctx.arc(cx + r * 0.55, yt + r * 1.2, r * 0.75, 0, 6.2832); ctx.fill();
          ctx.fillStyle = dk ? '#1b4320' : '#3f9444'; ctx.beginPath(); ctx.arc(cx + (hash(o.seed) - 0.5) * r * 0.4, yt + r * 0.85, r, 0, 6.2832); ctx.fill();
        }
        break;
      }
      case 'pole': {
        ctx.fillStyle = '#8a9199'; ctx.fillRect(cx - Math.max(0.8, 0.12 * z), yt, Math.max(1.6, 0.24 * z), h + 2);
        if (o.sock) {
          // five rings of cloth that stream out and ripple with the wind
          const wind = this.world.wind.speed, w = clamp(Math.abs(wind) / 12, 0, 1), dir = Math.sign(wind) || 1, a = (1 - w) * 1.35;
          let px = cx, py = yt + .5 * z, r = .5 * z;
          for (let i = 0; i < 5; i++) {
            const b = a + Math.sin(env.time * (4 + 5 * w) - i * .9) * (.05 + .12 * w), nx = px + Math.cos(b) * .66 * z * dir, ny = py + Math.sin(b) * .66 * z, r2 = r * .86;
            ctx.fillStyle = i % 2 ? '#f4f1ea' : '#f26b21'; ctx.beginPath(); ctx.moveTo(px, py - r); ctx.lineTo(nx, ny - r2); ctx.lineTo(nx, ny + r2); ctx.lineTo(px, py + r); ctx.fill();
            px = nx; py = ny; r = r2;
          }
        }
        else { ctx.fillStyle = '#d9dde2'; ctx.fillRect(cx - 0.4 * z, yt - 0.2 * z, 0.8 * z, 0.3 * z); }
        break;
      }
      case 'bldg': case 'hangar':
        drawBays(ctx,o,X,Y,z,dk);break;
      case 'tower': {
        if(o.parts.some(b=>b.state)){drawBays(ctx,o,X,Y,z,dk);break;}
        // concrete shaft with a lit and a shaded face, floor bands and stair-well slits
        const sw = w * TOWER.shaft, s0 = cx - sw / 2, sy0 = yt + h * 0.2;
        ctx.fillStyle = dk ? '#1a212c' : '#cdd3d9'; ctx.fillRect(s0, sy0, sw, h * 0.8 + 2);
        ctx.fillStyle = dk ? 'rgba(0,0,0,0.3)' : 'rgba(60,72,84,0.25)'; ctx.fillRect(s0 + sw * 0.62, sy0, sw * 0.38, h * 0.8 + 2);
        if (z > 0.7) {
          ctx.fillStyle = dk ? 'rgba(0,0,0,0.35)' : 'rgba(70,84,96,0.35)';
          for (let fy = yb - 4 * z; fy > sy0 + 2 * z; fy -= 4 * z) ctx.fillRect(s0, fy, sw, Math.max(1, 0.15 * z));
          ctx.fillStyle = dk ? 'rgba(255,214,140,0.5)' : '#4d6175';
          for (let fy = yb - 2.6 * z; fy > sy0 + 2 * z; fy -= 4 * z) ctx.fillRect(s0 + sw * 0.18, fy, sw * 0.12, 1.4 * z);
        }
        // base block with entrance
        ctx.fillStyle = dk ? '#151b25' : '#b4bcc4'; ctx.fillRect(x0 - w * 0.2, yb - 3.5 * z, w * TOWER.base, 3.5 * z + 2);
        ctx.fillStyle = dk ? 'rgba(255,214,140,0.4)' : '#3d5b73'; ctx.fillRect(x0 - w * 0.1, yb - 3 * z, w * 1.2, 0.9 * z); ctx.fillRect(cx - 0.7 * z, yb - 1.9 * z, 1.4 * z, 1.9 * z);
        // catwalk deck under the cab
        ctx.fillStyle = dk ? '#10151d' : '#8e989f'; ctx.fillRect(x0 - w * 0.3, yt + h * 0.2, w * TOWER.deck, Math.max(1, 0.5 * z));
        ctx.fillStyle = dk ? '#0b0f15' : '#6f7980'; for (let i = 0; i <= 8; i++) ctx.fillRect(x0 - w * 0.3 + i * w * 0.2, yt + h * 0.2 - 1 * z, Math.max(0.6, 0.08 * z), 1 * z);
        ctx.fillRect(x0 - w * 0.3, yt + h * 0.2 - 1 * z, w * 1.6, Math.max(0.6, 0.08 * z));
        // outward-leaning glazed cab with mullions and sky reflection
        const gy0 = yt + h * 0.06, gy1 = yt + h * 0.2;
        const cab = ctx.createLinearGradient(0, gy0, 0, gy1);
        cab.addColorStop(0, dk ? '#3a4f66' : '#8fb4cf'); cab.addColorStop(0.5, dk ? '#263447' : '#3d5b73'); cab.addColorStop(1, dk ? '#1a2534' : '#2a4152');
        ctx.fillStyle = cab; ctx.beginPath(); ctx.moveTo(x0 - w * 0.2, gy0); ctx.lineTo(x1 + w * 0.2, gy0); ctx.lineTo(x1, gy1); ctx.lineTo(x0, gy1); ctx.fill();
        if (dk) { ctx.fillStyle = 'rgba(120,255,170,0.12)'; ctx.fillRect(x0, gy0 + (gy1 - gy0) * 0.4, w, (gy1 - gy0) * 0.6); }
        ctx.strokeStyle = dk ? '#0b0f15' : '#59636b'; ctx.lineWidth = Math.max(0.6, 0.12 * z); ctx.beginPath();
        for (let i = 0; i <= 6; i++) { const f = i / 6; ctx.moveTo(x0 - w * 0.2 + f * w * 1.4, gy0); ctx.lineTo(x0 + f * w, gy1); }
        ctx.stroke();
        // roof, antennas and the radar dish
        ctx.fillStyle = dk ? '#10151d' : '#8e989f'; ctx.fillRect(x0 - w * 0.25, yt, w * TOWER.roof, h * 0.06);
        ctx.fillStyle = dk ? '#0b0f15' : '#6f7980';
        ctx.fillRect(cx - 0.3 * z, yt - 6 * z, 0.6 * z, 6 * z); ctx.fillRect(x0 + w * 0.05, yt - 3 * z, Math.max(0.6, 0.15 * z), 3 * z);
        ctx.fillRect(x1 - w * 0.2, yt - 1.6 * z, 0.3 * z, 1.6 * z);
        ctx.beginPath(); ctx.ellipse(x1 - w * 0.2 + 0.15 * z, yt - 2 * z, 1.6 * z * Math.abs(Math.cos(env.time * 1.2)) + 0.2 * z, 0.5 * z, 0, 0, 6.2832); ctx.fill();
        break;
      }
      case 'tank': { ctx.fillStyle = dk ? '#232b36' : '#e4e8ec'; ctx.beginPath(); ctx.moveTo(x0, yb + 2); ctx.lineTo(x0, yt + h * 0.2); ctx.quadraticCurveTo(cx, yt - h * 0.12, x1, yt + h * 0.2); ctx.lineTo(x1, yb + 2); ctx.fill(); ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.fillRect(x0 + w * 0.7, yt + h * 0.2, w * 0.3, h * 0.8); ctx.fillStyle = '#f26b21'; ctx.fillRect(x0, yt + h * 0.5, w, h * 0.07); break; }
      case 'mast': { ctx.fillStyle = '#b8bec5'; ctx.fillRect(cx - w / 2, yt, w, h + 2); ctx.fillStyle = '#d2432f'; for (let i = 0; i < 7; i += 2) ctx.fillRect(cx - w / 2, yt + h * i / 7, w, h / 7); ctx.strokeStyle = 'rgba(120,128,136,0.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx, yt + h * 0.15); ctx.lineTo(cx - h * 0.3, yb); ctx.moveTo(cx, yt + h * 0.15); ctx.lineTo(cx + h * 0.3, yb); ctx.stroke(); break; }
      case 'light': { ctx.fillStyle = dk ? '#2a313b' : '#f1f3f5'; ctx.beginPath(); ctx.moveTo(x0 - w * 0.15, yb + 2); ctx.lineTo(x0 + w * 0.15, yt + h * 0.14); ctx.lineTo(x1 - w * 0.15, yt + h * 0.14); ctx.lineTo(x1 + w * 0.15, yb + 2); ctx.fill(); ctx.fillStyle = '#c63d2f'; ctx.fillRect(x0, yt + h * 0.4, w, h * 0.14); ctx.fillRect(x0 - w * 0.1, yt + h * 0.72, w * 1.2, h * 0.14); ctx.fillStyle = '#26313c'; ctx.fillRect(x0, yt + h * 0.02, w, h * 0.12); ctx.fillStyle = '#c63d2f'; ctx.beginPath(); ctx.moveTo(x0 - 1, yt + h * 0.02); ctx.lineTo(cx, yt - h * 0.05); ctx.lineTo(x1 + 1, yt + h * 0.02); ctx.fill(); break; }
    }
    if(o.scars) for(const p of o.scars){
      const x=X(p.x),y=Y(p.y),r=p.r*z;
      ctx.fillStyle='#1d232be6';ctx.strokeStyle='#848c8e';ctx.lineWidth=Math.max(.5,z*.04);
      ctx.beginPath();
      for(let i=0;i<18;i++){
        const a=i*Math.PI/9,d=r*(.45+hash(i+p.x)*.6);
        ctx.lineTo(x+Math.cos(a)*d,y+Math.sin(a)*d);
      }
      ctx.closePath();ctx.fill();ctx.stroke();
    }
    if (o.fall) ctx.restore();
  }

  // Project intact members separately so torn sections cast distinct shadows.
  // Stroke one path per layer to avoid double-darkening overlapping members.
  shadows(ctx,ac,X,Y,z,tod) {
    const world = this.world;
    const slope = [.33,1.1,0,.75][tod];
    ctx.save();
    ctx.lineCap = 'round';
    for (const contact of [false,true]) {
      if (!contact && tod === 2) continue;
      const limit = contact ? 1.2 : 90;
      ctx.beginPath();
      for (const n of ac.nodes) {
        const height = n.y - world.height(n.x) - n.r;
        if (n.stowed || height > limit || height < -.5) { n.shadowX = null; continue; }
        const x = n.x - (contact ? 0 : slope*height);
        if (world.height(x)<0) { n.shadowX=null; continue; }
        n.shadowX = X(x); n.shadowY = Y(world.height(x))+1;
        ctx.moveTo(n.shadowX-n.r*z,n.shadowY);
        ctx.lineTo(n.shadowX+n.r*z,n.shadowY);
      }
      for (const b of ac.sim.beams) {
        if(b.role==='diag') continue;
        if (b.broken || b.a.shadowX == null || b.b.shadowX == null) continue;
        ctx.moveTo(b.a.shadowX,b.a.shadowY); ctx.lineTo(b.b.shadowX,b.b.shadowY);
      }
      for (const d of this.fx.debris) {
        if (d.kind===1 || d.rest===2) continue;
        const h = d.y-world.height(d.x);
        if (h>limit || h<0) continue;
        const x = d.x - (contact ? 0 : h*slope);
        if (world.height(x)<0) continue;
        ctx.moveTo(X(x-d.r),Y(world.height(x-d.r))+1);
        ctx.lineTo(X(x+d.r),Y(world.height(x+d.r))+1);
      }
      const fade = contact ? 1 : clamp(1-ac.agl/limit,.08,1);
      ctx.strokeStyle = `rgba(8,14,22,${(contact ? .45 : .23)*fade})`;
      ctx.lineWidth = Math.max(1.6,z*(contact ? .13 : .32));
      ctx.stroke();
    }
    ctx.restore();
  }

  // A compact locator for debris scattered beyond the current camera view.
  wreckMap(c,w,h,ac,cam) {
    c.clearRect(0,0,w,h);
    const points = ac.nodes.concat(this.fx.debris.filter(d=>d.kind!==1 && !d.old));
    const left = Math.min(...points.map(n=>n.x),ac.strike?.x ?? ac.cx)-8;
    const right = Math.max(...points.map(n=>n.x),ac.cx)+8;
    const px = x => (x-left)*w/(right-left);
    const span = this.W/cam.z;
    c.fillStyle='#ffffff1c';
    c.fillRect(px(cam.x-span/2),0,px(span)-px(0),h);
    c.fillStyle='#687375'; c.fillRect(0,h*.7,w,1);
    for (const n of points) {
      const size=n.comp===ac.mainComp?10:5;
      c.fillStyle=n.fire?'#ff743a':n.comp===ac.mainComp?'#ebedea':'#87969e';
      c.fillRect(px(n.x),h*.7-size,2,size);
    }
    if(ac.strike){
      const x=px(ac.strike.x);
      c.fillStyle='#ffb943';c.fillRect(x,2,2,h-4);
    }
    c.strokeStyle='#fff';c.strokeRect(px(cam.x-span/2),.5,px(span)-px(0),h-1);
    return {left,right};
  }

  // Two small gauges: a pointer round the rim shows the trend at a glance, the number in the
  // middle is what you read. `only` draws a single one ('speed' or 'height').
  pfd(c, w, h, ac, only) {
    c.clearRect(0,0,w,h);
    const r = only ? Math.min(w,h)/2-1 : Math.min(w/4.2,h/2-1);
    const from=Math.PI*.75, sweep=Math.PI*1.5;
    const dial = (x,label,value,max,step,bands,number,note,alarm) => {
      const at=v=>from+sweep*clamp(v/max,0,1), k=r/100;
      const small=Math.max(24,12.5/k); // never under 12 px on screen
      const ring=(a,b,rad,width,color)=>{c.beginPath();c.arc(0,0,rad,a,b);c.lineWidth=width;c.strokeStyle=color;c.stroke();};
      c.save();c.translate(x,h/2);c.scale(k,k);
      c.fillStyle='#0f1112';c.beginPath();c.arc(0,0,99,0,7);c.fill();
      ring(0,7,98,3,'#5a6165');
      for(const [v0,v1,color] of bands) ring(at(v0),at(v1),88,9,color);
      for(let v=0;v<=max+.1;v+=step){c.save();c.rotate(at(v));c.fillStyle='#cfd4d1';c.fillRect(74,-1.5,10,3);c.restore();}
      c.save();c.rotate(at(value));c.fillStyle='#fff';c.strokeStyle='#0f1112';c.lineWidth=3;
      c.beginPath();c.moveTo(94,0);c.lineTo(60,-10);c.lineTo(60,10);c.closePath();c.stroke();c.fill();c.restore();
      c.textAlign='center';c.textBaseline='middle';
      const text=String(number);
      c.fillStyle=alarm?'#ff8674':'#fff';c.font=(text.length>4?40:50)+'px Panel';c.fillText(text,0,2);
      c.font=small+'px Panel';c.fillStyle='#aab2b7';c.fillText(label,0,58);
      if(note){c.fillStyle='#f0f2ed';c.fillText(note,0,-40);}
      c.restore();
    };
    const kt=ac.ias*KT, vne=ac.spec.vne*KT, top=Math.ceil(vne/100)*100, ft=heightFt(ac);
    const dx=only?0:r*1.06;
    if(only!=='height') dial(w/2-dx,'KT',kt,top,top/8,
      [[ac.spec.vr*KT*.9,vne*.82,'#7b8488'],[vne*.82,vne,'#ffc44d'],[vne,top,'#ff5a46']],Math.round(kt),'',ac.stall||kt>vne);
    // climb or descent beside the height, in hundreds of feet per minute
    const fpm=Math.round(ac.vs*FPM/100)*100;
    if(only!=='speed') dial(w/2+dx,'FT',ft%1000,1000,125,[],ft<100?Math.round(ft):Math.round(ft/10)*10,
      ac.airborne&&fpm?(fpm>0?'▲':'▼')+Math.abs(fpm):'',false);
  }
  // strip map along the top: terrain profile, airfields and the aircraft
  map(ctx2, w, h, ac) {
    const world = this.world, span = 24000, x0 = clamp(ac.cx - span * 0.35, -8000, 39000 - span), sx = w / span, sy = (h - 6) / 3200;
    ctx2.clearRect(0, 0, w, h);
    ctx2.fillStyle = 'rgba(40,120,190,0.5)'; ctx2.fillRect(0, h - 3, w, 3);
    ctx2.beginPath(); ctx2.moveTo(0, h);
    for (let px = 0; px <= w; px += 3) ctx2.lineTo(px, h - 3 - Math.max(0, world.height(x0 + px / sx)) * sy);
    ctx2.lineTo(w, h); ctx2.fillStyle = 'rgba(160,190,170,0.55)'; ctx2.fill();
    ctx2.fillStyle = '#ffd15c';
    for (const r of world.runways) ctx2.fillRect((r.x0 - x0) * sx, h - 4 - r.y * sy, Math.max(4, (r.x1 - r.x0) * sx), 2);
    const px = (ac.cx - x0) * sx, py = h - 3 - Math.max(0, ac.cy) * sy;
    ctx2.fillStyle = '#fff'; ctx2.beginPath(); ctx2.moveTo(px + 5, py); ctx2.lineTo(px - 4, py - 3.5); ctx2.lineTo(px - 4, py + 3.5); ctx2.fill();
  }

  // primary flight display
  digital(c, w, h, ac, t) {
    c.clearRect(0, 0, w, h);
    const mono = 'Panel,sans-serif';
    const tw = Math.min(62, w * 0.24), cx = w / 2, ah = h - 24, cy = ah / 2;
    // attitude
    c.save(); c.beginPath(); c.rect(tw, 0, w - tw * 2, ah); c.clip();
    const ppd = ah / 46, pd = ac.pitch * 57.3, hy = cy + pd * ppd;
    c.fillStyle = '#1b5fa8'; c.fillRect(tw, 0, w - tw * 2, ah);
    c.fillStyle = '#6b4a2b'; c.fillRect(tw, hy, w - tw * 2, ah * 4);
    c.strokeStyle = 'rgba(255,255,255,0.9)'; c.fillStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 1.2; c.font = `10px ${mono}`; c.textAlign = 'right'; c.textBaseline = 'middle';
    c.beginPath(); c.moveTo(tw, hy); c.lineTo(w - tw, hy); c.stroke();
    for (let d = -90; d <= 90; d += 5) {
      if (!d) continue;
      const y = hy - d * ppd; if (y < -6 || y > ah + 6) continue;
      const l = d % 10 ? 9 : 20;
      c.beginPath(); c.moveTo(cx - l, y); c.lineTo(cx + l, y); c.stroke();
      if (d % 10 === 0) c.fillText(Math.abs(d), cx - l - 4, y);
    }
    // flight path marker
    const fpa = (ac.pitch - ac.alpha) * 57.3, fy = clamp(hy - fpa * ppd, 6, ah - 6);
    if (ac.V > 5 && Math.abs(ac.alpha) < 1.2) { c.strokeStyle = '#59f0a0'; c.lineWidth = 1.6; c.beginPath(); c.arc(cx, fy, 5, 0, 6.2832); c.moveTo(cx - 13, fy); c.lineTo(cx - 5, fy); c.moveTo(cx + 5, fy); c.lineTo(cx + 13, fy); c.moveTo(cx, fy - 5); c.lineTo(cx, fy - 10); c.stroke(); }
    c.strokeStyle = '#ffc533'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(cx - 34, cy); c.lineTo(cx - 12, cy); c.lineTo(cx - 12, cy + 6); c.moveTo(cx + 34, cy); c.lineTo(cx + 12, cy); c.lineTo(cx + 12, cy + 6); c.stroke();
    c.fillStyle = '#ffc533'; c.fillRect(cx - 2, cy - 2, 4, 4);
    c.restore();
    // tapes
    const tape = (x, val, stepV, label, unit, warn) => {
      c.fillStyle = 'rgba(12,16,22,0.92)'; c.fillRect(x, 0, tw, ah);
      c.save(); c.beginPath(); c.rect(x, 0, tw, ah); c.clip();
      c.fillStyle = 'rgba(255,255,255,0.55)'; c.font = `9px ${mono}`; c.textAlign = 'center';
      const ppu = ah / (stepV * 5.5), v0 = Math.floor(val / stepV) * stepV;
      for (let v = v0 - stepV * 4; v <= v0 + stepV * 4; v += stepV) { const y = cy - (v - val) * ppu; c.fillRect(x === 0 ? x + tw - 6 : x, y, 6, 1); if (v >= 0 || unit === 'ft') c.fillText(v, x + tw / 2 + (x === 0 ? -4 : 4), y); }
      c.restore();
      c.fillStyle = warn ? '#c22' : '#000'; c.strokeStyle = warn ? '#f55' : '#e8edf2'; c.lineWidth = 1.2;
      c.fillRect(x + 2, cy - 12, tw - 4, 24); c.strokeRect(x + 2, cy - 12, tw - 4, 24);
      c.fillStyle = '#fff'; c.font = `700 ${Math.min(17, tw * 0.3)}px ${mono}`; c.textAlign = 'center'; c.fillText(Math.round(val), x + tw / 2, cy + 1);
      c.fillStyle = 'rgba(255,255,255,0.6)'; c.font = `8px ${mono}`; c.fillText(tw < 35 ? unit.toUpperCase() : label, x + tw / 2, 7);
    };
    const kt = ac.ias * KT, S = ac.spec;
    tape(0, kt, 10, 'IAS KT', 'kt', kt > S.vne * KT || ac.stall);
    tape(w - tw, heightFt(ac), 100, 'HGT FT', 'ft', false);
    // vertical speed
    const vs = ac.vs * FPM;
    c.fillStyle = 'rgba(12,16,22,0.92)'; c.fillRect(tw, ah, w - tw * 2, 0);
    c.fillStyle = '#0c1016'; c.fillRect(0, ah, w, 24);
    c.font = `600 ${w < 250 ? 9 : 10}px ${mono}`; c.textBaseline = 'middle';
    const items = [['VS', (vs >= 0 ? '+' : '') + Math.round(vs / 10) * 10, Math.abs(vs) > 2500 ? '#ff8a3d' : '#e8edf2'], ['G', ac.gN.toFixed(1), Math.abs(ac.gN) > S.gLimit ? '#ff5a4d' : '#e8edf2'], ['AOA', (ac.V > 5 ? ac.alpha * 57.3 : 0).toFixed(0) + '°', ac.stall ? '#ff5a4d' : '#e8edf2'], ['FUEL', Math.round(ac.fuel / S.mass.fuelMax * 100) + '%', ac.fuel / S.mass.fuelMax < 0.1 ? '#ff8a3d' : '#e8edf2'], ['TRIM', (ac.trim * 10).toFixed(0), '#e8edf2']];
    if (w < 250) items.length = w < 180 ? 2 : 3;
    const iw = w / items.length;
    items.forEach((it, i) => { c.textAlign = 'left'; c.fillStyle = 'rgba(255,255,255,0.45)'; c.fillText(it[0], i * iw + 5, ah + 12); c.textAlign = 'right'; c.fillStyle = it[2]; c.fillText(it[1], (i + 1) * iw - 5, ah + 12); });
    // warnings
    const warn = [];
    if (ac.stall) warn.push('STALL');
    if (!ac.dead && ac.airborne && ac.vs < -8 && ac.agl < -ac.vs * 7) warn.push('PULL UP');
    if (kt > S.vne * KT) warn.push('OVERSPEED');
    if (ac.fires.length) warn.push('FIRE');
    if (!S.gear.fixed && ac.airborne && ac.agl < 150 && ac.gearPos < 0.5 && ac.vs < -1 && ac.ctl.throttle < 0.5) warn.push('GEAR');
    if (warn.length && (t * 3 % 1) < 0.62) { c.textAlign = 'center'; c.font = `800 12px ${mono}`; const tx = warn.join(' · '), mw = c.measureText(tx).width + 12; c.fillStyle = 'rgba(190,20,20,0.92)'; c.fillRect(cx - mw / 2, 3, mw, 17); c.fillStyle = '#fff'; c.fillText(tx, cx, 12); }
  }
}
