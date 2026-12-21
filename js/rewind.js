// "Try again from 10 seconds before": light snapshots of the whole flight, once a second,
// while the airframe is still in one piece. The structure is rebuilt the same way every time,
// so copying plain values back by index restores the exact motion, loads and controls.
import {captureBays} from './structures.js';

const EVERY = 1, KEEP = 40, BACK = 10;
const plain = v => v === null || typeof v !== 'object' && typeof v !== 'function' && v !== undefined;
const save = o => { const s = {}; for (const k in o) { const d = Object.getOwnPropertyDescriptor(o, k); if (d && 'value' in d && plain(d.value)) s[k] = d.value; } return s; };
const LISTS = ['nodes', 'beams', 'engines', 'gears', 'wings', 'stabs', 'cells'];

export class Rewind {
  constructor() { this.shots = []; this.next = 0; }
  sample(a, mode, box) {
    if (a.t < this.next || a.dead || a.ditched || a.stats.breaks) return;
    this.next = a.t + EVERY;
    const W = a.world, sim = a.sim;
    this.shots.push({
      t: a.t, time: W.time, ac: save(a), sim: save(sim), ctl: save(a.ctl), stats: save(a.stats), pv: { ...a._pv },
      lists: LISTS.map(k => (k === 'nodes' || k === 'beams' ? sim[k] : a[k]).map(save)),
      fires: a.fires.map(n => [n.id, { ...n.fire }]),
      mode: mode && { ...save(mode), state: mode.state && { ...mode.state } },
      box: { next: box.next, td: box.td && { ...box.td }, wasStall: box.wasStall },
      bays: captureBays(W), obst: W.obst.map(o => [o.gone, o.fall, o.hp]),
    });
    if (this.shots.length > KEEP) this.shots.shift();
  }
  // the moment to go back to: ten seconds before the crash, or the start if it came sooner
  pick(diedAt) {
    let s = this.shots[0] ?? null;
    for (const o of this.shots) if (o.t <= diedAt - BACK) s = o;
    return s;
  }
}

// Undo what the crash did to buildings and trees.
export function restoreWorld(W, s) {
  for (const o of W.damaged) for (const b of o.parts) { b.y0 = b.base; b.y1 = b.base + b.height; b.damage = b.state = b.vy = 0; }
  W.damaged.clear(); W.falling.clear();
  for (let i = 0; i < s.bays.length; i += 6) {
    const o = W.obst[s.bays[i]], b = o.parts[s.bays[i + 1]];
    [b.state, b.damage, b.y0, b.y1] = s.bays.slice(i + 2, i + 6);
    W.damaged.add(o); if (b.state === 1) W.falling.add(b);
  }
  W.obst.forEach((o, i) => { if (s.obst[i]) [o.gone, o.fall, o.hp] = s.obst[i]; o.fallV = 0; o.scars = null; });
  W.time = s.time;
}

// Put a freshly built aircraft of the same kind into the saved state.
export function restoreFlight(a, s, mode, box) {
  const sim = a.sim;
  LISTS.forEach((k, i) => (k === 'nodes' || k === 'beams' ? sim[k] : a[k]).forEach((o, j) => Object.assign(o, s.lists[i][j])));
  Object.assign(sim, s.sim); Object.assign(a, s.ac); Object.assign(a.ctl, s.ctl); Object.assign(a.stats, s.stats); Object.assign(a._pv, s.pv);
  a.fires = s.fires.map(([id, f]) => { const n = sim.nodes[id]; n.fire = { ...f }; return n; });
  a.touched = false;
  // passengers move with their seats: a stale speed here would read as a violent jolt
  a.rigs?.forEach((r, i) => { const [l, h] = a.seats[i].n; r.vx = .6 * l.vx + .4 * h.vx; r.vy = .6 * l.vy + .4 * h.vy; r.spin = 0; });
  if (mode && s.mode) { Object.assign(mode, s.mode, { saved: false, rewound: true }); if (s.mode.state) mode.state = { ...s.mode.state }; }
  if (box) {
    const now = s.time - box.t0;
    box.rows = box.rows.filter(r => r.t <= now); box.events = box.events.filter(e => e.t <= now);
    Object.assign(box, s.box, { td: s.box.td && { ...s.box.td }, wasDead: false });
  }
}
