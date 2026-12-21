// Browser checks of the three-page menu, live weather, language, vibration and reduced motion.
// SHOTS=dir saves screenshots. Run: node tests/menu.mjs
import assert from 'node:assert/strict';
import {browser, url, errors, finish} from './lib/browser.mjs';

const dpr = process.env.SHOTS ? 2 : 1;
const shot = (page, name) => process.env.SHOTS && page.screenshot({path: `${process.env.SHOTS}/${name}.png`});
// text that is cut off or runs over its neighbour
const cramped = page => page.evaluate(() => {
  const out = [];
  for (const e of document.querySelectorAll('#menu button, #menu summary, #menu label, #deck button, #deck span, #views button, #result button, #resBody span')) {
    if (!e.checkVisibility({visibilityProperty: true, opacityProperty: true}) || !e.clientWidth) continue;
    if (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) out.push(`${e.id || e.textContent.trim()} ${e.scrollWidth}x${e.scrollHeight} in ${e.clientWidth}x${e.clientHeight}`);
  }
  return out;
});
try {
  await Promise.all([[390, 844], [844, 390], [320, 568], [568, 320]].map(async ([w, h]) => {
    const page = await browser.newPage({viewport: {width: w, height: h}, deviceScaleFactor: dpr}), at = `${w}x${h}`;
    page.setDefaultTimeout(30000);
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => { window.buzz = []; Object.defineProperty(navigator, 'vibrate', {configurable: true, value: p => { buzz.push(p); return true; }}); });
    await page.goto(url); await page.waitForFunction(() => window.__game?.ac);
    await page.evaluate(() => { Object.assign(__game.cfg, {start: 'air', cine: false, seenMotion: true}); __game.reset(); });
    await page.click('#bMenu');
    if (w === 390) assert.ok(await page.evaluate(() => { const b = menu.querySelector('.in'); return b.scrollHeight < 660; }), 'the Fly page is short');
    await shot(page, `menu-fly-${w}`);

    // World: the scene stays in sight, changes at once, and moves although the flight is paused
    await page.click('[data-page=world]');
    await page.locator('#mTime button').nth(3).click(); await page.locator('#mWeather button').nth(2).click();
    await page.waitForTimeout(1300);
    const view = await page.evaluate(() => {
      const {ac, cam} = __game, box = menu.getBoundingClientRect(), side = innerWidth > innerHeight;
      const x = (ac.cx - cam.x) * cam.z + innerWidth / 2 + cam.ox, y = (cam.y - ac.cy) * cam.z + cam.cy;
      return {tod: __game.world.tod, weather: __game.world.weather, free: side ? box.left / innerWidth : box.top / innerHeight, inside: side ? x + ac.spec.Ln * cam.z < box.left && x - ac.spec.Lt * cam.z > stick.getBoundingClientRect().right : y < box.top, t: ac.t};
    });
    assert.deepEqual([view.tod, view.weather], [2, 'rain']);
    assert.ok(view.free > .39 && view.inside, `${at}: the scene and the aircraft stay in sight ${JSON.stringify(view)}`);
    await shot(page, `menu-world-${w}`);
    const a = await page.screenshot({clip: {x: 0, y: 0, width: 150, height: 90}}); await page.waitForTimeout(150);
    assert.ok(!a.equals(await page.screenshot({clip: {x: 0, y: 0, width: 150, height: 90}})), 'the rain falls');
    assert.equal(await page.evaluate(() => __game.ac.t), view.t, 'the flight does not move');

    // Settings: the language changes everything on the spot
    await page.click('[data-page=settings]');
    await page.locator('#mLang button').nth(1).click();
    assert.equal(await page.textContent('#tabs button'), 'Terbang');
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'id');
    assert.equal(await page.textContent('#mLang .sel'), 'Bahasa Indonesia');
    await shot(page, `menu-settings-${w}`);
    await page.evaluate(() => document.querySelectorAll('#menu details').forEach(d => { d.open = true; }));
    for (const id of ['settings', 'world', 'fly']) { await page.click(`[data-page=${id}]`); assert.deepEqual(await cramped(page), [], `${at} ${id}`); }
    await page.click('[data-page=settings]');

    // vibration and reduced motion
    await page.evaluate(() => { buzz.length = 0; });
    await page.click('[data-k=vibrate]'); assert.equal(await page.evaluate(() => buzz.length), 0, 'switching it off is silent');
    await page.click('[data-k=vibrate]'); assert.ok(await page.evaluate(() => buzz.length > 0), 'switching it on can be felt');
    await page.click('[data-k=calm]');
    assert.ok(await page.evaluate(() => document.body.classList.contains('calm') && document.querySelector('[data-k=shake]').disabled));
    await page.click('[data-k=calm]');
    await page.click('#mClose');

    // the cockpit, a landing on the display and a crash report in Indonesian
    await page.waitForTimeout(250);
    assert.deepEqual(await cramped(page), [], at + ' cockpit');
    await page.evaluate(() => { __game.cfg.mode = 'school'; __game.cfg.lesson = 'takeoff'; __game.reset(); });
    await page.waitForFunction(() => /KETUK REM/.test(warn.textContent));
    assert.ok(await page.evaluate(() => brk.classList.contains('ask')), 'the right control still glows');
    assert.deepEqual(await cramped(page), [], at + ' lesson');
    await shot(page, `id-lesson-${w}`);
    await page.evaluate(() => { __game.cfg.mode = 'free'; __game.cfg.start = 'impact'; buzz.length = 0; __game.reset(); });
    await page.waitForSelector('#result.crash');
    assert.ok(await page.evaluate(() => buzz.some(p => Array.isArray(p) && p[0] >= 90)), 'the impact is felt');
    assert.deepEqual(await cramped(page), [], at + ' report');
    assert.match(await page.textContent('#resTitle'), /Apa yang terjadi|Hancur/);
    await shot(page, `id-crash-${w}`);
    await page.click('#watch'); await page.waitForTimeout(300); await page.click('#live');
    await page.click('#bbOpen'); await page.click('#bbClose');
    assert.deepEqual(await page.evaluate(() => [...__game.missing]), [], at + ': lines without an Indonesian version');
    await page.reload(); await page.waitForFunction(() => window.__game?.ac);
    assert.equal(await page.textContent('#bReset'), 'Ulangi', 'the choice is remembered');
    await page.close();
  }));
  // a device set to Indonesian with reduced motion starts that way; nothing is lost in English
  {
    const page = await browser.newPage({locale: 'id-ID', reducedMotion: 'reduce'});
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url); await page.waitForFunction(() => window.__game?.ac);
    assert.deepEqual(await page.evaluate(() => [__game.cfg.lang, __game.cfg.calm]), ['id', true]);
    await page.click('#bMenu'); await page.click('[data-page=settings]'); await page.locator('#mLang button').first().click();
    assert.equal(await page.textContent('#tabs button'), 'Fly');
    await page.close();
  }
  assert.deepEqual(errors, []);
  console.log('menu, live weather, language, vibration and reduced motion passed');
} finally { await finish(); }
