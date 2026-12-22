// The working life of the two airports, on the apron just behind the runway: boarding, baggage,
// fuel, maintenance, a marshaller, and people at the fence. Purely decorative and computed from
// the clock and the state of the aircraft, so replays and pauses show exactly the same thing.
// After a crash near them the work stops: people duck, run clear, then turn and watch.
import { glide } from './ease.js';
import { look, figure, stand, gait, styleFor, strideLen, crouch, kneel, lerpRig, plant, smooth, clamp, hash } from './people.js';

const SIZE = 1.3, TAU = Math.PI * 2;
// where a wreck frightened everyone, kept from the first moment for the replay
export function alarm(a) { if (a.dead && a.alarmX == null) a.alarmX = a.cx; }

export function drawAirport(c, V, X, Y, world, env, ac, quality = 1) {
  const z = V.z; if (z < 2.4) return;
  const xl = V.x - V.cw / z - 25, xr = V.x + V.cw / z + 25, night = env.tod === 2, wet = world.weather === 'rain';
  for (const r of world.runways) {
    if (xr < r.x0 - 100 || xl > r.x1) continue;
    const dead = !!ac?.dead, since = dead ? ac.deadT || 0 : 0, ax = ac?.alarmX ?? ac?.cx ?? 1e9, people = !ac || ac.people !== false;
    const S = { c, z, night, wet, people, ac, dead, since, ax, quality, wind: world.wind.speed, y: r.y, t: world.time, seen: (a, b) => b > xl && a < xr };
    // work stops where the crash can be seen
    S.clock = x => dead && Math.abs(x - ax) < 1200 ? world.time - Math.max(0, since - .5) : world.time;
    c.save(); c.setTransform(V.dpr, 0, 0, V.dpr, 0, 0); c.translate(X(0), Y(r.y) - .75 * z); c.scale(z, z); c.lineCap = 'round'; c.lineJoin = 'round';
    // the apron lies beyond the runway: a paler strip with a grass verge in between
    const w0 = Math.max(xl, r.x0 + 215), w1 = Math.min(xr, r.x0 + 1500);
    if (w1 > w0) { rect(c, night ? '#39434b' : '#8a969b', w0, -.06, w1 - w0, .5); rect(c, night ? '#525d65' : '#a9b3b6', w0, -.06, w1 - w0, .07); rect(c, night ? '#1f3128' : '#5f7d3f', w0, .42, w1 - w0, .33); } // stops at the runway edge, .75 down
    if (r.name === 'ALFA') {
      sendOff(S, r.x0 + 281); gate(S, r.x0 + 318, 0); baggage(S, r.x0 + 370, r.x0 + 600); fence(S, r.x0 + 233); workshop(S, r.x0 + 640);
      gate(S, r.x0 + 1010, 1); fence(S, r.x0 + 940); sock(S, r.x0 + 291); sock(S, r.x0 + 1400);
    } else { gate(S, r.x0 + 420, 2); fence(S, r.x0 + 330); workshop(S, r.x0 + 620); baggage(S, r.x0 + 472, r.x0 + 600); sock(S, r.x0 + 300); }
    c.restore();
  }
}

// ---- people
const Q = { ear: L => { const R = stand(L, 0, 0); R.ua = [1.25, 1.35]; R.fa = [2.75, 2.85]; R.fl = [.9, .9]; R.sp = .16; R.nk = .12; return plant(R, L); } };
// One person at x doing R, unless something worse is going on.
function person(S, id, x, R, o = {}) {
  if (!S.people || !S.seen(x - 3, x + 3)) return;
  const { c, ac, t } = S, L = look(id), h = hash(x * 3.3 + 7), y = o.y || 0;
  let face = o.face ?? 1, mood = o.mood ?? 0;
  if (S.dead) {
    // the danger is the wreck wherever it has slid to, not only the spot where it first hit
    const at = clamp(x, Math.min(S.ax, ac.cx), Math.max(S.ax, ac.cx)), d = x - at || x - S.ax, far = Math.abs(x - at);
    const s = S.since - .25 - .7 * h - far / 340 - Math.max(0, Math.abs(x - S.ax) - 260) / 45 * (far < 260);
    if (far < 260 && s > 0) {
      // duck, run, look back
      const away = Math.sign(d) || 1, goal = (45 + 50 * h) * (1 - far / 400), v = (L.old ? 2.4 : L.kid ? 3.2 : 3.9) * (.85 + .3 * h), g = styleFor(L, { hurry: 1 }), run = Math.max(0, s - .9), dist = Math.min(goal, Math.max(0, v * (run - .35 * (1 - Math.exp(-run / .35)))));
      const W = gait(L, dist / (strideLen(L, g) * SIZE), g); mood = 1; y && (o = { ...o, y: y * (1 - smooth(s / .9)) });
      if (s < .9) { R = lerpRig(R, crouch(L, t), smooth(s / .3)); R.ua = [1.6, 1.7]; R.fa = [3, 3.1]; face = -away; }
      else if (dist < goal - .05) { R = lerpRig(crouch(L, t), W, smooth(run / .5)); face = away; x += away * dist; }
      else { x += away * goal; const q = run - goal / v; R = q < .5 ? lerpRig(W, stand(L, t, 6), smooth(q * 2)) : q < 5 ? stand(L, t, 6) : stand(L, t, [2, 4, 1, 0, 2][Math.floor(h * 5)]); face = -away; }
      o.prop = null;
    } else if (far < 900 && s > .5) { face = d > 0 ? -1 : 1; mood = 1; R = stand(L, t, [0, 2, 4, 3][Math.floor(h * 4)]); if (h > .8) { R.ua[1] = 1.5; R.fa[1] = 1.55; } o.prop = null; }
  } else if (ac && !o.busy && Math.abs(ac.cx - x) < 90 && ac.cy - S.y < 45 && ac.V > 28) {
    // it goes past close and loud: hands over the ears unless they wear defenders, heads follow it
    face = ac.cx > x ? 1 : -1; const k = smooth((90 - Math.abs(ac.cx - x)) / 35);
    if (!L.ears && ac.engines.some(e => e.n > .5) && hash(x) > .35) { R = lerpRig(R, Q.ear(L), k); o.prop = null; } else R.nk -= .2 * k;
  }
  if (!S.seen(x - 1.5, x + 1.5)) return;
  c.save(); c.translate(x, -(o.y || 0)); c.fillStyle = 'rgba(0,0,0,.2)'; if (!o.y) { c.beginPath(); c.ellipse(0, .03, .34, .05, 0, 0, TAU); c.fill(); }
  const q = glide(S.ac || S.world || person, 'a' + id + (o.key ?? ''), { x, y: 0, rot: 0, face, R }, t, [x, 0]); R = q.R; face = q.face;
  const P = figure(c, L, R, SIZE, face, { t: t + h * 9, mood, eyes: Math.sin(t * 1.3 + L.phase * 3) > .985 ? 0 : 1 });
  if (o.prop) { const k = SIZE * L.h; c.scale(face, 1); o.prop(c, (i, dx = 0, dy = 0) => [P.w[i][0] * k + dx, P.w[i][1] * k + dy]); }
  c.restore();
}
const rect = (c, col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
const disc = (c, col, x, y, r) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); };
const wheel = (c, x, r, turn = 0) => { disc(c, '#1c2125', x, -r, r); disc(c, '#97a2a8', x, -r, r * .5); c.strokeStyle = '#59646b'; c.lineWidth = r * .14; c.beginPath(); for (let k = 0; k < 3; k++) { const a = turn / r + k * TAU / 6; c.moveTo(x - Math.cos(a) * r * .45, -r - Math.sin(a) * r * .45); c.lineTo(x + Math.cos(a) * r * .45, -r + Math.sin(a) * r * .45); } c.stroke(); };
const CASES = ['#8c2f3b', '#2f5b7c', '#3d4b57', '#b8842f', '#2f5b48', '#6b4f7a', '#24262b'];
function bag(c, x, y, k, s = 1) {
  const col = CASES[Math.floor(hash(k * 3.7) * CASES.length)], w = (.5 + .22 * hash(k)) * s, h = (.3 + .12 * hash(k * 5)) * s;
  rect(c, col, x - w / 2, y - h, w, h); rect(c, 'rgba(255,255,255,.18)', x - w / 2, y - h, w, .04); rect(c, 'rgba(0,0,0,.3)', x - w * .28, y - h, .035, h); rect(c, 'rgba(0,0,0,.3)', x + w * .22, y - h, .035, h); rect(c, '#1b1e22', x - .07, y - h - .045, .14, .035);
}

// Sent off by the marshaller: wands beckon while you are parked, a wave as you roll away.
function sendOff(S, x) {
  if (!S.seen(x - 8, x + 14)) return;
  const { ac, t } = S, rolling = ac && !ac.dead && ac.cx > x - 140, V = rolling ? Math.abs(ac.cvx) : 99, L = look('ramp3'), R = stand(L, t, 0), s = Math.sin(t * 3.4);
  if (V < 1.5) { R.ua = [2.2 + .3 * s, 2.3 + .3 * s]; R.fa = [2.7 + .75 * s, 2.8 + .75 * s]; } else if (V < 40) { R.ua[1] = 2.65 + .2 * Math.sin(t * 8); R.fa[1] = R.ua[1] + .3 + .3 * Math.sin(t * 8); R.nk = -.1; }
  person(S, 'ramp3', x, R, { face: -1, mood: 5, busy: V < 40, prop: (c, w) => { for (const i of [0, 1]) { const [a, b] = w(i); c.strokeStyle = '#ff7a2d'; c.lineWidth = .07; c.beginPath(); c.moveTo(a, b); c.lineTo(a + .12, b - .42); c.stroke(); if (S.night) disc(c, 'rgba(255,130,50,.25)', a + .08, b - .25, .38); } } });
  // a colleague with the wheel chocks over the shoulder, and one on the headset
  const L2 = look('ramp1'), R2 = stand(L2, t, V < 1.5 ? 4 : 5); person(S, 'ramp1', x + 2.6, R2, { face: -1, busy: V < 40 });
  const L3 = look('ramp6'), R3 = stand(L3, t, 0); R3.ua[1] = .5; R3.fa[1] = 1.5; person(S, 'ramp6', x + 4.4, R3, { face: -1, prop: (c, w) => { const [a, b] = w(1); rect(c, '#f2c230', a - .1, b - .02, .34, .14); rect(c, '#f2c230', a - .1, b + .16, .34, .14); } });
}

const LIVERY = [['#e8ecef', '#7a2f5b', '#c9577f'], ['#f2efe6', '#2f6a4a', '#7fb069'], ['#e8ecef', '#c2612c', '#e8a13c']];
// A parked airliner with stairs and a boarding queue at the front, hold loading at the back, fuel under the wing.
function gate(S, x, k) {
  if (!S.seen(x - 20, x + 34)) return;
  const { c, night } = S, t = S.clock(x), [body, dark, light] = LIVERY[k];
  c.save(); c.translate(x, 0);
  // aircraft, nose to the right
  c.fillStyle = 'rgba(0,0,0,.18)'; c.beginPath(); c.ellipse(4, .05, 17, .16, 0, 0, TAU); c.fill();
  for (const [wx, r] of [[1.5, .52], [2.7, .52], [16.4, .38]]) { rect(c, '#8f9aa1', wx - .09, -2.1, .18, 1.6); wheel(c, wx, r); }
  c.fillStyle = dark; c.beginPath(); c.moveTo(-12.6, -4.2); c.lineTo(-15.6, -9.6); c.lineTo(-13.3, -9.6); c.lineTo(-8, -4.6); c.fill();
  c.fillStyle = light; c.beginPath(); c.moveTo(-14.2, -7.2); c.lineTo(-15.6, -9.6); c.lineTo(-13.3, -9.6); c.lineTo(-11.2, -7.6); c.fill();
  const g = c.createLinearGradient(0, -5, 0, -1.7); g.addColorStop(0, night ? '#8b949d' : '#ffffff'); g.addColorStop(.55, night ? '#6d7680' : body); g.addColorStop(1, night ? '#3c444d' : '#98a3ab');
  c.fillStyle = g; c.beginPath(); c.moveTo(-15, -4.5); c.lineTo(-8, -4.85); c.lineTo(15.5, -4.85); c.bezierCurveTo(18, -4.8, 19.6, -3.6, 19.6, -3); c.bezierCurveTo(19.4, -2.1, 17.5, -1.75, 15, -1.75); c.lineTo(-6, -1.75); c.bezierCurveTo(-10, -1.8, -13.6, -3.4, -15, -4.5); c.fill();
  c.strokeStyle = dark; c.lineWidth = .16; c.beginPath(); c.moveTo(-11.4, -2.85); c.lineTo(19.2, -2.85); c.stroke();
  for (let i = 0; i < 21; i++) { const wx = -8.4 + i * 1.04; if (Math.abs(wx - 14) < .5) continue; c.fillStyle = night ? (hash(i + k) > .3 ? '#ffdf9c' : '#3a4652') : '#2c4052'; c.beginPath(); c.roundRect(wx, -3.95, .34, .5, .12); c.fill(); }
  c.fillStyle = '#1b2833'; c.beginPath(); c.moveTo(17.1, -4.25); c.lineTo(18.4, -3.95); c.lineTo(18.7, -3.5); c.lineTo(17.1, -3.6); c.fill();
  // open door, hold hatch, wing and engine
  rect(c, '#1a2630', 13.6, -4.25, .95, 1.95); rect(c, night ? '#ffd890' : '#6f5a48', 13.68, -4.18, .8, 1.82); rect(c, '#232c33', -5.4, -2.75, 1.7, 1.0);
  c.fillStyle = '#7f8a92'; c.beginPath(); c.moveTo(-1.4, -2.35); c.lineTo(5.6, -2.5); c.lineTo(3.6, -1.95); c.lineTo(-3, -2.05); c.fill();
  c.fillStyle = dark; c.beginPath(); c.roundRect(3.3, -2.05, 3.1, 1.25, .5); c.fill(); rect(c, '#c4ccd1', 6.1, -2.02, .3, 1.18); rect(c, '#20272d', 6.28, -1.9, .16, .95);
  c.restore();

  // stairs truck at the front door
  c.save(); c.translate(x + 14.1, 0);
  c.strokeStyle = '#b9c3c8'; c.lineWidth = .16; c.beginPath(); c.moveTo(.6, -2.2); c.lineTo(6.6, -.25); c.stroke();
  for (let i = 0; i < 11; i++) rect(c, '#dfe5e7', .7 + i * .55, -2.22 + i * .185, .5, .07);
  rect(c, '#8f9aa1', -.4, -2.28, 1.2, .1); rect(c, '#727d84', .2, -2.2, .1, 2.1); rect(c, '#727d84', 3.2, -1.3, .1, 1.2); wheel(c, .6, .26); wheel(c, 3.6, .26);
  c.restore();
  // a line of passengers with their bags: across the apron, up the steps, in at the door
  const n = S.quality ? 11 : 6, gap = 2.35, total = n * gap, v = .72, foot = x + 20.6, top = x + 14.6;
  for (let i = 0; i < n; i++) {
    const s = t * v + i * gap, q = s % total, trip = Math.floor(s / total), id = 200 + k * 60 + (trip * n + i) % 47;
    const L = look(id), px = x + 34 - q; if (px < top) continue;
    const up = px < foot ? (foot - px) / (foot - top) : 0, hy = 2.22 * clamp(up, 0, 1), G0 = styleFor(L), R = gait(L, s / (strideLen(L, G0) * SIZE), G0), wheels = !L.kid && hash(id * 1.3) > .45;
    if (up) { R.th = R.th.map(a => a + Math.max(0, a) * .7); R.sp += .1; plant(R, L); R.ua[0] = 1.05; R.fa[0] = 1.35; }
    if (wheels) { R.ua[1] = -.55; R.fa[1] = -.45; } else if (hash(id * 2.9) > .7) { R.ua[1] = .55; R.fa[1] = 1.95; R.nk = .3; }
    person(S, id, px, R, { face: -1, y: hy, prop: wheels ? (c, w) => { const [a, b] = w(1); c.strokeStyle = '#30363b'; c.lineWidth = .03; c.beginPath(); c.moveTo(a, b); c.lineTo(a - .22, up ? -.1 : -.62); c.stroke(); c.save(); c.translate(a - .3, up ? .3 : -.04); c.rotate(.28); rect(c, CASES[id % CASES.length], -.17, -.6, .34, .56); rect(c, 'rgba(255,255,255,.2)', -.17, -.6, .05, .56); disc(c, '#16191c', -.1, 0, .05); disc(c, '#16191c', .1, 0, .05); c.restore(); } : null });
  }
  // agent at the foot of the stairs checking passes
  { const L = look('purser'), u = Math.max(0, Math.sin(t * 1.9)), R = stand(L, t, 0); R.ua = [.55, .5 + .5 * u]; R.fa = [1.6, 1.5]; person(S, 'purser', foot + .9 - 1.6, R, { face: 1, mood: 5, prop: (c, w) => { const [a, b] = w(0); rect(c, '#24303a', a - .03, b - .16, .15, .2); } }); }

  // belt loader and two handlers
  c.save(); c.translate(x - 5, 0);
  rect(c, '#d9a63a', -4.6, -.85, 3.2, .45); rect(c, '#2d3439', -4.5, -1.45, .7, .6); wheel(c, -4.1, .3); wheel(c, -1.9, .3);
  c.strokeStyle = '#2b3136'; c.lineWidth = .24; c.beginPath(); c.moveTo(-5.2, -.95); c.lineTo(.2, -2.0); c.stroke(); c.strokeStyle = '#d9a63a'; c.lineWidth = .07; c.beginPath(); c.moveTo(-5.2, -.82); c.lineTo(.2, -1.87); c.stroke();
  for (let i = 0; i < 3; i++) { const q = (t * .55 + i * 1.8) % 5.4; c.save(); c.translate(-5.2 + q, -1.07 - q * .194); c.rotate(-.192); bag(c, 0, 0, Math.floor((t * .55 + i * 1.8) / 5.4) * 3 + i); c.restore(); }
  c.restore();
  {
    // bend to the cart, lift, turn, set down on the belt: one bag every 3.3 seconds
    const ph = (t * .55 / 1.8 + .02) % 1, L = look('ramp1'), low = stand(L, t, 0), R0 = crouch(L, t); R0.sp = .85; R0.ua = [.9, 1]; R0.fa = [.7, .8]; plant(R0, L);
    low.ua = [1.0, 1.1]; low.fa = [1.4, 1.5]; low.sp = -.06; const place = stand(L, t, 0); place.ua = [1.35, 1.45]; place.fa = [1.5, 1.6]; place.sp = .22;
    const R = ph < .3 ? lerpRig(place, R0, smooth(ph / .3)) : ph < .6 ? lerpRig(R0, low, smooth((ph - .3) / .3)) : lerpRig(low, place, smooth((ph - .6) / .3)), face = ph > .1 && ph < .45 ? -1 : 1;
    plant(R, L); person(S, 'ramp4', x - 11.1, R, { face, prop: ph > .3 && ph < .93 ? (c, w) => { const [a, b] = w(1); bag(c, a + .1, b + .14, Math.floor(t * .55 / 1.8) + 5); } : null });
    cart(c, x - 13.4, t, 4, 0);
  }
  { const L = look('ramp7'), u = (t * .55 / 1.8 + .5) % 1, R = kneel(L, t, 0); R.ua[1] = 1.2 - .8 * smooth(u * 1.6); R.fa[1] = 1.5; person(S, 'ramp7', x - 4.5, R, { y: 1.85, face: -1 }); }

  // fuel truck, hose to the wing, and the fueller reading the meter
  c.save(); c.translate(x + 5.2, 0);
  rect(c, '#e6eaec', 1.2, -2.0, 4.3, 1.4); c.fillStyle = '#f4f6f7'; c.beginPath(); c.roundRect(1.2, -2.15, 4.3, 1.45, .5); c.fill(); rect(c, '#d8433a', 1.3, -1.5, 4.1, .18); rect(c, '#3b6ea5', 5.6, -1.9, 1.3, 1.45); rect(c, '#1d2a35', 6.1, -1.75, .7, .6); rect(c, '#2d3439', 1.1, -.62, 5.8, .2); wheel(c, 2, .38); wheel(c, 6.1, .38);
  disc(c, Math.sin(t * 6) > .3 ? '#ffb43a' : '#8a5a1a', 6.2, -2.0, .1);
  c.strokeStyle = '#1b1f23'; c.lineWidth = .09; c.beginPath(); c.moveTo(1.2, -.9); c.bezierCurveTo(.2, .1, -.9, .1, -1.2, -2.0); c.stroke(); c.restore();
  { const L = look('ramp5'), R = stand(L, t, 0), u = Math.sin(t * .7) > .2; R.ua = [.6, u ? .75 : 2.5]; R.fa = [1.7, u ? 1.7 : 2.7]; R.nk = u ? .28 : -.35; person(S, 'ramp5', x + 5.1, R, { face: -1, prop: u ? (c, w) => { const [a, b] = w(0); rect(c, '#e9e4d6', a - .02, b - .2, .2, .26); rect(c, '#6b4a33', a - .04, b - .22, .24, .04); } : null }); }
  // floodlight over the stand
  mast(S, x + 24.5);
}
function cart(c, x, t, k, turn) {
  rect(c, '#51606a', x - 1.35, -.62, 2.7, .12); rect(c, '#3b474f', x - 1.35, -1.95, .06, 1.35); rect(c, '#3b474f', x + 1.29, -1.95, .06, 1.35); rect(c, '#c9d2d6', x - 1.42, -2.02, 2.84, .1);
  for (let i = 0; i < 6; i++) bag(c, x - .95 + (i % 3) * .9, i < 3 ? -.62 : -1.02, k * 7 + i, 1.15);
  wheel(c, x - .95, .22, turn); wheel(c, x + .95, .22, turn);
}
// A tug with three carts, out and back between the stands, stopping at each end.
function baggage(S, x0, x1) {
  const t = S.clock((x0 + x1) / 2), L = x1 - x0, T = L / 5.2, P = 2 * (T + 9), q = t % P;
  const leg = u => L * (u < 0 ? 0 : u > T ? 1 : smooth(u / T) * .35 + u / T * .65), out = q < T + 9, d = out ? leg(q) : L - leg(q - T - 9), x = x0 + d, f = out ? 1 : -1;
  if (!S.seen(x - 14, x + 14)) return;
  const { c } = S; c.save(); c.translate(x, 0); c.scale(f, 1);
  for (let i = 0; i < 3; i++) { rect(c, '#2d3439', -2.6 - i * 3.1, -.5, .7, .06); cart(c, -4 - i * 3.1, t, i, d); }
  rect(c, '#e0a93a', -1.6, -1.0, 2.9, .62); rect(c, '#b8842f', -1.6, -.5, 2.9, .12); rect(c, '#2d3439', -1.2, -1.45, .14, .5); rect(c, '#2d3439', .4, -1.6, .06, .62); wheel(c, -1, .33, d); wheel(c, .85, .33, d); disc(c, Math.sin(t * 7) > 0 ? '#ffb43a' : '#8a5a1a', 1.1, -1.08, .09); rect(c, '#fff3c4', 1.26, -.86, .08, .16);
  c.restore();
  const dr = look('ramp2'), R = crouch(dr, t); R.th = [1.5, 1.42]; R.sn = [.35, .3]; R.ft = [-.3, -.3]; R.sp = .02; R.ua = [.9, .95]; R.fa = [1.35, 1.4]; R.nk = .04 * Math.sin(t); R.x = 0; R.y = -.42;
  person(S, 'ramp2', x - .75 * f, R, { y: .48, face: f, busy: true });
}
// People at the fence: a camera, binoculars, a child jumping up and down.
function fence(S, x) {
  if (!S.seen(x - 10, x + 16)) return;
  const { c, t, ac } = S, near = ac && !ac.dead && Math.abs(ac.cx - x) < 260, face = ac && ac.cx < x ? -1 : 1, rise = near ? clamp((ac.cy - S.y) / Math.max(30, Math.abs(ac.cx - x)), 0, 1) : 0;
  const pose = (id, fn) => { const L = look(id), R = stand(L, t, 0); fn(R, L); return R; };
  const eye = (c, w, len) => { const [a, b] = w(1); rect(c, '#1b1e22', a - .1, b - .1, .16, .12); rect(c, '#2d3338', a + .04, b - .085, len, .09); };
  person(S, 301, x, pose(301, R => { R.ua = [1.15, 1.25]; R.fa = [2.45, 2.55]; R.nk = -.3 * rise; R.sp = -.05 - .1 * rise; }), { face, prop: (c, w) => eye(c, w, .3) });
  person(S, 317, x + 2.1, pose(317, R => { if (near) { R.ua[1] = 1.75 + .5 * rise + .05 * Math.sin(t * 2); R.fa[1] = R.ua[1] + .05; R.nk = -.35 * rise; } else { R.ua = [.42, .36]; R.fa = [1.75, 1.7]; R.fl = [.5, .55]; } }), { face, mood: 5 });
  const kid = [...Array(40).keys()].map(i => 330 + i).find(i => look(i).kid) ?? 330, j = near ? Math.abs(Math.sin(t * 5.2)) : 0;
  person(S, kid, x + 3.1, pose(kid, (R, L) => { if (near) { const w = Math.sin(t * 10); R.ua = [2.6 + .2 * w, 2.7 - .2 * w]; R.fa = [2.8 + .3 * w, 2.9 - .3 * w]; R.th = [.25 * j, -.1 * j]; R.sn = [-.35 * j, -.5 * j]; } }), { face, mood: 5, y: .2 * j * j, busy: true });
  person(S, 324, x + 5.4, pose(324, R => { const up = near || Math.sin(t * .3) > 0; if (up) { R.ua = [1.2, 1.3]; R.fa = [2.55, 2.65]; R.nk = -.25 * rise; } else { R.ua = [.3, .5]; R.fa = [1.2, 1.6]; } }), { face, prop: near || Math.sin(t * .3) > 0 ? (c, w) => eye(c, w, .1) : null });
  c.strokeStyle = S.night ? '#4d5a62' : '#8b989f'; c.lineWidth = .05; c.beginPath(); for (let i = -4; i < 7; i++) { c.moveTo(x + i * 1.7, 0); c.lineTo(x + i * 1.7, -1.15); } c.moveTo(x - 7, -1.12); c.lineTo(x + 10.2, -1.12); c.moveTo(x - 7, -.15); c.lineTo(x + 10.2, -.15); c.stroke();
  if (S.z > 9) { c.strokeStyle = 'rgba(150,164,172,.5)'; c.lineWidth = .018; c.beginPath(); for (let i = 0; i < 58; i++) { const u = x - 7 + i * .3; c.moveTo(u, -.15); c.lineTo(Math.min(u + .97, x + 10.2), -1.12); c.moveTo(Math.min(u + .97, x + 10.2), -.15); c.lineTo(u, -1.12); } c.stroke(); }
}
// A trainer with its cowling off, a mechanic on the steps, one underneath, one with the drawings.
function workshop(S, x) {
  if (!S.seen(x - 8, x + 12)) return;
  const { c, night } = S, t = S.clock(x);
  c.save(); c.translate(x, 0);
  rect(c, '#8f9aa1', -.1, -1.15, .1, .8); wheel(c, 0, .33); rect(c, '#8f9aa1', 2.9, -1.1, .09, .7); wheel(c, 2.95, .27);
  c.fillStyle = night ? '#9aa1a8' : '#f2f4f5'; c.beginPath(); c.moveTo(-4.6, -1.75); c.lineTo(-1, -2.1); c.lineTo(-.5, -2.75); c.lineTo(1.2, -2.75); c.lineTo(2, -2.05); c.lineTo(2.3, -2.0); c.lineTo(2.3, -1.05); c.lineTo(-1, -1.0); c.fill();
  c.fillStyle = '#3b6ea5'; c.beginPath(); c.moveTo(-4.5, -1.75); c.lineTo(-5.1, -3.1); c.lineTo(-4.3, -3.1); c.lineTo(-3.4, -1.85); c.fill(); rect(c, '#3b6ea5', -3.9, -1.62, 6.2, .13); rect(c, '#263743', -.35, -2.65, 1.3, .55); rect(c, '#dfe4e7', -1.3, -2.9, 2.7, .14);
  // bare engine: block, cylinders, pipes
  rect(c, '#4c565d', 2.3, -1.85, .9, .62); for (let i = 0; i < 3; i++) { rect(c, '#9aa5ab', 2.36 + i * .28, -2.0, .2, .16); rect(c, '#6d777d', 2.36 + i * .28, -1.95, .2, .025); } c.strokeStyle = '#b8743a'; c.lineWidth = .05; c.beginPath(); c.moveTo(2.4, -1.35); c.quadraticCurveTo(2.7, -1.1, 3.1, -1.4); c.stroke(); rect(c, '#2b3136', 3.2, -2.6, .1, 1.9); disc(c, '#c9d2d6', 3.27, -1.65, .13);
  // steps, tool chest
  c.strokeStyle = '#d9a63a'; c.lineWidth = .07; c.beginPath(); c.moveTo(3.8, 0); c.lineTo(4.05, -.7); c.lineTo(4.6, -.7); c.lineTo(4.85, 0); c.moveTo(3.9, -.35); c.lineTo(4.75, -.35); c.stroke();
  rect(c, '#b8312a', 6.4, -1.0, 1.1, .85); for (let i = 0; i < 4; i++) rect(c, '#7f211c', 6.45, -.95 + i * .2, 1.0, .03); disc(c, '#1c2125', 6.6, -.07, .07); disc(c, '#1c2125', 7.3, -.07, .07);
  c.restore();
  const w = Math.sin(t * 3.1) * (Math.sin(t * .35) > -.3 ? 1 : 0);
  { const L = look('ramp8'), R = stand(L, t, 0); R.ua = [1.0, 1.2 + .12 * w]; R.fa = [1.5, 1.45 + .4 * w]; R.sp = .16; R.nk = .15; person(S, 'ramp8', x + 4.25, R, { y: .72, face: -1, prop: (c, h) => { const [a, b] = h(1); c.save(); c.translate(a, b); c.rotate(.5 * w); rect(c, '#c9d2d6', 0, -.03, .34, .05); c.restore(); } }); }
  { const L = look('ramp9'), R = crouch(L, t); R.ua = [1.7, 1.9 + .1 * w]; R.fa = [2.1, 2.3 - .2 * w]; R.nk = -.35; person(S, 'ramp9', x + 1.4, R, { face: 1 }); }
  { const L = look('ramp10'), R = stand(L, t, 0), sip = Math.max(0, Math.sin(t * .5)) ** 5; R.ua = [.65, .5 + .6 * sip]; R.fa = [1.65, 1.6 + .9 * sip]; R.nk = .22 - .35 * sip; person(S, 'ramp10', x + 5.7, R, { face: -1, prop: (c, h) => { const [a, b] = h(0), [e, f] = h(1); rect(c, '#dfe8f2', a - .05, b - .22, .3, .26); rect(c, '#f4f1ea', e, f - .1, .08, .1); } }); }
}
function sock(S, x) {
  if (!S.seen(x - 5, x + 5)) return;
  const { c, t, wind } = S, w = clamp(Math.abs(wind) / 12, 0, 1), d = Math.sign(wind) || 1; rect(c, '#c4ccd1', x - .05, -5.2, .1, 5.2);
  let a = (1 - w) * 1.35, px = x, py = -5.05, r = .34;
  for (let i = 0; i < 5; i++) { const b = a + Math.sin(t * (4 + 5 * w) - i * .9) * (.05 + .12 * w), nx = px + Math.cos(b) * .52 * d, ny = py + Math.sin(b) * .52, r2 = r * .86; c.fillStyle = i % 2 ? '#f4f1ea' : '#f26b21'; c.beginPath(); c.moveTo(px, py - r); c.lineTo(nx, ny - r2); c.lineTo(nx, ny + r2); c.lineTo(px, py + r); c.fill(); px = nx; py = ny; r = r2; }
}
function mast(S, x) {
  const { c, night } = S; rect(c, '#6d7880', x - .09, -9, .18, 9); rect(c, '#4d585f', x - .9, -9.25, 1.8, .3);
  if (!night) return;
  c.save(); c.globalCompositeOperation = 'lighter'; const g = c.createLinearGradient(0, -9, 0, 0); g.addColorStop(0, 'rgba(255,236,190,.2)'); g.addColorStop(1, 'rgba(255,236,190,.02)'); c.fillStyle = g; c.beginPath(); c.moveTo(x - .8, -9); c.lineTo(x + .8, -9); c.lineTo(x + 9, 0); c.lineTo(x - 11, 0); c.fill(); c.restore(); rect(c, '#fff3cf', x - .8, -9.0, 1.6, .1);
}
