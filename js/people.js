// One character model for every person in the game. A passenger keeps the
// same proportions, clothes and hair whether seated, sliding, walking,
// hoisted or thrown clear. Poses are joint angles; drawing works from the
// resulting points, so ragdolls and animation share the same renderer.
// Local units: about 1.3 for a standing adult, y down, facing +x.
const TAU = Math.PI * 2;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const smooth = x => { const v = clamp(x, 0, 1); return v * v * (3 - 2 * v); };
export const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const pick = (list, r) => list[Math.floor(r * list.length) % list.length];
const mix = (a, b, u) => a + (b - a) * u;

const SKIN = ['#f3cfae', '#e6b38c', '#cf9269', '#b0734d', '#8a5536', '#643c27'];
const HAIR = ['#1d1716', '#33251e', '#55392a', '#86592f', '#b98a4e', '#d9c49a', '#2a2a2f', '#7a2f1e'];
const GREY = ['#c3c0ba', '#dedbd5', '#97938d'];
const TOPS = ['#2f7fc1', '#d9534a', '#3aa17e', '#e8b04a', '#6c5ba7', '#ebe6dc', '#27313f', '#c0577f', '#4f8f9a', '#f08a3c', '#8fa35a', '#9aa6b2', '#7b3f3a', '#1f6f8b'];
const BOTTOMS = ['#22344e', '#3b4a63', '#2a2a2e', '#5a4a3a', '#6d7784', '#8b6f4e', '#20402f', '#454045'];
const SHOES = ['#1b1d22', '#efefeb', '#6b4a33', '#3a3f4a', '#a3342c', '#d8d0c2'];
const BAGS = ['#3d4b57', '#7a4a2c', '#24262b', '#8c2f3b', '#2f5b48'];

const cache = new Map();
// Deterministic appearance from a seat number or a crew role.
export function look(id) {
  if (cache.has(id)) return cache.get(id);
  let L;
  if (typeof id === 'string') L = crew(id);
  else {
    const r = k => hash(id * 13.37 + k * 7.13 + 1);
    const age = r(1) < .1 ? 'child' : r(1) > .86 ? 'old' : 'adult';
    const fem = r(2) < .5;
    const kid = age === 'child', old = age === 'old';
    const hairs = kid ? ['short', 'pony', 'curly', 'bob'] : fem ? ['long', 'bun', 'pony', 'bob', 'curly', 'hijab', 'long'] : ['short', 'short', 'curly', 'buzz', 'bald', 'cap', 'side'];
    const hair = pick(hairs, r(5));
    const top = fem && !kid && r(6) < .16 ? 'dress' : pick(['tee', 'long', 'jacket', 'hoodie', 'shirt', 'tee'], r(7));
    L = {
      id, age, fem, kid, old,
      h: kid ? .6 + .08 * r(3) : old ? .93 + .04 * r(3) : (fem ? .94 : 1) + .08 * (r(3) - .5),
      build: kid ? .9 : .86 + .3 * r(4),
      skin: pick(SKIN, r(8)),
      hairC: old ? pick(GREY, r(9)) : pick(HAIR, r(9)),
      hair, top,
      topC: pick(TOPS, r(10)), top2: pick(TOPS, r(11)),
      bottom: top === 'dress' ? 'legs' : fem && r(12) < .14 ? 'skirt' : r(12) > .88 ? 'shorts' : r(12) > .5 ? 'jeans' : 'trousers',
      botC: pick(BOTTOMS, r(13)),
      shoe: pick(SHOES, r(14)),
      glasses: !kid && r(15) < (old ? .55 : .2),
      beard: !fem && !kid && r(16) < .3,
      pack: r(17) < .22 ? 'back' : fem && r(17) < .4 ? 'bag' : null,
      bagC: pick(BAGS, r(18)),
      capC: pick(TOPS, r(19)),
      phase: r(20) * TAU, calm: r(21), idle: Math.floor(r(22) * 9), arms: r(23)
    };
    if (L.bottom === 'jeans') L.botC = pick(['#2d4a72', '#3a5d8a', '#22344e', '#4b6f99'], r(13));
  }
  L.hr = L.kid ? .132 : .104;
  cache.set(id, L);
  return L;
}
function crew(role) {
  const base = { id: role, age: 'adult', fem: false, kid: false, old: false, h: 1.02, build: 1.1, skin: '#d29a72', hairC: '#2a211c', hair: 'short', glasses: false, beard: false, pack: null, phase: 1, calm: 1, idle: 0, arms: .5, shoe: '#121315', bottom: 'trousers' };
  if (role === 'ff1' || role === 'ff2') return { ...base, skin: role === 'ff1' ? '#c98b62' : '#f0c6a2', top: 'turnout', topC: '#2f3236', top2: '#e8d24a', botC: '#2f3236', hair: 'helmet', capC: role === 'ff1' ? '#e2b21c' : '#c8231c', beard: role === 'ff2', h: 1.04 };
  if (role === 'medic') return { ...base, fem: true, skin: '#8a5536', hair: 'bun', hairC: '#1d1716', top: 'hiviz', topC: '#2f8a4e', top2: '#d7f04a', botC: '#24423a', h: .97, build: .95 };
  if (role === 'winch') return { ...base, skin: '#e6b38c', top: 'flight', topC: '#e8692a', top2: '#f2f2ea', botC: '#e8692a', hair: 'visor', capC: '#f4f4f0', shoe: '#1b1d22' };
  if (role === 'hpilot' || role === 'hfo' || role === 'chief') return { ...base, skin: role === 'hfo' ? '#7a4a30' : role === 'chief' ? '#f0c6a2' : '#d9a37c', top: 'flight', topC: role === 'chief' ? '#e8692a' : '#2b3a4a', top2: '#c9d2d6', botC: role === 'chief' ? '#e8692a' : '#2b3a4a', hair: 'visor', capC: role === 'chief' ? '#f4f4f0' : '#d8dde0', shoe: '#1b1d22', h: role === 'hfo' ? .98 : 1.02 };
  if (role === 'pilot' || role === 'fo') return { ...base, skin: role === 'pilot' ? '#e6b38c' : '#643c27', top: 'pilot', topC: '#f4f6f8', top2: '#1d2a44', botC: '#1d2a44', hair: role === 'pilot' ? 'side' : 'buzz', hairC: role === 'pilot' ? '#b7b2aa' : '#1d1716', glasses: role === 'pilot', beard: false };
  return base;
}

// ---- skeleton
const LEN = { th: .29, sn: .28, ft: .125, sp: .4, nk: .07, ua: .2, fa: .19 };
export function rig() {
  return { x: 0, y: 0, sp: .03, nk: 0, th: [0, 0], sn: [0, 0], ft: [0, 0], ua: [.05, .05], fa: [.25, .25], fl: [1, 1] };
}
export function lerpRig(A, B, u) {
  const R = rig();
  for (const k of ['x', 'y', 'sp', 'nk']) R[k] = mix(A[k], B[k], u);
  for (const k of ['th', 'sn', 'ft', 'ua', 'fa', 'fl']) for (const i of [0, 1]) R[k][i] = mix(A[k][i], B[k][i], u);
  return R;
}
const ray = (p, a, l) => [p[0] + Math.sin(a) * l, p[1] + Math.cos(a) * l];
export function fk(R, L) {
  const kidLeg = L && L.kid ? .9 : 1;
  const p = [R.x, R.y];
  const c = [p[0] + Math.sin(R.sp) * LEN.sp, p[1] - Math.cos(R.sp) * LEN.sp];
  const s = [mix(p[0], c[0], .93), mix(p[1], c[1], .93)];
  const ha = R.sp + R.nk, hr = L ? L.hr : .104;
  const top = [c[0] + Math.sin(ha) * LEN.nk, c[1] - Math.cos(ha) * LEN.nk];
  const hd = [top[0] + Math.sin(ha) * hr * .82 + Math.cos(ha) * hr * .12, top[1] - Math.cos(ha) * hr * .82 + Math.sin(ha) * hr * .12];
  const P = { p, c, s, top, hd, ha, k: [], a: [], t: [], hl: [], e: [], w: [] };
  for (const i of [0, 1]) {
    const hip = [p[0] + (i ? .012 : -.012), p[1]];
    const k = ray(hip, R.th[i], LEN.th * kidLeg), a = ray(k, R.sn[i], LEN.sn * kidLeg);
    const fd = R.sn[i] + Math.PI / 2 + R.ft[i];
    P.k[i] = k; P.a[i] = a; P.t[i] = ray(a, fd, LEN.ft); P.hl[i] = ray(a, fd, -.035);
    const e = ray(s, R.ua[i], LEN.ua);
    P.e[i] = e; P.w[i] = ray(e, R.fa[i], LEN.fa * (R.fl ? R.fl[i] : 1));
  }
  return P;
}
// Put the lowest foot on the ground at gy.
export function plant(R, L, gy = 0) {
  const P = fk(R, L);
  let low = -Infinity;
  for (const i of [0, 1]) low = Math.max(low, P.a[i][1] + .04, P.t[i][1] + .025, P.hl[i][1] + .025);
  R.y += gy - low;
  return R;
}

// ---- gait: periodic keyframes, phase 0 = heel strike
function kf(tab, p) {
  p = ((p % 1) + 1) % 1;
  let i = 0;
  while (i < tab.length - 2 && tab[i + 1][0] <= p) i++;
  const [t0, v0] = tab[i], [t1, v1] = tab[i + 1];
  const u = (p - t0) / (t1 - t0);
  return v0 + (v1 - v0) * (.5 - .5 * Math.cos(Math.PI * u));
}
const TH = [[0, .4], [.14, .34], [.5, -.18], [.62, -.27], [.8, .08], [.93, .42], [1, .4]];
const KN = [[0, .05], [.14, .28], [.42, .08], [.55, .22], [.63, .58], [.74, 1.08], [.88, .42], [.97, .03], [1, .05]];
const FT = [[0, .28], [.1, 0], [.46, -.06], [.6, -.55], [.7, -.25], [.86, .06], [.95, .28], [1, .28]];
export function styleFor(L, o = {}) {
  const g = { stride: 1, knee: 1, arm: 1, lean: .05, elbow: .3, limp: 0, crouch: 0, mouth: 0, cad: 1.75 / Math.sqrt(L.h) };
  if (L.kid) { g.stride = 1.1; g.knee = 1.2; g.arm = 1.2; g.cad *= 1.2; }
  if (L.old) { g.stride = .62; g.knee = .6; g.arm = .45; g.lean = .2; g.cad *= .8; }
  g.arm *= .7 + .6 * L.arms;
  if (o.hurry) { g.stride *= 1.3; g.knee *= 1.45; g.arm *= 1.4; g.elbow = 1.25; g.lean += .2; g.cad *= 1.3; }
  if (o.limp) { g.limp = o.limp; g.cad *= .8; }
  if (o.smoke) { g.crouch = .35 * o.smoke; g.mouth = o.smoke > .3 ? 1 : 0; }
  if (o.carry) { g.arm = .2; g.elbow = 1.5; }
  return g;
}
// stride length in metres per full cycle, for phase from distance
export const strideLen = (L, g) => 1.35 * L.h * g.stride * (1 - .3 * g.crouch);
export function gait(L, ph, g) {
  const R = rig();
  for (const i of [0, 1]) {
    const p = ph + (i ? 0 : .5);
    let s = g.stride, kn = g.knee;
    if (g.limp && i === 1) { s *= .65; kn *= .5; }
    const th = kf(TH, p) * s + g.crouch * .55;
    const knee = kf(KN, p) * kn + g.crouch * .75;
    R.th[i] = th; R.sn[i] = th - knee;
    R.ft[i] = kf(FT, p) * Math.min(1, s) - R.sn[i];
    R.ua[i] = -kf(TH, p) * g.arm * .75 + .06;
    R.fa[i] = R.ua[i] + g.elbow + Math.max(0, R.ua[i]) * .7;
  }
  const b = Math.sin(TAU * 2 * ph);
  R.sp = g.lean + .025 * b + g.crouch * .5 + g.limp * .09 * Math.sin(TAU * ph);
  R.nk = -.4 * g.lean - g.crouch * .35 + .03 * b;
  if (g.mouth) { R.ua[1] = .45; R.fa[1] = 2.75; R.nk += .15; }
  return plant(R, L);
}
// hands and knees, for moving along a raft floor
export function crawl(L, ph) {
  const R = rig();
  for (const i of [0, 1]) {
    const s = Math.sin(TAU * (ph + (i ? 0 : .5)));
    R.th[i] = .05 + .22 * s; R.sn[i] = -1.45 + .1 * s; R.ft[i] = -.3;
    R.ua[i] = .1 - .22 * s; R.fa[i] = R.ua[i] - .05;
  }
  R.sp = 1.45; R.nk = -1.15;
  R.y = -(LEN.th * (L.kid ? .9 : 1)) - .03;
  return R;
}

// ---- static and idle poses
export function stand(L, t, v = 0) {
  const R = rig(), br = Math.sin(t * 1.7 + L.phase), sh = Math.sin(t * .35 + L.phase);
  R.th = [.03 + .04 * sh, -.02 - .04 * sh]; R.sn = [R.th[0] - .03, R.th[1] - .02];
  R.ft = [-R.sn[0], -R.sn[1]];
  R.ua = [.06 + .02 * br, .02 + .02 * br]; R.fa = [.3, .24];
  R.sp = (L.old ? .14 : .02) + .012 * br; R.nk = .04 * Math.sin(t * .5 + L.phase * 2);
  const look = Math.sin(t * .6 + L.phase) > .55 ? -.25 : 0;
  switch (v) {
    case 1: R.ua = [.42, .36]; R.fa = [1.75, 1.7]; R.fl = [.5, .55]; break; // arms crossed
    case 2: R.ua = [2.35, 2.45]; R.fa = [3.95, 4.0]; R.fl = [.6, .6]; R.nk = .25 + .08 * br; break; // hands on head
    case 3: R.ua = [-.5, -.45]; R.fa = [.95, 1.0]; R.fl = [.6, .6]; R.sp -= .04; break; // hands on hips
    case 4: R.ua[1] = .25; R.fa[1] = 3.05; R.nk = .12 + .05 * sh; break; // phone call
    case 5: { const w = Math.sin(t * 9); R.ua[1] = 2.75 + .22 * w; R.fa[1] = R.ua[1] + .35 + .3 * w; R.nk = -.35; break; } // wave
    case 6: R.sp = .78 + .04 * br; R.nk = -.5; R.th = [.42, .36]; R.sn = [.08, .12]; R.ft = [-.08, -.12]; R.ua = [.72, .78]; R.fa = [.5, .55]; break; // catching breath
    case 7: R.ua[1] = 1.25; R.fa[1] = 1.55; R.nk = .1; break; // hand on neighbour
    case 8: R.ua = [.38, .32]; R.fa = [1.8, 1.9]; R.fl = [.55, .5]; R.nk = .18; break; // holding blanket
    default: R.nk += look; R.ua[1] += .05 * sh;
  }
  if (v === 9) return sitGround(L, t);
  if (v === 10) return crouch(L, t);
  return plant(R, L);
}
export function sitGround(L, t) {
  const R = rig(), br = Math.sin(t * 1.5 + L.phase);
  R.th = [2.2, 2.28]; R.sn = [.9, .98]; R.ft = [-.95, -.98];
  R.ua = [.95, .9]; R.fa = [1.45, 1.5]; R.fl = [.7, .7]; R.sp = .28 + .03 * br; R.nk = .25;
  R.y = -.075;
  return R;
}
export function crouch(L, t) {
  const R = rig(), br = Math.sin(t * 1.6 + L.phase);
  R.th = [1.95, 1.75]; R.sn = [-.3, -.15]; R.ft = [.3, .15];
  R.ua = [.9, .7]; R.fa = [1.6, 1.2 + .1 * br]; R.sp = .5 + .03 * br; R.nk = -.15;
  return plant(R, L);
}
export function kneel(L, t, reach = 0) {
  const R = rig(), br = Math.sin(t * 1.6 + L.phase);
  R.th = [1.6, .05]; R.sn = [.05, -1.5]; R.ft = [-.05, -.2];
  R.ua = [.9 + .2 * reach, 1.1 + .3 * reach]; R.fa = [1.5, 1.4 + .3 * Math.sin(t * 3)]; R.sp = .18 + .02 * br; R.nk = .2;
  R.y = -(LEN.th + .05);
  return R;
}
// sitting on an inclined slide, legs along the surface
export function slideSit(L, t, v = 0) {
  const R = rig();
  R.th = [1.5, 1.42]; R.sn = [1.38, 1.3]; R.ft = [-.15, -.1];
  R.sp = -.3; R.nk = .2;
  if (v % 3 === 0) { R.ua = [.45, .4]; R.fa = [1.95, 1.9]; R.fl = [.55, .55]; }
  else if (v % 3 === 1) { R.ua = [2.6, 2.75]; R.fa = [2.9, 3]; R.nk = -.1; }
  else { R.ua = [-.2, .3]; R.fa = [.4, .7]; }
  R.y = -.07;
  return R;
}
// hanging under a rescue strop: deterministic damped swing in place of a solver
export function hang(L, t, swing = 0) {
  const R = rig(), e = Math.exp(-t * .5), s = .22 * e * Math.sin(t * 3.4) + .1 * Math.sin(t * 1.3 + L.phase) + swing;
  R.th = [.18 + s, .06 + s * 1.1]; R.sn = [R.th[0] - .45 - .1 * Math.sin(t * 2.2), R.th[1] - .3 - .1 * Math.sin(t * 2.4 + 1)];
  R.ft = [.55, .5]; R.ua = [.55, .5]; R.fa = [1.55, 1.6]; R.sp = .05 + .3 * s; R.nk = .15;
  return R;
}
// the seat rig's joint angles (occupants.js) mapped to this skeleton
export function seated(q, k) {
  const R = rig();
  R.sp = q[k]; R.nk = q[k + 1];
  for (const i of [0, 1]) {
    R.ua[i] = q[k + 2 + 2 * i]; R.fa[i] = q[k + 2 + 2 * i] + q[k + 3 + 2 * i];
    R.th[i] = Math.PI / 2 - q[k + 6 + 2 * i]; R.sn[i] = q[k + 7 + 2 * i]; R.ft[i] = -R.sn[i] - .1;
  }
  return R;
}

// ---- drawing
const shade = (hex, k) => {
  const n = parseInt(hex.slice(1, 7), 16);
  const f = v => Math.round(clamp(v * k, 0, 255)).toString(16).padStart(2, '0');
  return '#' + f(n >> 16) + f((n >> 8) & 255) + f(n & 255);
};
const shadeCache = new Map();
const sh = (hex, k) => { const key = hex + k; let v = shadeCache.get(key); if (!v) { v = shade(hex, k); shadeCache.set(key, v); } return v; };
function cap(c, a, b, r1, r2, col) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1e-6, nx = -dy / l, ny = dx / l, ang = Math.atan2(dy, dx);
  c.fillStyle = col; c.beginPath();
  c.arc(a[0], a[1], r1, ang + Math.PI / 2, ang - Math.PI / 2);
  c.lineTo(b[0] - nx * r2, b[1] - ny * r2);
  c.arc(b[0], b[1], r2, ang - Math.PI / 2, ang + Math.PI / 2);
  c.lineTo(a[0] + nx * r1, a[1] + ny * r1);
  c.fill();
}
const at = (a, b, u) => [mix(a[0], b[0], u), mix(a[1], b[1], u)];
// rounded volume on a limb: a soft lit edge on the upper side and a shadowed one below
function limbShade(c, a, b, r) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1e-6;
  let nx = -dy / l, ny = dx / l; if (ny > 0) { nx = -nx; ny = -ny; }
  c.lineWidth = r * .32;
  c.strokeStyle = 'rgba(255,255,255,.14)'; c.beginPath(); c.moveTo(a[0] + nx * r * .5 + dx * .1, a[1] + ny * r * .5 + dy * .1); c.lineTo(b[0] + nx * r * .45 - dx * .1, b[1] + ny * r * .45 - dy * .1); c.stroke();
  c.strokeStyle = 'rgba(0,0,0,.16)'; c.beginPath(); c.moveTo(a[0] - nx * r * .6 + dx * .1, a[1] - ny * r * .6 + dy * .1); c.lineTo(b[0] - nx * r * .55 - dx * .1, b[1] - ny * r * .55 - dy * .1); c.stroke();
}
// a hand: palm, thumb and the line of the knuckles
function hand(c, col, w, d, k) {
  const cx = w[0] + Math.cos(d) * .03, cy = w[1] + Math.sin(d) * .03;
  oval(c, col, cx, cy, .04, .03, d);
  oval(c, sh(col, .93), cx - Math.sin(d) * .024 + Math.cos(d) * .005, cy + Math.cos(d) * .024 + Math.sin(d) * .005, .017, .011, d + .6);
  c.strokeStyle = sh(col, .78 * k); c.lineWidth = .006; c.beginPath();
  c.moveTo(cx + Math.cos(d) * .02 - Math.sin(d) * .02, cy + Math.sin(d) * .02 + Math.cos(d) * .02);
  c.lineTo(cx + Math.cos(d) * .02 + Math.sin(d) * .02, cy + Math.sin(d) * .02 - Math.cos(d) * .02); c.stroke();
}
function oval(c, col, x, y, rx, ry, r = 0) { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, r, 0, TAU); c.fill(); }
function poly(c, col, pts) { c.fillStyle = col; c.beginPath(); for (const [x, y] of pts) c.lineTo(x, y); c.closePath(); c.fill(); }
function curve(c, col, pts) {
  // closed quadratic through midpoints
  c.fillStyle = col; c.beginPath();
  const n = pts.length, m = i => [(pts[i % n][0] + pts[(i + 1) % n][0]) / 2, (pts[i % n][1] + pts[(i + 1) % n][1]) / 2];
  const s = m(n - 1); c.moveTo(s[0], s[1]);
  for (let i = 0; i < n; i++) { const e = m(i); c.quadraticCurveTo(pts[i][0], pts[i][1], e[0], e[1]); }
  c.fill();
}
const LONG = new Set(['long', 'hoodie', 'jacket', 'shirt', 'turnout', 'hiviz', 'flight', 'pilot']);

// o: {mood, px (screen size of one unit), blanket, harness, gear, eyes}
export function drawBody(c, L, P, o = {}) {
  const b = L.build, detail = (o.px || 99) > 14, mood = o.mood || 0;
  const pantsFull = L.bottom === 'trousers' || L.bottom === 'jeans';
  const legC = L.bottom === 'legs' || L.bottom === 'skirt' ? (L.fem && L.top === 'dress' ? L.skin : '#2b2a30') : L.botC;
  c.lineCap = 'round'; c.lineJoin = 'round';
  const arm = (i, k) => {
    const sleeve = LONG.has(L.top);
    const sc = sh(L.topC, k), skc = sh(L.skin, k);
    cap(c, P.s, P.e[i], .056 * b, .045, sleeve ? sc : skc);
    if (!sleeve) cap(c, P.s, at(P.s, P.e[i], .5), .062 * b, .052, sc);
    cap(c, P.e[i], P.w[i], .044, .034, sleeve ? sc : skc);
    if (sleeve) cap(c, at(P.e[i], P.w[i], .82), P.w[i], .036, .033, sc);
    if (L.top === 'turnout' || L.top === 'hiviz' || L.top === 'flight') cap(c, at(P.e[i], P.w[i], .55), at(P.e[i], P.w[i], .68), .04, .037, sh(L.top2, k));
    const d = Math.atan2(P.w[i][1] - P.e[i][1], P.w[i][0] - P.e[i][0]);
    const gl = L.top === 'turnout' || L.top === 'flight';
    if (detail) {
      limbShade(c, P.s, P.e[i], .05); limbShade(c, P.e[i], P.w[i], .04);
      // fold of cloth inside the elbow
      if (sleeve) { c.strokeStyle = sh(L.topC, .7 * k); c.lineWidth = .008; c.beginPath(); c.arc(P.e[i][0], P.e[i][1], .03, d + 2, d + 3); c.stroke(); }
      hand(c, gl ? sh('#2b2622', k) : skc, P.w[i], d, k);
    } else oval(c, gl ? sh('#2b2622', k) : skc, P.w[i][0] + Math.cos(d) * .03, P.w[i][1] + Math.sin(d) * .03, .042, .032, d);
  };
  const leg = (i, k) => {
    const pc = sh(legC, k), shoe = sh(L.shoe, k);
    const lowC = pantsFull ? pc : L.bottom === 'shorts' ? sh(L.skin, k) : pc;
    cap(c, [P.p[0] + (i ? .015 : -.015), P.p[1]], P.k[i], .078 * b, .056, pc);
    cap(c, P.k[i], P.a[i], .054, .04, lowC);
    if (L.bottom === 'shorts') cap(c, [P.p[0], P.p[1]], at(P.p, P.k[i], .78), .08 * b, .062, sh(L.botC, k));
    if (L.top === 'turnout') cap(c, at(P.k[i], P.a[i], .5), at(P.k[i], P.a[i], .62), .054, .05, sh(L.top2, k));
    if (detail) {
      limbShade(c, P.p, P.k[i], .07); limbShade(c, P.k[i], P.a[i], .048);
      // knee crease and the outer seam of trousers
      if (pantsFull) {
        const dk = Math.atan2(P.a[i][1] - P.k[i][1], P.a[i][0] - P.k[i][0]);
        c.strokeStyle = sh(legC, .68 * k); c.lineWidth = .008; c.beginPath(); c.arc(P.k[i][0], P.k[i][1], .04, dk + 2.2, dk + 3.1); c.stroke();
        c.strokeStyle = sh(legC, .82 * k); c.lineWidth = .006; c.beginPath(); c.moveTo(...at(P.p, P.k[i], .2)); c.lineTo(...P.k[i]); c.lineTo(...at(P.k[i], P.a[i], .85)); c.stroke();
      }
    }
    // shoe: heel to toe with sole
    const d = Math.atan2(P.t[i][1] - P.hl[i][1], P.t[i][0] - P.hl[i][0]), nx = -Math.sin(d), ny = Math.cos(d);
    const boot = L.top === 'turnout' || L.top === 'flight';
    const hgt = boot ? .085 : .055;
    c.fillStyle = shoe; c.beginPath();
    c.moveTo(P.hl[i][0] + nx * .022, P.hl[i][1] + ny * .022);
    c.lineTo(P.t[i][0] + nx * .022, P.t[i][1] + ny * .022);
    c.quadraticCurveTo(P.t[i][0] - nx * .045 + Math.cos(d) * .01, P.t[i][1] - ny * .045 + Math.sin(d) * .01, P.t[i][0] - nx * .03 - Math.cos(d) * .05, P.t[i][1] - ny * .03 - Math.sin(d) * .05);
    c.lineTo(P.a[i][0] - nx * hgt, P.a[i][1] - ny * hgt);
    c.lineTo(P.hl[i][0] - nx * hgt * .7, P.hl[i][1] - ny * hgt * .7);
    c.closePath(); c.fill();
    if (detail) { c.strokeStyle = sh(L.shoe === '#efefeb' ? '#9a9a96' : '#d8d4cc', k); c.lineWidth = .012; c.beginPath(); c.moveTo(P.hl[i][0] + nx * .018, P.hl[i][1] + ny * .018); c.lineTo(P.t[i][0] + nx * .018, P.t[i][1] + ny * .018); c.stroke(); }
  };
  // far side first, darker
  arm(0, .72);
  leg(0, .78);
  // torso in spine frame: x forward, y along spine (up is negative)
  const ang = Math.atan2(P.c[0] - P.p[0], -(P.c[1] - P.p[1]));
  c.save(); c.translate(P.p[0], P.p[1]); c.rotate(ang);
  const sp = Math.hypot(P.c[0] - P.p[0], P.c[1] - P.p[1]);
  const chest = L.fem && !L.kid ? .125 : .105, belly = .095 * b * (L.old ? 1.08 : 1);
  if (L.pack === 'back') { c.fillStyle = sh(L.bagC, .9); c.beginPath(); c.roundRect(-.2 * b, -sp * .88, .11, sp * .62, .035); c.fill(); }
  // hips
  curve(c, L.bottom === 'legs' ? L.topC : sh(L.botC, 1), [[-.1 * b, .05], [.1 * b, .05], [.105 * b, -.08], [-.105 * b, -.08]]);
  const body = [[-.1 * b, -.02], [-.108 * b, -sp * .5], [-.094 * b, -sp * .86], [-.04, -sp * 1.03], [.05, -sp * 1.02], [.098 * b, -sp * .86], [chest * b, -sp * .62], [belly, -sp * .3], [.1 * b, -.02]];
  let fill = L.topC;
  if (detail) {
    const g = c.createLinearGradient(-.12, 0, .12, 0);
    g.addColorStop(0, sh(L.topC, .72)); g.addColorStop(.55, L.topC); g.addColorStop(1, sh(L.topC, 1.08));
    fill = g;
  }
  curve(c, fill, body);
  if (detail) {
    if (L.top === 'jacket') { poly(c, L.top2, [[.035, -sp * .98], [.085 * b, -sp * .98], [.095 * b, -sp * .25], [.06, -.05], [.035, -.05]]); c.strokeStyle = sh(L.topC, .6); c.lineWidth = .012; c.beginPath(); c.moveTo(.04, -sp); c.lineTo(.04, -.03); c.stroke(); }
    if (L.top === 'shirt') { c.strokeStyle = sh(L.topC, .75); c.lineWidth = .01; c.beginPath(); c.moveTo(.07, -sp * .95); c.lineTo(.08, -.03); c.stroke(); for (let i = 1; i < 5; i++) oval(c, '#f4f1ea', .078, -sp * i / 5, .008, .008); }
    if (L.top === 'hoodie') { oval(c, sh(L.topC, .85), -.06, -sp * 1.02, .075, .055); c.strokeStyle = '#eee'; c.lineWidth = .008; c.beginPath(); c.moveTo(.06, -sp * .95); c.lineTo(.07, -sp * .7); c.stroke(); poly(c, sh(L.topC, .85), [[0, -sp * .42], [.1, -sp * .42], [.1, -sp * .2], [0, -sp * .22]]); }
    if (L.top === 'turnout' || L.top === 'hiviz' || L.top === 'flight') {
      c.save(); c.beginPath(); for (const [x, y] of body) c.lineTo(x, y); c.clip();
      c.fillStyle = L.top2;
      for (const u of L.top === 'flight' ? [.55] : [.28, .62]) c.fillRect(-.2, -sp * u - .022, .4, .044);
      if (L.top === 'turnout') { c.fillStyle = sh(L.topC, .7); c.fillRect(.065, -sp, .015, sp); }
      if (L.top === 'flight') { c.fillStyle = '#27313d'; c.fillRect(-.12, -sp * .35, .24, .055); }
      c.restore();
    }
    if (L.top === 'pilot') { poly(c, L.top2, [[.0, -sp * 1.0], [.04, -sp * .97], [.055, -sp * .6], [.02, -sp * .62]]); c.fillStyle = '#e6c25a'; c.fillRect(-.06, -sp * .97, .07, .02); c.fillRect(.06, -sp * .78, .03, .012); }
    if (pantsFull || L.bottom === 'shorts') { c.strokeStyle = '#1a1612'; c.lineWidth = .022; c.beginPath(); c.moveTo(-.1 * b, -.025); c.lineTo(.1 * b, -.025); c.stroke(); }
    if (o.harness) { c.fillStyle = '#e9c43a'; c.fillRect(-.12 * b, -sp * .78, .24 * b, .05); c.fillRect(-.12 * b, -.05, .24 * b, .04); }
  }
  if (L.pack === 'bag') { c.strokeStyle = sh(L.bagC, .7); c.lineWidth = .016; c.beginPath(); c.moveTo(-.07, -sp * .95); c.lineTo(.07, -sp * .2); c.stroke(); c.fillStyle = L.bagC; c.beginPath(); c.roundRect(.04, -sp * .3, .1, .13, .025); c.fill(); }
  c.restore();
  leg(1, 1);
  if (L.top === 'dress' || L.bottom === 'skirt') {
    // the skirt follows the thighs so it opens with the stride
    const col = L.top === 'dress' ? sh(L.topC, .95) : L.botC, kf = at(P.p, P.k[0], .9), kn = at(P.p, P.k[1], .9);
    const lo = Math.min(kf[0], kn[0]) - .06, hi = Math.max(kf[0], kn[0]) + .06;
    curve(c, col, [[P.p[0] - .1 * b, P.p[1] - .06], [P.p[0] + .1 * b, P.p[1] - .06], [hi, Math.max(kf[1], kn[1]) - .02], [(lo + hi) / 2, Math.max(kf[1], kn[1]) + .02], [lo, Math.max(kf[1], kn[1]) - .02]]);
  }
  drawHead(c, L, P, mood, detail, o);
  arm(1, 1);
  if (o.blanket) {
    const g = detail ? c.createLinearGradient(P.c[0] - .1, P.c[1], P.p[0] + .12, P.p[1]) : '#d9b44a';
    if (detail) { g.addColorStop(0, '#f6e7a8'); g.addColorStop(.45, '#caa13a'); g.addColorStop(.7, '#f8edc0'); g.addColorStop(1, '#a98226'); }
    c.fillStyle = g; c.beginPath();
    c.moveTo(P.top[0] - .09, P.top[1] - .01); c.quadraticCurveTo(P.c[0] + .14, P.c[1] - .02, P.w[1][0] + .02, P.w[1][1]);
    c.lineTo(P.p[0] + .1, P.p[1] + .14); c.lineTo(P.p[0] - .16, P.p[1] + .16); c.quadraticCurveTo(P.c[0] - .2, P.c[1] + .1, P.top[0] - .09, P.top[1] - .01);
    c.fill();
  }
  if (o.wounds && o.wounds.length) drawWounds(c, P, o.wounds, detail, o.t || 0);
}

// Wounds as blood soaking into skin and clothing: [point index, severity 0..1, seed].
// Point order as rigPoints. Head wounds bleed down the face.
// Each wound may carry the time it was made (index 3): the soaked patch then
// spreads for a while and drips run further down. Canvas +y is down.
export function drawWounds(c, P, list, detail = true, now = 0) {
  const pts = [P.p, P.c, P.hd, P.k[0], P.k[1], P.a[0], P.a[1], P.t[0], P.t[1], P.e[0], P.e[1], P.w[0], P.w[1]];
  for (const w of list) {
    const [i, s, seed] = w, q = pts[i]; if (!q) continue;
    const age = w[3] != null ? Math.max(0, now - w[3]) : 30, grow = 1 + .9 * smooth(age / 25) * s;
    const r = ((i === 0 || i === 1 ? .06 : .035) + .05 * s) * grow;
    if (!detail) { c.fillStyle = 'rgba(130,10,14,.75)'; c.beginPath(); c.ellipse(q[0], q[1], r * .8, r * .6, 0, 0, TAU); c.fill(); continue; }
    // soaked cloth and skin: an irregular blot of overlapping lobes, drier and darker at the rim
    c.fillStyle = 'rgba(88,6,10,.5)';
    c.beginPath();
    for (let k = 0; k < 9; k++) { const a = k / 9 * TAU, rr = r * (.75 + .45 * hash(seed * 5 + k)); c.lineTo(q[0] + Math.cos(a) * rr, q[1] + Math.sin(a) * rr * .85); }
    c.closePath(); c.fill();
    for (let k = 0; k < 5; k++) {
      const a = hash(seed * 7 + k) * TAU, d = hash(seed * 3 + k * 5) * r * .55, rr = r * (.3 + .4 * hash(seed + k * 11));
      c.fillStyle = k ? 'rgba(128,10,16,.6)' : 'rgba(152,14,20,.8)';
      c.beginPath(); c.ellipse(q[0] + Math.cos(a) * d, q[1] + Math.sin(a) * d, rr, rr * .75, a, 0, TAU); c.fill();
    }
    // the open wound itself: a dark gash with a glossy wet edge
    const ga = hash(seed * 13) * Math.PI, gl = r * (.35 + .25 * s);
    c.strokeStyle = 'rgba(52,2,6,.9)'; c.lineWidth = .012 + .014 * s; c.beginPath();
    c.moveTo(q[0] - Math.cos(ga) * gl, q[1] - Math.sin(ga) * gl); c.quadraticCurveTo(q[0] + Math.sin(ga) * gl * .3, q[1] - Math.cos(ga) * gl * .3, q[0] + Math.cos(ga) * gl, q[1] + Math.sin(ga) * gl); c.stroke();
    c.fillStyle = 'rgba(255,215,215,.35)'; c.beginPath(); c.ellipse(q[0] - r * .25, q[1] - r * .3, r * .16, r * .07, -.5, 0, TAU); c.fill();
    // runs of blood following gravity, longer as the wound keeps bleeding
    const runs = 1 + Math.round(s * 2), flow = Math.min(1, age / 6);
    for (let k = 0; k < runs; k++) {
      const ox = (hash(seed * 17 + k) - .5) * r * 1.2, len = (.04 + .14 * s * hash(seed * 19 + k)) * flow * (i === 2 ? 1.2 : 1);
      if (len < .01) continue;
      const x0 = q[0] + ox, y0 = q[1] + r * .4, wv = .012 + .008 * s;
      c.strokeStyle = 'rgba(132,8,14,.85)'; c.lineWidth = wv; c.beginPath();
      c.moveTo(x0, y0); c.quadraticCurveTo(x0 + (hash(seed + k * 3) - .5) * .03, y0 + len * .5, x0 + (hash(seed + k * 7) - .5) * .02, y0 + len); c.stroke();
      // a bead gathering at the end of the run
      oval(c, 'rgba(120,6,12,.95)', x0 + (hash(seed + k * 7) - .5) * .02, y0 + len + wv * .4, wv * .9, wv * 1.2);
      c.fillStyle = 'rgba(255,220,220,.4)'; c.beginPath(); c.arc(x0 + (hash(seed + k * 7) - .5) * .02 - wv * .3, y0 + len, wv * .3, 0, TAU); c.fill();
    }
  }
}

function drawHead(c, L, P, mood, detail, o) {
  cap(c, P.c, P.top, .045, .042, sh(L.skin, .92));
  const hr = L.hr;
  c.save(); c.translate(P.hd[0], P.hd[1]); c.rotate(P.ha); c.scale(hr / .104, hr / .104);
  const hc = L.hairC;
  // hair or cloth behind the head
  if (L.hair === 'long') poly(c, sh(hc, .85), [[-.02, -.1], [-.112, -.04], [-.13, .15], [-.07, .2], [.01, .14], [.0, .0]]);
  if (L.hair === 'pony') { const s = Math.sin((o.t || 0) * 7 + L.phase) * .03; poly(c, hc, [[-.08, -.06], [-.17, .0 + s], [-.19, .11 + s], [-.14, .09 + s], [-.09, .02]]); }
  if (L.hair === 'hijab') poly(c, sh(L.capC, .9), [[-.12, .0], [-.14, .2], [.06, .22], [.1, .1], [.02, .1]]);
  // skull and jaw
  oval(c, L.skin, 0, -.008, .1, .108);
  poly(c, L.skin, [[-.02, .02], [.085, .03], [.09, .075], [.055, .1], [.0, .095]]);
  // nose
  poly(c, sh(L.skin, .97), [[.092, -.035], [.124, .02], [.098, .032]]);
  // ear
  if (L.hair !== 'hijab' && L.hair !== 'helmet' && L.hair !== 'visor') oval(c, sh(L.skin, .86), -.012, .005, .022, .03);
  if (detail) {
    // eyes, brows and mouth carry the mood
    const shut = mood === 2 || mood === 3 || o.eyes === 0;
    if (shut) { c.strokeStyle = '#2a1e1a'; c.lineWidth = .01; c.beginPath(); c.moveTo(.05, -.012); c.quadraticCurveTo(.065, -.004, .082, -.012); c.stroke(); }
    else { oval(c, '#f6f3ee', .066, -.014, .019, mood === 1 ? .016 : .012); oval(c, '#2a1e1a', .074, -.014, .009, mood === 1 ? .011 : .009); }
    c.strokeStyle = sh(L.old ? '#9e978d' : L.hairC, .8); c.lineWidth = .012;
    const lift = mood === 1 || mood === 4 ? -.012 : mood === 2 ? .006 : 0;
    c.beginPath(); c.moveTo(.044, -.04 + lift); c.lineTo(.09, -.045 + lift * (mood === 1 ? 1.6 : 1)); c.stroke();
    if (mood === 3 || mood === 1) oval(c, '#6b3a32', .08, .058, .014, mood === 3 ? .02 : .013);
    else { c.strokeStyle = '#8a4a40'; c.lineWidth = .01; c.beginPath(); c.moveTo(.062, .058); c.quadraticCurveTo(.075, mood === 5 ? .068 : .062, .09, .054); c.stroke(); }
    if (L.old) { c.strokeStyle = sh(L.skin, .8); c.lineWidth = .006; c.beginPath(); c.moveTo(.075, .005); c.lineTo(.088, .03); c.stroke(); }
    if (L.glasses) { c.strokeStyle = '#1e2228'; c.lineWidth = .009; c.beginPath(); c.roundRect(.05, -.032, .048, .034, .01); c.moveTo(.05, -.018); c.lineTo(-.005, -.02); c.stroke(); }
    if (L.beard) poly(c, sh(L.hairC, .9), [[-.005, .02], [.03, .05], [.06, .046], [.095, .06], [.088, .09], [.055, .108], [.005, .095]]);
  }
  // hair on top
  c.fillStyle = hc;
  switch (L.hair) {
    case 'short': case 'side': case 'long': case 'pony': case 'bun': case 'bob':
      c.beginPath(); c.ellipse(0, -.012, .106, .114, 0, 2.45, 5.95); c.quadraticCurveTo(.04, -.07, -.02, -.06); c.fill();
      if (L.hair === 'bun') oval(c, hc, -.075, -.095, .045, .042);
      if (L.hair === 'bob') poly(c, hc, [[-.1, -.02], [-.108, .07], [-.03, .075], [-.03, .0]]);
      if (L.hair === 'side' && L.old) { c.fillStyle = L.skin; c.beginPath(); c.ellipse(.0, -.1, .07, .03, 0, 0, TAU); c.fill(); }
      break;
    case 'curly': for (let i = 0; i < 9; i++) { const a = 2.3 + i * .45; oval(c, i % 2 ? hc : sh(hc, 1.15), Math.cos(a) * .1, -.015 + Math.sin(a) * .105, .036, .036); } break;
    case 'buzz': c.globalAlpha = .85; c.beginPath(); c.ellipse(0, -.012, .103, .111, 0, 2.6, 5.9); c.fill(); c.globalAlpha = 1; break;
    case 'bald': c.beginPath(); c.ellipse(0, -.005, .104, .11, 0, 2.3, 3.4); c.lineTo(-.06, -.01); c.fill(); break;
    case 'cap':
      c.beginPath(); c.ellipse(0, -.02, .106, .112, 0, 2.6, 5.95); c.lineTo(.02, -.07); c.fill();
      c.fillStyle = L.capC; c.beginPath(); c.ellipse(.0, -.04, .108, .09, 0, 3.05, 6.3); c.fill();
      c.fillRect(.05, -.06, .15, .022); break;
    case 'helmet':
      c.fillStyle = L.capC; c.beginPath(); c.ellipse(0, -.04, .125, .1, 0, Math.PI, TAU); c.fill();
      c.fillRect(-.17, -.05, .3, .03); c.fillStyle = sh(L.capC, .75); c.fillRect(-.02, -.14, .03, .09);
      if (detail) { c.fillStyle = '#e8e3c8'; c.fillRect(.02, -.1, .04, .03); }
      break;
    case 'visor':
      c.fillStyle = L.capC; c.beginPath(); c.ellipse(-.005, -.03, .122, .118, 0, 2.2, 6.4); c.fill();
      c.fillStyle = '#1d2a35'; c.beginPath(); c.ellipse(.07, -.03, .05, .035, .2, 0, TAU); c.fill();
      c.fillStyle = '#e8692a'; c.fillRect(-.1, -.06, .05, .02); break;
  }
  if (L.hair === 'hijab') {
    // hood over the crown and back, open at the face, wrapped under the chin
    c.fillStyle = L.capC; c.beginPath(); c.ellipse(-.005, -.008, .126, .132, 0, 1.15, 5.65);
    c.quadraticCurveTo(.03, -.06, .035, .02); c.quadraticCurveTo(.04, .1, .07, .118); c.closePath(); c.fill();
    if (detail) { c.strokeStyle = sh(L.capC, .78); c.lineWidth = .01; c.beginPath(); c.moveTo(.08, -.1); c.quadraticCurveTo(.035, -.05, .04, .03); c.stroke(); }
  }
  c.restore();
}

// Draw a posed rig at the origin of the current transform, scaled to S
// metres per unit, mirrored when face < 0. Returns the points.
export function figure(c, L, R, S, face = 1, o = {}) {
  const P = fk(R, L), m = c.getTransform();
  c.save(); c.scale(S * L.h * face, S * L.h);
  drawBody(c, L, P, { ...o, px: Math.hypot(m.a, m.b) / (globalThis.devicePixelRatio || 1) * S * L.h * Math.max(.3, Math.abs(face)) });
  c.restore();
  return P;
}

// ---- ragdoll: verlet points in world metres (y up), see dolls.js
// point order: pelvis, chest, head, knee×2, ankle×2, toe×2, elbow×2, hand×2
export const BONES = [[0, 1, .4], [1, 2, .19], [0, 3, .29], [3, 5, .28], [5, 7, .13], [0, 4, .29], [4, 6, .28], [6, 8, .13], [1, 9, .2], [9, 11, .19], [1, 10, .2], [10, 12, .19],
  // soft limits: no folding through the trunk or reversed feet
  [0, 2, .59, .5], [3, 7, .3, .27], [4, 8, .3, .27], [0, 5, .57, .3], [0, 6, .57, .3], [1, 11, .39, .12], [1, 12, .39, .12], [2, 3, .9, .45], [2, 4, .9, .45]];
// points (local units, y down) from a rig, for spawning ragdolls
export function rigPoints(R, L) {
  const P = fk(R, L);
  return [P.p, P.c, P.hd, P.k[0], P.k[1], P.a[0], P.a[1], P.t[0], P.t[1], P.e[0], P.e[1], P.w[0], P.w[1]];
}
// skeleton points (local, y down) back into a drawable point set
export function pointsToP(Q) {
  const [p, c, hd, k0, k1, a0, a1, t0, t1, e0, e1, w0, w1] = Q;
  const ha = Math.atan2(hd[0] - c[0], -(hd[1] - c[1])) - .12;
  const top = [mix(c[0], hd[0], .38), mix(c[1], hd[1], .38)];
  const hl = (a, t) => [a[0] - (t[0] - a[0]) * .28, a[1] - (t[1] - a[1]) * .28];
  return { p, c, s: [mix(p[0], c[0], .93), mix(p[1], c[1], .93)], top, hd, ha, k: [k0, k1], a: [a0, a1], t: [t0, t1], hl: [hl(a0, t0), hl(a1, t1)], e: [e0, e1], w: [w0, w1] };
}
