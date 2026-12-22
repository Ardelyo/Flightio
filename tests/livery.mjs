// Paint and hull: every stripe meets itself at every panel joint, the skin is one smooth line,
// and the inside is drawn for every bay, whole or torn. Run: node tests/livery.mjs
import assert from 'node:assert/strict';
import {Aircraft, SPECS} from '../js/aircraft.js';
import {Sim} from '../js/physics.js';
import {World} from '../js/world.js';
import {FX} from '../js/fx.js';
import {decorate, trace} from '../js/acdraw.js';
import {paintInterior} from '../js/interior.js';

const V = {x: 0, y: 0, z: 1, cw: 0, ch: 0, dpr: 1};
for (const id of Object.keys(SPECS)) {
  const w = new World(), fx = new FX(w), s = new Sim(w); fx.sim = s;
  const a = new Aircraft(s, w, fx, id, {x: 0, alt: 300, speed: 80, throttle: .5});
  if (!a.layers) decorate(a);
  // where a cell's paint crosses its left or right frame, as [colour, height]
  const at = (c, u) => { const [l, r, tr, tl] = c.n, lo = u ? r : l, hi = u ? tr : tl, out = new Map();
    for (const p of c.prims) if (p[0] === 'p' && p[2][0] === '#' && p[2].length === 7) for (const [pu, pv] of p[1]) if (Math.abs(pu - u) < .075 && pv > .02 && pv < .98) { const y = lo.ly + (hi.ly - lo.ly) * pv; out.set(p[2], [...out.get(p[2]) || [], y]); }
    return out; };
  let joints = 0;
  for (const c of a.cells) if (c.kind === 'fus') {
    const next = a.cells.find(q => q.kind === 'fus' && q.row === c.row && q.i === c.i + 1); if (!next) continue;
    const L = at(c, 1), R = at(next, 0), tol = id === 'meridian' ? .06 : .03;
    for (const [col, ys] of L) for (const y of ys) if (R.has(col)) { joints++; assert.ok(R.get(col).some(q => Math.abs(q - y) < tol), `${id}: ${col} steps at ${c.x1.toFixed(1)} m: ${y.toFixed(2)} against ${R.get(col).map(q => q.toFixed(2))}`); }
  }
  assert.ok(joints > 12, `${id}: only ${joints} joints compared`);
  // no kinks: the outline leaves each frame in the direction it arrived
  let before = null, frames = 0;
  for (const c of a.cells.filter(c => c.kind === 'fus' && c.row === 0).sort((p, q) => p.i - q.i)) {
    const curve = []; trace({moveTo() {}, lineTo() {}, closePath() {}, bezierCurveTo: (...p) => curve.push(p)}, V, c);
    const [x1, y1, x2, y2, x, y] = curve[0], p = c.n[0], out = Math.atan2(y1 + p.y, x1 - p.x);
    if (before != null) { frames++; assert.ok(Math.abs(out - before) < .03, `${id}: the belly is bent at ${c.x0.toFixed(1)} m`); }
    before = Math.atan2(y - y2, x - x2);
  }
  assert.ok(frames > 8);
  // the interior draws with finite numbers for every bay
  let calls = 0;
  const bad = (name, args) => { calls++; for (const q of args) if (typeof q === 'number' && !Number.isFinite(q)) assert.fail(`${id}: ${name}(${args})`); return {addColorStop() {}}; };
  const ctx = new Proxy({}, {get: (_, name) => (...args) => bad(name, args), set: () => true});
  for (const wreck of [false, true]) for (const c of a.cells) if (c.kind === 'fus') { const was = [c.soot, c.crumple]; if (wreck) [c.soot, c.crumple] = [.7, .3]; const n = calls; paintInterior(ctx, c, a, 60, wreck); [c.soot, c.crumple] = was; assert.ok(calls - n > 20, `${id}: bay ${c.i} is empty`); }
}
console.log('Livery, hull line and interiors passed');
