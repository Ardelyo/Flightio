// Ragdolls for occupants of cabin bays that break open. Verlet points in
// world metres (y up) with bone lengths and soft joint limits. Once a body
// comes to rest it lies still for a while, then either gets up and walks
// clear of the wreck or, after a severe landing, stays down for the search.
// Hard contacts leave wounds that bleed; a body that hit hard enough is dead:
// it stays where it fell, a pool spreads under it, and later it is covered.
import { ease } from './ease.js';
import { look, rigPoints, seated, BONES, pointsToP, drawBody, stand, gait, styleFor, strideLen, crouch, kneel, sitGround, smooth, hash, clamp, rig, crawl, dragCrawl, lerpRig } from './people.js';
import { pickUp } from './aisle.js';

const G = 9.81, RAD = [.09, .1, .1, .05, .05, .045, .045, .035, .035, .045, .045, .04, .04];
export const bodySize = a => a.spec.id === 'meridian' ? 1.32 : 1.04;
// seats of the small aircraft are raised so that the eyes are level with the canopy
export const seatLift = a => a.spec.id === 'arrow' ? .6 : a.spec.id === 'finch' ? .34 : 0;

// seat frame -> world: bay floor node l, axis to r, local y down
export function eject(a, bay, id, pose) {
  const [l, r] = bay.n, L = look(id), size = bodySize(a), S = size * L.h;
  const dx = r.x - l.x, dy = r.y - l.y, w = Math.hypot(dx, dy) || 1, ux = dx / w, uy = dy / w, vx = -uy, vy = ux;
  const R = seated(pose, id * 10);
  const local = rigPoints(R, L);
  const vel = [(l.vx + r.vx) / 2, (l.vy + r.vy) / 2];
  const spin = ((r.vy - l.vy) * ux - (r.vx - l.vx) * uy) / w;
  const pts = [], prev = [], h = .005;
  const cx = (l.x + r.x) / 2, cy = (l.y + r.y) / 2;
  for (const [px, py] of local) {
    const bx = w * .38 + S * px, by = -.06 - .36 * size - seatLift(a) + S * py;
    const x = l.x + ux * bx + vx * -by, y = l.y + uy * bx + vy * -by;
    // rigid rotation of the bay plus a little scatter
    const ox = x - cx, oy = y - cy;
    const kx = vel[0] - spin * oy + (hash(id + px * 9) - .5) * 2, ky = vel[1] + spin * ox + (hash(id + py * 7) - .2) * 2;
    pts.push([x, y]); prev.push([x - kx * h, y - ky * h]);
  }
  return add(a, id, S, ux >= 0 ? 1 : -1, pts, prev, !!a.rigs?.[id]?.fatal);
}
function add(a, id, S, face, pts, prev, fatal) {
  const d = { id, S, face, pts, prev, state: 'fall', t: 0, still: 0, peak: 0, mood: 2, seed: hash(id * 3.1 + 7), wounds: [], pool: 0, cover: 0, dead: false, fatal, inside: false, burn: 0 };
  (a.dolls ??= []).push(d);
  return d;
}
// Someone standing in the aisle is thrown off their feet. inside: the cabin still holds them.
export function toss(a, id, pts, vel, face, inside, fatal) {
  const h = .005, d = add(a, id, bodySize(a) * look(id).h, face, pts, pts.map(([x, y], i) => [x - (vel[0] + (hash(id + i) - .5) * .5) * h, y - vel[1] * h]), !!fatal);
  d.inside = inside;
  return d;
}

// Which limb a wound is on, and what kind it is. Order as rigPoints.
export const CUT = 0, GRAZE = 1, BRUISE = 2, BURN = 3, BREAK = 4;
const LIMB = i => i >= 3;
function kindOf(d, i, s) {
  const r = hash(d.id * 5.3 + i * 2.7);
  if (LIMB(i) && s > .5 && r < .6) return BREAK;
  if (s < .22) return r < .5 ? GRAZE : BRUISE;
  return r < .18 ? BRUISE : CUT;
}
// how badly someone is hurt: bruises and grazes count for little
export const harm = w => w[1] * (w[4] === BRUISE || w[4] === GRAZE ? .5 : 1);
const hurtOf = d => d.wounds.reduce((m, w) => m + harm(w), 0);
const bleeds = d => d.wounds.some(w => w[4] === CUT || w[4] === BREAK);
const lame = d => d.wounds.some(w => w[0] >= 3 && w[0] <= 8 && (w[4] === BREAK || w[1] > .6));

// impact speed (m/s, vertical plus a share of the slide) beyond which a body is not survivable:
// about a 30 m fall onto hard ground
const FATAL = 24;
const W0 = (a, x) => a.world.height(x) >= 0;
function wound(a, d, i, iv, p, h, base = 11) {
  const s = Math.min(1, (iv - base) / 22);
  const w = d.wounds.find(w => w[0] === i);
  if (w) { if (s > w[1]) { w[1] = s; if (w[4] !== BURN) w[4] = kindOf(d, i, s); } }
  else if (d.wounds.length < 7) d.wounds.push([i, s, d.id * 13 + i + d.wounds.length * .37, a.t, kindOf(d, i, s)]);
  // spray from the impact: a fan of drops thrown along the body's motion
  if (a.blood === false || d.inside || !bleeds(d)) return;
  const fx = a.fx, n = 3 + Math.round(s * 12), q = d.prev[i], vx = (p[0] - q[0]) / h;
  for (let k = 0; k < n; k++) fx.blood(p[0], p[1] + .05, vx * .25 + (hash(d.id + k * 3.3 + iv) - .5) * (2 + 6 * s), 1 + 5 * s * hash(k + iv));
  if (s > .3 && W0(a, p[0])) fx.decal(p[0] + vx * .02, .25 + .6 * s, 'blood', .25 + .4 * s);
}

function hinge(A, J, B, fx, fy, side, Q) {
  const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2, fl = Math.hypot(fx, fy);
  // a nearly straight limb, or no clear facing, is left alone
  if (fl < 1e-3 || ((J[0] - mx) * fx + (J[1] - my) * fy) / fl * side > -.18 * Math.hypot(B[0] - A[0], B[1] - A[1])) return;
  const lx = B[0] - A[0], ly = B[1] - A[1], l2 = lx * lx + ly * ly || 1e-9;
  const t = ((J[0] - A[0]) * lx + (J[1] - A[1]) * ly) / l2, px = A[0] + lx * t, py = A[1] + ly * t;
  // carry the previous position along so the flip adds no velocity
  const dx = 2 * px - 2 * J[0], dy = 2 * py - 2 * J[1];
  J[0] += dx; J[1] += dy; Q[0] += dx; Q[1] += dy;
}
// Muscle tone. Someone conscious does not fall like a sack: high up they flail for balance,
// close to the ground they tuck in and put their hands out. The pull is towards a pose fixed to
// the torso, and is balanced on the trunk so it never pushes the body as a whole.
function tone(a, d, agl) {
  if (d.fatal || d.peak > 13 || d.t < .12 && !d.inside) return;
  const P = d.pts, S = d.S, dx = P[1][0] - P[0][0], dy = P[1][1] - P[0][1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, fx = uy * d.face, fy = -ux * d.face;
  const vy = (P[1][1] - d.prev[1][1]) / .005, near = d.inside || agl < Math.max(1.5, -vy * .45), t = d.t * 7 + d.seed * 9;
  const arm = i => near ? [1.9 + .25 * i, 2.35 + .2 * i] : [1.7 + 1.1 * Math.sin(t + i * 2.6), 2 + 1.2 * Math.sin(t * 1.1 + i * 2.6 + .7)];
  const leg = i => near ? [1.05 + .3 * i, -.25] : [.45 + .65 * Math.sin(t * .8 + i * 3.1), -.25 + .5 * Math.sin(t * .8 + i * 3.1 - .9)];
  const k = (near ? .016 : .008) * (d.touch ? .35 : 1);
  let sx = 0, sy = 0;
  const pull = (i, bx, by) => {
    const ex = (bx - P[i][0]) * k, ey = (by - P[i][1]) * k, Q = d.prev[i];
    P[i][0] += ex; P[i][1] += ey; Q[0] += ex * .8; Q[1] += ey * .8; sx += ex * .2; sy += ey * .2;
  };
  // angle from straight down the trunk, towards the front of the body
  const out = (o, ang, len) => [o[0] + (-ux * Math.cos(ang) + fx * Math.sin(ang)) * len * S, o[1] + (-uy * Math.cos(ang) + fy * Math.sin(ang)) * len * S];
  for (const i of [0, 1]) {
    const [ua, fa] = arm(i), E = out(P[1], ua, .2), H = out(E, fa, .19); pull(9 + i, ...E); pull(11 + i, ...H);
    const [th, sn] = leg(i), K = out(P[0], th, .29), A = out(K, sn, .28); pull(3 + i, ...K); pull(5 + i, ...A);
  }
  d.prev[0][0] += sx / 2; d.prev[0][1] += sy / 2; d.prev[1][0] += sx / 2; d.prev[1][1] += sy / 2;
}
// Loose in the cabin: floor, ceiling and end walls hold the body, and move with the aircraft.
// Leaves through a gap where the hull has gone. Returns speed against the cabin.
function confine(a, d, h) {
  let sum = 0, lost = 0;
  const deck = a.deck, first = deck.findIndex(b => !b.dead), last = deck.findLastIndex(b => !b.dead);
  for (let i = 0; i < d.pts.length; i++) {
    const p = d.pts[i], q = d.prev[i], r = RAD[i] * d.S;
    let hit = null, over = 0;
    for (let k = first; k >= 0 && k <= last; k++) {
      const b = deck[k], [l, e, , tl] = b.n, dx = e.x - l.x, dy = e.y - l.y, w = Math.hypot(dx, dy) || 1, ux = dx / w, uy = dy / w;
      let s = ((p[0] - l.x) * ux + (p[1] - l.y) * uy) / w;
      if (k === first && s < 0 && s > -2 && first === 0) { over = (s * w - r); s = 0; }
      if (k === last && s > 1 && s < 3 && last === deck.length - 1) { over = (s - 1) * w + r; s = 1; }
      if (s < 0 || s > 1) continue;
      if (!b.dead) hit = { b, ux, uy, w, s, l, e, H: Math.hypot(tl.x - l.x, tl.y - l.y) };
      break;
    }
    if (!hit) { lost++; continue; }
    const { ux, uy, s, l, e, H } = hit, vx = l.vx + (e.vx - l.vx) * s, vy = l.vy + (e.vy - l.vy) * s;
    const y = -(p[0] - l.x) * uy + (p[1] - l.y) * ux;
    let rx = (p[0] - q[0]) / h - vx, ry = (p[1] - q[1]) / h - vy;
    if (i < 3) sum += Math.hypot(rx, ry) / 3;
    let push = y < r + .05 ? r + .05 - y : y > H - r - .1 ? H - r - .1 - y : 0;
    if (push) {
      const vn = -rx * uy + ry * ux, iv = push > 0 ? -vn : vn, vt = (rx * ux + ry * uy) * .82;
      if (iv > 0) { if (i < 3) d.peak = Math.max(d.peak, iv); if (iv > 5) wound(a, d, i, iv, p, h, 5); }
      d.touch = true;
      const n = iv > 0 ? 0 : vn;
      p[0] -= uy * push; p[1] += ux * push; rx = ux * vt - uy * n; ry = uy * vt + ux * n;
    }
    if (over) {
      const vt = rx * ux + ry * uy, iv = vt * Math.sign(over);
      if (iv > 0) { if (i < 3) d.peak = Math.max(d.peak, iv); if (iv > 5) wound(a, d, i, iv, p, h, 5); rx -= vt * ux; ry -= vt * uy; }
      p[0] -= ux * over; p[1] -= uy * over;
    }
    if (push || over) { q[0] = p[0] - (vx + rx) * h; q[1] = p[1] - (vy + ry) * h; }
  }
  if (lost > 6) { d.inside = false; d.t = Math.min(d.t, 1); d.touch = false; if (a.airborne && (a.agl > 40 || a.V > 90)) d.fatal = true; }
  // the trunk decides whether they have come to rest: hands and feet tremble with the airframe
  return d.slow = (d.slow ?? sum) + (sum - (d.slow ?? sum)) * .04;
}
function physics(a, d, dt) {
  const W = a.world, n = d.pts.length, sub = 2, h = dt / sub, S = d.S;
  let fast = 0, loose = 0;
  for (let s = 0; s < sub; s++) {
    if (a.t - (d.t0 ??= a.t) < 60) tone(a, d, d.pts[0][1] - Math.max(0, W.height(d.pts[0][0])));
    for (let i = 0; i < n; i++) {
      const p = d.pts[i], q = d.prev[i];
      let vx = p[0] - q[0], vy = p[1] - q[1];
      // quadratic air drag, terminal speed near 55 m/s
      const k = d.inside ? 1 : 1 - Math.min(.5, .0032 * Math.hypot(vx, vy) / h * h);
      vx *= k; vy *= k;
      q[0] = p[0]; q[1] = p[1];
      let ay = -G;
      const gh = W.height(p[0]);
      if (gh < 0 && p[1] < 0 && !d.inside) {
        if (q[1] >= 0) {
          // hitting the water: at speed the surface is nearly as hard as ground
          d.touch = true;
          const iv = Math.hypot(vx, vy) / h * .75;
          if (i < 3) d.peak = Math.max(d.peak, iv);
          if (iv > 14) wound(a, d, i, iv, p, h);
        }
        // floats: chest and head carry most of the buoyancy
        const depth = Math.min(1, -p[1] / (.4 * S));
        ay += G * depth * (i < 3 ? 2.4 : .9);
        vx *= .96; vy *= .93;
      }
      p[0] += vx; p[1] += vy + ay * h * h;
    }
    for (let it = 0; it < 6; it++) for (const [i, j, len, min] of BONES) {
      const p = d.pts[i], q = d.pts[j];
      const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1e-6;
      let target = len * S;
      if (min !== undefined) { if (l >= min * S && l <= target) continue; if (l < min * S) target = min * S; }
      const k = (l - target) / l * .5;
      p[0] += dx * k; p[1] += dy * k; q[0] -= dx * k; q[1] -= dy * k;
    }
    // knees and elbows are hinges: a joint pushed the wrong way is mirrored back
    // across its limb line, which keeps both bone lengths
    const P = d.pts, fx = (P[7][0] - P[5][0]) + (P[8][0] - P[6][0]), fy = (P[7][1] - P[5][1]) + (P[8][1] - P[6][1]);
    const Qv = d.prev;
    hinge(P[0], P[3], P[5], fx, fy, 1, Qv[3]); hinge(P[0], P[4], P[6], fx, fy, 1, Qv[4]);
    hinge(P[1], P[9], P[11], fx, fy, -1, Qv[9]); hinge(P[1], P[10], P[12], fx, fy, -1, Qv[10]);
    if (d.inside) { loose = confine(a, d, h); if (d.inside) continue; }
    for (let i = 0; i < n; i++) {
      const p = d.pts[i], q = d.prev[i], r = RAD[i] * S, gh = W.height(p[0]);
      if (gh < 0 || p[1] - r >= gh) continue;
      const tan = Math.abs(p[0] - q[0]) / h, vert = (q[1] - p[1]) / h;
      d.touch = true;
      // a slide along the ground hurts far less than the same speed straight in
      // limbs whip around; what kills is the torso or head hitting
      if (i < 3) d.peak = Math.max(d.peak, vert + .15 * Math.max(0, tan - 15));
      if (vert > 11) wound(a, d, i, vert, p, h);
      // a smear behind a bleeding body sliding along the ground, one mark per half metre
      if (i === 1 && bleeds(d) && a.blood !== false && tan > 2 && Math.abs(p[0] - (d.trailX ?? 1e9)) > .5) { d.trailX = p[0]; a.fx.decal(p[0], .5, 'blood', .12); }
      // inelastic contact with sliding friction
      p[1] = gh + r; q[1] = p[1];
      q[0] = p[0] - (p[0] - q[0]) * .55;
    }
  }
  if (d.inside) return loose;
  for (let i = 0; i < n; i++) fast = Math.max(fast, Math.hypot(d.pts[i][0] - d.prev[i][0], d.pts[i][1] - d.prev[i][1]) / h);
  return fast;
}

// a posed rig placed in the world at pelvis x, feet on the ground
function worldPose(d, R, L, x, gy) {
  const local = rigPoints(R, L);
  return local.map(([px, py]) => [x + d.face * d.S * px, gy - d.S * py]);
}
// Reach with one arm: puts the hand at a target and bends the elbow to suit.
function reach(d, side, tx, ty, u) {
  const C = d.pts[1], S = d.S, a1 = .2 * S, a2 = .19 * S;
  let dx = tx - C[0], dy = ty - C[1], l = Math.hypot(dx, dy) || 1e-6;
  const m = clamp(l, .1 * S, (a1 + a2) * .98); dx *= m / l; dy *= m / l; l = m;
  const q = (a1 * a1 - a2 * a2 + l * l) / (2 * l), hh = Math.sqrt(Math.max(0, a1 * a1 - q * q));
  let nx = -dy / l, ny = dx / l; if (ny < 0) { nx = -nx; ny = -ny; }
  const E = [C[0] + dx / l * q + nx * hh, C[1] + dy / l * q + ny * hh], H = [C[0] + dx, C[1] + dy], e = d.pts[9 + side], w = d.pts[11 + side];
  d.pts[9 + side] = [e[0] + (E[0] - e[0]) * u, e[1] + (E[1] - e[1]) * u]; d.pts[11 + side] = [w[0] + (H[0] - w[0]) * u, w[1] + (H[1] - w[1]) * u];
}
// Fire near a body scorches skin and cloth, the longer the worse.
function scorch(a, d, dt) {
  const [x, y] = d.pts[1];
  let heat = 0;
  for (const n of a.fires) heat += n.fire.size / (.6 + (x - n.x) ** 2 + (y - n.y) ** 2);
  for (const f of a.fx.gfires) heat += f.size * 1.5 / (.6 + (x - f.x) ** 2 + (y - Math.max(0, a.world.height(f.x))) ** 2);
  if (heat < .5) return;
  d.burn = Math.min(1, d.burn + Math.min(2, heat) * dt * .12);
  if (d.burn > .25) {
    const i = [1, 10, 4, 2][Math.min(3, Math.floor(d.burn * 4) - 1)], w = d.wounds.find(w => w[0] === i && w[4] === BURN);
    if (w) w[1] = Math.max(w[1], d.burn * .8); else if (d.wounds.length < 7) d.wounds.push([i, d.burn * .8, d.id * 17 + i, a.t, BURN]);
  }
}
const blend = (A, B, u) => A.map((p, i) => [p[0] + (B[i][0] - p[0]) * u, p[1] + (B[i][1] - p[1]) * u]);

// the seat list keeps score of who died, wherever they ended up
const mark = (a, d) => { if (a.rigs?.[d.id]) a.rigs[d.id].fatal = d.dead; };
// a hand pressed on the worst wound it can reach
function nurse(d, u) {
  let best = null;
  for (const w of d.wounds) if (w[0] < 11 && w[1] > .18 && (!best || w[1] > best[1])) best = w;
  if (!best) return;
  const side = best[0] === 10 ? 0 : 1, p = d.pts[best[0]];
  reach(d, side, p[0], p[1] + .02, u);
}
// Lying hurt but alive: comes round slowly, holds the wound, draws up a knee, lifts the head to
// look about, and raises an arm when the crew are near.
function suffer(a, d) {
  const t = d.t, wake = smooth((t - 3) / 2); if (wake <= 0) return;
  const S = d.S, cyc = Math.sin(t * .55 + d.seed * 7), P = d.pts = d.pts.map(p => [...p]);
  nurse(d, wake);
  const up = Math.max(0, cyc) * wake;
  P[2][1] += .07 * S * up; P[2][0] += (P[1][0] - P[2][0]) * .12 * up;
  if (!lame(d)) {
    // knee drawn up with the foot sliding towards the hip
    const k = Math.max(0, Math.sin(t * .42 + d.seed * 4)) * wake, hip = P[0], an = P[6], mx = an[0] + (hip[0] - an[0]) * .35 * k;
    P[8][0] += mx - an[0]; an[0] = mx; const l = Math.abs(an[0] - hip[0]) / 2, h = Math.sqrt(Math.max(0, (.285 * S) ** 2 - l * l));
    P[4] = [P[4][0] + ((an[0] + hip[0]) / 2 - P[4][0]) * k, P[4][1] + (Math.min(hip[1], an[1]) + h - P[4][1]) * k];
  }
  const call = a.evacStart != null && a.t - a.evacStart > 6 && cyc < -.2 ? smooth((-cyc - .2) * 3) : 0;
  if (call > 0) reach(d, 0, P[1][0] + Math.sin(t * 3) * .1 * S, P[1][1] + .4 * S, call);
}

export function stepDolls(a, dt) {
  if (!a.dolls) return;
  const W = a.world;
  for (const d of [...a.dolls]) {
    const L = look(d.id);
    d.t += dt;
    if (!d.inside && d.state !== 'float') scorch(a, d, dt);
    if (d.state === 'fall') {
      const v = physics(a, d, dt);
      d.still = v < (d.inside ? .7 : .45) ? d.still + dt : 0;
      const wet = W.height(d.pts[0][0]) < 0 && d.pts[0][1] < .2;
      const hurt = hurtOf(d);
      if (d.inside) {
        // in flight they get back up once it is steady; after a crash the badly hurt stay where they lie
        const b = a.deck.find(b => !b.dead) ?? a.deck[0], calm = d.still > 1.1;
        const steady = !a.dead || Math.hypot(b.n[0].vx, b.n[0].vy) < .5;
        if (steady && calm && d.t > 2) {
          d.dead = d.fatal || d.peak > FATAL || hurt > 2.4;
          // after a crash those who can still walk get up and join the way out
          if (!d.dead && (!a.dead || hurt < 1.6 && a.evacStart == null) && pickUp(a, d)) { a.dolls.splice(a.dolls.indexOf(d), 1); continue; }
        }
        if (a.dead && calm && Math.hypot(b.n[0].vx, b.n[0].vy) < .3) {
          d.state = 'rest'; d.t = 0; d.rest = d.pts.map(p => [...p]);
          d.dead = d.fatal || d.peak > FATAL || hurt > 2.4; d.wait = 1e9; mark(a, d);
        }
        continue;
      }
      if (wet && d.t > 1.5 && v < 2.5) {
        d.state = 'float'; d.t = 0; d.x = d.pts[0][0];
        d.dead = d.fatal || d.peak > FATAL || hurt > 2.4;
        d.mood = d.dead ? 2 : 1; mark(a, d);
        if (d.dead) { const my = d.pts.reduce((m, p) => m + p[1], 0) / d.pts.length; d.rest = d.pts.map(p => [p[0], -.12 * d.S + (p[1] - my) * .2]); }
      }
      // keep falling until something is under the body: no coming to rest in mid-air
      else if (d.touch && (d.still > .9 || d.t > 14) || d.t > 120) {
        d.state = 'rest'; d.t = 0; d.rest = d.pts.map(p => [...p]);
        d.dead = d.fatal || d.peak > FATAL || hurt > 2.4;
        // badly hurt but alive: stays down and waits for the medics
        d.wait = 2.5 + 3 * d.seed + (d.dead || hurt > 1.2 ? 1e9 : 0); mark(a, d);
        // legs too badly hurt to stand on: drags clear of the wreck first
        d.crawl = !d.dead && lame(d) && hurt < 2 && W.height(d.pts[0][0]) > .5 ? 3 + 5 * d.seed : 0;
      }
      continue;
    }
    if (d.state === 'rest') {
      // breathing
      const b = d.dead ? 0 : Math.sin(d.t * 1.8) * .006 * d.S;
      const hurt = hurtOf(d);
      d.poolX = (d.rest[0][0] + d.rest[1][0]) / 2;
      if (W.height(d.rest[0][0]) >= 0 && !d.inside && bleeds(d)) d.pool = Math.max(d.pool, Math.min(d.dead ? 1 : Math.min(.35, hurt * .3), d.t / (d.dead ? 22 : 30)));
      if (d.dead) { d.mood = 2; d.cover = d.inside ? 0 : Math.max(a.evacStart != null ? smooth((a.t - a.evacStart - 25) / 3) : 0, smooth((d.t - 40) / 3)); }
      d.pts = d.rest.map((p, i) => i === 1 || i === 2 ? [p[0], p[1] + b] : p);
      if (!d.dead) { d.mood = d.t < Math.min(3, d.wait * .6) ? 2 : 1; suffer(a, d); }
      if (d.crawl && d.t > 4 + 2 * d.seed) {
        d.state = 'crawl'; d.t = 0; d.dist = 0; d.from = d.pts.map(p => [...p]);
        d.x = d.rest[0][0]; d.face = d.x >= a.cx ? 1 : -1; d.goal = d.x + d.face * d.crawl; d.crawl = 0;
        continue;
      }
      if (d.t > d.wait) {
        d.state = 'up'; d.t = 0; d.from = d.rest;
        const x = d.rest[0][0];
        d.face = x >= a.cx ? 1 : -1;
        d.x = x;
      }
      continue;
    }
    const gy = Math.max(0, W.height(d.x));
    if (d.state === 'up') {
      // lying -> hands and knees -> one knee -> bent over -> standing, slower when hurt
      const u = d.t / (2.8 + 1.6 * Math.min(1, hurtOf(d)));
      const A = worldPose(d, crawl(L, .1), L, d.x, gy), K = worldPose(d, kneel(L, d.t), L, d.x, gy), S = worldPose(d, stand(L, d.t, 6), L, d.x, gy);
      d.pts = u < .4 ? blend(d.from, A, smooth(u / .4)) : u < .7 ? blend(A, K, smooth((u - .4) / .3)) : blend(K, S, smooth((u - .7) / .3));
      d.mood = 1;
      if (u >= 1) { d.state = 'walk'; d.t = 0; d.dist = 0; d.goal = d.x + d.face * (6 + 8 * d.seed); }
      continue;
    }
    if (d.state === 'crawl') {
      // on the elbows, one arm after the other, legs trailing; stops to rest
      const beat = (Math.sin(d.t * 1.9) + 1) / 2, ahead = d.x + d.face * .9;
      if ((d.goal - d.x) * d.face <= 0 || W.blocked(ahead) || W.height(ahead) < .2) {
        d.state = 'rest'; d.t = 0; d.rest = d.pts.map(p => [...p]); d.wait = 1e9; d.crawl = 0; continue;
      }
      const step = .42 * beat * smooth(d.t / 2) * dt; d.x += d.face * step; d.dist += step;
      const T = worldPose(d, dragCrawl(L, d.dist / .55), L, d.x, gy).map(([x, y]) => [x, y + Math.max(-.2, W.height(x) - gy)]);
      d.pts = d.t < 1.4 ? blend(d.from, T, smooth(d.t / 1.4)) : T; d.mood = 1;
      if (bleeds(d) && a.blood !== false && Math.abs(d.x - (d.trailX ?? 1e9)) > .3) { d.trailX = d.x; a.fx.decal(d.x - d.face * .4 * d.S, .42, 'blood', .16); }
      continue;
    }
    if (d.state === 'walk') {
      const hurt = hurtOf(d);
      const g = styleFor(L, { limp: lame(d) ? 1 : d.seed > .5 || hurt > .8 ? .6 : 0, daze: hurt > .4 ? 1 : 0 });
      const speed = (L.old ? .65 : .95) * (d.seed > .5 ? .75 : 1) * Math.min(1, d.t / .8 + .2);
      const danger=x=>W.blocked(x) || a.fx.gfires.some(f=>Math.abs(f.x-x)<2+f.size*4) ||
        a.fx.debris.some(p=>p.rest && p.r>.65 && Math.abs(p.x-x)<p.r+.2);
      if(danger(d.x+d.face*.55)){
        if(d.turned || danger(d.x-d.face*.55)) d.goal=d.x;
        else {d.face*=-1;d.turned=true;d.goal=d.x+7*d.face;}
      }
      const ahead = W.height(d.x + d.face * 1.5);
      if (ahead < -.1 || (d.goal - d.x) * d.face <= 0) { d.state = 'idle'; d.t = 0; }
      else { d.x += d.face * speed * dt; d.dist += speed * dt; }
      if (hurt > .3 && a.blood !== false && hash(a.t * 17.3 + d.id) < dt * 2.5 * hurt) a.fx.blood(d.x - d.face * .1, .7 * d.S, d.face * .3, 0);
      // stride scaled with the drawn body so the planted foot keeps pace with the ground
      const R = gait(L, d.dist / (strideLen(L, g) * d.S / L.h * .66), g);
      d.pts = worldPose(d, R, L, d.x, Math.max(0, W.height(d.x)));
      nurse(d, 1);
      d.mood = 1;
      continue;
    }
    if (d.state === 'idle') {
      // turn back toward the wreck now and then
      const v = [6, 2, 1, 9, 3, 4][Math.floor(d.seed * 6)];
      if (d.t > 4 && Math.sin(d.t * .4 + d.seed * 6) > .6) d.face = a.cx > d.x ? 1 : -1;
      // the hurt sit down; the others stand and take it in
      const sit = hurtOf(d) > .45 || v === 9;
      let R = d.t < 1 ? stand(L, d.t, 6) : stand(L, d.t, v === 9 ? 6 : v);
      if (sit && d.t > 1.5) R = d.t < 2.6 ? lerpRig(R, crouch(L, d.t), smooth((d.t - 1.5) / 1.1)) : lerpRig(crouch(L, d.t), sitGround(L, d.t), smooth((d.t - 2.6) / .8));
      d.pts = worldPose(d, R, L, d.x, gy);
      if (d.t > 1) nurse(d, 1);
      d.mood = hurtOf(d) > .3 ? 1 : 0;
      continue;
    }
    if (d.state === 'float' && d.dead) {
      // face down at the surface, rising and falling with the swell
      const bob = .04 * Math.sin(d.t * 1.4 + d.x), drift = Math.sin(d.t * .3) * .3;
      d.pts = d.rest.map(p => [p[0] + drift, p[1] + bob]);
      d.mood = 2;
      continue;
    }
    if (d.state === 'float') {
      // treading water, drifting with the swell
      const R = rig(), t = d.t, s = Math.sin(t * 2.2 + d.seed * 5);
      R.th = [.25 + .3 * s, .1 - .3 * s]; R.sn = [R.th[0] - .5, R.th[1] - .5]; R.ft = [.6, .6];
      R.ua = [1.35 + .45 * s, 1.35 - .45 * s]; R.fa = [R.ua[0] + .4, R.ua[1] + .4]; R.sp = .12; R.nk = -.2;
      d.x += Math.sin(t * .3) * .05 * dt;
      d.pts = worldPose(d, R, L, d.x, -.92 * d.S + .05 * Math.sin(t * 1.4 + d.x));
      d.mood = 1;
    }
  }
}

export function drawDolls(c, V, a, inside = false) {
  if (!a.dolls || !a.people) return;
  const z = V.z;
  for (const d of a.dolls) {
    if (!!d.inside !== inside) continue;
    const [px, py] = d.pts[0], L = look(d.id);
    const x = (px - V.x) * z + V.cw, y = (V.y - py) * z + V.ch;
    if (x < -80 || x > V.cw * 2 + 80 || y < -80 || y > V.ch * 2 + 80) continue;
    // a tumbling body is left to the physics; one that acts for itself never switches pose in a frame
    const flat = ease(a, 'd' + d.id, [d.face, ...d.pts.flatMap(([wx, wy]) => [(wx - px) / d.S, -(wy - py) / d.S])], a.t, i => i ? [.035, 40] : [.03, 30], { free: d.state === 'fall' });
    const turn = Math.abs(flat[0]) < .22 ? .22 * (flat[0] < 0 ? -1 : 1) : flat[0], Q = d.pts.map((_, i) => [flat[1 + 2 * i] * Math.sign(turn), flat[2 + 2 * i]]);
    const blood = a.blood !== false;
    if (blood && d.pool > .01) {
      // pool on the ground under the torso
      const mx = d.poolX ?? (d.pts[0][0] + d.pts[1][0]) / 2, gy = a.world.height(mx);
      const slope = a.world.slope(mx), run = -Math.sign(slope) * Math.min(.6, Math.abs(slope) * 6) * d.pool;
      const sx = (mx + run * .5 - V.x) * z + V.cw, sy = (V.y - gy) * z + V.ch, r = (.25 + .75 * d.pool) * d.S * z * (1 + Math.abs(run) * .4);
      const th = Math.max(1.5, .08 * z * d.S), dry = Math.min(1, (d.t || 0) / 90);
      c.save(); c.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
      const g = c.createRadialGradient(sx, sy, 0, sx, sy, r);
      g.addColorStop(0, `rgba(${70 - 20 * dry | 0},4,8,.92)`); g.addColorStop(.7, `rgba(${112 - 30 * dry | 0},8,12,.82)`); g.addColorStop(1, `rgba(${96 - 30 * dry | 0},6,10,.55)`);
      c.fillStyle = g; c.beginPath();
      for (let k = 0; k < 6; k++) {
        const o = (hash(d.id * 3 + k) - .5) * 1.5 * r, rr = r * (.35 + .45 * hash(d.id * 7 + k)) * (1 - Math.abs(o) / (r * 1.6));
        c.moveTo(sx + o + Math.max(1, rr), sy + th * .15);
        c.ellipse(sx + o, sy + th * .15, Math.max(1, rr), th * (.6 + .5 * hash(d.id + k * 5)), 0, 0, Math.PI * 2);
      }
      c.fill();
      // satellite drops at the edges and a glossy streak while it is still wet
      c.fillStyle = 'rgba(100,6,10,.8)';
      for (let k = 0; k < 5; k++) { const o = (hash(d.id * 11 + k) > .5 ? 1 : -1) * r * (1 + .4 * hash(d.id * 13 + k)); c.beginPath(); c.ellipse(sx + o, sy + th * .2, Math.max(.8, r * .05), th * .3, 0, 0, Math.PI * 2); c.fill(); }
      if (dry < .8) { c.fillStyle = `rgba(255,190,190,${.28 * (1 - dry)})`; c.fillRect(sx - r * .5, sy - th * .35, r * .6, Math.max(.7, th * .18)); }
      c.restore();
    }
    c.save(); c.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
    c.translate(x, y); c.scale(z * d.S * d.face, z * d.S);
    const P = pointsToP(Q);
    drawBody(c, L, P, { mood: d.mood, px: z * d.S, t: a.t, eyes: d.mood === 2 ? 0 : 1, wounds: blood ? d.wounds : null, pale: blood ? clamp((d.dead ? .35 + .4 * d.pool : 0) + d.pool * .5, 0, .75) : 0, soot: d.burn, bandage: d.bandage });
    if (d.cover > 0) {
      // a blanket drawn over the body from head to feet
      c.globalAlpha = d.cover; c.lineCap = 'round';
      const foot = [(P.t[0][0] + P.t[1][0]) / 2, (P.t[0][1] + P.t[1][1]) / 2];
      c.strokeStyle = '#aeb8bd'; c.lineWidth = .34; c.beginPath(); c.moveTo(P.hd[0], P.hd[1]); c.quadraticCurveTo(P.p[0], P.p[1] - .04, foot[0], foot[1]); c.stroke();
      c.strokeStyle = '#d7dde0'; c.lineWidth = .26; c.stroke();
      c.strokeStyle = '#9aa5ab'; c.lineWidth = .02;
      for (const u of [.3, .55, .8]) { const x = P.hd[0] + (foot[0] - P.hd[0]) * u, y = P.hd[1] + (foot[1] - P.hd[1]) * u; c.beginPath(); c.moveTo(x - .03, y - .1); c.lineTo(x + .03, y + .1); c.stroke(); }
      c.globalAlpha = 1;
    }
    c.restore();
  }
}
