// Aircraft: builds a soft-body airframe from a spec, then runs aerodynamics, engines, systems and damage.
import { G, Sim } from './physics.js';

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const rnd = (a = 1, b) => b === undefined ? Math.random() * a : a + Math.random() * (b - a);

export const SPECS = {
  finch: {
    id: 'finch', name: 'Finch T1', sub: 'Light trainer · piston single', Ln: 2.7, Lt: 4.9, R: 0.6, rows: 2, ds: 0.56, nr: 0.11, str: 0.6,
    noseLen: 1.5, noseTop: 0.32, noseBot: -0.42, noseCap: 0.5, tailLen: 3.9, tailTop: 0.42, tailBot: 0.16, tailCap: 0.45,
    canopy: [-1.5, 0.95, 0.52], floorY: 0,
    mass: { fus: 300, wing: 85, tail: 28, gear: 42, payload: 170, fuelMax: 120, fuel: 90 },
    wing: { x0: 0.3, y: -0.42, cr: 1.65, ct: 1.15, span: 5.2, sweep: 0.12, drop: 0.5, rise: 0.42, S: 15.2, cla: 4.9, a0: -0.04, as: 0.27, cd0: 0.034, k: 0.058, acAhead: 0.12 },
    flap: { da: 0.05, cd: 0.014 },
    tail: { S: 3.3, x0: 0.35, cr: 1.05, ct: 0.7, sweep: 0.25, y: 0.28, drop: 0.26, rise: 0.22, a: 3.6, tau: 0.55, inc: -0.02, dmax: 0.45 },
    fin: { x0: 0.3, cr: 1.25, ct: 0.6, sweep: 0.75, h: 1.35 },
    gear: { len: 0.7, wr: 0.19, noseX: 1.75, aft: 0.3, defl: 0.07, fixed: true },
    engine: { type: 'prop', P: 134000, Ts: 3100, eta: 0.8, mass: 185, rad: 0.95, spool: 1.6, burn: 0.011 },
    vne: 88, gLimit: 5.5, vr: 30, vapp: 36,
  },
  arrow: {
    id: 'arrow', name: 'Arrow J2', sub: 'Jet trainer · single turbofan', Ln: 5.4, Lt: 6.6, R: 0.78, rows: 2, ds: 0.75, nr: 0.15, str: 0.55,
    noseLen: 3.4, noseTop: -0.12, noseBot: -0.34, noseCap: 0.8, tailLen: 3.6, tailTop: 0.5, tailBot: 0.0, tailCap: 0.5,
    canopy: [0.3, 3.5, 0.62], floorY: 0,
    mass: { fus: 1500, wing: 340, tail: 120, gear: 190, payload: 200, fuelMax: 1300, fuel: 900 },
    wing: { x0: -0.3, y: -0.3, cr: 2.7, ct: 1.0, span: 4.7, sweep: 1.7, drop: 0.55, rise: 0.45, S: 17.5, cla: 4.4, a0: -0.02, as: 0.29, cd0: 0.02, k: 0.08, acAhead: 0.2 },
    flap: { da: 0.05, cd: 0.014 },
    tail: { S: 4.6, x0: 0.3, cr: 1.6, ct: 0.7, sweep: 1.0, y: 0.15, drop: 0.3, rise: 0.25, a: 3.6, tau: 0.6, inc: -0.02, dmax: 0.45 },
    fin: { x0: 0.5, cr: 2.3, ct: 0.9, sweep: 1.7, h: 2.1 },
    gear: { len: 1.0, wr: 0.27, noseX: 3.2, aft: 0.55, defl: 0.09 },
    engine: { type: 'jet', T: 27000, mass: 620, x0: -4.2, x1: -1.4, spool: 0.45, burn: 2.4e-5 },
    vne: 265, gLimit: 8, vr: 62, vapp: 72,
  },
  meridian: {
    id: 'meridian', name: 'Meridian 220', sub: 'Airliner · twin turbofan', Ln: 17.2, Lt: 20.4, R: 2.0, rows: 3, ds: 1.25, nr: 0.28, str: 0.4,
    noseLen: 5.6, noseTop: -0.25, noseBot: -1.05, noseCap: 1.0, tailLen: 11.5, tailTop: 1.7, tailBot: 0.85, tailCap: 1.1, floorY: -0.55,
    mass: { fus: 19000, wing: 4200, tail: 1500, gear: 2200, payload: 9000, fuelMax: 18000, fuel: 9000 },
    wing: { x0: 1.5, y: -1.35, cr: 6.4, ct: 1.7, span: 17, sweep: 7.6, drop: 1.25, rise: 0.95, S: 122, cla: 5.2, a0: -0.035, as: 0.25, cd0: 0.022, k: 0.042, acAhead: 0.55 },
    flap: { da: 0.06, cd: 0.017 },
    tail: { S: 31, x0: 1.0, cr: 3.9, ct: 1.5, sweep: 3.0, y: 0.95, drop: 0.5, rise: 0.4, a: 4.0, tau: 0.5, inc: -0.035, dmax: 0.44 },
    fin: { x0: 1.3, cr: 5.6, ct: 2.0, sweep: 5.0, h: 6.0 },
    gear: { len: 2.9, wr: 0.58, noseX: 13.4, aft: 1.4, defl: 0.12 },
    engine: { type: 'pod', T: 118000, mass: 2500, len: 3.8, rad: 0.98, fwd: 1.5, drop: 1.18, spool: 0.3, burn: 1.6e-5, reverse: true },
    vne: 185, gLimit: 3.6, vr: 74, vapp: 72,
  },
};

const LIFT_W = [[0.34, 0.11], [0.26, 0.09], [0.15, 0.05]];
const addM = (n, dm) => { n.m += dm; n.w = 1 / n.m; };

function build(sim, S, wx, gx) {
  const P = { cells: [], wings: [], stabs: [], gears: [], engines: [], first: sim.nodes.length };
  const { Ln, Lt, R } = S, nr = S.nr, str = S.str || 1;
  const bmap = new Map();
  const beam = (a, b, o) => {
    const k = a.id < b.id ? a.id * 4096 + b.id : b.id * 4096 + a.id;
    let bm = bmap.get(k);
    if (!bm) { bm = sim.beam(a, b, o); bmap.set(k, bm); }
    return bm;
  };
  const cell = (ns, kind, o, extra) => {
    const [a, b, c, d] = ns, beams = [], od = { ...o, s: (o.s || 1) * 0.85 };
    if (d) beams.push(beam(a, b, o), beam(b, c, o), beam(c, d, o), beam(d, a, o), beam(a, c, od), beam(b, d, od));
    else beams.push(beam(a, b, o), beam(b, c, o), beam(c, a, o));
    const tris = d ? [sim.tri(a, b, c), sim.tri(a, c, d)] : [sim.tri(a, b, c)];
    let lx = 0, ly = 0;
    for (const n of ns) { lx += n.x / ns.length; ly += n.y / ns.length; }
    const ce = { n: ns, beams, tris, kind, skin: 0, crumple: 0, soot: 0, dead: false, lx, ly, ...extra };
    P.cells.push(ce);
    return ce;
  };
  const prof = x => {
    const tN = clamp((x - (Ln - S.noseLen)) / S.noseLen, 0, 1), tT = clamp((-Lt + S.tailLen - x) / S.tailLen, 0, 1);
    let top = R - (R - S.noseTop) * tN * tN - (R - S.tailTop) * tT * tT;
    const bot = -R + (S.noseBot + R) * tN * tN + (S.tailBot + R) * (tT * tT * (3 - 2 * tT));
    if (S.canopy) {
      const [c0, c1, ch] = S.canopy;
      if (x > c0 && x < c1) top += ch * Math.pow(Math.sin(Math.PI * (x - c0) / (c1 - c0)), 0.6);
    }
    return [bot, top];
  };
  P.prof = prof;

  // ---- fuselage ladder truss
  const xa = -Lt + S.tailCap, xb = Ln - S.noseCap, ns = Math.round((xb - xa) / S.ds) + 1, rows = S.rows;
  const grid = [], xs = [];
  const nfus = rows * ns + 2, mf = S.mass.fus / nfus, side = (Ln + Lt) * 2 * R;
  const no = { r: nr, tag: 'fus', cdn: side / nfus, cda: side / nfus * 0.008 };
  for (let i = 0; i < ns; i++) xs.push(xa + (xb - xa) * i / (ns - 1));
  for (let r = 0; r < rows; r++) {
    grid[r] = [];
    for (let i = 0; i < ns; i++) {
      const [bot, top] = prof(xs[i]);
      const y = rows === 2 ? (r ? top : bot) : r === 0 ? bot : r === 2 ? top : clamp(S.floorY, bot + 0.3 * (top - bot), top - 0.3 * (top - bot));
      grid[r][i] = sim.node(xs[i], y, mf, no);
      grid[r][i].st = i;
    }
    for (let i = 0; i < ns; i++) grid[r][i].axn = grid[r][i + 1] || grid[r][i - 1];
  }
  const nose = sim.node(Ln, (S.noseTop + S.noseBot) / 2, mf, { ...no, r: nr * 1.2 });
  const tailN = sim.node(-Lt, (S.tailTop + S.tailBot) / 2, mf, no);
  nose.axn = grid[rows - 1][ns - 1]; tailN.axn = grid[rows - 1][0];
  const near = x => { let b = 0; for (let i = 1; i < ns; i++) if (Math.abs(xs[i] - x) < Math.abs(xs[b] - x)) b = i; return b; };
  const W = S.wing;
  for (let i = 0; i < ns - 1; i++) for (let r = 0; r < rows - 1; r++) {
    const xm = (xs[i] + xs[i + 1]) / 2, box = xm > wx - W.cr * 0.85 && xm < wx + W.cr * 0.4;
    cell([grid[r][i], grid[r][i + 1], grid[r + 1][i + 1], grid[r + 1][i]], 'fus', { tag: 'fus', s: str * (box ? 1.6 : 1) }, { row: r, i, x0: xs[i], x1: xs[i + 1] });
  }
  for (let r = 0; r < rows - 1; r++) {
    cell([grid[r][ns - 1], nose, grid[r + 1][ns - 1]], 'nose', { tag: 'fus', s: str * 0.9 }, { row: r });
    cell([tailN, grid[r][0], grid[r + 1][0]], 'tailcone', { tag: 'fus', s: str }, { row: r });
  }
  // payload + cockpit
  const pr = rows === 3 ? 1 : 0, pl = [];
  const p0 = S.canopy ? S.canopy[0] : -Lt + S.tailLen * 0.5, p1 = S.canopy ? S.canopy[1] : Ln - S.noseLen * 0.5;
  for (let i = 0; i < ns; i++) if (xs[i] >= p0 && xs[i] <= p1) pl.push(grid[pr][i]);
  for (const n of pl) addM(n, S.mass.payload / pl.length);
  const E = S.engine;
  if (E.type === 'prop') {
    addM(nose, E.mass * 0.4);
    for (let r = 0; r < rows; r++) addM(grid[r][ns - 1], E.mass * 0.6 / rows);
  } else if (E.type === 'jet') {
    const l = [];
    for (let i = 0; i < ns; i++) if (xs[i] >= E.x0 && xs[i] <= E.x1) l.push(grid[0][i], grid[1][i]);
    for (const n of l) addM(n, E.mass / l.length);
  }

  // ---- lifting surfaces (near side drawn in front, far side behind)
  const attach = (n, x, o, far) => {
    const i = near(x);
    beam(n, grid[0][i], o); beam(n, grid[1][i], o);
    beam(n, grid[0][clamp(i + far, 0, ns - 1)], o);
  };
  const iL = near(wx + 0.25 * W.cr), iT = near(wx - 0.75 * W.cr);
  for (const sd of [-1, 1]) {
    const w = { side: sd, nd: [], nodes: [], wt: [], ok: [], on: true, cells: [], attach: [], leak: 0, fuel: 0 };
    const fr = [0, 0.42, 1], cdn = W.S / 12 * 1.25;
    for (let j = 0; j < 3; j++) {
      const le = wx + 0.25 * W.cr - W.sweep * fr[j], ch = W.cr + (W.ct - W.cr) * fr[j], y = W.y + fr[j] * (sd > 0 ? -W.drop : W.rise);
      const a = sim.node(le, y, S.mass.wing / 6, { r: nr * 0.8, tag: 'wing', cdn, cda: cdn * 0.02 });
      const b = sim.node(le - ch, y, S.mass.wing / 6, { r: nr * 0.8, tag: 'wing', cdn, cda: cdn * 0.02 });
      a.axn = b; b.axn = a;
      if (j < 2) { addM(a, S.mass.fuel / 8); addM(b, S.mass.fuel / 8); a.dry = a.m - S.mass.fuel / 8; b.dry = b.m - S.mass.fuel / 8; }
      w.nd.push([a, b]); w.nodes.push(a, b); w.wt.push(LIFT_W[j][0], LIFT_W[j][1]); w.ok.push(true, true);
    }
    const ao = { tag: 'attach', s: str, yT: 0.05, yC: 0.04, maxT: 0.2, snapT: 0.14, ref: w };
    const n0 = sim.beams.length;
    attach(w.nd[0][0], w.nd[0][0].x, ao, -1); attach(w.nd[0][1], w.nd[0][1].x, ao, 1);
    w.attach = sim.beams.slice(n0);
    for (let j = 0; j < 2; j++)
      w.cells.push(cell([w.nd[j][1], w.nd[j][0], w.nd[j + 1][0], w.nd[j + 1][1]], 'wing', { tag: 'wing', s: str * 1.3, ref: w }, { side: sd, j, ref: w }));
    P.wings.push(w);
    if (E.type === 'pod') {
      const le = w.nd[1][0], cx = le.x + E.fwd, cy = le.y - E.drop, hw = E.len / 2, hh = E.rad * 0.85;
      const eo = { r: nr, tag: 'eng', buoy: 0.2, cdn: 0.05 };
      const q = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([dx, dy]) => sim.node(cx + dx, cy + dy, E.mass / 4, eo));
      const e = { type: 'pod', nodes: q, side: sd, wing: w, alive: true, n: 0, T: 0, rev: 0, fire: 0, pylons: [], spin: 0, cowl: true };
      e.cell = cell(q, 'eng', { tag: 'eng', s: str * 2.5, ref: e }, { side: sd, ref: e });
      const po = { tag: 'pylon', s: str, yT: 0.03, snapT: 0.085, maxT: 0.15, ref: e };
      const p0 = sim.beams.length;
      beam(q[2], le, po); beam(q[2], w.nd[0][0], po); beam(q[3], le, po); beam(q[3], w.nd[1][1], po); beam(q[3], w.nd[0][0], po);
      e.pylons = sim.beams.slice(p0);
      P.engines.push(e);
    }
  }
  if (E.type === 'prop') P.engines.push({ type: 'prop', nodes: [nose, grid[0][ns - 1], grid[rows - 1][ns - 1]], alive: true, n: 0, T: 0, fire: 0, spin: 0, bent: 0 });
  if (E.type === 'jet') P.engines.push({ type: 'jet', nodes: [grid[0][near(E.x0)], grid[1][near(E.x0)], tailN], alive: true, n: 0, T: 0, fire: 0, spin: 0 });

  // ---- tail
  const T = S.tail, tx0 = -Lt + T.x0;
  for (const sd of [-1, 1]) {
    const st = { side: sd, nodes: [], ok: [], on: true };
    const ty = sd > 0 ? -T.drop : T.rise, o = { r: nr * 0.7, tag: 'stab', cdn: T.S / 8 * 1.2, cda: 0.01 };
    const a = sim.node(tx0 + T.cr, T.y, S.mass.tail / 12, o), b = sim.node(tx0, T.y, S.mass.tail / 12, o);
    const c = sim.node(tx0 + T.cr - T.sweep, T.y + ty, S.mass.tail / 12, o), d = sim.node(tx0 + T.cr - T.sweep - T.ct, T.y + ty, S.mass.tail / 12, o);
    a.axn = b; b.axn = a; c.axn = d; d.axn = c;
    st.nodes = [a, b, c, d]; st.ok = [true, true, true, true];
    const ao = { tag: 'sattach', s: str, yT: 0.05, yC: 0.04, snapT: 0.14, ref: st };
    const n0 = sim.beams.length;
    const ia = near(a.x), ib = near(b.x), top = rows - 1;
    beam(a, grid[top][ia], ao); beam(a, grid[0][ia], ao); beam(a, grid[top][clamp(ia + 1, 0, ns - 1)], ao);
    beam(b, grid[top][ib], ao); beam(b, grid[0][ib], ao); beam(b, tailN, ao);
    st.attach = sim.beams.slice(n0);
    st.cell = cell([b, a, c, d], 'stab', { tag: 'stab', s: str * 1.2, ref: st }, { side: sd, ref: st });
    P.stabs.push(st);
  }
  {
    const F = S.fin, top = rows - 1, i0 = near(-Lt + F.x0), i1 = Math.max(i0 + 1, near(-Lt + F.x0 + F.cr));
    const rT = grid[top][i0], rL = grid[top][i1], yb = Math.max(rT.y, rL.y);
    const o = { r: nr * 0.7, tag: 'fin', cdn: F.h * F.cr * 0.001 };
    const tLx = rL.x - F.sweep, tTx = tLx - F.ct;
    const mL = sim.node((rL.x + tLx) / 2, yb + F.h / 2, S.mass.tail / 8, o), mT = sim.node((rT.x + tTx) / 2, yb + F.h / 2, S.mass.tail / 8, o);
    const tL = sim.node(tLx, yb + F.h, S.mass.tail / 8, o), tT = sim.node(tTx, yb + F.h, S.mass.tail / 8, o);
    const fo = { tag: 'fin', s: str * 1.1 };
    P.fin = [cell([rT, rL, mL, mT], 'fin', fo, { j: 0 }), cell([mT, mL, tL, tT], 'fin', fo, { j: 1 })];
  }

  // ---- landing gear
  const Gr = S.gear, M = S.mass.fus + S.mass.wing * 2 + S.mass.tail + S.mass.gear + S.mass.payload + S.mass.fuel + E.mass * (E.type === 'pod' ? 2 : 1);
  for (const [x, main] of [[Gr.noseX, 0], [gx, 1]]) {
    const ia = near(x), A = grid[0][ia], yk = prof(x)[0];
    const wn = sim.node(x, -R - Gr.len + Gr.wr, S.mass.gear * (main ? 0.7 : 0.3), { r: Gr.wr, wheel: true, tag: 'gear', cdn: Gr.wr * Gr.wr * 0.7, buoy: 0.3 });
    const load = (main ? 0.92 : 0.3) * M * G, k = load / Gr.defl, c = 1.0 * Math.sqrt(k * M * (main ? 0.9 : 0.15));
    const snapC = Math.min(0.6, Math.max(0.2, Gr.defl * 4.2 / (Gr.len - Gr.wr)));
    const upY = yk + Gr.wr * 0.4;
    const g = { main, wheel: wn, beams: [], broken: false, x, upY };
    [[A, 0.55, 1], [grid[0][Math.max(0, ia - 2)], 0.3, 0.3], [grid[0][Math.min(ns - 1, ia + 2)], 0.3, 0.3]].forEach(([n, kf, cf]) => {
      const bm = beam(wn, n, { tag: 'gear', comp: 1 / (k * kf), c: c * cf, yT: 9, yC: 9, snapT: 0.3, snapC, maxT: 9, frag: 0, ref: g });
      bm.comp0 = bm.comp; bm.up = Math.max(0.05, Math.hypot(n.x - x, n.y - upY));
      g.beams.push(bm);
    });
    P.gears.push(g);
  }

  P.grid = grid; P.xs = xs; P.ns = ns; P.nose = nose; P.tailN = tailN;
  P.boxA = grid[1][iT]; P.boxB = grid[1][iL];
  P.tailA = grid[rows - 1][1]; P.tailB = grid[rows - 1][Math.min(ns - 1, 4)];
  P.tailAng = Math.atan2(P.tailB.y - P.tailA.y, P.tailB.x - P.tailA.x);
  P.cockpit = grid[rows - 1][Math.max(0, near(S.canopy ? (S.canopy[0] + S.canopy[1]) / 2 : Ln - S.noseLen * 0.55))];
  P.nodes = sim.nodes.slice(P.first);
  for (const n of P.nodes) { n.lx = n.x; n.ly = n.y; }
  // remember each drag axis relative to the body so tapered sections do not act like tilted plates
  for (const n of P.nodes) if (n.axn) { const l = Math.hypot(n.axn.x - n.x, n.axn.y - n.y); n.axc = (n.axn.x - n.x) / l; n.axs = (n.axn.y - n.y) / l; }
  P.mass = 0; P.cgx = 0; P.cgy = 0;
  for (const n of P.nodes) { P.mass += n.m; P.cgx += n.x * n.m; P.cgy += n.y * n.m; }
  P.cgx /= P.mass; P.cgy /= P.mass;
  P.acx = 0;
  for (const w of P.wings) w.nodes.forEach((n, k) => { P.acx += n.x * w.wt[k] * 0.5; });
  P.tcx = 0;
  for (const s of P.stabs) for (const n of s.nodes) P.tcx += n.x / 8;
  return P;
}

export class Aircraft {
  constructor(sim, world, fx, key, o = {}) {
    const S = this.spec = SPECS[key];
    this.sim = sim; this.world = world; this.fx = fx;
    // place the wing so the centre of lift sits just ahead of the centre of gravity
    let wx = S.wing.x0, gx = wx - S.gear.aft;
    for (let k = 0; k < 5; k++) {
      const P = build(new Sim(null), S, wx, gx);
      wx += P.cgx + S.wing.acAhead - P.acx;
      gx = P.cgx - S.gear.aft;
    }
    Object.assign(this, build(sim, S, wx, gx));
    this.tailC = Math.cos(this.tailAng); this.tailS = Math.sin(this.tailAng);
    this.fuel = this._fuelM = S.mass.fuel; this.totalMass = this.mass;
    this.ctl = { stick: 0, throttle: 0, flaps: 0, gear: true, brake: 0, engine: true };
    this.stick = 0; this.trim = 0; this.flap = 0; this.gearPos = 1; this.elev = 0; this.omegaF = 0;
    this.wind = { x: 0, y: 0 };
    this.V = 0; this.ias = 0; this.alpha = 0; this.pitch = 0; this.alt = 0; this.agl = 0; this.vs = 0; this.gN = 1; this.gTot = 1;
    this.fires = []; this.spill = 0; this.dead = false; this.deadT = 0; this.airborne = false; this.airT = 0;
    this.stall = false; this.aeroOK = true; this.assist = true; this.unlimitedFuel = false;
    this.stats = { maxImpact: 0, maxG: 1, breaks: 0, touchdown: 0, impactIas: 0 };
    this.msgs = []; this.spoil = 0; this.overG = 0; this.t = 0; this.shedBudget = 0; this.fireT = 0;
    this._pv = { x: 0, y: 0 };
    this.cx = 0; this.cy = 0; this.cvx = 0; this.cvy = 0;

    // into the world
    const x0 = o.x ?? 300, gy = world.height(x0), yg = -S.R - S.gear.len;
    const air = o.alt != null;
    let pitch = 0, V = 0, e = 0;
    if (air) {
      V = o.speed;
      const t = this.trimFor(V, o.alt + gy, o.flaps || 0);
      pitch = t.alpha + (o.gamma || 0); e = t.e;
    }
    if (air && !S.gear.fixed && !o.gearDown) for (const g of this.gears) g.wheel.y = g.upY;
    const cp = Math.cos(pitch), sp = Math.sin(pitch), oy = air ? gy + o.alt : gy - yg + 0.01;
    const gam = o.gamma || 0;
    for (const n of this.nodes) {
      const lx = n.x - this.cgx, ly = n.y - (air ? this.cgy : 0);
      n.x = x0 + (air ? lx * cp - ly * sp : n.x); n.y = oy + (air ? lx * sp + ly * cp : n.y);
      n.px = n.x; n.py = n.y; n.vx = V * Math.cos(gam); n.vy = V * Math.sin(gam);
    }
    if (air) {
      this.trim = clamp(e, -0.8, 0.8); this.airborne = true; this.airT = 5;
      this.ctl.throttle = o.throttle ?? 0.6; this.ctl.gear = !!S.gear.fixed || !!o.gearDown; this.gearPos = this.ctl.gear ? 1 : 0;
      this.ctl.flaps = this.flap = o.flaps || 0;
      for (const en of this.engines) en.n = 0.2 + 0.8 * this.ctl.throttle;
      this.applyGear();
    } else for (const en of this.engines) en.n = 0.2;
    this._pv.x = V; this.refresh();
  }

  trimFor(V, y, flaps = 0) {
    const S = this.spec, rho = 1.225 * Math.exp(-y / 8500), q = 0.5 * rho * V * V, Wt = this.mass * G;
    const alpha = Wt / (q * S.wing.S) / S.wing.cla + S.wing.a0 - S.flap.da * flaps;
    const xw = this.acx - this.cgx, xt = this.tcx - this.cgx, T = S.tail;
    const CLt = (-Wt * xw / xt) / (q * T.S);
    return { alpha, e: (T.a * (alpha * 0.7 + T.inc) - CLt) / (T.a * T.tau * T.dmax) };
  }

  // forces applied every physics substep
  applyForces(h) {
    const S = this.spec, A = this.boxA, B = this.boxB, wx = this.wind.x, wy = this.wind.y;
    const rho = 1.225 * Math.exp(-Math.max(0, A.y) / 8500), hr = 0.5 * rho;
    for (const n of this.nodes) {
      if (n.aero || !n.cdn || n.stowed) continue;
      const rx = n.vx - wx, ry = n.vy - wy, o = n.axn;
      if (!o) { const k = -hr * n.cdn * Math.hypot(rx, ry); n.fx += k * rx; n.fy += k * ry; continue; }
      let ax = o.x - n.x, ay = o.y - n.y;
      const l = Math.hypot(ax, ay) || 1; ax /= l; ay /= l;
      const t = ax * n.axc + ay * n.axs; ay = -ax * n.axs + ay * n.axc; ax = t;
      const va = rx * ax + ry * ay, vn = -rx * ay + ry * ax;
      const fa = -hr * n.cda * Math.abs(va) * va, fn = -hr * n.cdn * Math.abs(vn) * vn;
      n.fx += fa * ax - fn * ay; n.fy += fa * ay + fn * ax;
    }
    let fx = B.x - A.x, fy = B.y - A.y;
    const fl = Math.hypot(fx, fy) || 1; fx /= fl; fy /= fl;
    const ux = -fy, uy = fx;
    const om = ((B.vx - A.vx) * ux + (B.vy - A.vy) * uy) / fl;
    this.omegaF += (om - this.omegaF) * Math.min(1, h * 25);
    const rvx = (A.vx + B.vx) / 2 - wx, rvy = (A.vy + B.vy) / 2 - wy, V = Math.hypot(rvx, rvy);
    const alpha = Math.atan2(-(rvx * ux + rvy * uy), rvx * fx + rvy * fy);
    this.V = V; this.alpha = alpha; this.rho = rho; this.fwd = fx; this.fwdY = fy;
    const sas = this.assist ? clamp(-this.omegaF * 1.6, -0.45, 0.45) : 0;
    let cmd = this.stick * 0.75 + this.trim;
    if (this.assist) {
      // soft stall protection: fade out nose-up authority near the critical angle
      const m = (S.wing.as - 0.025 - alpha) / 0.07;
      if (m < 1 && cmd > 0 && V > 12) cmd = Math.max(cmd * Math.max(m, 0), m < 0 ? Math.max(-0.35, m * 0.5) : 0);
    }
    const e = this.elev = clamp(cmd + sas, -1, 1);
    if (this.aeroOK && V > 0.5) {
      const W = S.wing, F = S.flap, q = hr * V * V;
      const st = 1 / (1 + Math.exp(-(Math.abs(alpha) - (W.as - this.flap * 0.008)) / 0.028));
      const brk = this.spoil;
      let CL = W.cla * (alpha - (W.a0 - F.da * this.flap)) * (1 - st) + 1.05 * Math.sin(2 * alpha) * st;
      CL *= 1 - 0.35 * brk;
      const sa = Math.sin(alpha);
      const ge = 1 - 0.45 * Math.exp(-4.5 * Math.max(0, this.agl) / (W.span * 2));
      const CD = W.cd0 + W.k * CL * CL * (1 - st) * ge + st * (0.08 + 1.75 * sa * sa) + F.cd * this.flap + 0.02 * this.gearPos + 0.055 * brk;
      this.stallF = st;
      const L = q * W.S * 0.5 * CL, D = q * W.S * 0.5 * CD;
      const Fx = (-rvy * L - rvx * D) / V, Fy = (rvx * L - rvy * D) / V;
      for (const w of this.wings) {
        if (!w.on) continue;
        for (let k = 0; k < 6; k++) if (w.ok[k]) { const n = w.nodes[k]; n.fx += Fx * w.wt[k]; n.fy += Fy * w.wt[k]; }
      }
      // tailplane, working in the wing's downwash
      const T = S.tail, ta = this.tailA, tb = this.tailB;
      let tfx = tb.x - ta.x, tfy = tb.y - ta.y;
      const tl = Math.hypot(tfx, tfy) || 1; tfx /= tl; tfy /= tl;
      { const c = this.tailC, s2 = this.tailS, t = tfx * c + tfy * s2; tfy = -tfx * s2 + tfy * c; tfx = t; }
      const wingOn = (this.wings[0].on || this.wings[1].on) ? 1 : 0;
      for (const s of this.stabs) {
        if (!s.on) continue;
        const a = s.nodes[0], b = s.nodes[1];
        const tvx = (a.vx + b.vx) / 2 - wx, tvy = (a.vy + b.vy) / 2 - wy, tV = Math.hypot(tvx, tvy);
        if (tV < 0.5) continue;
        const at = Math.atan2(-(-tvx * tfy + tvy * tfx), tvx * tfx + tvy * tfy) - 0.3 * clamp(alpha, -0.3, 0.3) * wingOn + T.inc;
        const CLt = clamp(T.a * (at - T.tau * T.dmax * e), -1.15, 1.15), qt = hr * tV * tV * T.S * 0.5;
        const Lt = qt * CLt, Dt = qt * (0.012 + 0.07 * CLt * CLt);
        const sx = (-tvy * Lt - tvx * Dt) / tV * 0.25, sy = (tvx * Lt - tvy * Dt) / tV * 0.25;
        for (let k = 0; k < 4; k++) if (s.ok[k]) { s.nodes[k].fx += sx; s.nodes[k].fy += sy; }
      }
    }
    for (const en of this.engines) {
      if (!en.T) continue;
      if (en.type === 'pod') {
        const q = en.nodes; let ax = q[1].x - q[0].x, ay = q[1].y - q[0].y;
        const l = Math.hypot(ax, ay) || 1; ax *= en.T / (4 * l); ay *= en.T / (4 * l);
        for (const n of q) { n.fx += ax; n.fy += ay; }
      } else if (en.type === 'prop') {
        const n = this.nose, o = n.axn; let ax = n.x - o.x, ay = n.y - o.y;
        const l = Math.hypot(ax, ay) || 1;
        n.fx += fx * en.T * 0.5 + ax / l * en.T * 0.0; A.fx += fx * en.T * 0.25; B.fx += fx * en.T * 0.25;
        n.fy += fy * en.T * 0.5; A.fy += fy * en.T * 0.25; B.fy += fy * en.T * 0.25;
      } else {
        A.fx += fx * en.T * 0.5; A.fy += fy * en.T * 0.5; B.fx += fx * en.T * 0.5; B.fy += fy * en.T * 0.5;
      }
    }
  }

  applyGear() {
    const p = this.gearPos;
    for (const g of this.gears) {
      for (const bm of g.beams) { bm.rest = bm.up + (bm.rest0 - bm.up) * p; bm.comp = p > 0.98 ? bm.comp0 : 0; }
      g.wheel.stowed = p < 0.35;
    }
  }

  say(text, kind = 'info') { this.msgs.push({ text, kind }); }

  addFire(n, life, size) {
    if (n.fire) { n.fire.life = Math.max(n.fire.life, n.fire.t + life); n.fire.size = Math.max(n.fire.size, size); return; }
    if (this.fires.length > 15) return;
    n.fire = { t: 0, life, size, sp: rnd(0.3) };
    this.fires.push(n);
  }

  ruptureTank(w, x, y, force) {
    if (w.leak >= 2 || this.fuel <= 1) return;
    w.leak = 2;
    const share = this.fuel * 0.45, n = w.nodes[0], sp = Math.hypot(n.vx, n.vy);
    this.spill += share; this.fuel -= share * 0.8;
    if (sp > 16 || force || this.fires.length) {
      const pw = clamp(Math.cbrt(share) / 9, 0.45, 2.6);
      this.fx.explosion(x, y, pw, n.vx * 0.6, n.vy * 0.6);
      for (const m of this.nodes) {
        const d = Math.hypot(m.x - x, m.y - y);
        if (d < 5 + pw * 6 && Math.random() < 0.75) this.addFire(m, rnd(12, 40) * pw, rnd(0.6, 1.3) * Math.min(1.6, pw));
      }
      if (y - this.world.height(x) < 8) this.fx.groundFire(x, 25 + 30 * pw, pw);
      this.exploded = true;
    } else this.say('FUEL LEAK', 'warn');
  }

  killEngine(en, fire) {
    if (en.alive) { en.alive = false; this.say('ENGINE FAILURE', 'bad'); }
    if (fire && this.fuel > 0) { en.fire = 1; this.addFire(en.nodes[0], rnd(15, 35), 0.9); this.addFire(en.nodes[en.nodes.length - 1], rnd(10, 30), 0.8); }
  }

  fail(kind) {
    const pick = a => a[Math.random() * a.length | 0];
    if (kind === 'engfire') { const l = this.engines.filter(e => e.alive); this.killEngine(pick(l.length ? l : this.engines), true); this.say('ENGINE FIRE', 'bad'); }
    else if (kind === 'engout') { for (const e of this.engines) if (e.alive) { this.killEngine(e, false); break; } }
    else if (kind === 'wing') { const w = pick(this.wings.filter(w => w.on) || this.wings); if (w) for (const bm of w.attach) this.sim.breakBeam(bm, 30); }
    else if (kind === 'tail') {
      const i = Math.min(this.ns - 2, 6);
      for (const c of this.cells) if (c.kind === 'fus' && c.i === i) for (const bm of c.beams) this.sim.breakBeam(bm, 30);
    } else if (kind === 'gear') { this.gearJam = true; this.say('GEAR JAMMED', 'warn'); }
    else if (kind === 'bomb') {
      const c = this.cockpit, n = this.boxA;
      this.fx.explosion(n.x, n.y, 1.6, n.vx * 0.7, n.vy * 0.7);
      for (const m of this.nodes) { const d = Math.hypot(m.x - n.x, m.y - n.y); if (d < 7) this.addFire(m, rnd(10, 30), 1); }
      for (const cl of this.cells) if (Math.hypot(cl.n[0].x - n.x, cl.n[0].y - n.y) < this.spec.R * 2.2) for (const bm of cl.beams) if (Math.random() < 0.7) this.sim.breakBeam(bm, 40);
      void c;
    } else if (kind === 'fuel') { this.fuel = 0; this.say('FUEL EXHAUSTED', 'warn'); }
  }

  refresh() {
    const sim = this.sim;
    if (sim.compDirty) {
      const nc = sim.components(), mass = new Float64Array(nc);
      for (const n of this.nodes) mass[n.comp] += n.m;
      let best = 0;
      for (let i = 1; i < nc; i++) if (mass[i] > mass[best]) best = i;
      this.mainComp = best; this.mainMass = mass[best];
      const mc = this.boxA.comp;
      this.aeroOK = this.boxB.comp === mc;
      for (const w of this.wings) {
        w.on = false;
        w.nodes.forEach((n, k) => { const ok = this.aeroOK && n.comp === mc && w.nodes[0].comp === mc; w.ok[k] = ok; n.aero = ok; if (ok) w.on = true; });
      }
      for (const s of this.stabs) {
        s.on = false;
        s.nodes.forEach((n, k) => { const ok = this.aeroOK && n.comp === mc && s.nodes[0].comp === mc && this.tailA.comp === mc; s.ok[k] = ok; n.aero = ok; if (ok) s.on = true; });
      }
      for (const en of this.engines) if (en.alive && en.nodes[0].comp !== mc) this.killEngine(en, Math.random() < 0.5);
    }
    let cx = 0, cy = 0, vx = 0, vy = 0, m = 0;
    for (const n of this.nodes) if (n.comp === this.mainComp) { cx += n.x * n.m; cy += n.y * n.m; vx += n.vx * n.m; vy += n.vy * n.m; m += n.m; }
    this.cx = cx / m; this.cy = cy / m; this.cvx = vx / m; this.cvy = vy / m;
  }

  update(dt) {
    const S = this.spec, sim = this.sim, fx = this.fx, c = this.ctl, W = this.world;
    this.t += dt;
    W.windAt(this.cx, this.cy, this.wind);
    // --- controls
    this.stick += (c.stick - this.stick) * Math.min(1, dt * 12);
    this.trim = clamp(this.trim + c.stick * 0.28 * dt, -0.75, 0.75);
    this.flap += clamp(c.flaps - this.flap, -dt * 0.5, dt * 0.5);
    let wow = false;
    for (const g of this.gears) if (g.wheel.contact && !g.broken) wow = true;
    const onGround = wow || this.nodes.some(n => n.contact === 1 && n.comp === this.mainComp);
    if (!S.gear.fixed && !this.gearJam) {
      const want = (c.gear || wow) ? 1 : 0;
      if (want !== this.gearPos) { this.gearPos = clamp(this.gearPos + Math.sign(want - this.gearPos) * dt * 0.28, 0, 1); this.applyGear(); }
    }
    for (const g of this.gears) g.wheel.brake = c.brake * (g.main ? 1 : 0.25);
    this.spoil += (((c.brake > 0.5) ? 1 : 0) - this.spoil) * Math.min(1, dt * 3) || 0;
    if (!(this.spoil >= 0)) this.spoil = 0;
    // --- engines
    const E = S.engine, rr = (this.rho || 1.2) / 1.225;
    let burn = 0;
    for (const en of this.engines) {
      const on = c.engine && en.alive && this.fuel > 0;
      const rev = on && E.reverse && wow && c.brake > 0.5 && c.throttle < 0.15;
      en.rev += ((rev ? 1 : 0) - en.rev) * Math.min(1, dt * 1.5) || 0;
      if (!(en.rev >= 0)) en.rev = 0;
      const wantN = on ? (rev ? 0.8 : 0.2 + 0.8 * c.throttle) : 0;
      en.n += clamp(wantN - en.n, -dt * E.spool * (on ? 1 : 0.5), dt * E.spool);
      const f = en.n > 0.2 ? 0.035 + 0.965 * Math.pow((en.n - 0.2) / 0.8, 1.5) : 0.035 * en.n / 0.2;
      let T;
      if (E.type === 'prop') T = Math.min(E.Ts, E.P * E.eta / Math.max(this.V, 1)) * f * rr * (en.bent ? 0.05 : 1);
      else T = E.T * f * Math.pow(rr, 0.75) * (1 - 0.3 * Math.min(1, this.V / 320));
      if (!on) T *= 0.2 * (en.alive ? 1 : 0);
      if (en.rev > 0.05) T *= 1 - 1.45 * en.rev;
      en.T = T;
      en.spin += en.n * dt * (E.type === 'prop' ? 42 : 30);
      if (on) burn += E.type === 'prop' ? E.burn * (0.15 + 0.85 * f) : Math.abs(T) * E.burn + E.T * E.burn * 0.03;
      if (en.fire > 0 && !en.nodes[0].fire) en.fire = 0;
    }
    if (!this.unlimitedFuel) this.fuel = Math.max(0, this.fuel - burn * dt);
    if (Math.abs(this.fuel - this._fuelM) > S.mass.fuelMax * 0.005) {
      this._fuelM = this.fuel;
      for (const w of this.wings) for (let k = 0; k < 4; k++) { const n = w.nodes[k]; n.m = n.dry + this.fuel / 8; n.w = 1 / n.m; }
    }
    if (this.fuel <= 0 && !this.fuelOut) { this.fuelOut = true; this.say('FUEL EXHAUSTED', 'warn'); }
    // --- structural events
    for (const ev of sim.events) {
      if (ev.type === 'break') this.onBreak(ev);
      else if (ev.type === 'hit') this.onHit(ev);
      else if (ev.type === 'splash') { fx.splash(ev.n.x, 0, ev.sp, ev.n.vx); if (ev.sp > 20) fx.shake(Math.min(1, ev.sp / 60)); for (const en of this.engines) if (en.alive && en.nodes.includes(ev.n)) this.killEngine(en, false); }
      else if (ev.type === 'obst') { fx.obstHit(ev.o, ev.n, ev.sp); this.stats.maxImpact = Math.max(this.stats.maxImpact, ev.sp * 0.3); }
      else if (ev.type === 'obstGone') fx.obstFall(ev.o, ev.n);
    }
    sim.events.length = 0;
    this.refresh();
    this.updateCells(dt);
    this.updateFires(dt);
    // --- flight data
    const A = this.boxA, B = this.boxB;
    this.pitch = Math.atan2(B.y - A.y, B.x - A.x);
    this.alt = this.cy; this.agl = Math.max(0, A.y - Math.max(0, W.height(A.x)) - S.R - S.gear.len * 0.0);
    this.vs = this.cvy; this.ias = this.V * Math.sqrt((this.rho || 1.2) / 1.225);
    const ax = (this.cvx - this._pv.x) / dt, ay = (this.cvy - this._pv.y) / dt + G;
    this._pv.x = this.cvx; this._pv.y = this.cvy;
    const gt = Math.hypot(ax, ay) / G, gn = (ax * -Math.sin(this.pitch) + ay * Math.cos(this.pitch)) / G;
    this.gN += (gn - this.gN) * Math.min(1, dt * 8); this.gTot += (gt - this.gTot) * Math.min(1, dt * 14);
    if (this.t > 0.5) this.stats.maxG = Math.max(this.stats.maxG, this.gTot);
    const wasAir = this.airborne;
    this.airborne = !onGround;
    if (this.airborne) this.airT += dt;
    else {
      if (wasAir && this.airT > 1.5 && !this.dead) { this.stats.touchdown = this._lastVs; this.touched = true; }
      this.airT = 0;
    }
    this._lastVs = this.vs;
    this.stall = this.aeroOK && this.airborne && this.V > 8 && (this.stallF || 0) > 0.25;
    // --- overstress and flutter
    const intact = this.wings[0].on && this.wings[1].on;
    if (this.airborne && intact && Math.abs(this.gN) > S.gLimit * 1.3) {
      this.overG += dt;
      if (this.overG > 0.25) {
        const w = this.wings[Math.random() * 2 | 0];
        for (const bm of w.attach) sim.breakBeam(bm, 30);
        this.say('STRUCTURAL FAILURE · ' + this.gN.toFixed(1) + ' G', 'bad');
      }
    } else this.overG = Math.max(0, this.overG - dt);
    if (this.airborne && this.ias > S.vne * 1.1 && Math.random() < dt * (this.ias / S.vne - 1.08) * 6) {
      const s = this.stabs[Math.random() * 2 | 0];
      if (s.on) { for (const bm of s.attach) sim.breakBeam(bm, 30); this.say('FLUTTER · TAILPLANE LOST', 'bad'); }
    }
    // --- prop strike
    for (const en of this.engines) if (en.type === 'prop' && !en.bent && en.n > 0.1) {
      const n = this.nose;
      if (n.y - W.height(n.x) < E.rad * 0.92 && !(Math.abs(this.pitch) < 0.2 && wow && n.y - W.height(n.x) > E.rad * 0.8)) {
        en.bent = 1; en.alive = false; this.say('PROP STRIKE', 'bad');
        for (let i = 0; i < 14; i++) fx.spark(n.x, W.height(n.x) + 0.1, n.vx * 0.5 + rnd(-8, 8), rnd(2, 12), rnd(0.2, 0.6));
      }
    }
    // --- wreck state
    if (!this.dead) {
      const ck = this.cockpit, ckGone = ck.comp !== this.boxA.comp;
      if (this.exploded || !this.aeroOK || ckGone || this.mainMass < this.totalMass * 0.6 || this.stats.breaks > 14) {
        this.dead = true; this.stats.impactIas = this._ias1 || this.ias;
      }
    } else this.deadT += dt;
    this._ias1 = this.ias;
  }

  onBreak(ev) {
    const bm = ev.beam, fx = this.fx, a = bm.a, tag = bm.tag;
    this.stats.breaks++;
    const sp = Math.hypot(a.vx, a.vy), vol = clamp(0.25 + sp / 80, 0.2, 1);
    fx.snap(ev.x, ev.y, vol, tag);
    if (this.shedBudget < 40) { this.shedBudget += 2; fx.frag(ev.x, ev.y, a.vx, a.vy, tag === 'gear' ? 2 : 3, tag === 'gear' ? '#444' : '#cfd4da', 5 + sp * 0.12); }
    if (tag === 'attach') { const w = bm.ref; this.ruptureTank(w, ev.x, ev.y, false); }
    else if (tag === 'wing') { const w = bm.ref; if (!w.leak) { w.leak = 1; } if (sp > 30 && Math.random() < 0.5) this.ruptureTank(w, ev.x, ev.y, false); }
    else if (tag === 'pylon') {
      const e = bm.ref;
      if (e.pylons.filter(p => p.broken).length >= 2) this.killEngine(e, Math.random() < 0.6);
      for (let i = 0; i < 6; i++) fx.spark(ev.x, ev.y, a.vx + rnd(-10, 10), a.vy + rnd(-6, 10), rnd(0.2, 0.7));
    } else if (tag === 'gear') { const g = bm.ref; if (!g.broken) { g.broken = true; this.say('GEAR COLLAPSE', 'bad'); } }
    else if (tag === 'fus' && this.airborne && this.agl > 30 && Math.random() < 0.4) fx.smoke(ev.x, ev.y, a.vx * 0.8, a.vy * 0.8, 1.5, 0.8, 1, 0.5);
    if (tag === 'eng') this.killEngine(bm.ref, true);
  }

  onHit(ev) {
    const n = ev.n, fx = this.fx, sp = ev.sp, slip = Math.abs(ev.slip || 0), W = this.world;
    const gy = ev.wall ? n.y : W.height(n.x) + 0.05;
    this.stats.maxImpact = Math.max(this.stats.maxImpact, sp);
    const dir = Math.sign(ev.slip || n.vx || 1);
    if (n.wheel) {
      if (slip > 12 || sp > 1.5) {
        const k = clamp((slip - 8) / 50 + sp / 8, 0.15, 1);
        for (let i = 0; i < 2 + k * 3; i++) fx.smoke(n.x + rnd(-0.3, 0.3), gy + 0.2, dir * slip * 0.12 + rnd(-1, 1), rnd(0.3, 1.5), 0.6 + k, 0.6 + k, ev.surf === 0 ? 0.85 : 0.6, 0.35);
        if (ev.surf === 0) fx.decal(n.x, 1.2 + slip * 0.03, 'skid', 0.25 * k);
        fx.chirp(k);
      }
      return;
    }
    // a hard strike shatters the structure around the point of impact
    const thr = 9 + 3 * Math.sqrt(this.spec.str || 1);
    if (sp > thr && n.tag !== 'gear') {
      const p = Math.min(0.55, (sp - thr) / (thr * 1.6));
      for (const bm of n.links) if (!bm.broken && bm.tag !== 'gear' && Math.random() < p) this.sim.breakBeam(bm, sp);
      // ...and the shock travels: the hull snaps at a frame, wing roots shear
      if (sp > thr * 1.35 && this.t - (this._shockT || -1) > 0.07) {
        this._shockT = this.t;
        const q = Math.min(0.9, (sp - thr * 1.35) / (thr * 1.2) + 0.25);
        if (n.st !== undefined && Math.random() < q) {
          const st = n.st + (Math.random() * 5 | 0) - 2;
          for (const bm of this.sim.beams) {
            if (bm.broken || bm.a.st === undefined || bm.b.st === undefined || bm.a.st === bm.b.st) continue;
            if (Math.min(bm.a.st, bm.b.st) === st) this.sim.breakBeam(bm, sp);
          }
        }
        if (sp > thr * 1.7) for (const w of this.wings) if (Math.random() < q * 0.6) for (const bm of this.sim.beams) if (!bm.broken && bm.tag === 'attach' && bm.ref === w) this.sim.breakBeam(bm, sp);
      }
    }
    const k = clamp((sp * 1.6 + slip * 0.6) / 50, 0.08, 1);
    if (sp > 5) { fx.shake(clamp(sp / 28, 0.1, 1)); fx.thud(clamp(sp / 30, 0.1, 1)); }
    fx.scrape(k);
    const hard = ev.surf === 0 || ev.surf === 3 || ev.wall;
    if (hard) {
      if (slip > 6 || sp > 6) {
        const c = 1 + (k * 4 | 0);
        for (let i = 0; i < c; i++) fx.spark(n.x, gy, n.vx * rnd(0.3, 0.8) + rnd(-3, 3), rnd(1, 6 + sp * 0.4), rnd(0.25, 0.9));
        if (!ev.wall) fx.decal(n.x, 0.8 + slip * 0.02, 'scrape', 0.2 + 0.3 * k);
        if (this.spill > 0 && Math.random() < 0.06) this.addFire(n, rnd(10, 25), 0.8);
      }
      if (ev.surf === 3) fx.dust(n.x, gy, n.vx * 0.2 + rnd(-2, 2), rnd(1, 4), 1.2 + k * 2, 1.2, 2);
    } else if (ev.surf !== 5) {
      const col = ev.surf === 4 ? 3 : ev.surf === 2 ? 1 : 0;
      const c = 1 + (k * 5 | 0);
      for (let i = 0; i < c; i++) fx.dirt(n.x + rnd(-0.4, 0.4), gy, n.vx * rnd(0.1, 0.5) + rnd(-4, 4), rnd(2, 5 + k * 14), rnd(0.08, 0.3) * (1 + k), col);
      fx.dust(n.x, gy + 0.3, n.vx * 0.25 + rnd(-1, 1), rnd(0.5, 3), 1 + k * 3.5, 1 + k * 1.6, col);
      if (slip > 4 || sp > 4) fx.decal(n.x, 0.9 + slip * 0.025, 'gouge', 0.3 + 0.5 * k);
    }
    if (n.tag === 'eng' && (sp > 3 || slip > 25)) for (const en of this.engines) if (en.alive && en.nodes.includes(n)) this.killEngine(en, Math.random() < 0.55);
  }

  updateCells(dt) {
    const fx = this.fx;
    this.shedBudget = Math.max(0, this.shedBudget - dt * 30);
    for (const c of this.cells) {
      if (c.dead) continue;
      let broken = 0, def = 0;
      for (const bm of c.beams) { if (bm.broken) broken++; else { const d = Math.abs(bm.def); if (d > def) def = d; } }
      if (def > c.crumple) c.crumple = def;
      const nb = c.beams.length;
      if (c.skin < 2 && (broken >= 2 || def > 0.33)) { this.shed(c, true); c.skin = 2; }
      else if (c.skin < 1 && (broken >= 1 || def > 0.08)) { c.skin = 1; this.shed(c, false); }
      if (broken >= nb - 2) { c.dead = true; for (const t of c.tris) t.on = false; }
      else if (broken >= 2) for (const t of c.tris) t.on = false;
      // torn skin peels away in the slipstream
      if (c.skin === 1 && this.V > 50 && Math.random() < dt * 0.25) { this.shed(c, true); c.skin = 2; }
    }
    for (const w of this.wings) if (w.leak && this.fuel > 0) {
      const n = w.nodes[2];
      if (w.leak === 1 && !this.unlimitedFuel) this.fuel = Math.max(0, this.fuel - dt * this.spec.mass.fuelMax * 0.004);
      if (Math.random() < dt * 20) fx.smoke(n.x, n.y, n.vx * 0.7 + rnd(-1, 1), n.vy * 0.7 - 1, 0.5, 0.9, 1, 0.3);
    }
  }

  shed(c, full) {
    const fx = this.fx, ns = c.n;
    let cx = 0, cy = 0, vx = 0, vy = 0;
    for (const n of ns) { cx += n.x; cy += n.y; vx += n.vx; vy += n.vy; }
    cx /= ns.length; cy /= ns.length; vx /= ns.length; vy /= ns.length;
    const col = c.col || '#d8dce2', sp = Math.hypot(vx, vy);
    if (this.shedBudget > 60) return;
    this.shedBudget += full ? 6 : 2;
    fx.frag(cx, cy, vx, vy, full ? 5 : 2, col, 4 + sp * 0.15);
    if (!full) return;
    if (ns.length === 4 && Math.random() < 0.6) {
      // split the panel in two along its length
      const m1x = (ns[0].x + ns[1].x) / 2, m1y = (ns[0].y + ns[1].y) / 2, m2x = (ns[2].x + ns[3].x) / 2, m2y = (ns[2].y + ns[3].y) / 2;
      fx.panel([[ns[0].x, ns[0].y], [m1x, m1y], [m2x, m2y], [ns[3].x, ns[3].y]], vx, vy, col, c.win, c.col2);
      fx.panel([[m1x, m1y], [ns[1].x, ns[1].y], [ns[2].x, ns[2].y], [m2x, m2y]], vx, vy, col, c.win, c.col2);
    } else fx.panel(ns.map(n => [n.x, n.y]), vx, vy, col, c.win, c.col2);
    if (c.sub === 'cabin') { for (let i = 0; i < 2; i++) if (Math.random() < 0.6) fx.item('seat', cx + rnd(-0.4, 0.4), cy - 0.2, vx, vy); fx.frag(cx, cy, vx, vy, 3, '#e9d9a8', 6); }
    else if (c.sub === 'hold') { for (let i = 0; i < 2; i++) if (Math.random() < 0.55) fx.item('bag', cx + rnd(-0.4, 0.4), cy, vx, vy); }
    else if (c.kind === 'wing' || c.kind === 'fin' || c.kind === 'stab') fx.frag(cx, cy, vx, vy, 3, '#7d8792', 5);
  }

  updateFires(dt) {
    const fx = this.fx, W = this.world, list = this.fires;
    const scale = 1 / (1 + list.length / 6);
    this.fireT += dt;
    const spread = this.fireT > 0.35;
    if (spread) this.fireT = 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const n = list[i], f = n.fire;
      f.t += dt;
      const wet = n.y < 0 && W.height(n.x) < 0;
      if (f.t > f.life || wet) {
        if (!wet) fx.smolder(n, 6 + Math.random() * 10);
        n.fire = null; list.splice(i, 1); continue;
      }
      const fade = Math.min(1, (f.life - f.t) / 4, f.t * 3 + 0.3), sz = f.size * fade * this.spec.R * 0.55 + 0.3;
      const rate = (22 * scale + 4) * dt;
      if (Math.random() < rate) fx.fire(n.x + rnd(-0.4, 0.4) * sz, n.y + rnd(-0.2, 0.4) * sz, n.vx * 0.85 + this.wind.x * 0.2 + rnd(-1, 1), n.vy * 0.85 + rnd(1.5, 4), sz * rnd(0.8, 1.5), rnd(0.35, 0.8));
      if (Math.random() < rate * 0.6) fx.smoke(n.x + rnd(-0.5, 0.5), n.y + sz * 0.6, n.vx * 0.6 + this.wind.x * 0.5 + rnd(-1, 1), n.vy * 0.5 + rnd(2, 5), sz * rnd(1.2, 2.2), rnd(2.5, 5.5), rnd(0, 0.18), 0.5);
      if (spread) {
        const bm = n.links[Math.random() * n.links.length | 0], o = bm.a === n ? bm.b : bm.a;
        if (!bm.broken && !o.fire && Math.random() < (this.spill > 0 ? 0.1 : 0.03)) this.addFire(o, rnd(8, 30), f.size * rnd(0.6, 1));
      }
    }
    if (list.length) for (const c of this.cells) {
      if (c.soot >= 1) continue;
      for (const n of c.n) if (n.fire) { c.soot = Math.min(1, c.soot + dt * 0.12); break; }
    }
    fx.fireLevel = list.length;
  }
}
