// Flight data recorder: a light 10 Hz log of what the aircraft did, the events
// that mattered, a touchdown grade and per-component structural health.
import { tr } from './i18n.js';
import { clamp, KT, FT, FPM } from './util.js';

const RATE = 0.1, MAX = 6000; // 10 minutes at 10 Hz, oldest dropped first

// Worst current load on the intact structure, 0..1 of the breaking point.
export function stress(a) {
  let worst = 0;
  for (const bm of a.sim.beams) {
    if (bm.broken || bm.a.comp !== a.mainComp) continue;
    const dx = bm.b.x - bm.a.x, dy = bm.b.y - bm.a.y;
    const s = Math.hypot(dx, dy) / bm.rest - 1;
    const lim = s > 0 ? bm.snapT : (bm.snapC || bm.snapT);
    const v = Math.max(bm.damage, lim ? Math.abs(s) / lim : 0);
    if (v > worst) worst = v;
  }
  return Math.min(1, worst);
}

export class BlackBox {
  constructor(a) {
    this.rows = []; this.events = []; this.next = 0; this.t0 = a.world.time;
    this.td = null; this.wasStall = false; this.wasDead = false;
  }
  mark(a, type, label) {
    const t = a.world.time - this.t0;
    if (this.events.some(e => e.type === type && Math.abs(e.t - t) < 1)) return;
    this.events.push({ t, type, label });
  }
  sample(a) {
    // touchdown and bounce tracking runs every tick
    if (a.touched && !this.td) {
      this.td = { t: a.world.time, sink: a.stats.touchdown, g: 1, bounces: 0, height: 0, x: a.cx, air: false, done: false, base: a.cy };
      this.mark(a, 'touchdown', 'Touchdown');
    }
    const td = this.td;
    if (td && !td.done) {
      const since = a.world.time - td.t;
      td.g = Math.max(td.g, a.gTot || 1);
      // a bounce is the wheels leaving the runway by more than a hand's width, not a strut flexing
      if (a.airborne && !td.air) { td.air = true; td.counted = false; td.base ??= a.cy; }
      if (a.airborne && td.air) {
        const up = a.cy - td.base;
        td.height = Math.max(td.height, up);
        if (up > .25 && !td.counted) { td.counted = true; td.bounces++; }
      }
      if (!a.airborne) { td.air = false; td.base = a.cy; }
      if (since > 6 || a.dead) td.done = true;
    }
    if (a.stall && !this.wasStall && a.airborne) this.mark(a, 'stall', 'Stall');
    this.wasStall = a.stall;
    if (a.dead && !this.wasDead) this.mark(a, 'impact', a.ditched ? 'Water entry' : 'First contact');
    this.wasDead = a.dead;
    if (a.world.time < this.next) return;
    this.next = a.world.time + RATE;
    const fuelMax = a.spec.mass.fuelMax;
    this.rows.push({
      t: a.world.time - this.t0,
      ias: a.ias * KT,
      agl: Math.max(0, a.agl ?? 0) * FT,
      vs: a.vs * FPM,
      g: a.gN ?? 1,
      thr: a.ctl.throttle * 100,
      n1: 100 * a.engines.reduce((s, e) => s + (e.alive ? e.n : 0), 0) / a.engines.length,
      fuel: 100 * a.fuel / fuelMax,
      stress: 100 * stress(a),
      pitch: a.pitch * 180 / Math.PI, gear: a.gearPos, stall: a.stall, air: a.airborne, // for verdict.js
    });
    if (this.rows.length > MAX) this.rows.splice(0, this.rows.length - MAX);
  }
  // A touchdown grade from sink rate, load and bounce.
  grade() {
    const td = this.td;
    if (!td) return null;
    const fpm = -td.sink * FPM;
    let score = 100;
    // under about 240 fpm is a good touchdown; 600 fpm is hard; gear fails well beyond that
    score -= clamp((fpm - 240) / 6, 0, 60);
    score -= clamp((td.g - 1.6) * 25, 0, 30);
    score -= td.bounces * 15 + clamp((td.height - .25) * 20, 0, 20);
    score = Math.round(clamp(score, 0, 100));
    const letter = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';
    return { score, letter, fpm: Math.round(fpm), g: td.g, bounces: td.bounces, height: td.height, x: td.x };
  }
}

// ---- charts
const ROWS = [
  { key: 'ias', label: 'Airspeed', unit: 'kt', color: '#7fd1ff' },
  { key: 'agl', label: 'Height', unit: 'ft AGL', color: '#9be7a0' },
  { key: 'vs', label: 'Vertical speed', unit: 'fpm', color: '#ffd27a', zero: true },
  { key: 'g', label: 'Load', unit: 'g', color: '#ff9f7a', zero: true },
  { key: 'thr', label: 'Throttle / engine', unit: '%', color: '#d7c3ff', also: 'n1', fixed: [0, 105] },
  { key: 'fuel', label: 'Fuel', unit: '%', color: '#f4e285', fixed: [0, 100] },
  { key: 'stress', label: 'Structural stress', unit: '% of failure', color: '#ff6b6b', fixed: [0, 100] },
];
const COLORS = { touchdown: '#9be7a0', impact: '#ff6b6b', stall: '#ffd27a', fail: '#ff9f7a' };

export function drawCharts(ctx, w, h, box, cursor = null) {
  ctx.clearRect(0, 0, w, h);
  const rows = box.rows;
  ctx.font = '600 11px system-ui, sans-serif';
  if (rows.length < 2) {
    ctx.fillStyle = '#c9d1d9'; ctx.fillText(tr('No flight data yet'), 12, 20);
    return null;
  }
  const t0 = rows[0].t, t1 = rows[rows.length - 1].t, L = 8, Rt = w - 8;
  const X = t => L + (t - t0) / Math.max(1e-6, t1 - t0) * (Rt - L);
  const base = h - 18 - 26, band = base / ROWS.length; // event names have two lanes under the charts
  let hit = null;
  if (cursor != null) {
    const t = t0 + clamp((cursor - L) / (Rt - L), 0, 1) * (t1 - t0);
    hit = rows.reduce((b, r) => Math.abs(r.t - t) < Math.abs(b.t - t) ? r : b, rows[0]);
  }
  ROWS.forEach((R, i) => {
    const top = i * band + 2, bot = top + band - 6;
    let lo = Infinity, hi = -Infinity;
    for (const r of rows) { lo = Math.min(lo, r[R.key], R.also ? r[R.also] : Infinity); hi = Math.max(hi, r[R.key], R.also ? r[R.also] : -Infinity); }
    if (R.fixed) { lo = Math.min(lo, R.fixed[0]); hi = Math.max(hi, R.fixed[1]); }
    if (R.zero) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    if (hi - lo < 1e-3) { hi += 1; lo -= 1; }
    const Y = v => bot - (v - lo) / (hi - lo) * (bot - top - 12);
    ctx.fillStyle = 'rgba(255,255,255,.035)'; ctx.fillRect(L, top, Rt - L, bot - top);
    if (R.zero && lo < 0 && hi > 0) { ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.beginPath(); ctx.moveTo(L, Y(0)); ctx.lineTo(Rt, Y(0)); ctx.stroke(); }
    const line = (key, color, width) => {
      ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
      rows.forEach((r, j) => { const x = X(r.t), y = Y(r[key]); j ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
      ctx.stroke();
    };
    if (R.also) line(R.also, 'rgba(215,195,255,.45)', 1);
    line(R.key, R.color, 1.6);
    ctx.fillStyle = '#c9d1d9';
    const value = hit ? hit[R.key] : rows[rows.length - 1][R.key];
    const fmt = v => R.key === 'g' ? v.toFixed(2) : Math.round(v);
    ctx.fillText(`${tr(R.label)}  ${fmt(value)} ${tr(R.unit)}` + (R.also ? `  ·  ${tr('engine')} ${Math.round(hit ? hit[R.also] : rows[rows.length - 1][R.also])}%` : ''), L + 4, top + 11);
    ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(201,209,217,.55)';
    ctx.fillText(`${fmt(lo)} – ${fmt(hi)}`, Rt - 4, top + 11); ctx.textAlign = 'left';
  });
  // events
  const lanes = [-1e9, -1e9];
  for (const e of box.events) {
    if (e.t < t0 || e.t > t1) continue;
    const x = X(e.t);
    ctx.strokeStyle = COLORS[e.type] || '#fff'; ctx.globalAlpha = .7; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(x, 2); ctx.lineTo(x, base); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    ctx.fillStyle = COLORS[e.type] || '#fff';
    const name = tr(e.label), wide = ctx.measureText(name).width, lx = clamp(x - wide / 2, L, Rt - wide), lane = lanes.findIndex(end => lx > end + 8);
    if (lane < 0) continue; // no room: the line still marks the moment
    lanes[lane] = lx + wide;
    ctx.fillText(name, lx, base + 10 + lane * 13);
  }
  // time axis
  ctx.fillStyle = 'rgba(201,209,217,.7)';
  ctx.fillText(Math.max(0, t0).toFixed(0) + ' s', L, h - 3);
  ctx.textAlign = 'right'; ctx.fillText(t1.toFixed(0) + ' s', Rt, h - 3); ctx.textAlign = 'left';
  if (hit) {
    const x = X(hit.t);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, 2); ctx.lineTo(x, h - 16); ctx.stroke();
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText(hit.t.toFixed(1) + ' s', clamp(x, 30, w - 30), h - 3); ctx.textAlign = 'left';
  }
  return hit;
}

// ---- damage inspector: health of each major part, 0..100
function beamHealth(list) {
  if (!list.length) return 100;
  let loss = 0;
  for (const bm of list) loss += bm.broken ? 1 : Math.min(1, bm.damage * .7 + Math.abs(bm.def || 0) * 3);
  return Math.round(100 * (1 - loss / list.length));
}
export function health(a) {
  const beams = a.sim.beams;
  const parts = [];
  // fuselage sections along the original body axis
  const S = a.spec, fus = beams.filter(b => b.tag === 'fus' && b.a.lx0 != null && b.b.lx0 != null);
  const secs = [['Nose', S.Ln * .45, Infinity], ['Fwd cabin', 0, S.Ln * .45], ['Aft cabin', -S.Lt * .45, 0], ['Tail cone', -Infinity, -S.Lt * .45]];
  for (const [name, lo, hi] of secs) {
    const list = fus.filter(b => { const x = (b.a.lx0 + b.b.lx0) / 2; return x >= lo && x < hi; });
    if (list.length) parts.push({ name, hp: beamHealth(list), group: 'Fuselage' });
  }
  for (const w of a.wings) {
    const set = new Set(w.nodes);
    const hp = w.on === false ? 0 : beamHealth(beams.filter(b => (b.tag === 'wing' || b.tag === 'attach') && (set.has(b.a) || set.has(b.b))));
    parts.push({ name: a.wings.length > 1 ? (w.side > 0 ? 'Near wing' : 'Far wing') : 'Wing', hp, group: 'Wings' });
  }
  parts.push({ name: 'Tail', hp: beamHealth(beams.filter(b => ['fin', 'stab', 'sattach'].includes(b.tag))), group: 'Tail' });
  a.engines.forEach((e, i) => {
    const set = new Set(e.nodes);
    const hp = !e.alive ? 0 : Math.min(beamHealth(beams.filter(b => ['eng', 'pylon'].includes(b.tag) && (set.has(b.a) || set.has(b.b)))), e.fire ? 40 : 100);
    parts.push({ name: a.engines.length > 1 ? `Engine ${i + 1}` : 'Engine', hp, group: 'Engines', fire: !!e.fire });
  });
  a.gears.forEach(g => {
    parts.push({ name: (g.main ? 'Main gear' : 'Nose gear') + (a.gears.filter(o => o.main === g.main).length > 1 ? ' ' + (a.gears.filter(o => o.main === g.main).indexOf(g) + 1) : ''), hp: g.broken ? 0 : beamHealth(g.beams), group: 'Gear' });
  });
  return parts;
}
