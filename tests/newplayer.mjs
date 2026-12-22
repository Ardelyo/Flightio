// Browser checks of what a new player meets: the first flight, the crash report, going back
// ten seconds, and opening without a connection. SHOTS=dir saves screenshots.
// Run: node tests/newplayer.mjs
import assert from 'node:assert/strict';
import {url, fresh, errors, finish} from './lib/browser.mjs';

try {
  // ---- a new player: straight into the air, one thing to do at a time, and a way out;
  // then a crash that explains itself and can be flown again
  await Promise.all([[390, 844], [844, 390], [320, 568], [568, 320]].map(async ([w, h]) => {
    const ctx = await fresh({viewport: {width: w, height: h}, serviceWorkers: 'block'}), page = await ctx.newPage(), at = `${w}x${h}`;
    page.setDefaultTimeout(40000);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url);
    await page.waitForFunction(() => window.__game?.ac?.airborne);
    assert.equal(await page.evaluate(() => __game.mode.kind + __game.ac.spec.id), 'firstfinch');
    await page.waitForFunction(() => /GRIP|THROTTLE|GOOD/.test(warn.textContent));
    assert.ok(await page.isVisible('#bSkip') && await page.isHidden('#bView'));
    if (process.env.SHOTS) await page.screenshot({path: `${process.env.SHOTS}/first-${w}.png`});

    await page.waitForFunction(() => __game.ac.t > 12); // long enough to have ten seconds to go back
    await page.evaluate(() => { __game.cfg.cine = false; __game.cfg.seenMotion = true; __game.ac.ctl.throttle = 1; for (const n of __game.ac.sim.nodes) n.vy -= 40; });
    await page.waitForSelector('#result.crash');  // opens by itself
    const r = await page.evaluate(() => {
      const box = result.getBoundingClientRect(), out = [];
      for (const e of result.querySelectorAll('button,span,#resTitle')) if (e.checkVisibility()) {
        const b = e.getBoundingClientRect();
        if (b.top < box.top || b.bottom > box.bottom || b.left < box.left || b.right > box.right || e.scrollWidth > e.clientWidth + 1 && e.clientWidth) out.push(e.id || e.className);
        if (e.tagName === 'BUTTON' && Math.min(b.width, b.height) < 43.5) out.push(e.id + ' small');
      }
      const row = result.querySelector('.row').getBoundingClientRect().top;
      if (resBody.lastChild.getBoundingClientRect().bottom > row) out.push('text runs into the buttons');
      return {out, over: box.top < __game.viewHeight, why: result.querySelector('.why').textContent, back: rewind.textContent};
    });
    assert.deepEqual(r.out, [], at + ' crash report: ' + r.why);
    assert.ok(!r.over, at + ': the report stays off the world');
    assert.ok(r.why.length > 20, r.why);
    assert.match(r.back, /^Try again(\d+ s before|from the start)$/);
    if (process.env.SHOTS) await page.screenshot({path: `${process.env.SHOTS}/crash-${w}.png`});
    await page.click('#watch');
    assert.ok(await page.evaluate(() => document.body.classList.contains('replaying')));
    await page.click('#live'); await page.click('#rewind');
    assert.ok(await page.evaluate(() => !__game.ac.dead && __game.ac.airborne && __game.mode.rewound && __game.mode.kind === 'first'), at + ': back in the same flight');
    const t = await page.evaluate(() => __game.ac.t);
    await page.waitForFunction(t => __game.ac.t > t + .5 && !__game.ac.dead, t);
    await page.click('#bSkip');
    assert.ok(await page.evaluate(() => !__game.mode && __game.cfg.mode === 'free') && await page.isVisible('#bView'));
    await page.reload(); await page.waitForFunction(() => window.__game?.ac);
    assert.ok(await page.evaluate(() => !__game.mode), 'skipping is remembered');
    await ctx.close();
  }));
  {
    const page = await (await fresh({viewport: {width: 390, height: 844}, serviceWorkers: 'block'})).newPage(); page.setDefaultTimeout(8000);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url); await page.waitForFunction(() => window.__game?.mode?.kind === 'first');
    await page.evaluate(() => { __game.mode.constructor.prototype.start = () => 'runway'; __game.reset(); __game.mode.done = true; __game.mode.result = {summary: 'Touchdown grade B.'}; });
    await page.waitForSelector('#result.good');
    if (process.env.SHOTS) await page.screenshot({path: `${process.env.SHOTS}/landed.png`});
    assert.equal(await page.textContent('#again'), 'Learn takeoff');
    await page.click('#again');
    assert.equal(await page.evaluate(() => __game.mode.lesson), 'takeoff');
    await page.context().close();
  }
  console.log('first flight, crash report and going back passed');
  // ---- going back in a full airliner: everyone is alive and seated again, and nothing breaks
  {
    const page = await (await fresh({viewport: {width: 844, height: 390}, serviceWorkers: 'block'})).newPage(); page.setDefaultTimeout(40000);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url); await page.waitForFunction(() => window.__game?.ac);
    await page.evaluate(() => { Object.assign(__game.cfg, {mode: 'free', plane: 'meridian', start: 'final', cine: false, seenMotion: true}); __game.reset(); });
    await page.waitForFunction(() => __game.ac.t > 11);
    await page.evaluate(() => { for (const n of __game.ac.sim.nodes) n.vy -= 90; });
    await page.waitForSelector('#result.crash');
    const people = () => page.evaluate(() => { const r = Object.values(__game.ac.rigs).filter(Boolean); return [r.length, r.filter(x => x.fatal || x.injury > .2).length, __game.ac.stats.breaks]; });
    const hurt = await people();
    await page.click('#rewind');
    const t = await page.evaluate(() => __game.ac.t);
    await page.waitForFunction(t => __game.ac.t > t + 3, t);
    const back = await people();
    console.log('airliner: people, badly hurt, breaks', hurt, '->', back);
    assert.ok(hurt[0] > 0 && hurt[1] > 0 && hurt[2] > 0 && back[0] === hurt[0] && back[1] === 0 && back[2] === 0, `crash ${hurt}, after going back ${back}`);
    assert.ok(await page.evaluate(() => !__game.ac.dead && __game.ac.airborne));
    await page.context().close();
  }
  // ---- one visit online, then the game opens with no connection at all
  {
    const ctx = await fresh({viewport: {width: 390, height: 844}}), page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url);
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.waitForFunction(async () => (await caches.keys()).length === 1 && navigator.serviceWorker.controller, null, {polling: 200, timeout: 15000});
    await ctx.setOffline(true);
    const lost = []; page.on('requestfailed', r => lost.push(r.url()));
    await page.reload();
    await page.waitForFunction(() => window.__game?.ac?.t > .3);
    assert.ok(await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('16px Panel'); }), 'its font too');
    assert.deepEqual(lost, []);
    await ctx.close();
    console.log('offline start passed');
  }
  assert.deepEqual(errors, []);
} finally { await finish(); }
