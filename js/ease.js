// Continuity. Poses are chosen by state (walking, waving, kneeling...), and a change of state would
// otherwise change the drawing in a single frame. Here every figure remembers how it was last drawn.
// When the wanted pose jumps, the gap is kept as an offset that fades out over a fraction of a
// second, so limbs swing across instead of switching. Steady motion passes through untouched.
// Presentation only: nothing here feeds the simulation, and a jump in time (replay) starts afresh.
import { rig } from './people.js';
import { smooth } from './util.js';

const memory = new WeakMap();
// v: wanted values. tol: per-value [floor, per second squared] of change that counts as smooth.
// shift: how far each value's frame of reference moved since the last call (or null).
export function ease(owner, key, v, t, tol, o = {}) {
  let store = memory.get(owner); if (!store) memory.set(owner, store = new Map());
  let s = store.get(key);
  const n = v.length, dt = s ? t - s.t : 0;
  if (!s || dt < 0 || dt > .3 || s.raw.length !== n) {
    s = { t, raw: v.slice(), out: v.slice(), rate: new Array(n).fill(0), fresh: true, off: new Array(n).fill(0), t0: -9, T: 1, ref: o.ref || null };
    store.set(key, s); return s.out;
  }
  if (dt > 0) {
    // a figure carried by something moves with it
    if (o.ref && s.ref) for (let i = 0; i < o.ref.length; i++) { const d = o.ref[i] - s.ref[i]; s.raw[i] += d; s.out[i] += d; }
    s.ref = o.ref || null;
    let jump = false, far = 0;
    // the step right after a jump has no known rate yet, so it is judged more loosely
    const loose = s.fresh ? 3 : 1;
    if (!o.free) for (let i = 0; i < n; i++) {
      const [lo, k] = tol(i), d = v[i] - s.raw[i], e = Math.abs(d - s.rate[i] * dt);
      if (e > loose * (lo + k * dt * dt) + .3 * Math.abs(s.rate[i] * dt)) { jump = true; far = Math.max(far, e / lo); }
    }
    if (jump) {
      const T = Math.min(.75, .28 + .012 * far);
      for (let i = 0; i < n; i++) s.off[i] = s.out[i] + s.rate[i] * dt - v[i];
      s.t0 = t; s.T = T; s.fresh = true; s.rate.fill(0);
    } else { for (let i = 0; i < n; i++) s.rate[i] = (v[i] - s.raw[i]) / dt; s.fresh = false; }
    s.t = t;
  }
  const k = 1 - smooth((t - s.t0) / s.T);
  s.raw = v.slice();
  s.out = k > 0 ? v.map((x, i) => x + s.off[i] * k) : v.slice();
  return s.out;
}
export const forget = (owner, key) => memory.get(owner)?.delete(key);
// what is on screen now, for the tests
export const shown = owner => memory.get(owner) ?? new Map();

const PAIRS = ['th', 'sn', 'ft', 'ua', 'fa', 'fl'];
const TOL = i => i < 2 ? [.03, 34] : i < 4 ? [.12, 60] : i < 6 ? [.03, 30] : [.12, 170];
// F: {x, y, rot, face, R} with x, y in world metres. ref: moving point the figure rides on.
export function glide(owner, key, F, t, ref) {
  const R = F.R, v = [F.x, F.y, F.rot || 0, F.face, R.x, R.y, R.sp, R.nk];
  for (const k of PAIRS) v.push(R[k][0], R[k][1]);
  const u = ease(owner, key, v, t, TOL, { ref }), Q = rig();
  [Q.x, Q.y, Q.sp, Q.nk] = u.slice(4, 8);
  PAIRS.forEach((k, i) => { Q[k] = [u[8 + 2 * i], u[9 + 2 * i]]; });
  // turning round: seen from the side the body narrows, but never to nothing
  const f = u[3], face = Math.abs(f) < .22 ? .22 * (f < 0 ? -1 : 1) : f;
  return { x: u[0], y: u[1], rot: u[2], face, R: Q };
}
