// Small things players notice: no black frames, a still pause, wheels on the runway, a quiet
// airspeed needle, take-off help on the first flight, flaps that go down, a level approach.
// Run: node tests/details.mjs
import assert from 'node:assert/strict';
import {Aircraft, SPECS} from '../js/aircraft.js';
import {Sim} from '../js/physics.js';
import {World} from '../js/world.js';
import {FX} from '../js/fx.js';
import {flapPoly} from '../js/acdraw.js';
import {bays, strike} from '../js/structures.js';
import {url, browser, errors, finish} from './lib/browser.mjs';

// ---- a negative drop lowers the trailing edge, a positive one raises it (screen y points down)
for (const drop of [-.5, .5]) {
  const ys = [], ctx = {beginPath() {}, moveTo() {}, closePath() {}, fill() {}, stroke() {}, lineTo(x, y) { ys.push(y); }};
  flapPoly(ctx, {x: 0, y: 0, z: 1, cw: 0, ch: 0}, {x: 0, y: 0}, {x: 0, y: 1}, {x: 5, y: 0}, {x: 5, y: 1}, .3, drop, '#fff');
  assert.ok(Math.sign(ys.at(-1)) === -Math.sign(drop), `flap drop ${drop} goes the wrong way`);
}
// ---- hands off, every aircraft holds a believable approach attitude
for (const id of Object.keys(SPECS)) {
  const S = SPECS[id], w = new World(), fx = new FX(w), s = new Sim(w); fx.sim = s; fx.enabled = false; w.wind.speed = w.wind.gust = 0;
  const a = new Aircraft(s, w, fx, id, {x: -5200, alt: 285, speed: S.vapp * 1.03, throttle: id === 'finch' ? .4 : .32, gamma: -.052, gearDown: true, flaps: id === 'meridian' ? 3 : 2});
  a.assist = true; let low = 9;
  for (let i = 0; i < 2000; i++) { for (let j = 0; j < 6; j++) { a.applyForces(1/600); s.step(1/600); } a.update(.01); w.time += .01; low = Math.min(low, a.pitch * 57.3); }
  assert.ok(low > -5, `${id} dives to ${low.toFixed(1)}° on approach`);
}
// ---- a floor stays up only on support: below it, or beside a neighbour that has some
{
  const o = {kind: 'hangar', x0: 0, x1: 40, y0: 0, y1: 13.5, w: 40, h: 13.5}, world = {damaged: new Set(), falling: new Set()}, sim = {world, events: []};
  bays(o);
  const up = i => o.parts[i]?.state === 0, C = o.cols;
  for (const i of [1, 2, 3, 4, 5]) {
    const n = {m: 1e5, x: 0, y: 0, px: 0, py: 0, vx: 60, vy: 0};
    assert.ok(strike(sim, o.parts[i], n, 60));
    for (let k = C; k < o.parts.length; k++) if (up(k) && !up(k - C)) {
      const row = Math.floor(k / C), side = j => Math.floor(j / C) === row && up(j) && up(j - C);
      assert.ok(side(k - 1) || side(k + 1), `bay ${k} hangs in the air`);
    }
  }
}
console.log('flaps, approach and falling floors passed');

try {
  const open = async cfg => {
    const page = await browser.newPage({viewport: {width: 700, height: 420}}); page.setDefaultTimeout(30000);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url); await page.waitForFunction(() => window.__game?.ac);
    if (cfg) await page.evaluate(c => { Object.assign(__game.cfg, {mode: 'free', cine: false, seenMotion: true, ...c}); __game.reset(); }, cfg);
    return page;
  };
  await Promise.all([
    // the deck changes size after a crash: never show an empty canvas
    (async () => {
      const page = await open({start: 'impact', plane: 'meridian', flash: false});
      const black = await page.evaluate(() => new Promise(done => {
        const cv = document.getElementById('c'), t0 = performance.now(); let black = 0, sizes = new Set();
        const look = () => {
          const d = cv.getContext('2d').getImageData(cv.width >> 1, cv.height >> 3, 1, 1).data;
          sizes.add(cv.height); if (d[0] + d[1] + d[2] === 0) black++;
          if (document.body.dataset.phase === 'crash' && performance.now() - t0 > 1500 || performance.now() - t0 > 20000) done({black, sizes: sizes.size});
          else requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      }));
      assert.ok(black.sizes > 1, 'the view changed size'); assert.equal(black.black, 0, 'black frames');
      await page.close();
    })(),
    // first flight after loading: the take-off help is there, the needle is still, the grass stops at the tarmac
    (async () => {
      const page = await open();
      await page.waitForFunction(() => __game.ac.t > .6 && /TAP BRAKE TO RELEASE/.test(warn.textContent));
      const kt = await page.evaluate(() => new Promise(done => { let top = 0; const look = () => { top = Math.max(top, __game.ac.ias * 1.944); __game.ac.t > 3 ? done(top) : requestAnimationFrame(look); }; look(); }));
      assert.ok(kt < 1, `a parked aircraft shows ${kt.toFixed(1)} kt`);
      await page.evaluate(() => __game.setZoom(3)); await page.waitForTimeout(900);
      const green = await page.evaluate(() => {
        const cv = document.getElementById('c'), {cam, world} = __game, k = cv.width / innerWidth, y = Math.round(((cam.y - world.runways[0].y) * cam.z + cam.cy + 3) * k);
        const d = cv.getContext('2d').getImageData(0, y, cv.width, 1).data; let n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i + 1] > d[i] + 15 && d[i + 1] > d[i + 2] + 30) n++;
        return n / cv.width;
      });
      assert.ok(green < .05, `grass over ${Math.round(green * 100)}% of the runway edge`);
      // a flap button at its limit moves nothing, so it gives no tick
      const ticks = await page.evaluate(() => { let n = 0; const h = __game.haptics, was = h.detent; h.detent = () => n++; flapUp.click(); flapDn.click(); h.detent = was; return n; });
      assert.equal(ticks, 1);
      await page.close();
    })(),
    // paused in the middle of a shake, nothing moves
    (async () => {
      const page = await open({start: 'runway', plane: 'finch', shake: true, shakeAmt: 1});
      const same = await page.evaluate(async () => {
        const g = __game, next = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        g.fx.shakeAmt = 1; g.fx.flashAmt = .2; g.openMenu(true);
        await new Promise(r => setTimeout(r, 2500));
        const cv = document.getElementById('c'), shots = new Set();
        for (let i = 0; i < 6; i++) { await next(); shots.add(cv.toDataURL()); }
        return shots.size;
      });
      assert.equal(same, 1, 'the paused picture shakes');
      await page.close();
    })(),
  ]);
  assert.deepEqual(errors, []);
  console.log('frames, take-off help, needle, grass and pause passed');
} finally { await finish(); }
