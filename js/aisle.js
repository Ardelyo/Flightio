// Life in the airliner's aisle: two cabin crew at work, two pilots, and passengers who get up to
// stretch, chat, fetch a bag or find the lavatory. Standing people are not strapped in, so a hard enough jolt throws them about the
// cabin as ragdolls (dolls.js); when it passes they pick themselves up. Everything here is
// plain numbers, so a replay frame is a copy.
import { look, rigPoints, pointsToP, drawBody, stand, gait, styleFor, strideLen, lerpRig, crouch, seated, smooth, hash, plant } from './people.js';
import { toss, bodySize } from './dolls.js';
import { woundsFor } from './evac.js';
import { glide, forget } from './ease.js';
import { seatWounds } from './occupants.js';

export const CREW = 900;            // crew ids start here; passengers use their seat number
export const PILOT = CREW + 2;      // captain, then first officer
const AFT = -13.3, FWD = 11.9, COCKPIT = [14.2, 13.5];      // galley and lavatory at either end, aircraft x
const G = 9.81;

export function boardCrew(a) {
  a.aisle = []; a.crewN = 0;
  if (a.spec.id !== 'meridian') {
    const s = a.seats;
    a.deck = a.layers.fus.filter(c => c.n.length === 4 && c.x1 > Math.min(...s.map(b => b.x0)) - .01 && c.x0 < Math.max(...s.map(b => b.x1)) + .01).sort((p, q) => p.x0 - q.x0);
    return;
  }
  a.crewN = 4;
  a.deck = a.layers.fus.filter(c => c.row === 1 && c.x1 > AFT - .4 && c.x0 < COCKPIT[0]).sort((p, q) => p.x0 - q.x0);
  // a flight that begins low and fast begins with the crew strapped in
  const n0 = a.nodes[0], low = Math.hypot(n0.vx, n0.vy) > 9 && n0.y - Math.max(0, a.world.height(n0.x)) < 250;
  for (const i of [0, 1]) a.aisle.push({ ...walker(CREW + i, i ? FWD : AFT, i ? -1 : 1), st: low ? 'belt' : 'idle' });
  for (const i of [0, 1]) a.aisle.push({ ...walker(PILOT + i, COCKPIT[i], 1), st: 'fly' });
  a.nextWalk = 8; a.nextBreak = 45;
}
const walker = (id, u, face) => ({ id, u, face, st: 'idle', t: 0, dist: 0, v: 0, stop: null, home: u, sway: 0, from: null });
export const isCrew = id => id >= CREW;

// Floor point, floor direction and cabin height at aircraft x. Null where the cabin is gone.
export function deckAt(a, u) {
  const b = a.deck?.find(c => u >= c.x0 && u <= c.x1);
  if (!b || b.dead) return null;
  const [l, r, tr, tl] = b.n, f = (u - b.x0) / (b.x1 - b.x0), w = Math.hypot(r.x - l.x, r.y - l.y) || 1;
  return { bay: b, x: l.x + (r.x - l.x) * f, y: l.y + (r.y - l.y) * f, ux: (r.x - l.x) / w, uy: (r.y - l.y) / w,
    vx: l.vx + (r.vx - l.vx) * f, vy: l.vy + (r.vy - l.vy) * f, h: (Math.hypot(tl.x - l.x, tl.y - l.y) + Math.hypot(tr.x - r.x, tr.y - r.y)) / 2 };
}
const rowOf = (a, u) => { let best = 0; a.seats.forEach((s, i) => { if (Math.abs(s.lx - u) < Math.abs(a.seats[best].lx - u)) best = i; }); return best; };

// What the crew should be doing now.
function duty(a) {
  const R = a.rigs, scared = R.some((r, i) => !a.seats[i].dead && r.alert > .3);
  if (a.dead) return 'strap';
  if (scared || a.stall || a.breachT != null) return 'strap';
  if (!a.airborne) return a.V < 9 ? 'demo' : 'strap';
  if (a.agl < 250 || a.vs < -9) return 'strap';
  return 'serve';
}

export function stepAisle(a, dt) {
  if (!a.aisle?.length) return;
  const job = duty(a);
  // now and then someone gets up while it is calm
  if (job === 'serve' && a.t > a.nextWalk) {
    a.nextWalk = a.t + 7 + 9 * hash(a.t);
    const i = Math.floor(hash(a.t * 1.7) * a.seats.length), r = a.rigs[i], L = look(i);
    if (!r.out && !r.fatal && r.calm > 9 && !L.kid && r.act !== 2 && !a.aisle.some(w => w.id === i) && a.aisle.length < 4 + (a.crewN || 0)) {
      const w = walker(i, seatOf(a, i), 1), q = hash(a.t * 2.9 + i);
      // what for: the lavatory, a word with someone, something from the locker, or just the legs
      w.st = 'rise'; w.why = q < .35 ? 'lav' : q < .6 ? 'chat' : q < .78 ? 'locker' : 'stretch';
      const row = Math.max(0, Math.min(a.seats.length - 1, i + (hash(a.t) < .5 ? -1 : 1) * (3 + Math.floor(5 * hash(a.t * 3)))));
      w.stop = w.why === 'lav' ? (i > 9 ? FWD : AFT) : w.why === 'locker' ? w.u : seatOf(a, row) + .5; a.aisle.push(w);
    }
  }
  // the first officer goes back for a break in a long cruise; the captain stays at the controls
  if (job === 'serve' && a.t > a.nextBreak) {
    a.nextBreak = a.t + 90; const w = a.aisle.find(v => v.id === PILOT + 1);
    if (w?.st === 'fly') { w.stop = FWD; w.why = 'lav'; go(w, 'rise'); }
  }
  for (const w of [...a.aisle]) {
    const D = deckAt(a, w.u), crew = isCrew(w.id), L = look(w.id);
    w.t += dt;
    if (!D) { drop(a, w, null); continue; }
    const strapped = w.st === 'belt' || w.st === 'fly', rig = a.rigs[rowOf(a, w.u)];
    // crew in their own seats take the load of their own piece of floor
    const lp = Math.min(1, dt / .035), ax = w.vx == null ? 0 : (D.vx - w.vx) / dt, ay = w.vx == null ? 0 : (D.vy - w.vy) / dt;
    w.vx = D.vx; w.vy = D.vy; w.gF = (w.gF || 0) + (ax * D.ux + ay * D.uy - (w.gF || 0)) * lp; w.gD = (w.gD || 0) + (ay * D.ux - ax * D.uy - (w.gD || 0)) * lp;
    if (strapped) {
      const gf = Math.abs(w.gF) / G, gd = Math.abs(w.gD) / G, g = Math.hypot(gf, gd);
      if (gf > 45 || gd > 25 || g > 50) w.fatal = true;
      if (a.dead) w.hurt = Math.min(1, Math.max(w.hurt || 0, (g - 14) / 28, (D.bay.crumple || 0) * 3));
    }
    // a jolt: the load beyond 1 g over the last few hundredths of a second
    const load = Math.hypot(rig.gF || 0, rig.gD || 0) / G;
    w.sway += (Math.min(1, Math.max(0, load - .12) * 1.6) - w.sway) * Math.min(1, dt * (load > .3 ? 14 : 2));
    if (!strapped && w.st !== 'lav' && load > (a.dead && Math.hypot(D.vx, D.vy) < 2 ? 4 : 1.35)) { drop(a, w, D); continue; }
    if (w.st === 'up') { if (w.t > 2.6) { w.st = 'idle'; w.t = 0; w.from = null; } else continue; }
    if (w.fatal) continue;
    if (w.id >= PILOT) { if (w.st !== 'fly' && paxStep(a, w, job, L, dt)) go(w, 'fly'); }
    else if (crew) crewStep(a, w, job, L, dt);
    else if (paxStep(a, w, job, L, dt)) { a.aisle.splice(a.aisle.indexOf(w), 1); a.mood[w.id] = 0; }
  }
  for (const w of a.aisle) if (!isCrew(w.id)) a.mood[w.id] = 9;
}

// Walk towards x at up to v m/s; true on arrival. People stop to steady themselves when it shakes.
function walk(a, w, goal, vmax, dt) {
  const d = goal - w.u, want = Math.abs(d) < .06 || w.sway > .45 ? 0 : Math.min(vmax, .25 + Math.abs(d) * 1.6);
  w.v += (want - w.v) * Math.min(1, dt * 5);
  if (Math.abs(d) < .06) { w.v = 0; return true; }
  const to = w.u + Math.sign(d) * Math.min(Math.abs(d), w.v * dt);
  if (w.v > .05) w.face = Math.sign(d);
  if (!deckAt(a, to)) { w.v = 0; return true; }
  w.dist += Math.abs(to - w.u); w.u = to;
  return false;
}
const go = (w, st) => { if (w.st !== st) { w.st = st; w.t = 0; } };

function crewStep(a, w, job, L, dt) {
  const k = w.id - CREW;
  if (w.st === 'belt' && job !== 'strap') { if (w.t < 3) return; go(w, 'idle'); }
  if (job === 'strap') {
    if (w.st === 'belt') return;
    if (walk(a, w, w.home, a.dead ? 1.2 : 2.3, dt)) { w.face = k ? -1 : 1; go(w, 'belt'); } else go(w, 'walk');
    return;
  }
  if (job === 'demo') {
    // the safety demonstration before take-off, one at each end of the cabin
    if (walk(a, w, k ? 9.6 : -2.8, 1.1, dt)) { w.face = 1; go(w, 'demo'); } else go(w, 'walk');
    return;
  }
  // cruise: one pushes the trolley row by row, the other checks belts and tidies lockers
  if (w.stop == null) { w.stop = k ? 17 : 1; w.dir = k ? -1 : 1; }
  if (w.st === 'serve' || w.st === 'check' || w.st === 'locker') {
    if (w.t < (w.st === 'serve' ? 4.6 : 2.6)) return;
    w.stop += w.dir * (k ? 3 : 2);
    if (w.stop >= a.seats.length) { w.dir = -1; w.stop = a.seats.length - 1; }
    if (w.stop < 0) { w.dir = 1; w.stop = 0; }
  }
  const s = a.seats[w.stop];
  if (walk(a, w, s.lx + (k ? .1 : -.62 * w.dir), k ? .95 : .55, dt)) {
    w.face = k ? (hash(w.stop) > .5 ? 1 : -1) : w.dir;
    go(w, k ? (hash(w.stop * 3.1 + Math.floor(a.t / 60)) > .6 ? 'locker' : 'check') : 'serve');
  } else go(w, k ? 'walk' : 'push');
}

const STAY = { lav: 9, chat: 9, locker: 2.6, stretch: 6 };
const seatOf = (a, i) => a.seats[i].x0 + (a.seats[i].x1 - a.seats[i].x0) * .38;
// Returns true once back in the seat.
function paxStep(a, w, job, L, dt) {
  const hurry = job !== 'serve', home = w.home;
  if (w.st === 'rise') { if (w.t > 1.3) go(w, 'walk'); return false; }
  if (w.st === 'sit') return w.t > 1.2;
  if (STAY[w.st]) { if (w.t > (hurry ? .4 : STAY[w.st])) { w.stop = null; go(w, 'walk'); } return false; }
  if (hurry) w.stop = null;
  if (w.stop != null) { if (walk(a, w, w.stop, L.old ? .55 : .85, dt)) go(w, w.why || 'lav'); else go(w, 'walk'); }
  else if (walk(a, w, home, hurry ? 1.9 : L.old ? .55 : .85, dt)) { w.face = 1; go(w, 'sit'); } else go(w, 'walk');
  return false;
}

// Thrown off their feet, or out through a break in the hull.
function drop(a, w, D) {
  a.aisle.splice(a.aisle.indexOf(w), 1);
  if (w.st === 'lav' && !D) w.st = 'idle';
  const S = bodySize(a) * look(w.id).h;
  let F = D;
  if (!F) {
    const b = a.deck.find(c => w.u >= c.x0 && w.u <= c.x1) ?? a.deck[0], [l, r] = b.n, len = Math.hypot(r.x - l.x, r.y - l.y) || 1;
    F = { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2, ux: (r.x - l.x) / len, uy: (r.y - l.y) / len, vx: (l.vx + r.vx) / 2, vy: (l.vy + r.vy) / 2 };
  }
  const pts = local(a, w).map(([x, y]) => [F.x + F.ux * S * x * w.face + F.uy * S * y, F.y + F.uy * S * x * w.face - F.ux * S * y]);
  const d = toss(a, w.id, pts, [F.vx, F.vy], w.face, !!D, w.fatal);
  d.home = w.home;
  if (!isCrew(w.id)) { a.rigs[w.id].out = true; a.mood[w.id] = 7; }
}

// Back on their feet: called by dolls.js when a body in the cabin comes to rest in flight.
export function pickUp(a, d) {
  const [px, py] = d.pts[0];
  let u = null, D = null;
  for (const b of a.deck) {
    if (b.dead) continue;
    const [l, r] = b.n, w2 = (r.x - l.x) ** 2 + (r.y - l.y) ** 2, f = ((px - l.x) * (r.x - l.x) + (py - l.y) * (r.y - l.y)) / w2;
    if (f >= 0 && f <= 1) { u = b.x0 + f * (b.x1 - b.x0); D = deckAt(a, u); }
  }
  if (!D) return false;
  const w = walker(d.id, u, d.face), S = d.S;
  w.home = d.home ?? u; w.st = 'up'; w.wounds = d.wounds;
  w.from = d.pts.map(([x, y]) => { const dx = x - D.x, dy = y - D.y; return [(dx * D.ux + dy * D.uy) / S * d.face, -(dy * D.ux - dx * D.uy) / S]; });
  a.aisle.push(w);
  if (!isCrew(d.id)) { a.rigs[d.id].out = false; a.rigs[d.id].fatal = false; a.mood[d.id] = 9; }
  return true;
}

// ---- poses
const REST = [-.05, .05, .24, .99, .3, .9, .02, .1, .07, .05];
function pose(a, w) {
  const L = look(w.id), t = a.t, k = w.id % 2;
  let R;
  switch (w.st) {
    case 'walk': case 'push': {
      const g = styleFor(L, { hurry: w.v > 1.5, carry: w.st === 'push', limp: w.wounds?.length ? .5 : 0 });
      const step = strideLen(L, g) * bodySize(a), W = gait(L, w.dist / step, g);
      R = lerpRig(stand(L, t, 0), W, smooth(w.v / .35));
      if (w.st === 'push') { R.ua = [1.0, 1.08]; R.fa = [1.5, 1.55]; R.sp += .08; }
      break;
    }
    case 'serve': {
      // take a cup from the trolley, lean over and hand it across, smile, straighten up
      const u = w.t / 4.6, reach = smooth((u - .3) / .2) * (1 - smooth((u - .68) / .15)), take = smooth(u / .12) * (1 - smooth((u - .2) / .1));
      R = stand(L, t, 0); R.sp += .3 * reach + .16 * take; R.nk += .15 * take - .1 * reach;
      R.ua[1] = .5 + .85 * reach + .25 * take; R.fa[1] = 1.45 + .2 * reach - .35 * take; R.ua[0] = .7; R.fa[0] = 1.5; break;
    }
    case 'check': { const u = smooth(w.t / .5) * (1 - smooth((w.t - 2) / .5)); R = stand(L, t, 0); R.sp += .42 * u; R.nk += .22 * u; R.ua[1] = .1 + .75 * u; R.fa[1] = .3 + .6 * u; R.ua[0] = -.2 * u; R.fa[0] = .5; break; }
    case 'locker': { const u = smooth(w.t / .5) * (1 - smooth((w.t - 2) / .5)); R = stand(L, t, 0); R.nk -= .3 * u; R.sp -= .05 * u; for (const i of [0, 1]) { R.ua[i] = .05 + (2.45 + .06 * i) * u; R.fa[i] = .3 + (2.55 + .12 * Math.sin(t * 5 + i)) * u; } break; }
    case 'demo': {
      // buckle, mask, exits: three gestures in turn
      const ph = (t * .16 + k * .06) % 1, s = Math.sin(t * 3.4); R = stand(L, t, 0);
      if (ph < .33) { R.ua = [.42, .4]; R.fa = [1.5 + .12 * s, 1.6 - .12 * s]; R.nk += .12; }
      else if (ph < .62) { R.ua = [.9, 1.0]; R.fa = [2.7 + .06 * s, 2.55]; R.nk -= .05; }
      else if (ph < .9) { const o = smooth((ph - .62) / .06); R.ua = [-1.35 * o, 1.45 * o]; R.fa = [-1.4 * o, 1.5 * o + .08 * s]; }
      break;
    }
    case 'chat': { const s = Math.sin(t * 2.6 + w.id), q = Math.sin(t * 1.1 + w.id * 2) > 0; R = stand(L, t, 0); R.ua = [.95, q ? .55 + .2 * s : .2]; R.fa = [1.2, q ? 1.6 + .35 * s : .5]; R.nk = .16 + .06 * s; R.sp += .06; break; }
    case 'stretch': { const u = smooth(w.t / 1) * (1 - smooth((w.t - 4.6) / 1)), s = Math.sin(t * 1.5); R = stand(L, t, 0); R.ua = [2.7 * u, 2.85 * u]; R.fa = [2.9 * u + .25, 3 * u + .25]; R.sp += .2 * u * s; R.nk -= .2 * u; break; }
    case 'fly': {
      // hands on the yoke and the thrust levers; the off-duty hand works switches, radio, coffee
      R = seated(REST, 0); R.y = -.36; R.sp = .02; const fo = w.id > PILOT, ph = (t * .07 + (fo ? .45 : 0)) % 1, st = a.stick || 0;
      R.ua = [.72 - .16 * st, .86]; R.fa = [1.5 - .1 * st, 1.32 + .05 * Math.sin(t * 1.3)]; R.nk = .06 * Math.sin(t * .7 + w.id);
      if (w.fatal) { R.sp = .8; R.nk = .6; R.ua = [.3, .2]; R.fa = [.4, .3]; break; }
      if (a.dead) { R.sp = .22; R.nk = .3; R.ua = [1.0, .5]; R.fa = [2.4, 1.3]; break; }
      if (a.agl < 25 && a.airborne || a.stall || a.breachT != null) { R.sp = .14; R.nk = -.02; R.ua[1] = .9; break; }
      if (ph > .2 && ph < .32) { const u = smooth((ph - .2) / .02) * (1 - smooth((ph - .3) / .02)); R.ua[1] += (2.3 - R.ua[1]) * u; R.fa[1] += (2.75 + .08 * Math.sin(t * 6) - R.fa[1]) * u; R.nk -= .35 * u; }
      else if (ph > .5 && ph < .6) { const u = smooth((ph - .5) / .02) * (1 - smooth((ph - .58) / .02)); R.ua[1] += (1.0 - R.ua[1]) * u; R.fa[1] += (2.5 - R.fa[1]) * u; }
      else if (ph > .8 && ph < .9) R.nk += .35;
      break;
    }
    case 'rise': case 'sit': {
      const u = smooth(w.st === 'rise' ? w.t / 1.3 : 1 - w.t / 1.2), sit = seated(REST, 0); sit.y = -.36;
      const mid = crouch(L, t); R = u < .5 ? lerpRig(sit, mid, u * 2) : lerpRig(mid, stand(L, t, 0), u * 2 - 1); break;
    }
    case 'belt': {
      R = seated(REST, 0); R.y = -.36; R.sp = 0; R.nk = .02 + .04 * Math.sin(t * .8 + k);
      if (w.fatal) { R.sp = .75; R.nk = .6; R.ua = [.2, .1]; R.fa = [.3, .25]; }
      else if (a.dead || a.stall || a.breachT != null || a.rigs.some(r => r.fear > .5)) { R.sp = .08; R.nk = .42; R.ua = [.5, .55]; R.fa = [2.5, 2.6]; R.fl = [.7, .7]; }
      else { R.ua = [.3, .34]; R.fa = [1.2, 1.25]; }
      break;
    }
    default: R = stand(L, t, isCrew(w.id) ? [3, 0][k] : 0);
  }
  // steadying against the movement of the aircraft: feet apart, a hand on the seat backs
  if (w.sway > .02 && w.st !== 'belt' && w.st !== 'fly') {
    const s = w.sway, q = Math.sin(t * 7 + w.id);
    R.th[0] += .22 * s; R.sn[0] += .1 * s; R.th[1] -= .2 * s; R.sn[1] -= .24 * s; R.sp += .12 * s * q;
    R.ua[0] += (1.25 - R.ua[0]) * s; R.fa[0] += (1.3 - R.fa[0]) * s; R.ua[1] += (-.6 - R.ua[1]) * s * .6;
    plant(R, L);
  }
  return R;
}
function local(a, w, R = pose(a, w)) {
  const L = look(w.id), P = rigPoints(R, L);
  if (w.st !== 'up' || !w.from || !w.from.length) return P;
  // lying, up on hands and knees, then standing
  const K = rigPoints(crouch(L, a.t), L), u = w.t / 2.6, mix = (A, B, k) => A.map((p, i) => [p[0] + (B[i][0] - p[0]) * k, p[1] + (B[i][1] - p[1]) * k]);
  return u < .55 ? mix(w.from, K, smooth(u / .55)) : mix(K, P, smooth((u - .55) / .45));
}

// The two pilots' seats and yokes, there whether or not anyone is in them.
export function drawFlightDeck(c, V, a) {
  if (a.spec.id !== 'meridian') return;
  for (const u of COCKPIT) {
    const D = deckAt(a, u); if (!D) continue;
    c.save(); c.translate((D.x - V.x) * V.z + V.cw, (V.y - D.y) * V.z + V.ch); c.rotate(-Math.atan2(D.uy, D.ux)); c.scale(V.z, V.z);
    const r = (col, x, y, w, h) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
    r('#1c2b38', -.32, -1.2, .14, 1.02); r('#1c2b38', -.32, -.47, .6, .13); r('#9aaab1', -.3, -1.27, .12, .1); r('#4a5b69', -.12, -.36, .2, .34);
    r('#3b4b58', .62, -.62, .05, .56); r('#55687a', .53, -.7, .2, .07);
    c.restore();
  }
}
// Drawn between the cabin wall and the seats, inside the clip the caller has set.
export function drawAisle(c, V, a) {
  if (!a.people || !a.aisle?.length) return;
  const z = V.z, size = bodySize(a);
  for (const w of a.aisle) {
    const D = deckAt(a, w.u);
    if (!D || w.st === 'lav') continue;
    const x = (D.x - V.x) * z + V.cw, y = (V.y - D.y) * z + V.ch;
    if (x < -90 || x > V.cw * 2 + 90 || y < -90 || y > V.ch * 2 + 90) continue;
    const L = look(w.id), S = size * L.h;
    const up = w.st === 'up' && w.from?.length, q = up ? null : glide(a, 'p' + w.id, { x: D.x, y: D.y, rot: Math.atan2(D.uy, D.ux), face: w.face, R: pose(a, w) }, a.t, [D.x, D.y]), face = q ? q.face : w.face;
    if (up) forget(a, 'p' + w.id);
    c.save(); c.translate(x, y); c.rotate(-Math.atan2(D.uy, D.ux)); c.scale(z, z); c.translate(0, -.05);
    if (w.st === 'belt') { c.fillStyle = '#31485a'; c.fillRect(-.24 * w.face - .06, -1.35, .12, 1.0); c.fillRect(Math.min(-.24 * w.face, .2 * w.face), -.44, .44, .09); }
    if (w.id === CREW && ['push', 'serve'].includes(w.st)) trolley(c, .72 * w.face, a.t);
    c.scale(S * face, S);
    const shut = Math.sin(a.t * 1.3 + L.phase * 3) > .985 || w.fatal, P = pointsToP(local(a, w, q?.R));
    const afraid = w.sway > .5 || ((w.st === 'belt' || w.st === 'fly') && a.dead);
    drawBody(c, L, P, { mood: w.fatal ? 2 : afraid ? 1 : w.st === 'demo' || w.st === 'serve' ? 5 : 0, t: a.t, eyes: shut ? 0 : 1, px: z * S, pale: w.fatal && a.blood !== false ? .6 : 0, wounds: a.blood !== false ? w.fatal ? seatWounds(w.id) : w.wounds ?? woundsFor(w.id, a.dead ? w.hurt : 0) : null });
    if (w.st === 'serve' && w.t > .5 && w.t < 3.1) { c.fillStyle = '#f4f1ea'; c.fillRect(P.w[1][0] + .02, P.w[1][1] - .05, .036, .055); }
    if (w.st === 'demo') { const ph = (a.t * .16 + (w.id % 2) * .06) % 1; if (ph > .33 && ph < .62) { c.fillStyle = '#f2c230'; c.beginPath(); c.ellipse(P.w[1][0] + .03, P.w[1][1] - .02, .035, .045, 0, 0, 7); c.fill(); } else if (ph < .33) { c.fillStyle = '#c9d2d6'; c.fillRect(P.w[1][0] - .01, P.w[1][1] - .02, .06, .035); } }
    c.restore();
  }
}
function trolley(c, x, t) {
  const r = (col, a, b, w, h) => { c.fillStyle = col; c.fillRect(x + a, b, w, h); };
  r('#8d989e', -.27, -.98, .54, .9); r('#c4cdd1', -.25, -.96, .5, .84);
  for (let i = 0; i < 5; i++) { r('#98a4aa', -.23, -.92 + i * .16, .46, .13); r('#5d6970', -.05, -.87 + i * .16, .1, .025); }
  r('#e7ecee', -.29, -1.0, .58, .035);
  // bottles, cups and a pot on the top
  for (const [a, h, col] of [[-.22, .22, '#c8502e'], [-.14, .24, '#3f8f5c'], [-.06, .2, '#e3b23c'], [.06, .13, '#dfe5e7'], [.15, .1, '#f4f1ea'], [.2, .1, '#f4f1ea']]) { r(col, a, -1.0 - h, .06, h); r('rgba(255,255,255,.35)', a + .01, -.99 - h, .012, h - .02); }
  c.fillStyle = '#20272c'; for (const w of [-.2, .2]) { c.beginPath(); c.arc(x + w, -.045, .045, 0, 7); c.fill(); }
}
