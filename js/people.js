import { clamp, smooth, hash, mix } from './util.js';
export { clamp, smooth, hash };
// One character model for every person in the game. A passenger keeps the
// same proportions, clothes and hair whether seated, sliding, walking,
// hoisted or thrown clear. Poses are joint angles; drawing works from the
// resulting points, so ragdolls and animation share the same renderer.
// Local units: about 1.3 for a standing adult, y down, facing +x.
const TAU = Math.PI * 2;
const pick = (list, r) => list[Math.floor(r * list.length) % list.length];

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
  else if (id >= 900) L = { ...crew(['steward', 'purser', 'pilot', 'fo'][(id - 900) % 4]), id };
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
  if (role === 'purser' || role === 'steward') return { ...base, fem: role === 'purser', skin: role === 'purser' ? '#cf9269' : '#8a5536', hair: role === 'purser' ? 'bun' : 'short', hairC: '#1d1716', top: 'jacket', topC: '#1f3b5c', top2: '#f4f6f8', scarf: '#ff6b4a', botC: '#1a2b42', h: role === 'purser' ? .96 : 1.01, build: .96, phase: role === 'purser' ? 2 : 4 };
  // the people of the apron: high-visibility vests, ear defenders, caps
  const ramp = /^ramp(\d+)$/.exec(role);
  if (ramp) { const n = +ramp[1], r = k => hash(n * 9.1 + k * 3.7), fem = r(1) < .35; return { ...base, id: role, fem, skin: pick(SKIN, r(2)), hair: fem ? pick(['pony', 'bun', 'hijab'], r(3)) : pick(['cap', 'short', 'buzz', 'cap'], r(3)), hairC: pick(HAIR, r(4)), capC: pick(['#27313f', '#c8502e', '#2f5b48'], r(5)), top: 'hiviz', topC: n % 4 === 3 ? '#f08a3c' : '#d9e04a', top2: '#f3f6f4', botC: pick(['#27313f', '#22344e', '#3a3f4a'], r(6)), beard: !fem && r(7) < .4, ears: r(8) < .7, h: (fem ? .95 : 1) + .06 * (r(9) - .5), build: .92 + .3 * r(10), phase: r(11) * TAU, arms: r(12) }; }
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
  // everyone has their own way of walking
  const own = hash(L.phase * 5.7); g.stride *= .93 + .14 * own; g.lean += .05 * (own - .5); g.knee *= .9 + .25 * hash(L.phase * 3.1); g.bounce = .015 + .03 * hash(L.phase * 8.3);
  if (o.daze) { g.daze = o.daze; g.stride *= .8; g.arm *= .5; g.lean += .1; }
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
  R.nk = -.4 * g.lean - g.crouch * .35 + (g.bounce ?? .03) * b;
  if (g.daze) { R.sp += .07 * g.daze * Math.sin(TAU * ph * .5); R.nk += g.daze * (.22 + .1 * Math.sin(TAU * ph * .5 + 1)); }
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

// on the elbows, dragging the legs
export function dragCrawl(L, ph) {
  const R = rig();
  for (const i of [0, 1]) {
    const s = Math.sin(TAU * (ph + (i ? 0 : .5)));
    R.th[i] = -1.42 + .1 * s * (i ? 1 : .2); R.sn[i] = -1.62 - .08 * s; R.ft[i] = -1.1;
    R.ua[i] = .75 + .6 * s; R.fa[i] = 1.45 + .25 * s;
  }
  R.sp = 1.3 + .05 * Math.sin(TAU * 2 * ph); R.nk = -.95; R.y = -.1;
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
// pose u of the way through a list of [time, pose]
export function sequence(keys, u) {
  let i = 1; while (i < keys.length - 1 && u > keys[i][0]) i++;
  const [a, A] = keys[i - 1], [b, B] = keys[i];
  return lerpRig(A, B, smooth((u - a) / (b - a)));
}
// Getting to the feet from sitting: heels in under the body, weight forward over them, then the legs
// straighten and the back comes up last. The old and the hurt go over one knee with a hand down.
export function getUp(L, u, t, from, slow) {
  const over = crouch(L, t); over.sp = .98; over.nk = -.5; over.ua = [1.15, .95]; over.fa = [1.45, 1.25]; plant(over, L);
  const half = stand(L, t, 0); half.th = [.95, .8]; half.sn = [-.3, -.22]; half.ft = [.3, .22]; half.sp = .72; half.nk = -.42; half.ua = [.62, .5]; half.fa = [.95, .8]; plant(half, L);
  const up = stand(L, t, 0);
  if (!slow) return sequence([[0, from], [.38, over], [.7, half], [1, up]], u);
  const knee = kneel(L, t, 0); knee.sp = .62; knee.nk = -.2; knee.ua = [.5, .75]; knee.fa = [.35, .7];
  const push = plant({ ...half, th: [1.35, .45], sn: [-.1, -.55], ft: [.1, .1], sp: .85, ua: [1.0, .7], fa: [.75, 1.0] }, L);
  return sequence([[0, from], [.3, knee], [.55, push], [.78, half], [1, up]], u);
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
function hand(c, col, w, d, k, fine) {
  if (fine) {
    // palm, four slightly curled fingers and a thumb
    const u = Math.cos(d), v = Math.sin(d), at2 = (x, y) => [w[0] + u * x - v * y, w[1] + v * x + u * y];
    c.lineCap = 'round';
    for (let f = 0; f < 4; f++) {
      const y = -.017 + f * .0115, len = [.03, .036, .034, .026][f];
      c.strokeStyle = sh(col, f % 2 ? .97 : .9); c.lineWidth = .0125; c.beginPath(); c.moveTo(...at2(.036, y)); c.lineTo(...at2(.036 + len * .55, y + .002)); c.lineTo(...at2(.036 + len * .95, y + .009)); c.stroke();
    }
    oval(c, col, ...at2(.022, 0), .029, .024, d);
    c.strokeStyle = sh(col, .94); c.lineWidth = .014; c.beginPath(); c.moveTo(...at2(.012, .018)); c.lineTo(...at2(.032, .031)); c.lineTo(...at2(.046, .03)); c.stroke();
    c.strokeStyle = sh(col, .74 * k); c.lineWidth = .004; c.beginPath(); c.moveTo(...at2(.038, -.018)); c.lineTo(...at2(.04, .018)); c.stroke();
    return;
  }
  const cx = w[0] + Math.cos(d) * .03, cy = w[1] + Math.sin(d) * .03;
  oval(c, col, cx, cy, .04, .03, d);
  oval(c, sh(col, .93), cx - Math.sin(d) * .024 + Math.cos(d) * .005, cy + Math.cos(d) * .024 + Math.sin(d) * .005, .017, .011, d + .6);
  c.strokeStyle = sh(col, .78 * k); c.lineWidth = .006; c.beginPath();
  c.moveTo(cx + Math.cos(d) * .02 - Math.sin(d) * .02, cy + Math.sin(d) * .02 + Math.cos(d) * .02);
  c.lineTo(cx + Math.cos(d) * .02 + Math.sin(d) * .02, cy + Math.sin(d) * .02 - Math.cos(d) * .02); c.stroke();
}
// a muscle: fullness on one side of a limb, a third of the way down
function bulge(c, col, a, b, r, side, at0 = .32, long = .27) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1e-6;
  oval(c, col, a[0] + dx * at0 - dy / l * r * .38 * side, a[1] + dy * at0 + dx / l * r * .38 * side, l * long, r * .8, Math.atan2(dy, dx));
}
const mixHex = (p, q, k) => { const a = parseInt(p.slice(1, 7), 16), b = parseInt(q.slice(1), 16), f = n => Math.round(((a >> n) & 255) + (((b >> n) & 255) - ((a >> n) & 255)) * k).toString(16).padStart(2, '0'); return '#' + f(16) + f(8) + f(0); };
// loss of blood drains the colour from skin
const paleCache = new Map();
function paled(L, k) {
  k = Math.round(k * 5) / 5; if (!k) return L;
  const key = L.id + ':' + k; let v = paleCache.get(key);
  if (!v) paleCache.set(key, v = { ...L, skin: mixHex(sh(L.skin, 1 - .06 * k), '#b3b0a6', k * .62), pale: k });
  return v;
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
  const b = L.build, detail = (o.px || 99) > 14, fine = (o.px || 99) > 34, mood = o.mood || 0;
  if (o.pale) L = paled(L, o.pale);
  // broken bones: the lower leg or forearm bends where it should not
  const broke = i => o.wounds && !o.bandage && o.wounds.some(w => w[4] === 4 && (i < 2 ? w[0] >= 3 && w[0] <= 8 && (w[0] - 3) % 2 === i : w[0] >= 9 && (w[0] - 9) % 2 === i - 2));
  const kink = (p, q, k) => { const m = at(p, q, .5), dx = q[0] - p[0], dy = q[1] - p[1]; return [m[0] - dy * k, m[1] + dx * k]; };
  const pantsFull = L.bottom === 'trousers' || L.bottom === 'jeans';
  const legC = L.bottom === 'legs' || L.bottom === 'skirt' ? (L.fem && L.top === 'dress' ? L.skin : '#2b2a30') : L.botC;
  c.lineCap = 'round'; c.lineJoin = 'round';
  const arm = (i, k) => {
    const sleeve = LONG.has(L.top);
    const sc = sh(L.topC, k), skc = sh(L.skin, k);
    cap(c, P.s, P.e[i], .056 * b, .045, sleeve ? sc : skc);
    if (!sleeve) cap(c, P.s, at(P.s, P.e[i], .5), .062 * b, .052, sc);
    const snap = broke(2 + i), fc = sleeve ? sc : skc;
    if (snap) { const m = kink(P.e[i], P.w[i], .17); cap(c, P.e[i], m, .044, .042, fc); cap(c, m, P.w[i], .041, .034, fc); }
    else cap(c, P.e[i], P.w[i], .044, .034, fc);
    if (detail) { if (sleeve) bulge(c, sc, P.s, P.e[i], .046, -1, .45, .24); if (!snap) bulge(c, fc, P.e[i], P.w[i], .04, 1, .28, .25); }
    if (sleeve) cap(c, at(P.e[i], P.w[i], .82), P.w[i], .036, .033, sc);
    if (L.top === 'turnout' || L.top === 'hiviz' || L.top === 'flight') cap(c, at(P.e[i], P.w[i], .55), at(P.e[i], P.w[i], .68), .04, .037, sh(L.top2, k));
    const d = Math.atan2(P.w[i][1] - P.e[i][1], P.w[i][0] - P.e[i][0]);
    const gl = L.top === 'turnout' || L.top === 'flight';
    if (detail) {
      limbShade(c, P.s, P.e[i], .05); limbShade(c, P.e[i], P.w[i], .04);
      // fold of cloth inside the elbow
      if (sleeve) { c.strokeStyle = sh(L.topC, .7 * k); c.lineWidth = .008; c.beginPath(); c.arc(P.e[i][0], P.e[i][1], .03, d + 2, d + 3); c.stroke(); }
      if (fine && sleeve) { c.strokeStyle = sh(L.topC, .62 * k); c.lineWidth = .007; const q = at(P.e[i], P.w[i], .93), n = [-(P.w[i][1] - P.e[i][1]) / .19 * .034, (P.w[i][0] - P.e[i][0]) / .19 * .034]; c.beginPath(); c.moveTo(q[0] - n[0], q[1] - n[1]); c.lineTo(q[0] + n[0], q[1] + n[1]); c.stroke(); }
      hand(c, gl ? sh('#2b2622', k) : skc, P.w[i], d, k, fine);
    } else oval(c, gl ? sh('#2b2622', k) : skc, P.w[i][0] + Math.cos(d) * .03, P.w[i][1] + Math.sin(d) * .03, .042, .032, d);
  };
  const leg = (i, k) => {
    const pc = sh(legC, k), shoe = sh(L.shoe, k);
    const lowC = pantsFull ? pc : L.bottom === 'shorts' ? sh(L.skin, k) : pc;
    cap(c, [P.p[0] + (i ? .015 : -.015), P.p[1]], P.k[i], .078 * b, .056, pc);
    const snap = broke(i);
    if (snap) { const m = kink(P.k[i], P.a[i], .15); cap(c, P.k[i], m, .054, .05, lowC); cap(c, m, at(m, P.a[i], .86), .049, .038, lowC); }
    else cap(c, P.k[i], at(P.k[i], P.a[i], .93), .054, .038, lowC);
    if (detail) { bulge(c, pc, P.p, P.k[i], .066 * b, -1, .42, .28); if (!snap) bulge(c, lowC, P.k[i], P.a[i], .05, 1, .3, .26); }
    if (fine && !pantsFull && legC !== '#2b2a30') { c.strokeStyle = sh(L.skin, .78 * k); c.lineWidth = .006; c.beginPath(); c.arc(P.k[i][0] + .012, P.k[i][1], .027, -.6, 1.6); c.stroke(); }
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
    if (fine) {
      // laces and the edge of the tongue
      c.strokeStyle = sh(L.shoe === '#efefeb' ? '#8c8c88' : '#cfcac0', k); c.lineWidth = .006;
      for (const u of [.28, .42, .56]) { const q = at(P.a[i], P.t[i], u), w2 = boot ? .03 : .022; c.beginPath(); c.moveTo(q[0] - nx * w2 - Math.cos(d) * .008, q[1] - ny * w2 - Math.sin(d) * .008); c.lineTo(q[0] - nx * w2 * .4 + Math.cos(d) * .014, q[1] - ny * w2 * .4 + Math.sin(d) * .014); c.stroke(); }
    }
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
    if (fine) {
      // cloth gathers at the waist, pulls from the shoulder, and turns dark under the arm
      c.save(); c.beginPath(); for (const [x, y] of body) c.lineTo(x, y); c.clip();
      c.strokeStyle = sh(L.topC, .74); c.lineWidth = .009; c.lineCap = 'round';
      for (const [x0, y0, x1, y1, q] of [[-.09, -.09, .02, -.13, .02], [.1, -.1, .03, -.17, -.02], [-.085, -.8, -.02, -.6, .03], [.085, -.55, .03, -.42, -.02], [-.1, -.4, -.03, -.36, .015]]) { c.beginPath(); c.moveTo(x0 * b, y0 < -.2 ? sp * y0 : y0); c.quadraticCurveTo((x0 + x1) / 2 * b, (y0 < -.2 ? sp * (y0 + y1) / 2 : (y0 + y1) / 2) + q, x1 * b, y1 < -.2 ? sp * y1 : y1); c.stroke(); }
      const g = c.createLinearGradient(-.12, 0, .13, 0); g.addColorStop(0, 'rgba(0,0,0,.2)'); g.addColorStop(.35, 'rgba(0,0,0,0)'); g.addColorStop(.8, 'rgba(255,255,255,.07)'); g.addColorStop(1, 'rgba(0,0,0,.08)');
      c.fillStyle = g; c.fillRect(-.2, -sp * 1.1, .4, sp * 1.2); c.restore();
      if (L.top === 'tee' || L.top === 'long') { c.strokeStyle = sh(L.topC, .68); c.lineWidth = .011; c.beginPath(); c.moveTo(-.035, -sp * 1.01); c.quadraticCurveTo(.02, -sp * .93, .06, -sp * .99); c.stroke(); }
    }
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
  if (L.scarf) { poly(c, L.scarf, [[-.03, -sp * 1.04], [.065, -sp * 1.02], [.075, -sp * .93], [.05, -sp * .72], [.03, -sp * .92], [-.02, -sp * .97]]); }
  if (L.pack === 'bag') { c.strokeStyle = sh(L.bagC, .7); c.lineWidth = .016; c.beginPath(); c.moveTo(-.07, -sp * .95); c.lineTo(.07, -sp * .2); c.stroke(); c.fillStyle = L.bagC; c.beginPath(); c.roundRect(.04, -sp * .3, .1, .13, .025); c.fill(); }
  c.restore();
  leg(1, 1);
  if (L.top === 'dress' || L.bottom === 'skirt') {
    // the skirt follows the thighs so it opens with the stride
    const col = L.top === 'dress' ? sh(L.topC, .95) : L.botC, kf = at(P.p, P.k[0], .9), kn = at(P.p, P.k[1], .9);
    const lo = Math.min(kf[0], kn[0]) - .06, hi = Math.max(kf[0], kn[0]) + .06;
    curve(c, col, [[P.p[0] - .1 * b, P.p[1] - .06], [P.p[0] + .1 * b, P.p[1] - .06], [hi, Math.max(kf[1], kn[1]) - .02], [(lo + hi) / 2, Math.max(kf[1], kn[1]) + .02], [lo, Math.max(kf[1], kn[1]) - .02]]);
  }
  drawHead(c, L, P, mood, detail, o, fine);
  arm(1, 1);
  if (o.blanket) {
    // pulled up round the shoulders and let fall
    const open = Math.min(1, +o.blanket); c.save(); c.translate(P.top[0], P.top[1]); c.scale(.55 + .45 * open, open); c.translate(-P.top[0], -P.top[1]);
    const g = detail ? c.createLinearGradient(P.c[0] - .1, P.c[1], P.p[0] + .12, P.p[1]) : '#d9b44a';
    if (detail) { g.addColorStop(0, '#f6e7a8'); g.addColorStop(.45, '#caa13a'); g.addColorStop(.7, '#f8edc0'); g.addColorStop(1, '#a98226'); }
    c.fillStyle = g; c.beginPath();
    c.moveTo(P.top[0] - .09, P.top[1] - .01); c.quadraticCurveTo(P.c[0] + .14, P.c[1] - .02, P.w[1][0] + .02, P.w[1][1]);
    c.lineTo(P.p[0] + .1, P.p[1] + .14); c.lineTo(P.p[0] - .16, P.p[1] + .16); c.quadraticCurveTo(P.c[0] - .2, P.c[1] + .1, P.top[0] - .09, P.top[1] - .01);
    c.fill(); c.restore();
  }
  if (o.soot > .08) {
    // smoke and ash on face and clothes
    const q = [[P.hd, .06], [P.c, .085], [P.p, .07], [P.e[1], .04], [P.k[1], .05]];
    for (let i = 0; i < q.length * 2; i++) { const [[x, y], r] = q[i % q.length], h1 = hash(i * 3.3 + L.phase), h2 = hash(i * 7.7 + L.phase); oval(c, `rgba(22,18,16,${.34 * Math.min(1, o.soot)})`, x + (h1 - .5) * r * 1.4, y + (h2 - .5) * r * 1.4, r * (.4 + .5 * h2), r * (.3 + .4 * h1), h1 * 3); }
  }
  if (o.wounds && o.wounds.length) drawWounds(c, P, o.wounds, detail, o.t || 0, L, o.bandage, o.dry);
}

// Injuries: [point index, severity 0..1, seed, time made, kind]. Point order as rigPoints.
// Kinds: 0 open cut, 1 graze, 2 bruise, 3 burn, 4 broken bone. Each sits a little way along the
// limb rather than on the joint. Cuts soak the cloth round them and run downwards (canvas +y is
// down); blood darkens to brown as it dries. A bandage covers a wound the medic has seen to.
const PARENT = [1, 0, 1, 0, 0, 3, 4, 5, 6, 1, 1, 9, 10];
const rgba = (r, g, b, a) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
function blot(c, x, y, r, seed, sq = .85, n = 11, rough = .45) {
  c.beginPath();
  const pt = k => { const a = k / n * TAU, rr = r * (1 - rough / 2 + rough * hash(seed * 5 + (k % n))); return [x + Math.cos(a) * rr, y + Math.sin(a) * rr * sq]; };
  let p = pt(0), q = pt(1); c.moveTo((p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  for (let k = 1; k <= n; k++) { p = pt(k); q = pt(k + 1); c.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); }
  c.fill();
}
// Outline of the whole figure, so that nothing soaks into thin air.
function silhouette(c, P, b, hr) {
  const add = (p, q, r1, r2) => { const a = Math.atan2(q[1] - p[1], q[0] - p[0]); c.moveTo(p[0] + Math.cos(a + Math.PI / 2) * r1, p[1] + Math.sin(a + Math.PI / 2) * r1); c.arc(p[0], p[1], r1, a + Math.PI / 2, a + Math.PI * 1.5); c.arc(q[0], q[1], r2, a - Math.PI / 2, a + Math.PI / 2); c.closePath(); };
  c.beginPath(); add(P.p, P.c, .098 * b, .088 * b); add(P.c, P.hd, .045, hr * .98);
  for (const i of [0, 1]) { add(P.p, P.k[i], .078 * b, .056); add(P.k[i], P.a[i], .054, .04); add(P.a[i], P.t[i], .035, .026); add(P.s, P.e[i], .056 * b, .045); add(P.e[i], P.w[i], .044, .034); }
}
export function drawWounds(c, P, list, detail = true, now = 0, L = null, bandage = false) {
  const held = detail && L && !bandage;
  if (held) { c.save(); silhouette(c, P, L.build, L.hr); c.clip(); }
  const pts = [P.p, P.c, P.hd, P.k[0], P.k[1], P.a[0], P.a[1], P.t[0], P.t[1], P.e[0], P.e[1], P.w[0], P.w[1]];
  const long = L && LONG.has(L.top), full = L && (L.bottom === 'trousers' || L.bottom === 'jeans');
  for (const w of list) {
    const [i, s, seed] = w, kind = w[4] ?? 0; if (!pts[i]) continue;
    const up = pts[PARENT[i]], f = i === 2 ? 0 : .1 + .32 * hash(seed * 23), dir = Math.atan2(up[1] - pts[i][1], up[0] - pts[i][0]);
    let q = at(pts[i], up, f);
    if (i === 2) { const u = .02 + .05 * hash(seed * 3), v = -.06 + .05 * hash(seed * 11); q = [q[0] + Math.cos(P.ha) * u - Math.sin(P.ha) * v, q[1] + Math.sin(P.ha) * u + Math.cos(P.ha) * v]; }
    const clothed = L && (i <= 1 || (i <= 4 && i > 2) || (i > 4 && i <= 6 && full) || (i === 7 || i === 8) || (i >= 9 && i <= 10) || (i > 10 && long));
    const age = w[3] != null ? Math.max(0, now - w[3]) : 30, grow = 1 + .9 * smooth(age / 25) * s, dry = clamp((age - 20) / 140, 0, 1);
    const fresh = a => rgba(150 - 62 * dry, 12 + 10 * dry, 18 - 2 * dry, a), deep = a => rgba(88 - 26 * dry, 6 + 8 * dry, 10, a);
    const r0 = (i <= 1 ? .042 : i === 2 ? .02 : .026) + (i === 2 ? .022 : .034) * s;
    if (bandage) {
      // gauze wound round the limb, or a pad on the body, with blood just showing through
      const rr = i === 2 ? .099 * (L ? L.hr / .104 : 1) : i <= 1 ? .1 : .058;
      if (i === 2) q = [P.hd[0] + Math.sin(P.ha) * .05 + Math.cos(P.ha) * .004, P.hd[1] - Math.cos(P.ha) * .05 + Math.sin(P.ha) * .004];
      c.save(); c.translate(q[0], q[1]); c.rotate(i === 2 ? P.ha - Math.PI / 2 - .12 : dir);
      c.fillStyle = '#f1eee4'; c.beginPath(); c.roundRect(i === 2 ? -.045 : -.05, -rr, .09, rr * 2, .014); c.fill();
      if (detail) { c.strokeStyle = 'rgba(120,112,96,.55)'; c.lineWidth = .005; c.beginPath(); for (const x of [-.026, -.004, .018]) { c.moveTo(x, -rr); c.lineTo(x + .012, rr); } c.stroke(); }
      if (kind === 4 && i > 2) { c.fillStyle = '#e8803a'; c.fillRect(-.09, -rr - .012, .2, .02); c.fillRect(-.09, rr - .008, .2, .02); }
      if (kind !== 2) { c.fillStyle = 'rgba(150,20,24,.45)'; blot(c, 0, 0, r0 * .5, seed); }
      c.restore(); continue;
    }
    if (kind === 2 || kind === 4) {
      // bruising and swelling: purple at the heart, yellowing outwards; it comes up over a minute
      const k = smooth(age / 40) * (.55 + .45 * s), r = r0 * (kind === 4 ? 1.5 : 1.15);
      if (!clothed) { const g = c.createRadialGradient(q[0], q[1], 0, q[0], q[1], r); g.addColorStop(0, rgba(70, 28, 66, .62 * k)); g.addColorStop(.55, rgba(112, 44, 74, .42 * k)); g.addColorStop(.82, rgba(150, 128, 58, .22 * k)); g.addColorStop(1, 'rgba(150,128,58,0)'); c.fillStyle = g; c.beginPath(); c.ellipse(q[0], q[1], r, r * .8, dir, 0, TAU); c.fill(); }
      else if (detail) { c.fillStyle = 'rgba(48,40,32,.28)'; blot(c, q[0], q[1], r * .8, seed); }
      if (kind === 2) continue;
    }
    if (kind === 1) {
      // graze: skin scraped in parallel lines, a few beads of blood
      const n = 4 + Math.round(s * 8), r = r0 * 1.1;
      if (!clothed) { c.fillStyle = rgba(190, 70, 62, .35); blot(c, q[0], q[1], r * .8, seed, .6); }
      c.strokeStyle = fresh(.7); c.lineWidth = .006; c.beginPath();
      for (let k = 0; k < n; k++) { const o = (k / n - .5) * r * 1.1, l = r * (.4 + .6 * hash(seed + k)), j = (hash(seed * 3 + k) - .5) * r * .4; c.moveTo(q[0] - l / 2 + j, q[1] + o); c.lineTo(q[0] + l / 2 + j, q[1] + o + .006); }
      c.stroke(); continue;
    }
    if (kind === 3) {
      // burn: cloth or skin charred in patches along the limb, raw between them, a few blisters
      const r = r0 * (1 + .35 * s);
      c.save(); c.translate(q[0], q[1]); c.rotate(dir); c.scale(1.35, .72);
      c.fillStyle = 'rgba(30,22,19,.42)'; blot(c, 0, 0, r * 1.1, seed, .9, 13, .8);
      c.fillStyle = clothed ? mixHex(L.skin, '#7c3028', .62) : 'rgba(128,52,42,.6)'; blot(c, 0, 0, r * .62, seed + 1, .8, 9, .9);
      if (detail) {
        for (let k = 0; k < 7; k++) { const a = hash(seed + k) * TAU, d = r * (.25 + .7 * hash(seed * 2 + k)); c.fillStyle = `rgba(24,18,16,${.35 + .4 * hash(seed * 6 + k)})`; blot(c, Math.cos(a) * d, Math.sin(a) * d * .8, r * (.13 + .2 * hash(seed * 3 + k)), seed + k, .8, 7, .8); }
        for (let k = 0; k < 4; k++) { const a = hash(seed * 4 + k) * TAU, d = r * .45 * hash(seed * 5 + k); oval(c, 'rgba(214,158,128,.5)', Math.cos(a) * d, Math.sin(a) * d * .7, r * .07, r * .06); }
      }
      c.restore();
      continue;
    }
    const r = r0 * grow * (kind === 4 ? .7 : 1);
    if (!detail) { c.fillStyle = fresh(.75); c.beginPath(); c.ellipse(q[0], q[1], r * .8, r * .6, 0, 0, TAU); c.fill(); continue; }
    // soaked cloth or skin: a wide thin stain, darker where it is wettest
    // it spreads downwards through the weave, so the stain is long and uneven, thinning at the edge
    if (clothed) {
      const sg = c.createRadialGradient(q[0], q[1] + r * .3, r * .1, q[0], q[1] + r * .5, r * 1.9);
      sg.addColorStop(0, deep(.85)); sg.addColorStop(.55, deep(.6)); sg.addColorStop(1, deep(.12));
      c.fillStyle = sg; blot(c, q[0], q[1] + r * .5, r * 1.15, seed, 1.45, 15, .7);
    } else { c.fillStyle = fresh(.4); blot(c, q[0], q[1] + r * .15, r * .75, seed, .8, 13, .9); }
    for (let k = 0; k < 4; k++) { c.fillStyle = fresh(.35); blot(c, q[0] + (hash(seed * 7 + k) - .5) * r * 1.2, q[1] + (hash(seed * 6 + k) - .3) * r * 1.3, r * (.16 + .26 * hash(seed + k * 5)), seed + k, .8, 7, .9); }
    if (clothed) {
      // the tear: frayed edges, skin showing through
      c.save(); c.translate(q[0], q[1]); c.rotate(dir);
      c.scale(.8, .7);
      c.fillStyle = mixHex(L.skin, '#6e1418', .6); c.beginPath(); c.moveTo(-r * .62, r * .1);
      for (let k = 1; k < 6; k++) c.lineTo(-r * .62 + k * r * .207, -r * (.06 + .3 * hash(seed * 9 + k)));
      c.lineTo(r * .62, -r * .08); for (let k = 5; k > 0; k--) c.lineTo(-r * .62 + k * r * .207, r * (.04 + .32 * hash(seed * 8 + k)));
      c.fill();
      c.strokeStyle = deep(.7); c.lineWidth = .004; c.beginPath(); for (let k = 0; k < 6; k++) { const x = (k / 5 - .5) * r * 1.1, y = (k % 2 ? 1 : -1) * r * .26; c.moveTo(x, y); c.lineTo(x + r * .08, y + (k % 2 ? 1 : -1) * r * .16); } c.stroke();
      c.restore();
    }
    // the cut itself: parted edges, dark inside, wet along the lower lip
    const ga = clothed ? dir + .5 * (hash(seed * 13) - .5) : hash(seed * 13) * Math.PI, gl = r * (.38 + .25 * s), gx = Math.cos(ga) * gl, gy = Math.sin(ga) * gl, px = -Math.sin(ga), py = Math.cos(ga), wd = .006 + .013 * s;
    c.fillStyle = 'rgba(176,44,42,.9)'; c.beginPath(); c.moveTo(q[0] - gx, q[1] - gy); c.quadraticCurveTo(q[0] + px * wd * 2.6, q[1] + py * wd * 2.6, q[0] + gx, q[1] + gy); c.quadraticCurveTo(q[0] - px * wd * 2.6, q[1] - py * wd * 2.6, q[0] - gx, q[1] - gy); c.fill();
    c.fillStyle = 'rgba(54,3,7,.95)'; c.beginPath(); c.moveTo(q[0] - gx * .85, q[1] - gy * .85); c.quadraticCurveTo(q[0] + px * wd * 1.4, q[1] + py * wd * 1.4, q[0] + gx * .85, q[1] + gy * .85); c.quadraticCurveTo(q[0] - px * wd * 1.4, q[1] - py * wd * 1.4, q[0] - gx * .85, q[1] - gy * .85); c.fill();
    if (dry < .7) { c.strokeStyle = rgba(255, 205, 200, .5 * (1 - dry)); c.lineWidth = .005; c.beginPath(); c.moveTo(q[0] - gx * .5 + px * wd, q[1] - gy * .5 + py * wd); c.lineTo(q[0] + gx * .2 + px * wd * 1.4, q[1] + gy * .2 + py * wd * 1.4); c.stroke(); }
    // runs of blood following gravity, longer as the wound keeps bleeding
    const runs = 1 + Math.round(s * 3), flow = Math.min(1, age / 7);
    for (let k = 0; k < runs; k++) {
      const ox = (hash(seed * 17 + k) - .5) * r * 1.1, len = (.04 + .15 * s * hash(seed * 19 + k)) * flow * (i === 2 ? .8 : 1);
      if (len < .01) continue;
      const x0 = q[0] + ox, y0 = q[1] + r * .3, wv = .007 + .007 * s * hash(seed + k * 9), xe = x0 + (hash(seed + k * 7) - .5) * .03, xm = x0 + (hash(seed + k * 3) - .5) * .04;
      c.fillStyle = fresh(.85); c.beginPath(); c.moveTo(x0 - wv, y0); c.quadraticCurveTo(xm - wv * .7, y0 + len * .5, xe - wv * .45, y0 + len); c.lineTo(xe + wv * .45, y0 + len); c.quadraticCurveTo(xm + wv * .7, y0 + len * .5, x0 + wv, y0); c.fill();
      oval(c, deep(.95), xe, y0 + len, wv * .75, wv * 1.15);
      if (dry < .6) oval(c, rgba(255, 220, 220, .45 * (1 - dry)), xe - wv * .25, y0 + len - wv * .3, wv * .22, wv * .3);
    }
    // spatter thrown wide of a deep wound
    if (s > .4) for (let k = 0; k < 6; k++) { const a = hash(seed * 29 + k) * TAU, d = r * (1.2 + .8 * hash(seed * 31 + k)); oval(c, fresh(.7), q[0] + Math.cos(a) * d, q[1] + Math.sin(a) * d, .005 + .006 * hash(seed + k), .004 + .004 * hash(seed * 2 + k), a); }
  }
  if (held) c.restore();
}

function drawHead(c, L, P, mood, detail, o, fine) {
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
  if (fine) {
    // the planes of the face: shadow under the jaw and cheekbone, warmth in the cheek
    c.save(); c.beginPath(); c.ellipse(0, -.008, .1, .108, 0, 0, TAU); c.rect(-.02, .02, .12, .08); c.clip();
    oval(c, 'rgba(60,20,10,.13)', -.02, .085, .1, .045, -.2); oval(c, `rgba(210,80,60,${L.pale ? .02 : .13})`, .05, .03, .03, .02); oval(c, 'rgba(255,240,225,.13)', .05, -.06, .045, .03); c.restore();
    c.strokeStyle = sh(L.skin, .68); c.lineWidth = .006; c.beginPath(); c.arc(-.012, .005, .012, 1.2, 5); c.stroke();
    oval(c, sh(L.skin, .55), .103, .027, .006, .004); oval(c, sh(L.skin, 1.12), .1, -.012, .006, .016, -.3);
  }
  if (detail) {
    // eyes, brows and mouth carry the mood
    const shut = mood === 2 || mood === 3 || o.eyes === 0;
    if (shut) { c.strokeStyle = '#2a1e1a'; c.lineWidth = .01; c.beginPath(); c.moveTo(.05, -.012); c.quadraticCurveTo(.065, -.004, .082, -.012); c.stroke(); }
    else { oval(c, '#f6f3ee', .066, -.014, .019, mood === 1 ? .016 : .012); oval(c, '#2a1e1a', .074, -.014, .009, mood === 1 ? .011 : .009);
      if (fine) { oval(c, ['#5b3a22', '#3c2a1c', '#4a6a7c', '#4f6b45'][Math.floor(hash(L.phase * 9) * (L.skin < '#c' ? 2 : 4))], .074, -.014, .0085, .0088); oval(c, '#140d0b', .076, -.014, .0045, .005); oval(c, '#fff', .078, -.018, .0025, .0025); c.strokeStyle = sh(L.skin, .55); c.lineWidth = .006; c.beginPath(); c.moveTo(.044, -.016); c.quadraticCurveTo(.066, mood === 1 ? -.037 : -.031, .088, -.017); c.stroke(); } }
    c.strokeStyle = sh(L.old ? '#9e978d' : L.hairC, .8); c.lineWidth = .012;
    const lift = mood === 1 || mood === 4 ? -.012 : mood === 2 ? .006 : 0;
    c.beginPath(); c.moveTo(.044, -.04 + lift); c.lineTo(.09, -.045 + lift * (mood === 1 ? 1.6 : 1)); c.stroke();
    if (mood === 3 || mood === 1) oval(c, '#6b3a32', .08, .058, .014, mood === 3 ? .02 : .013);
    else { c.strokeStyle = '#8a4a40'; c.lineWidth = .01; c.beginPath(); c.moveTo(.062, .058); c.quadraticCurveTo(.075, mood === 5 ? .068 : .062, .09, .054); c.stroke(); }
    if (fine && mood !== 1 && mood !== 3) { c.strokeStyle = L.pale ? '#8d7f7a' : '#b0665a'; c.lineWidth = .007; c.beginPath(); c.moveTo(.068, .066); c.quadraticCurveTo(.08, .072, .088, .063); c.stroke(); }
    if (fine && L.old) { c.strokeStyle = sh(L.skin, .82); c.lineWidth = .005; c.beginPath(); for (const y of [-.075, -.062]) { c.moveTo(.045, y); c.lineTo(.085, y + .004); } c.moveTo(.035, -.012); c.lineTo(.022, -.02); c.moveTo(.035, -.006); c.lineTo(.02, -.004); c.stroke(); }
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
  if (fine && ['short', 'side', 'long', 'pony', 'bun', 'bob'].includes(L.hair)) {
    // strands, combed back from the parting, with a sheen
    c.lineCap = 'round'; c.lineWidth = .005;
    for (let i = 0; i < 9; i++) { const a = -2.75 + i * .22, r0 = .1 - .012 * (i % 3); c.strokeStyle = sh(hc, i % 3 ? .72 : 1.35); c.beginPath(); c.moveTo(Math.cos(a + .35) * r0, -.012 + Math.sin(a + .35) * r0 * 1.06); c.quadraticCurveTo(Math.cos(a + .1) * .112, -.012 + Math.sin(a + .1) * .118, Math.cos(a - .2) * .102, -.012 + Math.sin(a - .2) * .108); c.stroke(); }
  }
  if (L.ears) { c.strokeStyle = '#2b3036'; c.lineWidth = .014; c.beginPath(); c.arc(-.005, -.01, .118, Math.PI * 1.12, Math.PI * 1.7); c.stroke(); oval(c, '#c8332b', -.012, .008, .03, .038); oval(c, '#8f211c', -.012, .008, .017, .024); }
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
