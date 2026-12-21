import { Sim } from './physics.js';
import { World } from './world.js';
import { Aircraft, SPECS } from './aircraft.js';
import { FX } from './fx.js';
import { Renderer } from './render.js';
import { decorate } from './acdraw.js';
import { Sound } from './audio.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const H = 1 / 600;

const saved = (() => { try { return JSON.parse(localStorage.getItem('flightio') || '{}'); } catch { return {}; } })();
const cfg = Object.assign({ plane: 'meridian', start: 'runway', tod: 0, wind: 3, gust: 0.3, assist: true, cine: true, shake: true, invert: false, fuel: false, sound: true }, saved);
const save = () => { try { localStorage.setItem('flightio', JSON.stringify(cfg)); } catch { /* private mode */ } };

const world = new World(), fx = new FX(world), sound = new Sound();
fx.audio = sound;
const R = new Renderer($('c'), world, fx);
let sim, ac, acc = 0, last = 0, slow = false, cineT = 0, timeScale = 1, paused = false, userZoom = 1, resultShown = false, lastBreaks = 0, landedT = 0, hudT = 0;
const cam = { x: 0, y: 0, z: 6, cy: 300 };
const input = { stick: 0, keyStick: 0, thrKey: 0 };
const pfd = $('pfd'), pctx = pfd.getContext('2d'), map = $('map'), mctx = map.getContext('2d');

let custom = null;
const STARTS = {
  custom: () => custom,
  runway: () => ({ x: 260 }),
  air: S => ({ x: -3000, alt: 900, speed: S.vapp * 1.7, throttle: 0.55 }),
  final: S => ({ x: -5200, alt: 285, speed: S.vapp * 1.12, throttle: 0.42, gamma: -0.052, gearDown: true, flaps: 3 }),
  high: S => ({ x: 4000, alt: 3800, speed: S.vapp * 2.2, throttle: 0.7 }),
};

function toast(text, kind = 'info', ms = 3200) {
  const el = document.createElement('div');
  el.className = 'toast ' + kind; el.textContent = text;
  $('toasts').appendChild(el);
  while ($('toasts').children.length > 4) $('toasts').firstChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, ms);
}

function reset() {
  world.reset(); fx.clear();
  world.wind.speed = cfg.wind; world.wind.gust = cfg.gust;
  sim = new Sim(world); fx.sim = sim;
  const S = SPECS[cfg.plane];
  ac = new Aircraft(sim, world, fx, cfg.plane, STARTS[cfg.start](S));
  ac.assist = cfg.assist; ac.unlimitedFuel = cfg.fuel;
  decorate(ac);
  if (cfg.start === 'runway') { ac.ctl.brake = 1; ac.ctl.throttle = 0; }
  cam.x = ac.cx; cam.y = ac.cy; acc = 0; cineT = 0; resultShown = false; lastBreaks = 0; landedT = 0; slow = false;
  $('result').classList.remove('show'); $('bSlow').classList.remove('on');
  $('gear').disabled = !!S.gear.fixed;
  $('acName').textContent = S.name;
  layout(); syncButtons(); setThrottleUI();
  $('toasts').innerHTML = '';
  if (cfg.start === 'runway') { toast('Release BRK, push the throttle up', 'info', 4500); setTimeout(() => ac && !ac.airborne && toast(`Pull the stick back at ${Math.round(S.vr * 1.944)} kt`, 'info', 5000), 2600); }
  else if (cfg.start === 'final') toast('On final for runway ALFA · follow the white/red lights', 'info', 5000);
}

function layout() {
  R.resize();
  const W = R.W, Hh = R.H, land = W > Hh && Hh < 560;
  document.body.classList.toggle('land', land);
  const deck = $('deck').getBoundingClientRect();
  cam.cy = land ? Hh * 0.45 : Math.max(120, (deck.top + 54) / 2 + 10);
  const L = ac ? ac.spec.Ln + ac.spec.Lt : 30;
  cam.z0 = clamp(Math.min(W, 900) / (L * 2.3), 2.2, 26);
  for (const [cv, cx] of [[pfd, pctx], [map, mctx]]) {
    const r = cv.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.max(10, Math.round(r.width * d)); cv.height = Math.max(10, Math.round(r.height * d));
    cx.setTransform(d, 0, 0, d, 0, 0); cv._w = r.width; cv._h = r.height;
  }
}
window.addEventListener('resize', layout);
window.addEventListener('orientationchange', () => setTimeout(layout, 250));

// ---------- controls
function pad(el, onMove, onEnd) {
  let id = null;
  const mv = e => { const r = el.getBoundingClientRect(); onMove(clamp((e.clientY - r.top) / r.height, 0, 1), e); };
  el.addEventListener('pointerdown', e => { sound.start(); id = e.pointerId; el.setPointerCapture(id); el.classList.add('act'); mv(e); e.preventDefault(); });
  el.addEventListener('pointermove', e => { if (e.pointerId === id) mv(e); });
  const end = e => { if (e.pointerId !== id) return; id = null; el.classList.remove('act'); onEnd && onEnd(); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
const stickKnob = $('stick').querySelector('.knob');
const setStickUI = v => { stickKnob.style.top = (50 + v * 38) + '%'; };
pad($('stick'), f => { let v = clamp((f - 0.5) * 2.3, -1, 1); if (Math.abs(v) < 0.06) v = 0; input.stick = cfg.invert ? -v : v; setStickUI(v); }, () => { input.stick = 0; setStickUI(0); });
const thrKnob = $('thr').querySelector('.knob'), thrFill = $('thr').querySelector('.fill');
function setThrottleUI() { const t = ac.ctl.throttle; thrKnob.style.top = (92 - t * 84) + '%'; thrFill.style.height = (t * 84 + 4) + '%'; $('thrVal').textContent = Math.round(t * 100); }
pad($('thr'), f => { ac.ctl.throttle = clamp((0.92 - f) / 0.84, 0, 1); setThrottleUI(); });

function syncButtons() {
  const c = ac.ctl;
  $('eng').classList.toggle('on', c.engine);
  $('brk').classList.toggle('on', c.brake > 0.5);
  $('gear').classList.toggle('on', c.gear);
  $('gearSt').textContent = ac.spec.gear.fixed ? 'FIXED' : ac.gearJam ? 'JAM' : ac.gearPos > 0.98 ? 'DOWN' : ac.gearPos < 0.02 ? 'UP' : '· · ·';
  $('flapSt').textContent = c.flaps;
}
const act = {
  eng() { ac.ctl.engine = !ac.ctl.engine; },
  brk() { ac.ctl.brake = ac.ctl.brake > 0.5 ? 0 : 1; },
  gear() { if (!ac.spec.gear.fixed) ac.ctl.gear = !ac.ctl.gear; },
  flapUp() { ac.ctl.flaps = Math.max(0, ac.ctl.flaps - 1); },
  flapDn() { ac.ctl.flaps = Math.min(3, ac.ctl.flaps + 1); },
};
for (const k in act) $(k).addEventListener('click', () => { sound.start(); act[k](); syncButtons(); });
$('bReset').addEventListener('click', () => { sound.start(); reset(); });
$('bZin').addEventListener('click', () => { userZoom = clamp(userZoom * 1.35, 0.12, 4); });
$('bZout').addEventListener('click', () => { userZoom = clamp(userZoom / 1.35, 0.12, 4); });
$('bSlow').addEventListener('click', () => { slow = !slow; $('bSlow').classList.toggle('on', slow); });
$('again').addEventListener('click', reset);
$('resMenu').addEventListener('click', () => openMenu(true));

// pinch / wheel zoom on the view
const touches = new Map(); let pinch0 = 0, zoom0 = 1;
$('c').addEventListener('pointerdown', e => { sound.start(); touches.set(e.pointerId, e); if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch0 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); zoom0 = userZoom; } });
$('c').addEventListener('pointermove', e => { if (!touches.has(e.pointerId)) return; touches.set(e.pointerId, e); if (touches.size === 2 && pinch0 > 10) { const [a, b] = [...touches.values()]; userZoom = clamp(zoom0 * Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) / pinch0, 0.12, 4); } });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $('c').addEventListener(ev, e => touches.delete(e.pointerId));
$('c').addEventListener('wheel', e => { userZoom = clamp(userZoom * (e.deltaY < 0 ? 1.12 : 0.89), 0.12, 4); e.preventDefault(); }, { passive: false });

const keys = new Set();
window.addEventListener('keydown', e => {
  if (e.repeat) return; sound.start();
  const k = e.key.toLowerCase(); keys.add(k);
  if (k === 'g') act.gear(); else if (k === 'f') act.flapDn(); else if (k === 'v') act.flapUp(); else if (k === 'b' || k === ' ') act.brk();
  else if (k === 'e') act.eng(); else if (k === 'r') reset(); else if (k === 'm' || k === 'escape') openMenu(!$('menu').classList.contains('show'));
  else if (k === 'z') userZoom = clamp(userZoom * 1.35, 0.12, 4); else if (k === 'x') userZoom = clamp(userZoom / 1.35, 0.12, 4);
  else if (k === 't') { slow = !slow; $('bSlow').classList.toggle('on', slow); }
  if ([' ', 'arrowup', 'arrowdown'].includes(k)) e.preventDefault();
  syncButtons();
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));

// ---------- menu
function chips(id, items, get, set) {
  const el = $(id); el.innerHTML = '';
  for (const [val, label, sub] of items) {
    const b = document.createElement('button');
    b.className = 'chip' + (get() === val ? ' sel' : ''); b.innerHTML = `<b>${label}</b>${sub ? `<i>${sub}</i>` : ''}`;
    b.addEventListener('click', () => { set(val); save(); chips(id, items, get, set); });
    el.appendChild(b);
  }
}
function buildMenu() {
  chips('mPlane', Object.values(SPECS).map(s => [s.id, s.name, s.sub]), () => cfg.plane, v => cfg.plane = v);
  chips('mStart', [['runway', 'Runway', 'take off from ALFA'], ['final', 'Final approach', '3 km out, gear down'], ['air', 'Airborne', '3,000 ft cruise'], ['high', 'High altitude', '12,500 ft over the hills']], () => cfg.start, v => cfg.start = v);
  chips('mTime', [[0, 'Day'], [1, 'Dusk'], [2, 'Night']], () => cfg.tod, v => cfg.tod = v);
  const tg = [['assist', 'Flight assist', 'pitch damping + stall protection'], ['cine', 'Slow motion on impact'], ['shake', 'Camera shake'], ['invert', 'Invert stick'], ['fuel', 'Unlimited fuel'], ['sound', 'Sound']];
  const el = $('mToggles'); el.innerHTML = '';
  for (const [k, label, sub] of tg) {
    const b = document.createElement('button');
    b.className = 'tog' + (cfg[k] ? ' on' : ''); b.innerHTML = `<span><b>${label}</b>${sub ? `<i>${sub}</i>` : ''}</span><em></em>`;
    b.addEventListener('click', () => { cfg[k] = !cfg[k]; b.classList.toggle('on', cfg[k]); save(); applyCfg(); });
    el.appendChild(b);
  }
  const w = $('mWind'), g = $('mGust');
  w.value = cfg.wind; g.value = cfg.gust;
  const lab = () => { $('mWindV').textContent = (cfg.wind === 0 ? 'calm' : `${Math.abs(Math.round(cfg.wind * 1.944))} kt ${cfg.wind > 0 ? 'tailwind →' : '← headwind'}`); $('mGustV').textContent = ['none', 'light', 'moderate', 'severe'][Math.min(3, Math.round(cfg.gust * 3))]; };
  w.oninput = () => { cfg.wind = +w.value; lab(); save(); applyCfg(); };
  g.oninput = () => { cfg.gust = +g.value; lab(); save(); applyCfg(); };
  lab();
  const f = $('mFail'); f.innerHTML = '';
  for (const [k, label] of [['engfire', 'Engine fire'], ['engout', 'Engine out'], ['wing', 'Wing failure'], ['tail', 'Tail break-up'], ['gear', 'Gear jam'], ['bomb', 'Cargo blast'], ['fuel', 'Empty tanks']]) {
    const b = document.createElement('button'); b.className = 'chip fail'; b.innerHTML = `<b>${label}</b>`;
    b.addEventListener('click', () => { openMenu(false); ac.fail(k); syncButtons(); });
    f.appendChild(b);
  }
}
function applyCfg() {
  world.wind.speed = cfg.wind; world.wind.gust = cfg.gust;
  if (ac) { ac.assist = cfg.assist; ac.unlimitedFuel = cfg.fuel; }
  sound.mute(!cfg.sound);
}
function openMenu(show) { $('menu').classList.toggle('show', show); paused = show; if (show) buildMenu(); }
$('bMenu').addEventListener('click', () => { sound.start(); openMenu(true); });
$('mClose').addEventListener('click', () => openMenu(false));
$('mFly').addEventListener('click', () => { sound.start(); openMenu(false); reset(); });

// ---------- loop
function showResult() {
  resultShown = true;
  const st = ac.stats, lost = Math.round((1 - ac.mainMass / ac.totalMass) * 100);
  $('resTitle').textContent = ac.exploded ? 'Destroyed' : 'Wrecked';
  $('resBody').innerHTML = `<span><b>${Math.round(st.impactIas * 1.944)}</b> kt at impact</span><span><b>${Math.min(999, Math.round(st.maxG))}</b> G peak</span><span><b>${st.breaks}</b> members failed</span><span><b>${lost}%</b> airframe separated</span>`;
  $('result').className = 'show bad';
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now;
  // input
  const ks = (keys.has('arrowdown') || keys.has('s') ? 1 : 0) - (keys.has('arrowup') || keys.has('w') ? 1 : 0);
  input.keyStick += clamp(ks - input.keyStick, -dt * 5, dt * 5);
  const kt = (keys.has('shift') || keys.has('=') || keys.has('pageup') ? 1 : 0) - (keys.has('control') || keys.has('-') || keys.has('pagedown') ? 1 : 0);
  if (kt) { ac.ctl.throttle = clamp(ac.ctl.throttle + kt * dt * 0.6, 0, 1); setThrottleUI(); }
  ac.ctl.stick = clamp(input.stick + input.keyStick, -1, 1);
  if (ks && !input.stick) setStickUI(input.keyStick * (cfg.invert ? -1 : 1));
  // time
  if (cfg.cine && cineT > 0) cineT -= dt;
  const target = paused ? 0 : slow ? 0.2 : cineT > 0 ? 0.22 : 1;
  timeScale += (target - timeScale) * Math.min(1, dt * (target < timeScale ? 14 : 2.5));
  if (paused) timeScale = 0;
  acc += dt * timeScale;
  let steps = Math.min(14, Math.floor(acc / H));
  acc -= steps * H; if (acc > H * 3) acc = 0;
  const sdt = steps * H;
  for (let i = 0; i < steps; i++) { ac.applyForces(H); sim.step(H); }
  if (steps) {
    world.time += sdt; ac.update(sdt); fx.update(sdt, ac.wind);
    for (const m of ac.msgs) toast(m.text, m.kind); ac.msgs.length = 0;
    if (ac.stats.breaks - lastBreaks >= 3 && cineT <= 0 && ac.V > 12 && cfg.cine) cineT = 2.6;
    lastBreaks += (ac.stats.breaks - lastBreaks) * Math.min(1, sdt * 2);
    if (ac.dead && !resultShown && ac.deadT > 3.2 && Math.hypot(ac.cvx, ac.cvy) < 6) showResult();
    if (ac.touched) { ac.touched = false; const f = Math.round(ac.stats.touchdown * 196.85); if (!ac.dead && ac.stats.breaks < 3 && f > -1500) toast(`Touchdown ${f} fpm · ${f > -200 ? 'smooth' : f > -500 ? 'firm' : 'hard'}`, f > -500 ? 'good' : 'warn'); }
    if (!ac.dead && !ac.airborne && ac.stats.touchdown && ac.V < 1.5 && !resultShown) {
      landedT += sdt;
      if (landedT > 1.2) { resultShown = true; $('resTitle').textContent = 'Landed'; $('resBody').innerHTML = `<span><b>${Math.round(ac.stats.touchdown * 196.85)}</b> fpm touchdown</span><span><b>${ac.stats.maxG.toFixed(1)}</b> G peak</span><span><b>${ac.stats.breaks}</b> members failed</span>`; $('result').className = 'show good'; }
    }
  }
  // camera
  const z = cam.z0 * userZoom; cam.z += (z - cam.z) * Math.min(1, dt * 6);
  const viewH = cam.cy / cam.z, agl = ac.cy - Math.max(0, world.height(ac.cx));
  const tx = ac.cx + clamp(ac.cvx * 0.25, -R.W * 0.18 / cam.z, R.W * 0.18 / cam.z), ty = ac.cy + viewH * 0.3 * (1 - clamp(agl / (viewH * 1.5), 0, 1)) - viewH * 0.12;
  cam.x += ac.cvx * sdt + (tx - cam.x) * Math.min(1, dt * 4); cam.y += ac.cvy * sdt + (ty - cam.y) * Math.min(1, dt * 4);
  R.draw(ac, cam, { tod: cfg.tod, time: world.time, shake: cfg.shake });
  R.pfd(pctx, pfd._w, pfd._h, ac, now / 1000);
  sound.frame(ac, fx.fireLevel + fx.gfires.length * 3, now / 1000);
  hudT -= dt;
  if (hudT <= 0) {
    hudT = 0.15; syncButtons();
    R.map(mctx, map._w, map._h, ac);
    let best = null;
    for (const r of world.runways) { const d = ac.cx < r.x0 ? r.x0 - ac.cx : ac.cx > r.x1 ? ac.cx - r.x1 : 0; if (!best || d < best.d) best = { d, r, dir: ac.cx < r.x0 ? '→' : ac.cx > r.x1 ? '←' : '' }; }
    const gs = Math.round(Math.hypot(ac.cvx, ac.cvy) * 1.944);
    $('info').textContent = `${best.r.name} ${best.d ? (best.d / 1000).toFixed(1) + ' km ' + best.dir : 'on runway'}  ·  GS ${gs} kt  ·  AGL ${Math.round(Math.max(0, agl - ac.spec.R - ac.spec.gear.len * ac.gearPos) * 3.281)} ft`;
    $('bSlow').classList.toggle('auto', cineT > 0 && !slow);
  }
}

applyCfg(); reset(); buildMenu(); openMenu(true);
requestAnimationFrame(t => { last = t; frame(t); });
window.__game = { input, spawn: o => { custom = o; cfg.start = 'custom'; reset(); }, get ac() { return ac; }, get sim() { return sim; }, cfg, reset, cam, fx, world, openMenu, setZoom: v => { userZoom = v; } };
