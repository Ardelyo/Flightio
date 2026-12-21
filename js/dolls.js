// Ragdolls for occupants of cabin bays that break open. Verlet points in
// world metres (y up) with bone lengths and soft joint limits. Once a body
// comes to rest it lies still for a while, then either gets up and walks
// clear of the wreck or, after a severe landing, stays down for the search.
// Hard contacts leave wounds that bleed; a body that hit hard enough is dead:
// it stays where it fell, a pool spreads under it, and later it is covered.
import { look, rigPoints, seated, BONES, pointsToP, drawBody, stand, gait, styleFor, strideLen, fk, kneel, sitGround, smooth, hash, clamp, rig, plant } from './people.js';

const G = 9.81, RAD = [.09, .1, .1, .05, .05, .045, .045, .035, .035, .045, .045, .04, .04];
export const bodySize = a => a.spec.id === 'meridian' ? 1.32 : 1.04;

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
    const bx = w * .38 + S * px, by = -.06 - .36 * size + S * py;
    const x = l.x + ux * bx + vx * -by, y = l.y + uy * bx + vy * -by;
    // rigid rotation of the bay plus a little scatter
    const ox = x - cx, oy = y - cy;
    const kx = vel[0] - spin * oy + (hash(id + px * 9) - .5) * 2, ky = vel[1] + spin * ox + (hash(id + py * 7) - .2) * 2;
    pts.push([x, y]); prev.push([x - kx * h, y - ky * h]);
  }
  const d = { id, S, face: ux >= 0 ? 1 : -1, pts, prev, state: 'fall', t: 0, still: 0, peak: 0, mood: 2, seed: hash(id * 3.1 + 7), wounds: [], pool: 0, cover: 0, dead: false, fatal: !!a.rigs?.[id]?.fatal };
  (a.dolls ??= []).push(d);
  return d;
}

// impact speed (m/s, vertical plus a share of the slide) beyond which a body is not survivable:
// about a 30 m fall onto hard ground
const FATAL = 24;
const W0 = (a, x) => a.world.height(x) >= 0;
function wound(a, d, i, iv, p, h) {
  const s = Math.min(1, (iv - 11) / 22);
  const w = d.wounds.find(w => w[0] === i);
  if (w) w[1] = Math.max(w[1], s);
  else if (d.wounds.length < 6) d.wounds.push([i, s, d.id * 13 + i + d.wounds.length * .37, a.t]);
  // spray from the impact: a fan of drops thrown along the body's motion
  if (a.blood === false) return;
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
function physics(a, d, dt) {
  const W = a.world, n = d.pts.length, sub = 2, h = dt / sub, S = d.S;
  let fast = 0;
  for (let s = 0; s < sub; s++) {
    for (let i = 0; i < n; i++) {
      const p = d.pts[i], q = d.prev[i];
      let vx = p[0] - q[0], vy = p[1] - q[1];
      // quadratic air drag, terminal speed near 55 m/s
      const k = 1 - Math.min(.5, .0032 * Math.hypot(vx, vy) / h * h);
      vx *= k; vy *= k;
      q[0] = p[0]; q[1] = p[1];
      let ay = -G;
      const gh = W.height(p[0]);
      if (gh < 0 && p[1] < 0) {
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
      if (i === 1 && d.wounds.length && a.blood !== false && tan > 2 && Math.abs(p[0] - (d.trailX ?? 1e9)) > .5) { d.trailX = p[0]; a.fx.decal(p[0], .5, 'blood', .12); }
      // inelastic contact with sliding friction
      p[1] = gh + r; q[1] = p[1];
      q[0] = p[0] - (p[0] - q[0]) * .55;
    }
  }
  for (let i = 0; i < n; i++) fast = Math.max(fast, Math.hypot(d.pts[i][0] - d.prev[i][0], d.pts[i][1] - d.prev[i][1]) / h);
  return fast;
}

// a posed rig placed in the world at pelvis x, feet on the ground
function worldPose(d, R, L, x, gy) {
  const local = rigPoints(R, L);
  return local.map(([px, py]) => [x + d.face * d.S * px, gy - d.S * py]);
}
const blend = (A, B, u) => A.map((p, i) => [p[0] + (B[i][0] - p[0]) * u, p[1] + (B[i][1] - p[1]) * u]);

export function stepDolls(a, dt) {
  if (!a.dolls) return;
  const W = a.world;
  for (const d of a.dolls) {
    const L = look(d.id);
    d.t += dt;
    if (d.state === 'fall') {
      const v = physics(a, d, dt);
      d.still = v < .45 ? d.still + dt : 0;
      const wet = W.height(d.pts[0][0]) < 0 && d.pts[0][1] < .2;
      const hurt = d.wounds.reduce((m, w) => m + w[1], 0);
      if (wet && d.t > 1.5 && v < 2.5) {
        d.state = 'float'; d.t = 0; d.x = d.pts[0][0];
        d.dead = d.fatal || d.peak > FATAL || hurt > 2.4;
        d.mood = d.dead ? 2 : 1;
        if (d.dead) { const my = d.pts.reduce((m, p) => m + p[1], 0) / d.pts.length; d.rest = d.pts.map(p => [p[0], -.12 * d.S + (p[1] - my) * .2]); }
      }
      // keep falling until something is under the body: no coming to rest in mid-air
      else if (d.touch && (d.still > .9 || d.t > 14) || d.t > 120) {
        d.state = 'rest'; d.t = 0; d.rest = d.pts.map(p => [...p]);
        d.dead = d.fatal || d.peak > FATAL || hurt > 2.4;
        // badly hurt but alive: stays down and waits for the medics
        d.wait = 2.5 + 3 * d.seed + (d.dead || hurt > 1.2 ? 1e9 : 0);
      }
      continue;
    }
    if (d.state === 'rest') {
      // breathing
      const b = d.dead ? 0 : Math.sin(d.t * 1.8) * .006 * d.S;
      const hurt = d.wounds.reduce((m, w) => m + w[1], 0);
      d.poolX = (d.rest[0][0] + d.rest[1][0]) / 2;
      if (W.height(d.rest[0][0]) >= 0) d.pool = Math.max(d.pool, Math.min(d.dead ? 1 : Math.min(.35, hurt * .3), d.t / (d.dead ? 22 : 30)));
      if (d.dead) { d.mood = 2; d.cover = Math.max(a.evacStart != null ? smooth((a.t - a.evacStart - 25) / 3) : 0, smooth((d.t - 40) / 3)); }
      d.pts = d.rest.map((p, i) => i === 1 || i === 2 ? [p[0], p[1] + b] : p);
      if (!d.dead) d.mood = d.t < Math.min(3, d.wait * .6) ? 2 : 1;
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
      // lying -> kneeling -> standing
      const u = d.t / 2.4;
      const K = worldPose(d, kneel(L, d.t), L, d.x, gy), S = worldPose(d, stand(L, d.t, 6), L, d.x, gy);
      d.pts = u < .5 ? blend(d.from, K, smooth(u * 2)) : blend(K, S, smooth(u * 2 - 1));
      d.mood = 1;
      if (u >= 1) { d.state = 'walk'; d.t = 0; d.dist = 0; d.goal = d.x + d.face * (6 + 8 * d.seed); }
      continue;
    }
    if (d.state === 'walk') {
      const hurt = d.wounds.reduce((m, w) => m + w[1], 0);
      const g = styleFor(L, { limp: d.seed > .5 || hurt > .8 ? .7 : 0 });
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
      d.mood = 1;
      continue;
    }
    if (d.state === 'idle') {
      // turn back toward the wreck now and then
      const v = [6, 2, 1, 9, 3, 4][Math.floor(d.seed * 6)];
      if (d.t > 4 && Math.sin(d.t * .4 + d.seed * 6) > .6) d.face = a.cx > d.x ? 1 : -1;
      const R = d.t < 1 ? stand(L, d.t, 6) : stand(L, d.t, v);
      d.pts = worldPose(d, R, L, d.x, gy);
      d.mood = 0;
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

export function drawDolls(c, V, a) {
  if (!a.dolls || !a.people) return;
  const z = V.z;
  for (const d of a.dolls) {
    const [px, py] = d.pts[0], L = look(d.id);
    const x = (px - V.x) * z + V.cw, y = (V.y - py) * z + V.ch;
    if (x < -80 || x > V.cw * 2 + 80 || y < -80 || y > V.ch * 2 + 80) continue;
    const Q = d.pts.map(([wx, wy]) => [(wx - px) * d.face / d.S, -(wy - py) / d.S]);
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
    drawBody(c, L, P, { mood: d.mood, px: z * d.S, t: a.t, eyes: d.mood === 2 ? 0 : 1, wounds: blood ? d.wounds : null });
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
