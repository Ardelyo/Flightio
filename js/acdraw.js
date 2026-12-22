import { clamp, hash as hsh } from './util.js';
import { drawOccupant } from './occupants.js';
import { bodySize } from './dolls.js';
// Aircraft painting: every structural cell carries its own skin panel, livery details and interior,
// drawn through a transform taken from the cell's current (possibly crushed) shape.
const sx = (V, x) => (x - V.x) * V.z + V.cw, sy = (V, y) => (V.y - y) * V.z + V.ch;
const base = (ctx, V) => ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);

function seeded(s) { return () => { s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; return ((s ^ s >>> 13) >>> 0) / 4294967296; }; }

const LIV = {
  meridian: { body: ['#dfe4ea', '#ffffff'], belly: ['#0a3e4b', '#147d8f'], accent: '#ff6b4a', fin: ['#0c5a69', '#148a9c'], wing: ['#a9b1bb', '#dde2e8'], inner: '#333941' },
  finch: { body: ['#d9dee4', '#ffffff'], accent: '#f26b21', stripe: '#1d3557', fin: ['#e2e6ea', '#ffffff'], wing: ['#cfd5db', '#f4f6f8'], inner: '#2f343b' },
  arrow: { body: ['#2a323c', '#566272'], accent: '#f2c230', stripe: '#f2c230', fin: ['#2f3843', '#566272'], wing: ['#3a444f', '#66717f'], inner: '#22262c' },
};
const dark = (hex, k) => { const n = parseInt(hex.slice(1), 16); return `rgb(${(n >> 16) * k | 0},${((n >> 8) & 255) * k | 0},${(n & 255) * k | 0})`; };

export function decorate(ac) {
  const S = ac.spec, id = S.id, L = LIV[id], R = seeded(S.Ln * 1000 | 0);
  const vOf = (n0, n1, y) => clamp((y - n0.ly) / (n1.ly - n0.ly), 0, 1);
  const band = (c, ya, yb, color, list = c.prims) => {
    const [a, b, cc, d] = c.n;
    const q = ['q', 0, 1, vOf(a, d, ya), vOf(b, cc, ya), vOf(a, d, yb), vOf(b, cc, yb), color];
    if (q[5] - q[3] > 0.004 || q[6] - q[4] > 0.004) list.push(q);
  };
  const lay = ac.layers = { far: [], fin: [], fus: [], nearStab: [], nearWing: [] };
  for (const c of ac.cells) {
    const P = c.prims = [], I = c.inner = [];
    c.innerCol = L.inner;
    c.creases = [];
    for (let i = 0; i < 4; i++) { const u = R(), v = R(), du = (R() - 0.5) * 0.7, w = 0.012 + R() * 0.02; c.creases.push(['q', u, u + du, v, v + (R() - 0.5) * 0.6, v + w, v + (R() - 0.5) * 0.6 + w, i % 2 ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.35)']); }
    c.hole = []; { const hx = 0.3 + R() * 0.4, hy = 0.3 + R() * 0.4; for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, r = 0.16 + R() * 0.3; c.hole.push([hx + Math.cos(a) * r, hy + Math.sin(a) * r]); } }
    const xm = c.lx;
    if (c.kind === 'fus') {
      lay.fus.push(c);
      // Longitudinal stringers, frame flanges, service runs and fasteners.
      for (const v of [.16,.46,.78]) {
        I.push(['r',0,v,1,.035,'#222a30'],['r',0,v+.025,1,.012,'#89949b']);
      }
      for (const u of [.02,.5,.96]) {
        I.push(['r',u,0,.04,1,'#9da5a7'],['r',u,0,.014,1,'#cbd2d2']);
        for (let j=1;j<8;j++) I.push(['c',u+.02,j/8,.016,.012,'#273139']);
      }
      I.push(['q',0,1,.84,.91,.858,.928,'#efa452'],['q',0,1,.81,.88,.826,.896,'#c44c36']);
      I.push(['r', 0, 0, 0.05, 1, '#5d656e'], ['r', 0.5, 0, 0.035, 1, '#525a63'], ['r', 0, 0.3, 1, 0.02, '#4b525a'], ['r', 0, 0.62, 1, 0.02, '#4b525a']);
      if (id === 'meridian') {
        if (c.row === 1) {
          [c.col, c.colT] = L.body;
          band(c, -0.55, -0.4, L.belly[1]); band(c, -0.36, -0.26, L.accent);
          const cabin = xm > -13 && xm < 11.6, door = Math.abs(xm - 11.9) < 0.63 || Math.abs(xm + 13.4) < 0.63;
          const [a, b, cc, d] = c.n;
          if (door) {
            const v0 = vOf(a, d, -0.5), v1 = vOf(a, d, 1.35);
            P.push(['r', 0.14, v0, 0.025, v1 - v0, '#8d96a0'], ['r', 0.84, v0, 0.025, v1 - v0, '#8d96a0'], ['r', 0.14, v1, 0.725, 0.02, '#8d96a0'], ['w', 0.42, vOf(a, d, 0.35), 0.16, vOf(a, d, 0.7) - vOf(a, d, 0.35)]);
          } else if (cabin) {
            const v0 = (vOf(a, d, 0.3) + vOf(b, cc, 0.3)) / 2, v1 = (vOf(a, d, 0.72) + vOf(b, cc, 0.72)) / 2;
            P.push(['w', 0.14, v0, 0.22, v1 - v0], ['w', 0.64, v0, 0.22, v1 - v0]);
            c.win = true;
          }
          if (xm > 13.3 && xm < 15.6) { band(c, 0.02, 0.62, '#16212c'); band(c, 0.5, 0.62, '#3b5368'); P.push(['r', 0.48, P[P.length - 2][3], 0.04, 0.3, L.body[0]]); }
          c.sub = cabin ? 'cabin' : xm > 12 ? 'cockpit' : 'aft';
          if (cabin) for (const u of [0.08, 0.56]) I.push(['r', u, 0.03, 0.07, 0.36, '#2f5fa8'], ['r', u, 0.03, 0.3, 0.1, '#274f8c'], ['r', u + 0.01, 0.37, 0.09, 0.06, '#d9dde2']);
          if (cabin) I.push(['r', 0, 0.7, 1, 0.13, '#c5cad0'], ['r', 0, 0.69, 1, 0.015, '#8a9199']);
          if (c.sub === 'cockpit') I.push(['r', 0.55, 0.05, 0.12, 0.4, '#3b3f46'], ['r', 0.75, 0.2, 0.2, 0.25, '#1d2126']);
          I.push(['r', 0, 0, 1, 0.045, '#767e87']);
        } else {
          [c.col, c.colT] = L.belly; c.sub = xm > -14 && xm < 11 ? 'hold' : 'aft';
          if (c.sub === 'hold') I.push(['r', 0.08, 0.12, 0.84, 0.7, '#98a1ab'], ['r', 0.08, 0.45, 0.84, 0.025, '#6d757e'], ['r', 0.49, 0.12, 0.025, 0.7, '#6d757e']);
          I.push(['r', 0, 0.93, 1, 0.07, '#767e87']);
        }
      } else {
        [c.col, c.colT] = L.body;
        const can = S.canopy, [a, b, cc, d] = c.n, sill = id === 'finch' ? 0.45 : 0.6;
        if (id === 'finch') { band(c, -0.7, -0.2, L.accent); band(c, -0.14, -0.08, L.stripe); }
        else { band(c, 0.02, 0.1, L.accent); if (xm > 0.2 && xm < 1.3) band(c, -0.42, -0.08, '#11151a'); }
        if (xm > can[0] - 0.1 && xm < can[1] + 0.1) {
          c.glass = true; c.sub = 'cockpit';
          const lower = []; band(c, -3, sill, L.body[0], lower); P.unshift(...lower);
          band(c, sill, 3, 'rgba(150,200,230,0.42)'); band(c, sill, sill + 0.03, '#5c6670');
          const q = P[P.length - 2];
          P.push(['q', 0, 1, Math.max(q[5] - 0.06, q[3]), Math.max(q[6] - 0.06, q[4]), q[5], q[6], 'rgba(255,255,255,0.35)']);
          if (c.i % 2 === 0) P.push(['r', 0, q[3], 0.06, 1 - q[3], '#5c6670']);
          band(c, sill, 3, '#1b1f24', I);
          const seatAt = id === 'finch' ? [-0.2] : [0.9, 2.3];
          for (const sxp of seatAt) if (Math.abs(xm - sxp) < S.ds * 0.5) {
            const v0 = vOf(a, d, sill - 0.25), vh = vOf(a, d, sill + 0.22);
            I.push(['r', 0.2, v0, 0.14, vh - v0 + 0.02, '#4a3b2a']);
            c.pilot = true;
          }
        }
      }
      P.push(['r',0,0,.011,1,'rgba(26,49,70,.14)']);
      // lap joints with their rivet rows, and a faint lit band along the crown
      for (const v of c.row === S.rows - 2 ? [.3, .93] : [.42]) P.push(['r', 0, v, 1, .006, 'rgba(20,34,48,.16)'], ['d', v + .014, .006, 'rgba(20,34,48,.22)']);
      if (c.row === S.rows - 2) P.push(['r', 0, .955, 1, .035, 'rgba(255,255,255,.28)']);
      if (c.row === 0) P.push(['r', 0, 0, 1, .06, 'rgba(0,0,0,.12)']);
      c.ext = [];
      if (id === 'meridian') {
        if (c.row === 1 && (Math.abs(xm - 6.2) < .6 || Math.abs(xm + 7.5) < .6)) c.ext.push(['p', [[.3, .99], [.62, .99], [.5, 1.17], [.4, 1.17]], '#c7cdd3'], ['p', [[.4, 1.17], [.5, 1.17], [.52, 1.19], [.42, 1.19]], '#8d959d']);
        if (c.row === 1 && Math.abs(xm - 1) < .6) c.ext.push(['p', [[.42, .99], [.56, .99], [.5, 1.08]], '#3c434b']);
        if (c.row === 0 && (Math.abs(xm - 8.8) < .6 || Math.abs(xm + 9) < .6)) c.ext.push(['p', [[.35, .01], [.6, .01], [.52, -.13], [.44, -.13]], '#8e969e']);
        if (c.row === 0 && Math.abs(xm + 11) < .6) c.ext.push(['p', [[.45, .01], [.55, .01], [.5, -.09]], '#2c3238']);
        if (c.row === 0 && c.sub === 'hold' && (Math.abs(xm - 6.2) < .6 || Math.abs(xm + 6.4) < .6)) P.push(['r', .06, .14, .88, .012, 'rgba(0,0,0,.35)'], ['r', .06, .74, .88, .012, 'rgba(0,0,0,.35)'], ['r', .06, .14, .012, .6, 'rgba(0,0,0,.35)'], ['r', .93, .14, .012, .6, 'rgba(0,0,0,.35)'], ['r', .45, .4, .12, .05, 'rgba(0,0,0,.4)']);
        if (c.row === 1 && c.sub === 'cabin' && Math.abs(xm - S.wing.x0 + 1.2) < .6) P.push(['r', .55, .22, .34, .012, 'rgba(0,0,0,.3)'], ['r', .55, .78, .34, .012, 'rgba(0,0,0,.3)'], ['r', .55, .22, .012, .57, 'rgba(0,0,0,.3)'], ['r', .88, .22, .012, .57, 'rgba(0,0,0,.3)'], ['r', .6, .7, .24, .05, '#e05a3a']);
      } else if (c.row === S.rows - 2 && Math.abs(xm - (S.canopy[0] - 1.2)) < S.ds * .5) c.ext.push(['p', [[.45, .99], [.55, .99], [.35, 1.5], [.31, 1.5]], '#30363c']);
      for(let i=1;i<9;i++) P.push(['c',.034,i/9,.009,.006,'rgba(22,39,57,.24)']);
      // Counter-sunk fasteners and a narrow reflected sky band remain
      // on the original panel when the solver sheds it.
      if(c.n.length===4){
        for(let i=1;i<10;i++) P.push(['stud',.034,i*.1]);
        if(c.row===1) P.push(['r',0,.89,1,.028,'#fff7d48c']);
        if(c.sub==='hold' && c.n[0].id%3===0)
          P.push(['r',.37,.36,.28,.16,'#0b233a47'],['r',.42,.42,.18,.025,'#cde1e8ad']);
      }
      if(c.sub === 'cabin') P.push(['r',0,.81,1,.028,'#ffffff99']);
    } else if (c.kind === 'nose' || c.kind === 'tailcone') {
      lay.fus.push(c);
      [c.col, c.colT] = (id === 'meridian' && c.row === 0) ? L.belly : L.body;
      if (id === 'meridian' && c.row === 1) [c.col, c.colT] = [L.body[0], L.body[0]];
      if (c.kind === 'nose') {
        if (id === 'meridian') P.push(['p', [[0.55, 0], [1, 0], [0.55, 0.45]], c.row ? '#c9cfd6' : '#0d5362']);
        if (id === 'finch') P.push(['p', [[0.62, 0], [1, 0], [0.62, 0.38]], '#b8bec6']);
        if (id === 'arrow') P.push(['p', [[0.7, 0], [1, 0], [0.7, 0.3]], '#15181c']);
      } else if (id === 'arrow') P.push(['p', [[0, 0], [0.5, 0], [0, 0.5]], '#15181c'], ['p', [[0.5, 0], [0.62, 0], [0, 0.62], [0, 0.5]], '#6d7680']);
      else if (id === 'meridian') P.push(['p', [[0, 0], [0.3, 0], [0, 0.3]], '#4d555e']);
    } else if (c.kind === 'wing' || c.kind === 'stab') {
      const far = c.side < 0, k = far ? 0.72 : 1;
      c.col = dark(L.wing[0], k); c.colT = dark(L.wing[1], k); c.innerCol = '#2b3138';
      P.push(['r', 0, 0, c.kind === 'wing' ? 0.24 : 0.32, 1, 'rgba(0,0,0,0.13)'], ['r', c.kind === 'wing' ? 0.235 : 0.315, 0, 0.012, 1, 'rgba(0,0,0,0.35)'], ['r', 0.94, 0, 0.06, 1, 'rgba(255,255,255,0.4)']);
      if (c.kind === 'wing' && c.j === 1) P.push(['r', 0, 0.9, 1, 0.1, id === 'meridian' ? L.fin[0] : L.accent]);
      if (c.kind === 'wing') {
        P.push(['r', 0.3, 0, 0.16, 1, 'rgba(255,255,255,0.08)'], ['r', 0.455, 0, 0.007, 1, 'rgba(0,0,0,0.22)'], ['r', 0.3, 0, 0.006, 1, 'rgba(0,0,0,0.18)']);
        P.push(['r', 0.875, 0, 0.008, 1, 'rgba(0,0,0,0.25)'], ['r', 0.6, 0, 0.005, 1, 'rgba(0,0,0,0.1)']);
        for (let i = 1; i < 10; i++) P.push(['r', 0.6, i / 10, 0.005, 0.02, 'rgba(0,0,0,0.12)']);
        if (c.j === 1) P.push(['r', 0, 0.45, 0.235, 0.008, 'rgba(0,0,0,0.3)'], ['c', 0.86, 0.95, 0.04, 0.035, far ? '#c23a32' : '#2fb860']);
        if (c.j === 0) P.push(['r', 0.5, 0.05, 0.3, 0.006, 'rgba(0,0,0,0.25)'], ['r', 0.5, 0.25, 0.3, 0.006, 'rgba(0,0,0,0.25)']);
      } else P.push(['r', 0, 0, 0.32, 0.008, 'rgba(0,0,0,0.25)'], ['r', 0.8, 0, 0.005, 1, 'rgba(0,0,0,0.15)']);
      for (const v of [0.02, 0.26, 0.5, 0.74]) I.push(['r', 0.05, v, 0.9, 0.035, '#5a626b']);
      I.push(['r', 0.28, 0, 0.03, 1, '#6c747d'], ['r', 0.7, 0, 0.03, 1, '#6c747d']);
      (far ? lay.far : c.kind === 'wing' ? lay.nearWing : lay.nearStab).push(c);
    } else if (c.kind === 'fin') {
      lay.fin.push(c);
      [c.col, c.colT] = L.fin; c.innerCol = '#2b3138';
      if (id === 'meridian') { if (c.j === 0) P.push(['q', 0, 1, 0.25, 0.75, 0.55, 1.05, L.accent], ['q', 0, 1, 0.62, 1.12, 0.74, 1.24, '#ffffff']); else P.push(['c', 0.5, 0.42, 0.2, 0.22, '#ffffff'], ['c', 0.5, 0.42, 0.11, 0.12, L.accent]); }
      else if (c.j === 1) P.push(['r', 0, 0.55, 1, 0.45, L.accent]);
      else if (id === 'finch') P.push(['r', 0, 0.75, 1, 0.07, L.stripe]);
      P.push(['r', 0, 0, 0.26, 1, 'rgba(0,0,0,0.12)'], ['r', 0.255, 0, 0.008, 1, 'rgba(0,0,0,0.3)'], ['r', 0.93, 0, 0.07, 1, 'rgba(210,216,222,0.55)']);
      for (let i = 1; i < 8; i++) P.push(['r', 0.24, i / 8, 0.012, 0.015, 'rgba(0,0,0,0.3)']);
      for (const v of [0.1, 0.4, 0.7]) I.push(['r', 0.05, v, 0.9, 0.04, '#5a626b']);
    } else if (c.kind === 'eng') { c.col = '#d9dde2'; c.colT = '#f2f4f6'; }
  }
}

function tf(ctx, V, c) {
  const n = c.n, k = V.z * V.dpr;
  let ux, uy, vx, vy, ox, oy;
  if (n.length === 3) {
    ux = n[1].x - n[0].x; uy = n[1].y - n[0].y; vx = n[2].x - n[0].x; vy = n[2].y - n[0].y; ox = n[0].x; oy = n[0].y;
  } else {
    const [a, b, cc, d] = n;
    ux = (b.x - a.x + cc.x - d.x) / 2; uy = (b.y - a.y + cc.y - d.y) / 2;
    vx = (d.x - a.x + cc.x - b.x) / 2; vy = (d.y - a.y + cc.y - b.y) / 2;
    ox = (a.x + b.x + cc.x + d.x) / 4 - (ux + vx) / 2; oy = (a.y + b.y + cc.y + d.y) / 4 - (uy + vy) / 2;
  }
  ctx.setTransform(ux * k, -uy * k, vx * k, -vy * k, ((ox - V.x) * V.z + V.cw) * V.dpr, ((V.y - oy) * V.z + V.ch) * V.dpr);
}
function poly(ctx, V, ns) {
  ctx.beginPath();
  ctx.moveTo(sx(V, ns[0].x), sy(V, ns[0].y));
  for (let i = 1; i < ns.length; i++) ctx.lineTo(sx(V, ns[i].x), sy(V, ns[i].y));
  ctx.closePath();
}
let detailZ = 10;
// rounded rectangle in cell space (r is a fraction of the smaller side)
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, Math.min(w, h) * r); else ctx.rect(x, y, w, h);
  ctx.fill();
}
function prims(ctx, list) {
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    switch (p[0]) {
      case 'stud':
        if(detailZ>=18){
          ctx.fillStyle='#11263668';ctx.fillRect(p[1],p[2],.023,.014);
          ctx.fillStyle='#f7fdff9c';ctx.fillRect(p[1],p[2]+.01,.023,.007);
        }
        break;
      case 'r': ctx.fillStyle = p[5]; ctx.fillRect(p[1], p[2], p[3], p[4]); break;
      case 'q': ctx.fillStyle = p[7]; ctx.beginPath(); ctx.moveTo(p[1], p[3]); ctx.lineTo(p[2], p[4]); ctx.lineTo(p[2], p[6]); ctx.lineTo(p[1], p[5]); ctx.fill(); break;
      case 'w': {
        const x = p[1], y = p[2], w = p[3], h = p[4];
        if (detailZ < 7) { ctx.fillStyle = '#1a2531'; ctx.fillRect(x, y, w, h); ctx.fillStyle = 'rgba(140,180,210,0.5)'; ctx.fillRect(x, y + h * 0.55, w, h * 0.45); break; }
        ctx.fillStyle = 'rgba(70,80,92,0.55)'; rr(ctx, x - w * 0.14, y - h * 0.12, w * 1.28, h * 1.24, 0.3);
        ctx.fillStyle = '#16202b'; rr(ctx, x, y, w, h, 0.35);
        ctx.fillStyle = 'rgba(128,168,200,0.55)'; rr(ctx, x + w * 0.1, y + h * 0.5, w * 0.8, h * 0.38, 0.4);
        ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(x + w * 0.18, y + h * 0.72, w * 0.22, h * 0.08);
        break;
      }
      case 'd': if (detailZ < 9) break; ctx.fillStyle = p[3]; for (let j = 0; j < 14; j++) ctx.fillRect(j / 14 + 0.03, p[1], 0.012, p[2]); break;
      case 'c': ctx.fillStyle = p[5]; ctx.beginPath(); ctx.ellipse(p[1], p[2], p[3], p[4], 0, 0, 6.2832); ctx.fill(); break;
      case 'p': ctx.fillStyle = p[2]; ctx.beginPath(); ctx.moveTo(p[1][0][0], p[1][0][1]); for (let j = 1; j < p[1].length; j++) ctx.lineTo(p[1][j][0], p[1][j][1]); ctx.fill(); break;
    }
  }
}

export function panelPaint(ctx,mapping){
  ctx.save();
  ctx.transform(...mapping.matrix);
  prims(ctx,mapping.paint);
  prims(ctx,mapping.creases);
  ctx.fillStyle='#19263596';
  ctx.fillRect(0,.07,1,.023);
  ctx.fillStyle='#e8f1f2bd';
  for(let i=0;i<12;i++)ctx.fillRect(i/12,.078,.018,.012);
  ctx.restore();
}

// What is left of a skin panel once its bay has been torn apart: ragged strips
// still riveted along whichever edges kept their frame or stringer.
function drawRemnant(ctx, V, c, reach = 1) {
  const ns = c.n, m = ns.length;
  if (!c.beams || c.skin >= 2 && !c.col) return;
  let cx = 0, cy = 0; for (const n of ns) { cx += n.lx / m; cy += n.ly / m; }
  for (let e = 0; e < m; e++) {
    const bm = c.beams[e]; if (!bm || bm.broken) continue;
    const A = ns[e], B = ns[(e + 1) % m];
    const rl = Math.atan2(B.ly - A.ly, B.lx - A.lx), rc = Math.atan2(B.y - A.y, B.x - A.x), rot = rc - rl;
    // inward normal in rest space, turned with the edge
    const mx = (A.lx + B.lx) / 2, my = (A.ly + B.ly) / 2, ix = cx - mx, iy = cy - my, il = Math.hypot(ix, iy) || 1;
    const nx = (ix * Math.cos(rot) - iy * Math.sin(rot)) / il, ny = (ix * Math.sin(rot) + iy * Math.cos(rot)) / il;
    const seed = A.id * 31 + B.id * 7, depth = il * (.25 + .3 * hsh(seed)) * reach;
    const K = 7;
    ctx.beginPath(); ctx.moveTo(sx(V, A.x), sy(V, A.y)); ctx.lineTo(sx(V, B.x), sy(V, B.y));
    const jag = [];
    for (let k = K; k >= 0; k--) {
      const u = k / K, d = depth * (k === 0 || k === K ? .15 : .35 + .9 * hsh(seed + k * 3.7)) * (k % 2 ? 1 : .6);
      const px = A.x + (B.x - A.x) * u + nx * d, py = A.y + (B.y - A.y) * u + ny * d;
      jag.push([sx(V, px), sy(V, py)]); ctx.lineTo(sx(V, px), sy(V, py));
    }
    ctx.closePath();
    ctx.fillStyle = c.col || '#c9cfd5'; ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fill();
    if (c.soot > .02) { ctx.fillStyle = `rgba(16,14,12,${c.soot * .8})`; ctx.fill(); }
    // bright fractured edge where the sheet tore
    ctx.strokeStyle = '#e2e7ea'; ctx.lineWidth = Math.max(.6, .025 * V.z); ctx.lineJoin = 'miter';
    ctx.beginPath(); jag.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
    if (V.z > 8) {
      ctx.fillStyle = 'rgba(30,40,50,.35)';
      for (let k = 1; k < 8; k++) { const u = k / 8; ctx.fillRect(sx(V, A.x + (B.x - A.x) * u + nx * depth * .08) - .7, sy(V, A.y + (B.y - A.y) * u + ny * depth * .08) - .7, 1.4, 1.4); }
    }
  }
}

// A close inspection uses vector detail. At flight scale cache undamaged
// rectangular panels in material coordinates and keep their live transforms.
const skins=new WeakMap();
function drawCell(ctx, V, c, ac) {
  if (c.dead) { if (c.kind !== 'eng') drawRemnant(ctx, V, c); return; }
  const ns = c.n;
  if(ns.length===4 && !c.skin && !c.glass && !c.soot && !c.ext?.length &&
     c.kind==='fus' && c.crumple<.012 && V.z*V.dpr<19){
    const [a,b,d,e]=ns;
    const error=Math.abs(a.x+d.x-b.x-e.x)+Math.abs(a.y+d.y-b.y-e.y);
    if(error*V.z<1){
      let paint=skins.get(c.prims);
      if(!paint){
        paint=document.createElement('canvas');
        paint.width=paint.height=96;
        const brush=paint.getContext('2d');
        brush.scale(96,96);
        const g=brush.createLinearGradient(0,0,0,1);
        g.addColorStop(0,c.col);g.addColorStop(1,c.colT);
        brush.fillStyle=g;brush.fillRect(0,0,1,1);
        const old=detailZ;detailZ=25;prims(brush,c.prims);detailZ=old;
        skins.set(c.prims,paint);
      }
      ctx.save();tf(ctx,V,c);ctx.drawImage(paint,-.009,-.006,1.018,1.012);ctx.restore();return;
    }
  }
  ctx.save();
  base(ctx,V); poly(ctx,V,ns);
  ctx.clip();
  if (c.skin > 0 || c.glass) {
    base(ctx, V); poly(ctx, V, ns); ctx.fillStyle = c.innerCol; ctx.fill();
    tf(ctx, V, c); prims(ctx, c.inner);
    // seen through the canopy: the real person in that seat, whatever has become of them
    if (ac?.people && c.pilot && c.seat != null && ns.length === 4) {
      const [l, r] = ns, w = Math.hypot(r.x - l.x, r.y - l.y);
      ctx.save(); ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0); ctx.translate(sx(V, l.x), sy(V, l.y)); ctx.rotate(Math.atan2(l.y - r.y, r.x - l.x)); ctx.scale(V.z, V.z);
      drawOccupant(ctx, ac, c.seat, w, bodySize(ac)); ctx.restore();
    }
    if (c.sub === 'cabin' && c.skin > 0) {
      // oxygen masks dropped from the ceiling panel, swinging on their tubes
      tf(ctx, V, c);
      for (const [u, ph] of [[.22, c.lx], [.7, c.lx * 1.7 + 1]]) {
        const sw = .05 * Math.sin(clock * 2.6 + ph), x1 = u + sw, y1 = .5;
        ctx.strokeStyle = '#e8e2c6'; ctx.lineWidth = .012; ctx.beginPath(); ctx.moveTo(u, .69); ctx.quadraticCurveTo(u + sw * .3, .6, x1, y1); ctx.stroke();
        ctx.fillStyle = '#f2c51c'; ctx.beginPath(); ctx.ellipse(x1, y1 - .015, .035, .03, 0, 0, 6.283); ctx.fill();
        ctx.fillStyle = '#d9d2b8'; ctx.fillRect(x1 - .03, y1 - .07, .06, .03);
      }
    }
  }
  if (c.glass && !c.skin) { tf(ctx,V,c); prims(ctx,c.prims); ctx.restore(); return; }
  if (c.skin >= 2) {
    // Exposed bulkhead, stringer ends and a pair of loose service lines.
    tf(ctx,V,c);
    for(const [y,col] of [[.86,'#ce8b50'],[.91,'#83a5b1']]){
      ctx.strokeStyle=col;ctx.lineWidth=.016;ctx.beginPath();
      ctx.moveTo(.06,y);ctx.bezierCurveTo(.24,y-.31,.46,y-.02,.82,y-.23);ctx.stroke();
    }
    ctx.fillStyle='#b7c2c4';ctx.fillRect(.018,0,.043,1);
    ctx.fillStyle='#202932';
    for(let i=1;i<12;i++)ctx.fillRect(.029,i/12,.022,.015);
    ctx.restore();
    // the sheet did not come away cleanly: ragged lips stay riveted round the hole
    if (c.kind === 'fus') drawRemnant(ctx, V, c, .55);
    return;
  }
  const torn = c.skin === 1;
  if (torn) {
    ctx.save(); tf(ctx, V, c);
    ctx.beginPath(); ctx.rect(-0.3, -0.3, 1.6, 1.6);
    const h = c.hole; ctx.moveTo(h[0][0], h[0][1]); for (let i = 1; i < h.length; i++) ctx.lineTo(h[i][0], h[i][1]); ctx.closePath();
    ctx.clip('evenodd');
  }
  base(ctx, V); poly(ctx, V, ns);
  const q = ns.length === 4;
  const bx = q ? (ns[0].x + ns[1].x) / 2 : ns[0].x, by = q ? (ns[0].y + ns[1].y) / 2 : ns[0].y;
  const tx = q ? (ns[2].x + ns[3].x) / 2 : ns[2].x, ty = q ? (ns[2].y + ns[3].y) / 2 : ns[2].y;
  const g = ctx.createLinearGradient(sx(V, bx), sy(V, by), sx(V, tx), sy(V, ty));
  g.addColorStop(0, c.col); g.addColorStop(1, c.colT);
  ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = g; ctx.lineWidth = 0.8; ctx.stroke();
  tf(ctx, V, c); prims(ctx, c.prims);
  if(q && c.crumple>.012 && detailZ>5){
    ctx.save();ctx.beginPath();ctx.rect(0,0,1,1);ctx.clip();
    ctx.globalAlpha=Math.min(.85,c.crumple*4);
    for(let i=0;i<4;i++){
      const x=.11+i*.23,h=hsh(c.n[0].id+i)*.4+.28;
      const fold=ctx.createLinearGradient(x-.08,0,x+.09,0);
      fold.addColorStop(0,'#26344400');fold.addColorStop(.47,'#142233a6');
      fold.addColorStop(.51,'#f4fdffe3');fold.addColorStop(1,'#bdcfde00');
      ctx.fillStyle=fold;ctx.beginPath();ctx.moveTo(x-.09,0);
      ctx.lineTo(x-.03,h);ctx.lineTo(x+.04,1);ctx.lineTo(x+.12,h*.68);
      ctx.lineTo(x+.07,0);ctx.fill();
    }
    ctx.restore();
  }
  if (c.crumple > 0.02) { ctx.globalAlpha = Math.min(1, c.crumple * 5); prims(ctx, c.creases); ctx.globalAlpha = 1; }
  if (c.soot > 0.02) { base(ctx, V); poly(ctx, V, ns); ctx.fillStyle = `rgba(16,14,12,${c.soot * 0.82})`; ctx.fill(); }
  // heat-blistered paint and sooty streaks once a burning cell has charred
  if (c.soot > 0.3) { tf(ctx, V, c); ctx.globalAlpha = Math.min(1, (c.soot - 0.3) * 2); prims(ctx, c.creases); ctx.fillStyle = 'rgba(90,60,40,0.5)'; for (const [x, y] of c.hole) ctx.fillRect(x * 0.9, y * 0.8, 0.07, 0.05); ctx.globalAlpha = 1; }
  if (torn) {
    ctx.restore();
    // Expose the bright, fractured edge of the skin and the wiring beneath.
    tf(ctx,V,c);
    ctx.beginPath();
    for (const [x,y] of c.hole) ctx.lineTo(x,y);
    ctx.closePath();
    ctx.lineWidth=.035; ctx.strokeStyle='#929ea6'; ctx.stroke();
    ctx.lineWidth=.012; ctx.strokeStyle='#e6ebec'; ctx.stroke();
    for(let i=0;i<c.hole.length;i+=2){
      const [x,y]=c.hole[i], [u,v]=c.hole[i+1];
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);
      ctx.lineTo(x*.8+.1,y*.8+.1);ctx.closePath();
      ctx.fillStyle=i%4?'#586875':'#bbc4cb';ctx.fill();
    }
  }
  ctx.restore();
  if (c.ext && c.ext.length && !c.skin && c.crumple < 0.3) { ctx.save(); tf(ctx, V, c); prims(ctx, c.ext); ctx.restore(); }
}

let podGrad = null, coreGrad = null, plugGrad = null, lipGrad = null;
function drawPod(ctx, V, e, ac) {
  const c = e.cell, q = e.nodes, far = e.side < 0;
  if (c.dead) return;
  const w = e.wing, le = w.nd[1][0];
  if (le.comp===q[2].comp && e.pylons.some(p => !p.broken)) {
    base(ctx, V); ctx.beginPath();
    ctx.moveTo(sx(V, q[3].x + (q[2].x - q[3].x) * 0.25), sy(V, q[3].y + (q[2].y - q[3].y) * 0.25));
    ctx.lineTo(sx(V, q[2].x), sy(V, q[2].y)); ctx.lineTo(sx(V, le.x), sy(V, le.y)); ctx.lineTo(sx(V, le.x - 1.6), sy(V, le.y));
    ctx.fillStyle = far ? '#8c949d' : '#c3c9d0'; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = Math.max(0.5, 0.03 * V.z);
    ctx.beginPath(); ctx.moveTo(sx(V, (q[2].x + q[3].x) / 2), sy(V, (q[2].y + q[3].y) / 2)); ctx.lineTo(sx(V, le.x - 0.8), sy(V, le.y)); ctx.stroke();
  }
  tf(ctx, V, c);
  if (!podGrad) { podGrad = ctx.createLinearGradient(0, 0, 0, 1); podGrad.addColorStop(0, '#8f98a2'); podGrad.addColorStop(0.55, '#f4f6f8'); podGrad.addColorStop(1, '#cfd5db'); }
  const body = () => {
    ctx.beginPath(); ctx.moveTo(0.0, 0.3); ctx.lineTo(0.3, 0.03); ctx.lineTo(0.9, 0);
    ctx.quadraticCurveTo(1.02, 0.02, 1.0, 0.5); ctx.quadraticCurveTo(1.02, 0.98, 0.9, 1);
    ctx.lineTo(0.3, 0.97); ctx.lineTo(0.0, 0.7); ctx.closePath();
  };
  // core cowl, heat-tinted nozzle and the exhaust plug behind it
  if (!coreGrad) {
    coreGrad = ctx.createLinearGradient(0, 0.26, 0, 0.74); coreGrad.addColorStop(0, '#2c3036'); coreGrad.addColorStop(0.45, '#7b828b'); coreGrad.addColorStop(1, '#30353b');
    plugGrad = ctx.createLinearGradient(0, 0.38, 0, 0.62); plugGrad.addColorStop(0, '#3a3530'); plugGrad.addColorStop(0.5, '#8a7a68'); plugGrad.addColorStop(1, '#2e2a26');
  }
  ctx.fillStyle = plugGrad; ctx.beginPath(); ctx.moveTo(-0.12, 0.4); ctx.lineTo(-0.3, 0.5); ctx.lineTo(-0.12, 0.6); ctx.fill();
  ctx.fillStyle = coreGrad; ctx.beginPath(); ctx.moveTo(-0.13, 0.39); ctx.lineTo(0.1, 0.26); ctx.lineTo(0.1, 0.74); ctx.lineTo(-0.13, 0.61); ctx.fill();
  ctx.fillStyle = 'rgba(120,84,52,0.55)'; ctx.fillRect(-0.13, 0.39, 0.035, 0.22);
  ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0.02, 0.29, 0.008, 0.42);
  if (c.skin < 2) {
    body(); ctx.fillStyle = podGrad; ctx.fill();
    // fan cowl doors, thrust-reverser sleeve and inlet cowl seams
    ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(0.3, 0.03, 0.01, 0.94); ctx.fillRect(0.62, 0.01, 0.008, 0.98); ctx.fillRect(0.9, 0.01, 0.008, 0.98);
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(0.31, 0.76, 0.58, 0.05);
    ctx.fillStyle = 'rgba(0,0,0,0.1)'; ctx.fillRect(0.31, 0.03, 0.58, 0.14);
    for (const u of [0.38, 0.47, 0.56]) { ctx.fillStyle = '#4a525a'; ctx.fillRect(u, 0.06, 0.04, 0.025); }
    for (let i = 0; i < 9; i++) { ctx.fillStyle = 'rgba(40,52,62,0.35)'; ctx.fillRect(0.64 + i * 0.03, 0.115, 0.006, 0.012); ctx.fillRect(0.64 + i * 0.03, 0.885, 0.006, 0.012); }
    ctx.fillStyle = LIV.meridian.belly[1]; ctx.fillRect(0.78, 0.02, 0.07, 0.96);
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(0.78, 0.76, 0.07, 0.05);
    // polished inlet lip
    if (!lipGrad) { lipGrad = ctx.createLinearGradient(0, 0, 0, 1); lipGrad.addColorStop(0, '#7f8890'); lipGrad.addColorStop(0.3, '#f6f8fa'); lipGrad.addColorStop(0.62, '#d0d6dc'); lipGrad.addColorStop(1, '#8a939b'); }
    ctx.fillStyle = lipGrad; ctx.beginPath(); ctx.moveTo(0.92, 0.01); ctx.quadraticCurveTo(1.03, 0.04, 1.02, 0.5); ctx.quadraticCurveTo(1.03, 0.96, 0.92, 0.99); ctx.fill();
    // fan face seen nearly edge-on: spinner and blades turning past the intake
    ctx.fillStyle = '#15191e'; ctx.beginPath(); ctx.ellipse(0.99, 0.5, 0.028, 0.42, 0, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#5d666f';
    for (let i = 0; i < 12; i++) { const a = (e.spin || 0) + i * 0.5236, cy = Math.cos(a); if (Math.sin(a) > 0) ctx.fillRect(0.978, 0.5 + cy * 0.38 - 0.012, 0.022, 0.024); }
    ctx.fillStyle = '#c9cfd4'; ctx.beginPath(); ctx.ellipse(0.995, 0.5, 0.02, 0.09, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#20252b'; ctx.beginPath(); ctx.moveTo(1.0, 0.5); ctx.lineTo(1.012, 0.47); ctx.lineTo(1.012, 0.53); ctx.fill();
    if (c.skin === 1 || c.crumple > 0.04) { ctx.fillStyle = '#2a2e34'; ctx.beginPath(); ctx.moveTo(0.35, 0.2); ctx.lineTo(0.62, 0.32); ctx.lineTo(0.7, 0.75); ctx.lineTo(0.5, 0.62); ctx.lineTo(0.38, 0.8); ctx.fill(); }
  } else {
    ctx.fillStyle = '#2f343a'; ctx.fillRect(0.1, 0.22, 0.78, 0.56);
    for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? '#6e7680' : '#4c535b'; ctx.fillRect(0.14 + i * 0.12, 0.18, 0.05, 0.64); }
  }
  if (far || c.soot > 0.02) { body(); ctx.fillStyle = `rgba(14,16,20,${Math.min(0.85, (far ? 0.3 : 0) + c.soot * 0.8)})`; ctx.fill(); }
  void ac;
}

function drawProp(ctx, V, ac, en) {
  const n = ac.nose, o = n.axn, E = ac.spec.engine;
  const ang = Math.atan2(n.y - o.y, n.x - o.x);
  base(ctx, V);
  ctx.translate(sx(V, n.x) * 1, sy(V, n.y) * 1); ctx.rotate(-ang); ctx.scale(V.z, V.z);
  const r = E.rad * (en.bent ? 0.62 : 1);
  ctx.fillStyle = '#b9bfc7'; ctx.beginPath(); ctx.moveTo(-0.05, -0.2); ctx.quadraticCurveTo(0.42, 0, -0.05, 0.2); ctx.fill();
  if (en.n > 0.12 && !en.bent) {
    ctx.fillStyle = `rgba(40,44,50,${0.1 + 0.08 * (1 - en.n)})`; ctx.beginPath(); ctx.ellipse(0.08, 0, 0.07, r, 0, 0, 6.2832); ctx.fill();
    ctx.fillStyle = 'rgba(240,200,60,0.3)'; ctx.fillRect(0.04, -r, 0.08, 0.09); ctx.fillRect(0.04, r - 0.09, 0.08, 0.09);
  }
  const a = en.n > 0.12 && !en.bent ? 0.35 : 1;
  ctx.fillStyle = `rgba(28,30,34,${a})`;
  for (let k = 0; k < 2; k++) {
    const l = r * Math.cos(en.spin + k * Math.PI);
    ctx.beginPath();
    if (en.bent) { ctx.moveTo(0.04, 0); ctx.quadraticCurveTo(0.05, l * 0.6, -0.35, l); ctx.lineTo(-0.25, l * 0.9); ctx.quadraticCurveTo(0.14, l * 0.5, 0.13, 0); }
    else { ctx.moveTo(0.04, 0); ctx.lineTo(0.02, l); ctx.lineTo(0.14, l); ctx.lineTo(0.13, 0); }
    ctx.fill();
  }
}

function drawGear(ctx, V, ac) {
  const S = ac.spec, wr = S.gear.wr;
  base(ctx, V);
  ctx.lineCap = 'round';
  for (const g of ac.gears) {
    if (g.wheel.stowed) continue;
    const wn = g.wheel, x = sx(V, wn.x), y = sy(V, wn.y);
    g.beams.forEach((bm, i) => {
      if (bm.broken) return;
      const o = bm.a === wn ? bm.b : bm.a, ox = sx(V, o.x), oy = sy(V, o.y);
      if (i) {
        // side stay: two tubes meeting at a knee joint
        const mx = (x + ox) / 2, my = (y + oy) / 2, lw = Math.max(1, wr * 0.15 * V.z);
        ctx.strokeStyle = '#5f676f'; ctx.lineWidth = lw * 1.4; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ox, oy); ctx.stroke();
        ctx.strokeStyle = '#9aa2aa'; ctx.lineWidth = lw * 0.6; ctx.stroke();
        ctx.fillStyle = '#41484f'; ctx.beginPath(); ctx.arc(mx, my, lw * 1.2, 0, 6.2832); ctx.fill();
        return;
      }
      const dx = ox - x, dy = oy - y, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, px = -uy, py = ux, W = wr * V.z;
      const at = (f, p) => [x + dx * f + px * p * W, y + dy * f + py * p * W];
      // gear door hanging beside the upper strut
      if (L > 6 && !S.gear.fixed) {
        const [a1, a2] = at(0.42, -0.86), [b1, b2] = at(1, -0.72), [c1, c2] = at(1, -0.46), [d1, d2] = at(0.42, -0.6);
        ctx.fillStyle = '#c9cfd5'; ctx.beginPath(); ctx.moveTo(a1, a2); ctx.lineTo(b1, b2); ctx.lineTo(c1, c2); ctx.lineTo(d1, d2); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1; ctx.stroke();
      }
      // outer cylinder
      ctx.lineCap = 'butt';
      ctx.strokeStyle = '#7d858d'; ctx.lineWidth = Math.max(2, W * 0.74); ctx.beginPath(); ctx.moveTo(...at(0.42, 0)); ctx.lineTo(ox, oy); ctx.stroke();
      ctx.strokeStyle = '#b9c0c7'; ctx.lineWidth = Math.max(0.6, W * 0.14); ctx.beginPath(); ctx.moveTo(...at(0.42, -0.08)); ctx.lineTo(...at(1, -0.08)); ctx.stroke();
      // chrome piston
      ctx.strokeStyle = '#5b636b'; ctx.lineWidth = Math.max(1.4, W * 0.48); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(...at(0.45, 0)); ctx.stroke();
      ctx.strokeStyle = '#eef2f5'; ctx.lineWidth = Math.max(0.5, W * 0.12); ctx.beginPath(); ctx.moveTo(...at(0.05, -0.04)); ctx.lineTo(...at(0.43, -0.04)); ctx.stroke();
      ctx.fillStyle = '#3c434a'; const [g1, g2] = at(0.42, 0); ctx.beginPath(); ctx.arc(g1, g2, W * 0.26, 0, 6.2832); ctx.fill();
      // torque link scissors
      if (W > 4) {
        ctx.strokeStyle = '#4c545c'; ctx.lineWidth = Math.max(0.8, W * 0.09); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(...at(0.12, 0.12)); ctx.lineTo(...at(0.27, 0.42)); ctx.lineTo(...at(0.48, 0.12)); ctx.stroke();
      }
      ctx.lineCap = 'round';
    });
    for (const off of g.main ? [[wr * 0.5, wr * 0.22, 0.6], [0, 0, 1]] : [[0, 0, 1]]) {
      const cx=x+off[0]*V.z,cy=y-off[1]*V.z,r=wn.r*V.z;
      ctx.fillStyle = off[2] < 1 ? '#0d0e10' : '#191b1f'; ctx.beginPath(); ctx.ellipse(cx,cy,r*(wn.flat?1.18:1),r*(wn.contact?1-(wn.compression||0):1),0,0,6.2832); ctx.fill();
      ctx.fillStyle = off[2] < 1 ? '#4d535a' : '#8c939b'; ctx.beginPath(); ctx.arc(cx, cy, r * 0.48, 0, 6.2832); ctx.fill();
      if (r > 4) {
        ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = r * 0.12; ctx.beginPath(); ctx.arc(cx, cy, r * 0.8, 3.6, 5.4); ctx.stroke();
        ctx.strokeStyle = '#0a0b0d'; ctx.lineWidth = Math.max(0.5, r * 0.05); ctx.beginPath(); ctx.arc(cx, cy, r * 0.93, 0, 6.2832); ctx.stroke();
      }
      if (r>6) {
        ctx.strokeStyle='#444b54';ctx.lineWidth=r*.07;ctx.beginPath();ctx.arc(cx,cy,r*.78,0,6.29);ctx.stroke();
        for(let i=0;i<6;i++){
          const a=i*Math.PI/3+wn.spin;
          ctx.fillStyle='#30363c';ctx.beginPath();ctx.arc(cx+Math.cos(a)*r*.32,cy+Math.sin(a)*r*.32,r*.064,0,6.29);ctx.fill();
        }
      }
      if (off[2] === 1 && r > 3) { ctx.strokeStyle = '#3a3f45'; ctx.lineWidth = Math.max(1, r * 0.14); ctx.beginPath(); ctx.moveTo(cx - Math.cos(wn.spin) * r * 0.45, cy - Math.sin(wn.spin) * r * 0.45); ctx.lineTo(cx + Math.cos(wn.spin) * r * 0.45, cy + Math.sin(wn.spin) * r * 0.45); ctx.stroke(); }
    }
  }
}

export function flapPoly(ctx, V, a, d, la, ld, ext, drop, col, hinge) {
  // drop: positive raises the trailing edge, negative lowers it
  // a,d: trailing-edge nodes; la,ld: matching leading-edge nodes
  const pt = (te, le) => { let dx = te.x - le.x, dy = te.y - le.y; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; const c = Math.cos(drop), s = Math.sin(drop); return [te.x + (dx * c + dy * s) * ext * l, te.y + (-dx * s + dy * c) * ext * l]; };
  const p1 = pt(a, la), p2 = pt(d, ld);
  ctx.beginPath(); ctx.moveTo(sx(V, a.x), sy(V, a.y)); ctx.lineTo(sx(V, d.x), sy(V, d.y)); ctx.lineTo(sx(V, p2[0]), sy(V, p2[1])); ctx.lineTo(sx(V, p1[0]), sy(V, p1[1])); ctx.closePath();
  ctx.fillStyle = col; ctx.fill();
  if (!hinge || V.z < 5) return;
  ctx.strokeStyle = '#3f4850'; ctx.lineWidth = Math.max(.6, .025 * V.z); ctx.stroke();
}

let clock = 0;
export function drawAircraft(ctx, V, ac) {
  clock = ac.t; detailZ = V.z;
  const lay = ac.layers, S = ac.spec;
  // bare structure shows wherever the skin and cell are gone: frames as
  // flanged ribs, stringers as thin rolled sections; the diagonal shear
  // members only stand in for the skin's stiffness and are not drawn
  base(ctx, V);
  const zz = V.z, frames = new Path2D(), strs = new Path2D(), other = new Path2D();
  for (const bm of ac.sim.beams) {
    if (bm.broken || bm.tag === 'gear' || bm.role === 'diag' || (!ac.stats.breaks && (bm.tag==='pylon'||bm.tag==='eng'))) continue;
    const path = bm.role === 'frame' ? frames : bm.role === 'str' ? strs : other;
    const ax = sx(V, bm.a.x), ay = sy(V, bm.a.y), bx = sx(V, bm.b.x), by = sy(V, bm.b.y);
    path.moveTo(ax, ay);
    if (bm.role === 'frame') {
      // frames are curved rings: bow them slightly, more when buckled
      const k = .06 + Math.max(0, -bm.def) * 1.5, mx = (ax + bx) / 2 - (by - ay) * k, my = (ay + by) / 2 + (bx - ax) * k;
      path.quadraticCurveTo(mx, my, bx, by);
    } else path.lineTo(bx, by);
  }
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#3f474f'; ctx.lineWidth = Math.max(1.2, .16 * zz); ctx.stroke(frames);
  ctx.strokeStyle = '#9aa5ad'; ctx.lineWidth = Math.max(.6, .06 * zz); ctx.stroke(frames);
  ctx.strokeStyle = '#4f5860'; ctx.lineWidth = Math.max(.8, .07 * zz); ctx.stroke(strs);
  ctx.strokeStyle = '#b8c1c7'; ctx.lineWidth = Math.max(.4, .022 * zz); ctx.stroke(strs);
  ctx.strokeStyle = '#4a5159'; ctx.lineWidth = Math.max(1, 0.08 * zz); ctx.stroke(other);
  if (ac.stats.breaks) {
    // Torn members: each surviving end keeps a short, bent, ragged stub that
    // follows how its joint has rotated. Wire looms hang from torn frames.
    for (const bm of ac.sim.beams) {
      if (!bm.broken || !['fus','wing','eng','pylon','stab','fin','gear'].includes(bm.tag) || bm.role === 'diag') continue;
      for (const n of [bm.a, bm.b]) {
        const link = n.links.find(l => !l.broken && l.role !== 'diag');
        if (!link) continue;
        const m = link.a === n ? link.b : link.a, other = bm.a === n ? bm.b : bm.a;
        const rot = Math.atan2(m.y - n.y, m.x - n.x) - Math.atan2(m.ly - n.ly, m.lx - n.lx);
        const a = rot + Math.atan2(other.ly - n.ly, other.lx - n.lx);
        const len = Math.min(.55, bm.rest0 * .3) * zz, x = sx(V, n.x), y = sy(V, n.y);
        if (len < 2) continue;
        const curl = ((n.id * 7 + other.id) % 5 - 2) * .18, w = (bm.role === 'frame' ? .12 : .06) * zz;
        const c0 = Math.cos(a), s0 = Math.sin(a), c1 = Math.cos(a + curl), s1 = Math.sin(a + curl);
        const ex = x + len * c1, ey = y - len * s1, px = -s0, py = -c0;
        // tapered strip bent at mid length with a jagged tip
        ctx.fillStyle = bm.role === 'frame' ? '#5d6770' : '#76818a';
        ctx.beginPath();
        ctx.moveTo(x + px * w * .5, y + py * w * .5);
        ctx.quadraticCurveTo(x + len * .6 * c0 + px * w * .45, y - len * .6 * s0 + py * w * .45, ex + px * w * .3, ey + py * w * .3);
        ctx.lineTo(ex + c1 * w * .4, ey - s1 * w * .4); ctx.lineTo(ex, ey); ctx.lineTo(ex + c1 * w * .25 - px * w * .3, ey - s1 * w * .25 - py * w * .3);
        ctx.quadraticCurveTo(x + len * .6 * c0 - px * w * .45, y - len * .6 * s0 - py * w * .45, x - px * w * .5, y - py * w * .5);
        ctx.fill();
        ctx.strokeStyle = '#d6dde1'; ctx.lineWidth = Math.max(.5, .02 * zz); ctx.beginPath(); ctx.moveTo(x + px * w * .3, y + py * w * .3); ctx.quadraticCurveTo(x + len * .6 * c0 + px * w * .3, y - len * .6 * s0 + py * w * .3, ex, ey); ctx.stroke();
        if ((bm.tag==='pylon'||bm.tag==='gear'||bm.role === 'frame' && n.id % 3 === 0) && len > 4) {
          // a loom of wires sagging under its own weight from the torn frame
          for (const [col, k] of [['#c9863f', 0], ['#5f8fa8', 1], ['#c23b2e', 2]]) {
            const dx = len * (.9 + .2 * k) * c0, hang = len * (.65 + .25 * k + .1*Math.sin(ac.t*3+n.id));
            ctx.strokeStyle = col; ctx.lineWidth = Math.max(.6, .02 * zz); ctx.beginPath(); ctx.moveTo(x, y);
            ctx.bezierCurveTo(x + dx * .3, y + hang * .2, x + dx * .7, y + hang * 1.1, x + dx, y + hang * .8); ctx.stroke();
          }
        }
      }
    }
  }
  for (const c of lay.far) drawCell(ctx, V, c);
  for (const e of ac.engines) if (e.type === 'pod' && e.side < 0) drawPod(ctx, V, e, ac);
  drawGear(ctx, V, ac);
  for (const c of lay.fin) drawCell(ctx, V, c);
  for (const c of lay.fus) drawCell(ctx, V, c, ac);
  if(S.id==='meridian'){
    // Paint the registration and titles one bay at a time so they tear with the hull.
    for(const c of lay.fus){
      if(c.kind!=='fus'||c.row!==1||c.skin||c.dead||c.lx < -12 || c.lx > 11) continue;
      const aft=c.lx < 0;
      if(aft ? c.lx > -8 : c.lx < 3) continue;
      ctx.save();base(ctx,V);poly(ctx,V,c.n);ctx.clip();
      tf(ctx,V,c);
      const height=c.n[3].ly-c.n[0].ly;
      ctx.scale(1/(c.x1-c.x0),-1/height);
      ctx.font='1px Panel';ctx.fillStyle='#104052';ctx.textAlign='left';ctx.textBaseline='alphabetic';
      ctx.translate((aft?-11.5:3.9)-c.x0,c.n[0].ly-.92);
      ctx.scale(aft?.58:1.18,aft?.58:1);
      ctx.fillText(aft?'F-M220':'M E R I D I A N',0,0);ctx.restore();
    }
  }
  // jet exhaust glow
  for (const e of ac.engines) if (ac.fx.enabled && e.type === 'jet' && e.n > 0.3 && e.alive) {
    const t = ac.tailN, o = t.axn; base(ctx, V);
    const dx = t.x - o.x, dy = t.y - o.y, l = Math.hypot(dx, dy) || 1, len = (0.6 + e.n * 1.6);
    const g = ctx.createLinearGradient(sx(V, t.x), sy(V, t.y), sx(V, t.x + dx / l * len), sy(V, t.y + dy / l * len));
    g.addColorStop(0, `rgba(255,190,110,${0.5 * e.n})`); g.addColorStop(1, 'rgba(255,140,60,0)');
    ctx.strokeStyle = g; ctx.lineWidth = 0.34 * V.z; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(sx(V, t.x), sy(V, t.y)); ctx.lineTo(sx(V, t.x + dx / l * len), sy(V, t.y + dy / l * len)); ctx.stroke();
  }
  base(ctx, V);
  for (const s of ac.stabs) if (s.side > 0 && !s.cell.dead && s.cell.skin < 2) { const n = s.nodes; /* nose up: trailing edge up */ flapPoly(ctx, V, n[1], n[3], n[0], n[2], 0.3, n[0].comp===ac.cockpit.comp ? ac.elev * .6 : 0, '#9aa3ad', true); }
  for (const c of lay.nearStab) drawCell(ctx, V, c);
  for (const e of ac.engines) if (e.type === 'pod' && e.side > 0) drawPod(ctx, V, e, ac);
  base(ctx, V);
  if (ac.flap > 0.05) for (const c of lay.nearWing) if (!c.dead && c.skin < 2 && (c.j === 0 || S.id === 'meridian') && c.n[0].comp===ac.cockpit.comp) /* they slide back, then droop */ flapPoly(ctx, V, c.n[0], c.n[3], c.n[1], c.n[2], 0.05 + (S.id === 'meridian' ? 0.2 : 0.1) * ac.flap, -0.17 * ac.flap, '#a3acb5', true);
  if (ac.spoil > 0.05) for (const c of lay.nearWing) if (!c.dead && c.skin < 2 && c.j === 0) flapPoly(ctx, V, c.n[0], c.n[3], c.n[1], c.n[2], -0.16, -1.0 * ac.spoil, '#6f7882');
  for (const c of lay.nearWing) drawCell(ctx, V, c);
  for (const e of ac.engines) if (e.type === 'prop') drawProp(ctx, V, ac, e);
  base(ctx, V);
  void S;
}

function glow(ctx, x, y, r, rgb, a) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.25, `rgba(${rgb},${a * 0.45})`); g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

const inside = (ns, p) => {
  let hit = false;
  for (let i = 0, j = ns.length - 1; i < ns.length; j = i++) {
    const a = ns[i], b = ns[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
};
// emissive pass, drawn after the night tint
export function drawLights(ctx, V, ac, night, t) {
  // after an impact the lights flicker for a moment before the power is gone
  if (ac.dead && (ac.deadT > 1.5 || hsh(Math.floor(ac.deadT * 16) + 3) < ac.deadT / 1.5)) return;
  const top = ac.grid[ac.spec.rows - 1], mid = top[ac.ns >> 1], bot = ac.grid[0][ac.ns >> 1];
  const k = 0.5 + night * 0.9, r = (6 + night * 10);
  ctx.globalCompositeOperation = 'lighter';
  base(ctx, V);
  if (night > 0.05) for (const c of ac.layers.fus) {
    if (!c.win || c.skin || c.dead) continue;
    tf(ctx, V, c); ctx.fillStyle = `rgba(255,224,150,${0.75 * night})`;
    for (const p of c.prims) if (p[0] === 'w') ctx.fillRect(p[1], p[2], p[3], p[4]);
  }
  // instrument light behind the cockpit glass
  if (night > 0.05) for (const c of ac.layers.fus) {
    if (!c.glass || c.skin || c.dead) continue;
    base(ctx, V); poly(ctx, V, c.n); ctx.save(); ctx.clip(); tf(ctx, V, c);
    ctx.fillStyle = `rgba(255,196,120,${.2 * night})`; ctx.fillRect(0, c.n[0].ly < 0 ? .4 : .2, 1, 2); ctx.restore();
  }
  base(ctx, V);
  const beacon = (t % 1.2) < 0.12;
  if (beacon) { glow(ctx, sx(V, mid.x), sy(V, mid.y) - 2, r * 1.3, '255,60,50', k); glow(ctx, sx(V, bot.x), sy(V, bot.y) + 2, r * 1.3, '255,60,50', k); }
  const strobe = (t % 1.5) < 0.05 || ((t + 0.15) % 1.5) < 0.05;
  for (const w of ac.wings) {
    if (!w.ok[4]) continue;
    const n = w.nd[2][0];
    // the far wing tip is hidden while the hull is in front of it
    if (w.side < 0 && ac.layers.fus.some(c => !c.dead && c.skin < 2 && inside(c.n, n))) continue;
    glow(ctx, sx(V, n.x), sy(V, n.y), r * 0.8, w.side > 0 ? '70,255,120' : '255,70,60', k * 0.8);
    if (strobe) glow(ctx, sx(V, n.x), sy(V, n.y), r * 2, '255,255,255', k);
  }
  glow(ctx, sx(V, ac.tailN.x), sy(V, ac.tailN.y), r * 0.6, '255,255,255', k * 0.6);
  if (night > 0.2 && ac.gearPos > 0.9 && !ac.gears[0].broken) {
    const n = ac.gears[0].wheel, x = sx(V, n.x), y = sy(V, n.y) - ac.spec.gear.len * 0.6 * V.z, c = Math.cos(ac.pitch - 0.07), s = Math.sin(ac.pitch - 0.07), L = 90 * V.z;
    const g = ctx.createLinearGradient(x, y, x + c * L, y - s * L);
    g.addColorStop(0, `rgba(255,250,225,${0.06 * night})`); g.addColorStop(.35, `rgba(255,250,225,${0.022 * night})`); g.addColorStop(1, 'rgba(255,250,225,0)');
    // nested wedges, so the beam has a bright middle and no hard edge
    ctx.fillStyle = g;
    for (let k = 1; k <= 14; k++) {
      const u = ac.pitch - .07 + .008 * k, d = ac.pitch - .07 - .008 * k;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(u) * L, y - Math.sin(u) * L); ctx.lineTo(x + Math.cos(d) * L, y - Math.sin(d) * L); ctx.fill();
    }
    glow(ctx, x, y, r, '255,250,225', 0.9);
  }
  ctx.globalCompositeOperation = 'source-over';
}
