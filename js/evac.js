// Getting out: from the belt buckle to the door sill. Everyone who can walk unbuckles, stands up,
// queues in the aisle and walks to the exit in use; cabin crew direct them and leave after the
// passengers, the captain last. Worked out once when the evacuation starts, then a pure function
// of rescue time, so pauses and replays show the same steps. cabin.js takes over on the slide.
import { look, figure, seated, stand, crouch, gait, styleFor, strideLen, lerpRig, plant, smooth, hash } from './people.js';
import { bodySize, seatLift } from './dolls.js';
import { deckAt, isCrew, PILOT } from './aisle.js';

const PACE = 1.15, HURRY = 1.6, RISE = 1.25;   // aisle speed, crew speed (m/s), seconds to stand up

export const seatU = b => b.x0 + (b.x1 - b.x0) * .38;

// Cuts and bruises that match how hard someone was hit; the same ones in the seat, aisle and outside.
const cache = new Map();
export function woundsFor(id, hurt) {
  if (!(hurt > .2)) return null;
  const k = hurt > .8 ? 2 : hurt > .5 ? 1 : 0, key = id * 4 + k;
  if (!cache.has(key)) cache.set(key, k === 2 ? [[2, .45, id * 7], [9, .5, id * 7 + 1, null, 4], [3, .3, id * 7 + 2]] : k ? [[2, .3, id * 7], [11, .35, id * 7 + 1]] : [[2, .3, id * 7, null, 2], [11, .2, id * 7 + 1, null, 1]]);
  return cache.get(key);
}

// Everyone who can leave under their own power: seat passengers, anyone up in the aisle, the crew.
export function survivors(a) {
  const attached = u => { const b = a.deck?.find(c => u >= c.x0 && u <= c.x1); return !!b && !b.dead && b.n.every(n => n.comp === a.mainComp); };
  const list = [];
  a.seats.forEach((c, id) => {
    const r = a.rigs[id]; if (r.fatal || r.out) return;
    const w = a.aisle?.find(v => v.id === id), u = w ? w.u : seatU(c);
    if (w ? !attached(u) : c.dead || !c.n.every(n => n.comp === a.mainComp)) return;
    list.push({ id, u, up: !!w && !['rise', 'sit'].includes(w.st), hurt: r.hurt || 0, need: r.smoke + r.fear * .45 + (c.crumple || 0), fear: r.fear, wounds: w?.wounds });
  });
  for (const w of a.aisle || []) if (isCrew(w.id) && !w.fatal && attached(w.u))
    list.push({ id: w.id, u: w.u, up: !['belt', 'fly', 'rise', 'sit'].includes(w.st), hurt: w.hurt || 0, need: 0, fear: .1, wounds: w.wounds });
  return list;
}

// Timetable. The queue moves at one pace, and nobody reaches the sill before the person in front has gone.
export function schedule(people, exitU) {
  const R = { exitU, from: [], up: [], react: [], hold: [], departures: [], partner: people.map(() => -1) };
  const d = people.map(p => Math.abs(p.u - exitU)), pair = i => people[i + 1] && !isCrew(people[i + 1].id) && Math.abs(people[i].id - people[i + 1].id) === 1 && Math.max(people[i].need, people[i + 1].need) > .25;
  // a steadier neighbour goes down first, then waits at the foot of the slide
  for (let i = 0; i < people.length; i++) if (!isCrew(people[i].id) && pair(i)) {
    if (people[i].need > people[i + 1].need) { [people[i], people[i + 1]] = [people[i + 1], people[i]]; [d[i], d[i + 1]] = [d[i + 1], d[i]]; }
    R.partner[i] = i + 1; R.partner[i + 1] = i; i++;
  }
  let last = 0;
  people.forEach((p, i) => {
    const r = hash(p.id * 3.3 + 1), staff = isCrew(p.id);
    // shock, then the buckle: fear and injury cost time, crew are drilled
    const react = p.up ? .3 : staff ? .5 : .8 + 1.3 * r + .8 * Math.min(1, p.hurt);
    const ready = react + (p.up ? 0 : RISE + .4 * Math.min(1, p.hurt));
    // crew first take up a post: at the exit if it is close, otherwise by their own end of the cabin
    const hold = !staff ? d[i] : d[i] < 6 ? Math.min(d[i], p.id >= PILOT ? 2.1 + .7 * (p.id - PILOT) : .8 + .7 * (p.id % 2)) : d[i] - 1.5;
    const dep = Math.max(ready + (d[i] - hold) / HURRY + hold / PACE, last + .6 + .35 * Math.min(1, p.need));
    R.from.push(p.u); R.up.push(p.up); R.react.push(react); R.hold.push(hold); R.departures.push(dep);
    last = dep;
  });
  return R;
}

// Where person i of the queue is now. Null once over the sill.
export function indoor(a, i, t = a.t - a.evacStart) {
  const R = a.rescue, id = R.order[i], dep = R.departures[i], react = R.react[i];
  if (t >= dep) return null;
  const u0 = R.from[i], side = Math.sign(u0 - R.exitU) || 1, d0 = Math.abs(u0 - R.exitU);
  if (t < react) return { id, st: R.up[i] ? 'wait' : 'seat', u: u0, s: d0, gone: 0, since: 0, side };
  const rise = R.up[i] ? 0 : RISE + .4 * Math.min(1, R.hurt[i]);
  if (t < react + rise) return { id, st: 'rise', k: (t - react) / rise, u: u0, s: d0, gone: 0, since: 0, side };
  const post = Math.max(R.hold[i], d0 - HURRY * (t - react - rise)), line = PACE * (dep - t), s = Math.min(post, line);
  const began = line < R.hold[i] ? dep - R.hold[i] / PACE : react + rise, moving = line < R.hold[i] || post > R.hold[i];
  return { id, st: moving ? 'walk' : 'wait', u: R.exitU + side * s, s, gone: d0 - s, since: moving ? t - began : t - react - rise - (d0 - R.hold[i]) / HURRY, side, fast: moving && line >= R.hold[i] };
}
export function stillSeated(a, id) {
  if (a.evacStart == null || !a.rescue) return true;
  const i = a.rescue.order.indexOf(id); if (i < 0) return true;
  return indoor(a, i)?.st === 'seat';
}

// Surface to stand on at aircraft x: the floor, the ceiling of a wreck on its back, or a gap to step over.
function footing(a, u) {
  const D = deckAt(a, u);
  if (D) {
    if (D.bay.n[3].y > D.bay.n[0].y) return { x: D.x, y: D.y, slope: Math.atan(D.uy / (Math.abs(D.ux) < .2 ? .2 * (Math.sign(D.ux) || 1) : D.ux)), dir: Math.sign(D.ux) || 1 };
    const [, , tr, tl] = D.bay.n, f = (u - D.bay.x0) / (D.bay.x1 - D.bay.x0);
    return { x: tl.x + (tr.x - tl.x) * f, y: tl.y + (tr.y - tl.y) * f, slope: 0, dir: Math.sign(D.ux) || 1 };
  }
  const live = (a.deck || []).filter(b => !b.dead), l = live.findLast(b => b.x1 <= u), r = live.find(b => b.x0 >= u);
  if (!l && !r) return null;
  const p = l ? l.n[1] : r.n[0], q = r ? r.n[0] : l.n[1], u0 = l ? l.x1 : r.x0, u1 = r ? r.x0 : l.x1, f = u1 > u0 ? (u - u0) / (u1 - u0) : 0;
  return { x: p.x + (q.x - p.x) * f, y: p.y + (q.y - p.y) * f, slope: 0, dir: Math.sign((live[0].n[1].x - live[0].n[0].x)) || 1 };
}
// Height of the sill above the ground now: the wreck can go on settling after people start to leave.
export function sillRise(a) {
  const R = a.rescue, b = a.deck?.find(c => !c.dead && c.n[0].comp === a.mainComp && (Math.abs(c.x0 - R.exitU) < .02 || Math.abs(c.x1 - R.exitU) < .02));
  if (!b) return R.rise;
  const n = b.n[Math.abs(b.x0 - R.exitU) < .02 ? 0 : 1];
  return Math.min(4, Math.max(.45, n.y - R.base + .18));
}
// World position of a point s metres short of the sill, easing onto the sill itself at the end.
export function place(a, m) {
  const F = footing(a, m.u); if (!F) return null;
  const R = a.rescue, k = 1 - smooth(m.s / .8), drift = a.ditched ? a.cx - R.origin : 0;
  const sx = R.exit + drift - .35 * R.dir, sy = R.base + sillRise(a);
  return { x: F.x + (sx - F.x) * k, y: F.y + (sy - F.y) * k, slope: F.slope * (1 - k), dir: F.dir, k };
}

function pose(a, i, m, L) {
  const t = a.t, R0 = a.rescue, size = bodySize(a), r = hash(m.id * 5.7 + .3), staff = isCrew(m.id), hurt = R0.hurt[i], smoky = R0.need[i] > .55;
  if (m.st === 'rise') {
    const sit = staff ? seated([.05, .1, .4, 1.2, .4, 1.2, .02, .1, .07, .05], 0) : seated(a.pose, m.id * 10); sit.y = -.36 - (staff ? 0 : seatLift(a) / (size * L.h));
    const up = lerpRig(crouch(L, t), stand(L, t, 0), smooth(m.k * 2 - 1)); up.ua[0] = .9 * (1 - m.k); up.fa[0] = 1.2 * (1 - m.k) + .3;
    return m.k < .5 ? lerpRig(sit, crouch(L, t), smooth(m.k * 2)) : plant(up, L);
  }
  const g = styleFor(L, { limp: hurt > .5 ? .7 : 0, hurry: m.fast, smoke: smoky ? 1 : 0 });
  const wait = stand(L, t, 0);
  if (staff) {
    // "This way! Leave everything!" one arm sweeping, the other pointing to the exit
    const s = Math.sin(t * 5.2 + m.id * 2); wait.ua = [1.45, 1.3 + .4 * s]; wait.fa = [1.55, 1.7 + .6 * s]; wait.nk = -.12; wait.sp = .08;
  } else if (smoky) { wait.sp += .32; wait.nk += .25; wait.ua[1] = 1.2; wait.fa[1] = 2.55 + .05 * Math.sin(t * 9); }
  else {
    const v = Math.floor(r * 5), s = Math.sin(t * .9 + r * 9);
    if (v === 0) { wait.ua[0] = 1.15; wait.fa[0] = 1.3; }                                   // a hand on the seat back
    else if (v === 1) wait.nk += s > .2 ? -.35 : .1;                                         // craning to see
    else if (v === 2) { wait.ua = [.5, .45]; wait.fa = [2.1, 2.05]; wait.nk += .15; }       // hands clasped
    else if (v === 3) { wait.ua[1] = 1.25; wait.fa[1] = 1.45 + .1 * s; wait.sp += .08; }     // hand on the shoulder in front
    else { wait.ua = [2.2, 2.3]; wait.fa = [3.8, 3.9]; wait.fl = [.6, .6]; }                 // hands on head
  }
  let R = wait;
  if (m.st === 'walk') {
    const W = gait(L, m.gone / (strideLen(L, g) * size) + r, g);
    if (smoky) { W.ua[1] = 1.2; W.fa[1] = 2.55; W.sp += .2; W.nk += .15; }
    R = lerpRig(wait, W, smooth(m.since / .35));
  }
  // duck through the door and lower onto the slide
  return m.s < .45 ? lerpRig(R, crouch(L, t), smooth(1 - m.s / .45)) : R;
}

// front: only people half out of their seat, drawn over it; otherwise those in the aisle behind.
// near: only the last steps, for the doorway in the closed hull.
export function drawInside(c, V, a, { front = false, near = 0 } = {}) {
  if (!a.people || a.evacStart == null || !a.rescue) return;
  const R0 = a.rescue, z = V.z, size = bodySize(a);
  for (let i = R0.order.length - 1; i >= 0; i--) {
    const m = indoor(a, i);
    if (!m || m.st === 'seat' || (near ? m.s > near : (m.st === 'rise') !== front)) continue;
    const F = place(a, m); if (!F) continue;
    const x = (F.x - V.x) * z + V.cw, y = (V.y - F.y) * z + V.ch;
    if (x < -90 || x > V.cw * 2 + 90) continue;
    const L = look(m.id), R = pose(a, i, m, L), crewWaits = isCrew(m.id) && m.st === 'wait';
    // towards the exit; people rising from a seat still face the way the seat does
    const face = (m.st === 'rise' ? 1 : -m.side) * F.dir * (crewWaits ? -1 : 1);
    const o = { t: a.t, mood: isCrew(m.id) ? 0 : R0.fear[i] > .3 || R0.need[i] > .3 ? 1 : 0, eyes: Math.sin(a.t * 1.3 + L.phase * 3) > .985 ? 0 : 1, soot: Math.min(1, Math.max(0, R0.need[i] - .35)) };
    if (a.blood !== false) o.wounds = R0.wounds?.[i] ?? woundsFor(m.id, R0.hurt[i]);
    c.save(); c.translate(x, y); c.rotate(-F.slope * .4); c.scale(z, z); c.translate(0, -.04);
    figure(c, L, R, size, face, o); c.restore();
  }
}
