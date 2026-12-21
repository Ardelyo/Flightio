// Browser checks of the menu and the post-impact cockpit on phone sizes.
// Serves the repo itself; needs Playwright with Chromium (preinstalled in CI images).
// Run: node tests/ui.mjs
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname, join, normalize} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2'};
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '') || 'index.html';
  try { const body = await readFile(join(root, path)); res.writeHead(200, {'content-type': types[extname(path)] || 'application/octet-stream'}); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(0);
const url = `http://localhost:${server.address().port}/index.html`;

let chromium;
try { ({chromium} = createRequire(import.meta.url)('playwright')); }
catch { console.log('ui: Playwright not installed, skipped'); server.close(); process.exit(0); }
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {});
const errors = [];
try {
  // ---- menu on four phone sizes: every tab opens, the menu pauses, options scroll
  {
    const ctx = await browser.newContext({hasTouch: true, isMobile: true, viewport: {width: 390, height: 844}});
    const page = await ctx.newPage(); page.setDefaultTimeout(4000);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url);
    for (const [w, h] of [[320, 568], [568, 320], [390, 844], [844, 390]]) {
      await page.setViewportSize({width: w, height: h});
      await page.tap('#bMenu');
      const t = await page.evaluate(() => __game.ac.t);
      for (const tab of ['guide', 'failures', 'weather', 'options', 'flight']) {
        await page.tap(`[data-page="${tab}"]`);
        assert.ok(await page.isVisible('#' + tab), tab + ' tab');
      }
      assert.equal(await page.evaluate(() => __game.ac.t), t, 'menu pauses the sim');
      // the menu body scrolls and stops at the button bar, so nothing hides behind it
      assert.ok(await page.evaluate(() => menu.children[1].getBoundingClientRect().bottom <= bar.getBoundingClientRect().top + 1), 'menu body clears the bar at ' + w);
      await page.tap('#mClose');
      await page.waitForFunction(t0 => __game.ac.t > t0, t);
    }
    await page.keyboard.press('m'); await page.waitForSelector('#menu');
    await page.keyboard.press('Escape'); await page.waitForSelector('#menu', {state: 'hidden'});
    await page.tap('#bMenu');
    await page.tap('#mPlane button:first-child');
    await page.tap('#mStart button:nth-child(4)');
    await page.tap('#mFly');
    await page.waitForFunction(() => __game.ac.spec.id === 'finch' && __game.ac.dead, null, {timeout: 20000});
    await page.tap('#bMenu');
    await page.tap('#mStart button:first-child');
    await page.tap('#mFly');
    await page.waitForFunction(() => !__game.ac.dead && __game.ac.ctl.brake === 1);
    await ctx.close();
    console.log('menu, keyboard, impact and restart passed');
  }
  // ---- after an impact the cockpit controls still respond
  {
    const ctx = await browser.newContext({hasTouch: true, isMobile: true, viewport: {width: 390, height: 844}});
    const page = await ctx.newPage(); page.setDefaultTimeout(8000);
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url);
    for (const [w, h] of [[390, 844], [568, 320]]) {
      await page.setViewportSize({width: w, height: h});
      await page.evaluate(() => { __game.cfg.start = 'impact'; __game.cfg.cine = false; __game.cfg.seenMotion = true; __game.reset(); });
      await page.waitForFunction(() => __game.ac.dead && !warn.disabled, null, {timeout: 20000});
      await page.tap('#brk'); await page.tap('#flapDn'); await page.tap('#thr .track');
      assert.ok(await page.evaluate(() => __game.ac.ctl.brake === 1 && __game.ac.ctl.flaps === 1 && __game.ac.ctl.throttle > .2), 'controls after impact');
      await page.keyboard.press('b');
      assert.ok(await page.evaluate(() => __game.ac.ctl.brake === 0));
      await page.tap('#warn'); await page.waitForTimeout(450);
      await page.tap('#backDeck'); await page.tap('#flapUp');
      assert.ok(await page.evaluate(() => __game.ac.ctl.flaps === 0));
      await page.selectOption('#camera', 'cabin'); await page.waitForTimeout(300);
    }
    await ctx.close();
    console.log('post-impact cockpit passed');
  }
  // Exercise the actual audio context, both showcase starts and scrubbing.
  {
    const page=await browser.newPage({viewport:{width:1080,height:680}});
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(url);
    await page.waitForFunction(()=>window.__game?.ac);
    await page.evaluate(()=>Object.assign(__game.cfg,{cine:false,seenMotion:true}));
    for(const id of ['slide','hillside']){
      await page.click('#bMenu');
      await page.locator('#mStart button').filter({hasText:id==='slide'?'Dusk slide':'Hillside'}).click();
      await page.click('#mFly');
      await page.waitForFunction(()=>__game.ac.t>2);
      assert.ok(await page.evaluate(()=>__game.ac.dead));
      await page.click('#replay');
      await page.waitForTimeout(350);
      await page.locator('#seek').evaluate(el=>{el.value=1.1;el.dispatchEvent(new Event('input'));});
      await page.waitForFunction(()=>document.querySelector('#playback').textContent==='PLAY');
      await page.selectOption('#camera','cabin');
      await page.click('#playback');
      await page.waitForTimeout(250);
      await page.click('#live');
    }
    await page.click('#bMenu');
    await page.click('[data-page=weather]');
    await page.locator('#mTime button').filter({hasText:'Golden'}).click();
    await page.locator('#mWeather button').filter({hasText:'Rain'}).click();
    await page.click('[data-page=options]');
    await page.locator('#mQuality button').filter({hasText:'Mobile'}).click();
    await page.click('#mClose');
    await page.waitForTimeout(200);
    assert.deepEqual(await page.evaluate(()=>[__game.world.weather,__game.world.tod,__game.fx.maxP]),['rain',3,800]);
    await page.close();
  }
  // Step the real frame loop at exact display intervals. Inspect the
  // rendered pose before Motion restores the solver coordinates.
  {
    const page=await browser.newPage();
    await page.addInitScript(()=>{window.requestAnimationFrame=f=>window.nextFrame=f});
    await page.goto(url);
    const ranges=await page.evaluate(async()=>{
      const {Renderer}=await import('./js/render.js');
      let offset;
      Renderer.prototype.draw=function(a,c){offset=(a.cx-c.x)*c.z};
      let time=1;
      nextFrame(time);
      const result={};
      for(const hz of [30,60,120,144]){
        Object.assign(__game.cfg,{start:'air',wind:0,gust:0});
        __game.reset();
        const positions=[];
        for(let i=0;i<hz*3;i++){
          nextFrame(time+=1000/hz);
          if(i>hz*2) positions.push(offset);
        }
        result[hz]=Math.max(...positions)-Math.min(...positions);
      }
      return result;
    });
    for(const [hz,range] of Object.entries(ranges))
      assert.ok(range<.1,hz+' Hz camera drifted '+range+' pixels');
    await page.close();
  }
  // ---- modes, custom start and black box from the menu
  {
    const page = await browser.newPage({viewport: {width: 390, height: 844}});
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url);
    await page.click('#bMenu');
    await page.locator('#mMode button').filter({hasText: 'Flight School'}).click();
    assert.ok(await page.isHidden('#mStartBox') && await page.isVisible('#mLessonBox'));
    await page.click('#mFly');
    await page.waitForTimeout(300);
    assert.match(await page.textContent('#warn'), /1\/7 TAP BRAKE/);
    assert.ok(await page.isHidden('#coach'));
    await page.click('#bMenu');
    await page.locator('#mMode button').first().click();
    await page.locator('#mStart button').filter({hasText: 'Custom'}).click();
    assert.ok(await page.isVisible('#mSb'));
    await page.click('#mFly');
    await page.waitForTimeout(500);
    assert.ok(await page.evaluate(() => __game.ac.airborne && __game.world.g === 9.81));
    await page.click('#bMenu'); await page.click('#mBox');
    assert.ok(await page.isVisible('#bbChart'));
    await page.click('#bbClose');
    assert.ok(await page.evaluate(() => __game.box.rows.length > 0));
    await page.close();
  }
  // ---- nothing that speaks over the view may cover the aircraft or another message
  for (const [w, h] of [[412, 915], [915, 412]]) {
    const page = await browser.newPage({viewport: {width: w, height: h}});
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url);
    await page.evaluate(() => { Object.assign(__game.cfg, {mode: 'precision', seenMotion: true}); __game.reset(); });
    await page.waitForTimeout(1500);
    await page.evaluate(() => { __game.ac.fail('wing'); });
    await page.waitForTimeout(9000);
    await page.click('#dmg');
    await page.waitForTimeout(1500);
    const r = await page.evaluate(() => {
      const box = el => { const b = el.getBoundingClientRect(); return {l: b.left, t: b.top, r: b.right, b: b.bottom, id: el.id}; };
      const shown = [...document.querySelectorAll('#stack > *, #parts, #views, header > *')].filter(el => !el.hidden && el.offsetHeight).map(box);
      const {ac, cam} = __game, W = innerWidth;
      const plane = {x: (ac.cx - cam.x) * cam.z + W / 2 + (cam.ox || 0), y: (cam.y - ac.cy) * cam.z + cam.cy};
      // text panels that would talk over the world: none may be visible
      const talk = [...document.querySelectorAll('#coach, #response, #toasts, #parts')].filter(el => el.offsetHeight).map(el => el.id);
      return {shown, plane, talk, warn: document.getElementById('warn').textContent};
    });
    assert.deepEqual(r.talk, [], `${w}x${h}: text over the view`);
    assert.ok(r.warn.trim().length > 0, `${w}x${h}: cockpit display empty`);
    const hit = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
    for (let i = 0; i < r.shown.length; i++) for (let j = i + 1; j < r.shown.length; j++)
      assert.ok(!hit(r.shown[i], r.shown[j]), `${w}x${h}: ${r.shown[i].id || 'header'} overlaps ${r.shown[j].id || 'header'}`);
    for (const o of r.shown) assert.ok(!(r.plane.x > o.l && r.plane.x < o.r && r.plane.y > o.t && r.plane.y < o.b), `${w}x${h}: ${o.id || 'header'} covers the aircraft`);
    await page.close();
  }
  // ---- stored settings from another version never break the start
  {
    const ctx = await browser.newContext({viewport: {width: 600, height: 400}});
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url);
    for (const bad of ['{"start":"custom"}', '{"plane":"gone","tod":9,"wind":"x"}', 'not json']) {
      await page.evaluate(v => localStorage.setItem('flightio', v), bad);
      await page.reload(); await page.waitForFunction(() => window.__game?.ac);
    }
    await ctx.close();
    console.log('stored settings passed');
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); server.close(); }
