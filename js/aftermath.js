// What a crash leaves behind for the next free flight: broken buildings and trees, scorch
// and gouges, loose wreckage, and the wreck itself where it came to rest.
// Off the runways a wreck is solid. On a runway the crews have pulled the hull clear, so it
// only stands beside it, but loose pieces stay and can burst a tyre.
import {settleBays} from './structures.js';
import {drawAircraft} from './acdraw.js';
import {drawCabin} from './cabin.js';

export const MAX_WRECKS = 3, MAX_PIECES = 40, MAX_MARKS = 160;
const GAP = 5, BIN = 4;
const onRunway = (world, x0, x1) => world.runways.some(r => x1 > r.x0 - 60 && x0 < r.x1 + 60);

// Bring every separated part down to the ground, then group what lies close together.
export function restingGroups(ac) {
  const world = ac.world, parts = new Map();
  for (const n of ac.nodes) (parts.get(n.comp) ?? parts.set(n.comp, []).get(n.comp)).push(n);
  const kept = [];
  for (const list of parts.values()) {
    let gap = Infinity;
    for (const n of list) gap = Math.min(gap, n.y - (n.r || 0) - world.height(n.x));
    // still falling from a height, or in the water: it does not stay
    if (gap > 30 || list.some(n => world.height(n.x) < 0)) continue;
    if (gap > .05) for (const n of list) n.y -= gap;
    kept.push(...list);
  }
  kept.sort((a, b) => a.x - b.x);
  const groups = [];
  for (const n of kept) {
    const g = groups.at(-1);
    if (g && n.x - g.x1 < GAP) { g.nodes.push(n); g.x1 = n.x; }
    else groups.push({ nodes: [n], x0: n.x, x1: n.x });
  }
  // single struts and splinters are not worth keeping
  return groups.filter(g => g.nodes.length >= 4).map(g => {
    const top = Math.max(...g.nodes.map(n => n.y)), low = Math.min(...g.nodes.map(n => n.y));
    return { ...g, y0: low, y1: top };
  });
}

// Solid boxes that follow the outline of a wreck, a few metres wide each.
function shell(g, world) {
  const bins = new Map();
  for (const n of g.nodes) {
    const i = Math.floor(n.x / BIN);
    bins.set(i, Math.max(bins.get(i) ?? -Infinity, n.y));
  }
  return [...bins].map(([i, top]) => ({ x: i * BIN, h: top - world.height(i * BIN + BIN / 2) })).filter(b => b.h > .5);
}

// One picture per group. Drawing a finished wreck costs no more than a tree this way.
function photograph(ac, g) {
  if (typeof document === 'undefined') return null;
  const pad = 2.5, w = g.x1 - g.x0 + pad * 2, h = g.y1 - g.y0 + pad * 2;
  const z = Math.min(32, 1500 / w, 900 / h), cv = document.createElement('canvas');
  cv.width = Math.ceil(w * z); cv.height = Math.ceil(h * z);
  const V = { x: g.x0 - pad, y: g.y1 + pad, z, dpr: 1, cw: 0, ch: 0 }, ctx = cv.getContext('2d');
  const was = [ac.people, ac.xray];
  ac.people = ac.xray = false;
  try { drawAircraft(ctx, V, ac); drawCabin(ctx, V, ac); } finally { [ac.people, ac.xray] = was; }
  return { cv, x: V.x, y: V.y, w, h };
}

export class Aftermath {
  constructor() { this.wrecks = []; this.pieces = []; this.marks = []; }
  get empty() { return !this.wrecks.length && !this.pieces.length && !this.marks.length; }

  // Call before the old flight is thrown away.
  collect(ac, fx) {
    const world = ac.world;
    this.marks = fx.decals.filter(d => d.kind !== 'blood').slice(-MAX_MARKS).map(d => ({ ...d }));
    this.pieces = fx.debris.filter(d => d.rest === 1 && d.kind !== 1 && d.kind !== 4 && d.r > .25)
      .slice(-MAX_PIECES).map(d => ({ ...d, vx: 0, vy: 0, va: 0, old: true }));
    // finish what was still falling, out of sight
    const quiet = { world, t: 0, fx: { dust() {}, frag() {}, events: [] } };
    for (let i = 0; i < 1500 && world.falling.size; i++) settleBays(quiet, .01);
    for (const o of world.obst) if (o.fall || o.fallV) { o.fall = 1.5; o.fallDir ||= 1; }
    if (!ac.dead || ac.ditched) return;
    for (const n of ac.nodes) n.fire = null;
    ac.fires = [];
    const groups = restingGroups(ac).map(g => ({ x0: g.x0, x1: g.x1, y0: g.y0, y1: g.y1,
      solid: !onRunway(world, g.x0, g.x1), boxes: shell(g, world), pic: photograph(ac, g) }));
    if (groups.length) this.wrecks.push({ groups, name: ac.spec.name });
    while (this.wrecks.length > MAX_WRECKS) this.wrecks.shift();
  }

  // Put it all back into the cleaned-up world of the next flight.
  place(world, fx) {
    world.removeWrecks();
    for (const w of this.wrecks) for (const g of w.groups) if (g.solid)
      for (const b of g.boxes) world.box('wreck', b.x, BIN, b.h, { brk: 900, hp: 8, jolt: .25 });
    fx.decals = this.marks.map(d => ({ ...d }));
    fx.debris = this.pieces.map(d => ({ ...d }));
  }
  clear() { this.wrecks = []; this.pieces = []; this.marks = []; }

  // What to tell the player on the message display, if a runway is affected.
  onRunway(world) { return this.pieces.some(d => d.r > .45 && onRunway(world, d.x, d.x)); }

  draw(ctx, V, W) {
    ctx.save(); ctx.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
    for (const w of this.wrecks) for (const { pic: p } of w.groups) {
      if (!p) continue;
      const x = (p.x - V.x) * V.z + V.cw, y = (V.y - p.y) * V.z + V.ch;
      if (x > W || x + p.w * V.z < 0) continue;
      ctx.drawImage(p.cv, x, y, p.w * V.z, p.h * V.z);
    }
    ctx.restore();
  }
}

// A wheel that rolls over a large loose piece at speed bursts. Each piece does it once.
export function runOver(a) {
  if (a.airborne || Math.abs(a.cvx) < 15) return false;
  let hit = false;
  for (const d of a.fx.debris) {
    if (!d.old || !d.rest || d.r < .45 || Math.abs(d.x - a.cx) > 40) continue;
    for (const g of a.gears) {
      const n = g.wheel;
      if (g.broken || n.flat || !n.contact || Math.abs(n.x - d.x) > n.r + d.r * .6) continue;
      n.flat = true; n.r *= .77; hit = true;
      // kick the piece away
      d.old = false; d.rest = 0; d.vx = a.cvx * .4; d.vy = 5; d.va = 8;
      a.fx.frag(n.x, n.y, n.vx * .5, 2, 5, '#25252a', 6);
      a.say('TYRE BURST ON DEBRIS', 'warn');
      break;
    }
  }
  return hit;
}
