import { drawCabin, drawRescue } from "./cabin.js";
import { drawDolls } from "./dolls.js";
// World, effects and instrument rendering.
import { drawAircraft, drawLights, panelPaint } from './acdraw.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const SKY = [
  { top: '#2263a2', mid: '#519bd5', low: '#cfe6f6', amb: null, sun: '#fff7d6', cloud: 'day', haze: '#b9d5ea' },
  { top: '#27275a', mid: '#c0607a', low: '#ffc98f', amb: 'rgba(70,30,60,0.24)', sun: '#ffb070', cloud: 'dusk', haze: '#d99a86' },
  { top: '#02040b', mid: '#081226', low: '#14233f', amb: 'rgba(3,7,22,0.66)', sun: '#dfe8ff', cloud: 'night', haze: '#1a2a44' },
];
const GROUND = ['#5f8f48', '#4f8b3d', '#d6c48d', '#807c79', '#eef2f6', '#4a5a4c'];
const DIRTC = ['#4a3220', '#c9b47e', '#6d6a66', '#f3f6f9'];

function sprite(inner, outer, hard = 0.0) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, inner); gr.addColorStop(hard || 0.35, inner.replace(/[\d.]+\)$/, m => (parseFloat(m) * 0.75) + ')')); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return c;
}

export class Renderer {
  constructor(canvas, world, fx) {
    this.cv = canvas; this.ctx = canvas.getContext('2d', { alpha: false });
    this.world = world; this.fx = fx;
    this.V = { x: 0, y: 0, z: 6, cw: 0, ch: 0, dpr: 1 };
    this.spr = {
      smoke: [sprite('rgba(22,22,24,1)', 'rgba(22,22,24,0)'), sprite('rgba(105,105,110,1)', 'rgba(105,105,110,0)'), sprite('rgba(238,240,244,1)', 'rgba(238,240,244,0)')],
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

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = window.innerWidth, h = window.innerHeight;
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
    this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px';
    this.W = w; this.H = h; this.V.dpr = dpr;
  }

  draw(ac, cam, env) {
    const ctx = this.ctx, V = this.V, W = this.W, H = this.viewHeight || this.H, world = this.world, fx = this.fx;
    const sk = SKY[env.tod], night = env.tod === 2 ? 1 : env.tod === 1 ? 0.35 : 0;
    const sh = fx.shakeAmt * fx.shakeAmt * 9 / Math.max(2, cam.z) * (env.shake ? 1 : 0);
    V.z = cam.z; V.x = cam.x + (Math.random() - 0.5) * sh; V.y = cam.y + (Math.random() - 0.5) * sh; V.cw = W / 2; V.ch = cam.cy;
    const X = x => (x - V.x) * V.z + V.cw, Y = y => (V.y - y) * V.z + V.ch;
    ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
    // ---- sky
    const g = ctx.createLinearGradient(0, 0, 0, H);
    const hz = clamp(Y(0) / H, 0.25, 1);
    g.addColorStop(0, sk.top); g.addColorStop(hz * 0.72, sk.mid); g.addColorStop(hz, sk.low); g.addColorStop(1, sk.low);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (env.tod === 2) { ctx.fillStyle = '#fff'; for (const s of this.stars) { ctx.globalAlpha = 0.35 + 0.5 * hash(s[0] * 90 + Math.floor(env.time * 2 + s[2] * 7)); ctx.fillRect(s[0] * W, s[1] * H, s[2], s[2]); } ctx.globalAlpha = 1; }
    const sunX = W * .69, sunY = H * .245;
    { const sy2 = env.tod === 1 ? clamp(V.ch + V.y * V.z * 0.04 - 40, 30, H * 0.8) : sunY, r = env.tod === 2 ? 15 : 24;
      const sg = ctx.createRadialGradient(sunX, sy2, 0, sunX, sy2, r * 6); sg.addColorStop(0, sk.sun); sg.addColorStop(0.16, sk.sun); sg.addColorStop(0.17, env.tod === 2 ? 'rgba(200,215,255,0.12)' : 'rgba(255,230,170,0.4)'); sg.addColorStop(1, 'rgba(255,220,160,0)');
      ctx.fillStyle = sg; ctx.fillRect(sunX - r * 6, sy2 - r * 6, r * 12, r * 12); }
    // ---- distant ridges
    for (let l = 0; l < 3; l++) {
      const par = [0.03, 0.07, 0.16][l], base = V.ch + V.y * V.z * par * 0.6 + [10, 4, 0][l], amp = [70, 46, 30][l] * Math.min(1.4, 0.6 + V.z * 0.08);
      if (base - amp * 1.6 > H) continue;
      ctx.beginPath(); ctx.moveTo(0, H);
      for (let px = 0; px <= W + 12; px += 12) {
        const wx = V.x * par + (px - W / 2) * (0.9 + l * 0.5) + l * 977;
        const hh = (Math.sin(wx * 0.004) * 0.5 + Math.sin(wx * 0.0093 + 1.7) * 0.3 + Math.sin(wx * 0.023 + 0.4) * 0.12 + 0.75) * amp;
        ctx.lineTo(px, base - hh);
      }
      ctx.lineTo(W, H);
      ctx.fillStyle = env.tod === 2 ? ['#0a1426', '#0b172a', '#0c1a2b'][l] : env.tod === 1 ? ['#a8707e', '#7d5570', '#553f5e'][l] : ['#78a8ac', '#508e81', '#30775e'][l];
      ctx.fill();
    }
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
      ctx.restore();
    }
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
    // ---- runways
    for (const r of world.runways) {
      if (r.x1 + 80 < xl || r.x0 - 80 > xr) continue;
      const y = Y(r.y), th = Math.max(2, 0.5 * V.z);
      ctx.fillStyle = '#33363b'; ctx.fillRect(X(r.x0 - 60), y - 0.5, (r.x1 - r.x0 + 120) * V.z, th + 1);
      ctx.fillStyle = '#42494e';
      ctx.fillRect(X(r.x0-60),y+th,(r.x1-r.x0+120)*V.z,Math.max(4,V.z*.75));
      ctx.fillStyle = '#e9ecef';
      const mh = Math.max(1.2, 0.16 * V.z);
      for (let x = Math.max(r.x0 + 60, Math.floor(xl / 60) * 60); x < Math.min(r.x1 - 60, xr); x += 60) ctx.fillRect(X(x), y - 0.5, 30 * V.z, mh);
      for (const [a, b] of [[r.x0, r.x0 + 45], [r.x1 - 45, r.x1]]) ctx.fillRect(X(a), y - 0.5, (b - a) * V.z, mh * 1.6);
      ctx.fillStyle = '#f2c230';
      for (const m of [300, r.x1 - r.x0 - 300]) ctx.fillRect(X(r.x0 + m), y - 0.5, 22 * V.z, mh * 1.4);
      if (V.z > 2.5) { ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.font = `600 ${Math.max(8, 1.5 * V.z)}px ui-monospace,Menlo,monospace`; ctx.textAlign = 'center'; ctx.fillText(r.name, X(r.x0 - 30), y + th + Math.max(10, 2 * V.z)); }
    }
    // ---- scars on the ground
    ctx.lineCap = 'butt';
    for (const d of fx.decals) {
      if (d.x + d.w < xl || d.x - d.w > xr) continue;
      if (d.kind === 'blood') {
        if (ac && ac.blood === false) continue;
        const gx = X(d.x), gy = Y(world.height(d.x));
        ctx.fillStyle = `rgba(105,8,12,${d.a})`; ctx.beginPath(); ctx.ellipse(gx, gy + .03 * V.z, Math.max(1.5, d.w * .5 * V.z), Math.max(1, .05 * V.z), 0, 0, 6.2832); ctx.fill();
        continue;
      }
      const a = d.x - d.w / 2, b = d.x + d.w / 2;
      ctx.strokeStyle = d.kind === 'scorch' ? `rgba(14,11,9,${d.a})` : d.kind === 'gouge' ? `rgba(62,40,22,${d.a})` : `rgba(12,12,14,${d.a})`;
      ctx.lineWidth = Math.max(1.5, (d.kind === 'scorch' ? 0.6 : d.kind === 'gouge' ? 0.5 : 0.22) * V.z);
      ctx.beginPath(); ctx.moveTo(X(a), Y(world.height(a)) + ctx.lineWidth * 0.4);
      if (d.w > 6) ctx.lineTo(X(d.x), Y(world.height(d.x)) + ctx.lineWidth * 0.4);
      ctx.lineTo(X(b), Y(world.height(b)) + ctx.lineWidth * 0.4); ctx.stroke();
    }
    // ---- obstacles
    for (const o of world.obst) { if (o.x1 < xl - 30 || o.x0 > xr + 30) continue; this.obstacle(ctx, o, X, Y, V.z, env); }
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
        if (d.kind === 0) {
          ctx.save(); ctx.clip();
          const sheen = ctx.createLinearGradient(0,-d.r,0,d.r);
          sheen.addColorStop(0,'#101a2880'); sheen.addColorStop(.7,'#faffff30');
          sheen.addColorStop(1,'#28374366'); ctx.fillStyle=sheen;ctx.fill();
          ctx.lineWidth=.055;ctx.strokeStyle='#798590';ctx.stroke();
          ctx.fillStyle='#39455288';ctx.fillRect(-d.r,-.04,d.r*2,.04);
          if(d.mapping) panelPaint(ctx,d.mapping);
          else if (d.win) {
            ctx.fillStyle='#95a1aa';ctx.fillRect(-.18,-.23,.36,.46);
            ctx.fillStyle='#1a2531';ctx.fillRect(-.15,-.2,.3,.4);
          }
          ctx.restore();
        }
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
    for (let i = 0; i < P.length; i++) {
      const q = P[i], k = q.k;
      if (k === 1 || k === 2) continue;
      const x = X(q.x), y = Y(q.y), r = q.size * V.z;
      if (x < -r || x > W + r || y < -r || y > H + r) continue;
      const t = q.life / q.max;
      if (k === 0) { ctx.globalAlpha = q.a * Math.min(1, t * 1.6) * Math.min(1, (1 - t) * 8 + 0.2); ctx.drawImage(spr.smoke[q.c < 0.25 ? 0 : q.c < 0.75 ? 1 : 2], x - r, y - r, r * 2, r * 2); }
      else if (k === 4) { ctx.globalAlpha = q.a * t; ctx.drawImage(spr.dust[q.c], x - r, y - r, r * 2, r * 2); }
      else if (k === 7) { if (ac && ac.blood === false) continue; ctx.globalAlpha = 1; ctx.fillStyle = '#8e0c12'; const s = Math.max(1.2, r); ctx.beginPath(); ctx.ellipse(x, y, s * .7, s, Math.atan2(q.vx, q.vy), 0, 6.2832); ctx.fill(); }
      else if (k === 6) { ctx.globalAlpha = Math.min(1, t * 3) * .9; ctx.fillStyle = q.c ? '#e7c24f' : '#efe9d8'; const s = Math.max(1, r); ctx.save(); ctx.translate(x, y); ctx.rotate(q.a + q.life * 2); ctx.fillRect(-s, -s * .45, s * 2, s * .9); ctx.restore(); }
      else if (k === 3) { ctx.globalAlpha = 1; ctx.fillStyle = DIRTC[q.c]; const s = Math.max(1.2, r); ctx.fillRect(x - s / 2, y - s / 2, s, s); }
      else { ctx.globalAlpha = .8*t; ctx.fillStyle = '#e0f5ff'; const s = Math.max(1.2, r); ctx.fillRect(x - s / 2, y - s / 2, s, s * 1.4); }
    }
    ctx.globalAlpha = 1;
    cloudPass(true);
    // ---- night tint, then everything that emits light
    if (sk.amb) { ctx.fillStyle = sk.amb; ctx.fillRect(0, 0, W, H); }
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < P.length; i++) {
      const q = P[i];
      if (q.y < 0 && world.height(q.x) < 0) continue;
      if (q.k === 1) {
        const x = X(q.x), y = Y(q.y), r = Math.max(1.5, q.size * V.z), t = q.life / q.max;
        if (x < -r || x > W + r || y < -r || y > H + r) continue;
        ctx.globalAlpha = Math.min(1, t * 2.2) * 0.22;
        ctx.drawImage(spr.fire[t > 0.62 ? 2 : t > 0.3 ? 1 : 0], x - r, y - r, r * 2, r * 2);
      } else if (q.k === 2) {
        const t=q.life/q.max;
        const x = X(q.x), y = Y(q.y);
        ctx.globalAlpha = .58*Math.min(1, q.life * 4); ctx.strokeStyle = t>.66?'#fff5c7':t>.33?'#ffbc54':'#f66923'; ctx.lineWidth = Math.max(.75, 0.034 * V.z);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - q.vx * 0.018 * V.z, y + q.vy * 0.018 * V.z); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    // fire light on the scene
    if (fx.enabled) {
      const illuminate = (x,y,size) => {
        const r = size * V.z, px = X(x), py = Y(y);
        if (px < -r || px > W+r || py < -r || py > H+r) return;
        const glow = ctx.createRadialGradient(px,py,0,px,py,r);
        glow.addColorStop(0, `rgba(255,116,32,${.07+night*.14})`);
        glow.addColorStop(1,'rgba(255,88,12,0)');
        ctx.fillStyle=glow; ctx.fillRect(px-r,py-r,r*2,r*2);
      };
      for (const n of ac.fires) illuminate(n.x,n.y,4*n.fire.size);
      for (const f of fx.gfires) illuminate(f.x,world.height(f.x),7*f.size);
    }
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
      if (o.kind === 'bldg') {
        const cols = Math.max(1, o.w / 5 | 0), rows = Math.max(1, o.h / 4.5 | 0);
        ctx.fillStyle = `rgba(255,214,140,${0.75 * night})`;
        for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) if (hash(o.seed + i * 7.3 + j * 13.1) > 0.55) ctx.fillRect(X(o.x0 + (i + 0.25) * o.w / cols), Y(o.y1 - (j + 0.2) * 4.5) , o.w / cols * 0.5 * V.z, 2 * V.z);
      } else if (o.kind === 'pole' && !o.sock) dot(X(o.x0), Y(o.y1), '255,250,220');
      else if (o.kind === 'mast' || o.kind === 'tower') { if ((env.time % 2) < 1) dot(X((o.x0 + o.x1) / 2), Y(o.y1 + (o.kind === 'tower' ? 6 : 0)), '255,50,40', 1, lr * 1.3); }
      else if (o.kind === 'light') { const x = X((o.x0 + o.x1) / 2), y = Y(o.y1 - 3), a = env.time * 1.3, L = 400 * V.z, c = Math.cos(a); const bg = ctx.createLinearGradient(x, y, x + c * L, y); bg.addColorStop(0, `rgba(255,250,210,${0.5 * Math.abs(c)})`); bg.addColorStop(1, 'rgba(255,250,210,0)'); ctx.fillStyle = bg; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + c * L, y - L * 0.04); ctx.lineTo(x + c * L, y + L * 0.04); ctx.fill(); dot(x, y, '255,250,210', 1, lr * 1.6); }
    }
    ctx.globalCompositeOperation = 'source-over';
    if (ac && fx.enabled && !ac.dead) drawLights(ctx, V, ac, night, env.time);
    ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
    if (fx.enabled && fx.flashAmt > 0.01) { ctx.fillStyle = `rgba(255,230,190,${fx.flashAmt})`; ctx.fillRect(0, 0, W, H); }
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
        if (o.sock) { const ws = clamp(this.world.wind.speed / 12, -1, 1), L = 3.2 * z; ctx.fillStyle = '#f26b21'; ctx.beginPath(); ctx.moveTo(cx, yt); ctx.lineTo(cx + ws * L, yt + (1 - Math.abs(ws)) * L * 0.9 + 0.2 * z); ctx.lineTo(cx + ws * L, yt + (1 - Math.abs(ws)) * L * 0.9 + 0.7 * z); ctx.lineTo(cx, yt + 1.1 * z); ctx.fill(); }
        else { ctx.fillStyle = '#d9dde2'; ctx.fillRect(cx - 0.4 * z, yt - 0.2 * z, 0.8 * z, 0.3 * z); }
        break;
      }
      case 'bldg': {
        const c = hash(o.seed), base = dk ? 22 + c * 14 : 120 + c * 70;
        ctx.fillStyle = `rgb(${base | 0},${base * 1.04 | 0},${base * 1.12 | 0})`; ctx.fillRect(x0, yt, w, h + 2);
        ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(x0 + w * 0.82, yt, w * 0.18, h + 2);
        ctx.fillStyle = dk ? 'rgba(0,0,0,0.3)' : 'rgba(40,70,100,0.45)';
        const cols = Math.max(1, o.w / 5 | 0), rows = Math.max(1, o.h / 4.5 | 0);
        if (z > 0.8) for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) ctx.fillRect(X(o.x0 + (i + 0.25) * o.w / cols), Y(o.y1 - (j + 0.2) * 4.5), o.w / cols * 0.5 * z, 2 * z);
        ctx.fillStyle = dk ? '#0c1018' : '#6e7882'; ctx.fillRect(x0 - 1, yt - 0.4 * z, w + 2, 0.8 * z);
        break;
      }
      case 'hangar': {
        ctx.fillStyle = dk ? '#1c2430' : '#a7b1ba'; ctx.beginPath(); ctx.moveTo(x0, yb + 2); ctx.lineTo(x0, yt + h * 0.35); ctx.quadraticCurveTo(cx, yt - h * 0.25, x1, yt + h * 0.35); ctx.lineTo(x1, yb + 2); ctx.fill();
        ctx.fillStyle = dk ? '#121822' : '#7c8791'; ctx.fillRect(x0 + w * 0.12, yt + h * 0.4, w * 0.76, h * 0.6 + 2);
        ctx.fillStyle = 'rgba(255,255,255,0.12)'; for (let i = 1; i < 6; i++) ctx.fillRect(x0 + w * (0.12 + i * 0.127), yt + h * 0.4, 1, h * 0.6);
        break;
      }
      case 'tower': {
        ctx.fillStyle = dk ? '#1a212c' : '#c9d0d6'; ctx.fillRect(cx - w * 0.28, yt + h * 0.2, w * 0.56, h * 0.8 + 2);
        ctx.fillStyle = dk ? '#263447' : '#3d5b73'; ctx.beginPath(); ctx.moveTo(x0 - w * 0.2, yt + h * 0.06); ctx.lineTo(x1 + w * 0.2, yt + h * 0.06); ctx.lineTo(x1, yt + h * 0.2); ctx.lineTo(x0, yt + h * 0.2); ctx.fill();
        ctx.fillStyle = dk ? '#10151d' : '#8e989f'; ctx.fillRect(x0 - w * 0.25, yt, w * 1.5, h * 0.06); ctx.fillRect(cx - 0.3 * z, yt - 6 * z, 0.6 * z, 6 * z);
        break;
      }
      case 'tank': { ctx.fillStyle = dk ? '#232b36' : '#e4e8ec'; ctx.beginPath(); ctx.moveTo(x0, yb + 2); ctx.lineTo(x0, yt + h * 0.2); ctx.quadraticCurveTo(cx, yt - h * 0.12, x1, yt + h * 0.2); ctx.lineTo(x1, yb + 2); ctx.fill(); ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.fillRect(x0 + w * 0.7, yt + h * 0.2, w * 0.3, h * 0.8); ctx.fillStyle = '#f26b21'; ctx.fillRect(x0, yt + h * 0.5, w, h * 0.07); break; }
      case 'mast': { ctx.fillStyle = '#b8bec5'; ctx.fillRect(cx - w / 2, yt, w, h + 2); ctx.fillStyle = '#d2432f'; for (let i = 0; i < 7; i += 2) ctx.fillRect(cx - w / 2, yt + h * i / 7, w, h / 7); ctx.strokeStyle = 'rgba(120,128,136,0.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx, yt + h * 0.15); ctx.lineTo(cx - h * 0.3, yb); ctx.moveTo(cx, yt + h * 0.15); ctx.lineTo(cx + h * 0.3, yb); ctx.stroke(); break; }
      case 'light': { ctx.fillStyle = dk ? '#2a313b' : '#f1f3f5'; ctx.beginPath(); ctx.moveTo(x0 - w * 0.15, yb + 2); ctx.lineTo(x0 + w * 0.15, yt + h * 0.14); ctx.lineTo(x1 - w * 0.15, yt + h * 0.14); ctx.lineTo(x1 + w * 0.15, yb + 2); ctx.fill(); ctx.fillStyle = '#c63d2f'; ctx.fillRect(x0, yt + h * 0.4, w, h * 0.14); ctx.fillRect(x0 - w * 0.1, yt + h * 0.72, w * 1.2, h * 0.14); ctx.fillStyle = '#26313c'; ctx.fillRect(x0, yt + h * 0.02, w, h * 0.12); ctx.fillStyle = '#c63d2f'; ctx.beginPath(); ctx.moveTo(x0 - 1, yt + h * 0.02); ctx.lineTo(cx, yt - h * 0.05); ctx.lineTo(x1 + 1, yt + h * 0.02); ctx.fill(); break; }
    }
    if (o.fall) ctx.restore();
  }

  // Project intact members separately so torn sections cast distinct shadows.
  // Stroke one path per layer to avoid double-darkening overlapping members.
  shadows(ctx,ac,X,Y,z,tod) {
    const world = this.world;
    const slope = [.33,1.1,0][tod];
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
    const points = ac.nodes.concat(this.fx.debris.filter(d=>d.kind!==1));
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

  pfd(c, w, h, ac) {
    c.clearRect(0,0,w,h);
    const compact = w < 240 && h > w * .75;
    const r = Math.min(w / (compact ? 4.25 : 6.4), h / (compact ? 3.85 : 2.2));
    const dial = (x,y,size,label,value,max,step,unit,bands,display=value,redline) => {
      c.save();
      c.translate(x,y);
      c.scale(size/100,size/100);
      const arc = (radius, color, width, start=0,end=Math.PI*2) => {
        c.beginPath(); c.arc(0,0,radius,start,end);
        c.strokeStyle=color; c.lineWidth=width; c.stroke();
      };
      // square mounting plate with four screws
      const plate=c.createLinearGradient(-104,-104,104,104);
      plate.addColorStop(0,'#3b3f42');plate.addColorStop(.5,'#26292b');plate.addColorStop(1,'#17191a');
      c.fillStyle=plate;c.beginPath();c.roundRect(-104,-104,208,208,14);c.fill();
      c.strokeStyle='#ffffff14';c.lineWidth=1.5;c.beginPath();c.roundRect(-103,-103,206,206,13);c.stroke();
      for(const [sx,sy] of [[-90,-90],[90,-90],[-90,90],[90,90]]){
        const g=c.createRadialGradient(sx-1.5,sy-1.5,0,sx,sy,6);
        g.addColorStop(0,'#c9cdcf');g.addColorStop(.6,'#6d7275');g.addColorStop(1,'#202224');
        c.fillStyle=g;c.beginPath();c.arc(sx,sy,6,0,7);c.fill();
        c.save();c.translate(sx,sy);c.rotate(sx*sy>0?.6:-.4);c.fillStyle='#1b1d1e';c.fillRect(-5,-1,10,2);c.restore();
      }
      // bezel: machined ring with a knurled edge, then the recessed face
      c.fillStyle='#050606';c.beginPath();c.arc(0,0,99,0,7);c.fill();
      const rim=c.createLinearGradient(0,-100,0,100);
      rim.addColorStop(0,'#8c9194');rim.addColorStop(.35,'#3b3e40');rim.addColorStop(.7,'#141617');rim.addColorStop(1,'#5d6264');
      arc(93,rim,10);
      c.strokeStyle='#00000055';c.lineWidth=1.2;
      for(let i=0;i<72;i++){const a=i/72*Math.PI*2;c.beginPath();c.moveTo(Math.cos(a)*89,Math.sin(a)*89);c.lineTo(Math.cos(a)*97.5,Math.sin(a)*97.5);c.stroke();}
      const face=c.createRadialGradient(0,-10,10,0,0,88);
      face.addColorStop(0,'#1d2124');face.addColorStop(1,'#08090a');
      c.fillStyle=face;c.beginPath();c.arc(0,0,88,0,7);c.fill();
      arc(87,'#000',3);
      const angle=v=>Math.PI*(.75+1.5*v/max);
      for(const [a0,a1,col,rad=80,wd=6] of bands) arc(rad,col,wd,angle(a0),angle(a1));
      c.textAlign='center';c.textBaseline='middle';c.fillStyle='#f0eee4';
      for(let i=0;i<=max/step*5;i++){
        const v=i*step/5,a=angle(v), major=i%5===0;
        c.save(); c.rotate(a); c.fillRect(major?70:77,major?-1.6:-.8,major?14:6,major?3.2:1.6);c.restore();
        if(major){ c.font='15px Panel'; c.fillText(v,58*Math.cos(a),58*Math.sin(a)); }
      }
      if(redline!==undefined){c.save();c.rotate(angle(redline));c.fillStyle='#ff4a3a';c.fillRect(66,-2,20,4);c.restore();}
      c.fillStyle='#d8d6cc';
      c.font='18px Panel';c.fillText(label,0,-30);
      c.font='12px Panel';c.fillStyle='#a9aba6';c.fillText(unit,0,22);
      // drum readout
      c.fillStyle='#000';c.beginPath();c.roundRect(-34,36,68,30,4);c.fill();
      c.strokeStyle='#3d4144';c.lineWidth=2;c.stroke();
      const dr=c.createLinearGradient(0,38,0,64);dr.addColorStop(0,'#2a2d2f');dr.addColorStop(.5,'#0d0e0f');dr.addColorStop(1,'#2a2d2f');
      c.fillStyle=dr;c.fillRect(-31,39,62,24);
      c.fillStyle='#f4f2ea';c.font='22px Panel';c.fillText(Math.round(display),0,52);
      // needle with a counterweight, casting a soft shadow
      c.save();c.rotate(angle(clamp(value,0,max)));
      c.shadowColor='#000c';c.shadowBlur=4;c.shadowOffsetY=2;
      c.fillStyle='#f6f4ea';
      c.beginPath();c.moveTo(-14,-4.5);c.lineTo(58,-3);c.lineTo(80,0);c.lineTo(58,3);c.lineTo(-14,4.5);c.closePath();c.fill();
      c.shadowColor='transparent';
      c.fillStyle='#1a1b1c';c.beginPath();c.roundRect(-30,-6,20,12,3);c.fill();
      c.fillStyle='#ff8a2a';c.fillRect(62,-1.5,16,3);
      c.restore();
      const hub=c.createRadialGradient(-2,-2,0,0,0,9);hub.addColorStop(0,'#d7dadb');hub.addColorStop(1,'#2a2c2e');
      c.fillStyle=hub;c.beginPath();c.arc(0,0,8,0,7);c.fill();
      c.fillStyle='#111';c.beginPath();c.arc(0,0,2.5,0,7);c.fill();
      // glass: a broad glare across the upper left and a thin rim catchlight
      c.save();c.beginPath();c.arc(0,0,88,0,7);c.clip();
      const gl=c.createLinearGradient(-70,-80,30,40);
      gl.addColorStop(0,'#ffffff20');gl.addColorStop(.45,'#ffffff08');gl.addColorStop(.46,'#ffffff00');
      c.fillStyle=gl;c.beginPath();c.ellipse(-20,-35,95,60,-.6,0,7);c.fill();
      c.restore();
      arc(88,'#ffffff12',1.2,Math.PI*1.05,Math.PI*1.55);
      c.restore();
    };
    const speedMax=Math.ceil(ac.spec.vne*1.944/100)*100, vne=ac.spec.vne*1.944, vr=ac.spec.vr*1.944;
    const cy=compact?h*.28:h/2, offset=compact?r*1.04:r*2.14;
    dial(w/2-offset,cy,r,'IAS',ac.ias*1.944,speedMax,speedMax/5,'KT',
      [[vr*.6,vr*1.3,'#e9e6dc',86,2.5],[vr*.9,vne*.82,'#55c46a'],[vne*.82,vne,'#e7c23a']],ac.ias*1.944,vne);
    const alt=ac.alt*3.281;
    dial(w/2+offset,cy,r,'ALT',((alt%1000)+1000)%1000,1000,100,'FT',[],alt);
    const power=ac.engines.reduce((sum,e)=>sum+e.n,0)/ac.engines.length;
    dial(w/2,compact?h*.755:cy,compact?r*.86:r,ac.spec.id==='finch'?'RPM':'N1',power*100,100,10,'%',[[20,90,'#55c46a'],[90,100,'#e7c23a']],power*100,100);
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
    const mono = 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace';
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
    const kt = ac.ias * 1.944, S = ac.spec;
    tape(0, kt, 10, 'IAS KT', 'kt', kt > S.vne * 1.944 || ac.stall);
    tape(w - tw, ac.alt * 3.281, 100, 'ALT FT', 'ft', false);
    // vertical speed
    const vs = ac.vs * 196.85;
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
    if (!ac.dead && ac.airborne && ac.vs < -8 && ac.agl / -ac.vs < 7 && ac.agl > 3 && (ac.gearPos < 0.9 || ac.vs < -14)) warn.push('PULL UP');
    if (kt > S.vne * 1.944) warn.push('OVERSPEED');
    if (ac.fires.length) warn.push('FIRE');
    if (!S.gear.fixed && ac.airborne && ac.agl < 150 && ac.gearPos < 0.5 && ac.vs < -1 && ac.ctl.throttle < 0.5) warn.push('GEAR');
    if (warn.length && (t * 3 % 1) < 0.62) { c.textAlign = 'center'; c.font = `800 12px ${mono}`; const tx = warn.join(' · '), mw = c.measureText(tx).width + 12; c.fillStyle = 'rgba(190,20,20,0.92)'; c.fillRect(cx - mw / 2, 3, mw, 17); c.fillStyle = '#fff'; c.fillText(tx, cx, 12); }
  }
}
