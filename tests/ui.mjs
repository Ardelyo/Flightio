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
      // once it has come to rest the levers give way to the view tools; keys still work
      await page.waitForFunction(() => document.body.dataset.phase === 'crash', null, {timeout: 20000});
      assert.ok(await page.isHidden('#stick') && await page.isHidden('#thr') && await page.isVisible('#replay'));
      const was = await page.evaluate(() => __game.ac.ctl.brake);
      await page.keyboard.press('b');
      assert.notEqual(await page.evaluate(() => __game.ac.ctl.brake), was);
      await page.tap('#warn'); await page.waitForTimeout(450);
      await page.tap('#backDeck'); await page.tap('#dmg');
      assert.equal(await page.getAttribute('#dmg', 'aria-pressed'), 'true');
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
    assert.ok(await page.evaluate(() => brk.classList.contains('ask') && !gear.offsetHeight), 'the asked control glows, unneeded ones are absent');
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
  // ---- career: pick a job, get its aircraft and weather, earn stars, go on to the next;
  // then damage that stays between free flights, the repair button and frame stepping
  {
    const ctx = await browser.newContext({viewport: {width: 390, height: 844}}), page = await ctx.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url);
    await page.waitForFunction(() => window.__game?.ac);
    await page.click('#bMenu');
    await page.locator('#mMode button').filter({hasText: 'Career'}).click();
    assert.ok(await page.isHidden('#mPlaneBox') && await page.locator('#mJobs button:enabled').count() === 2, 'two jobs open');
    await page.locator('#mJobs button').nth(1).click();
    await page.click('#mFly');
    const got = await page.evaluate(() => ({plane: __game.ac.spec.id, wind: __game.world.wind.speed, tod: __game.world.tod, own: [__game.cfg.plane, __game.cfg.wind, __game.cfg.tod]}));
    assert.deepEqual(got, {plane: 'finch', wind: -5, tod: 3, own: ['meridian', 3, 0]}, 'the job sets the flight, not the saved settings');
    await page.evaluate(() => { __game.cfg.job = 'hop'; __game.reset(); __game.mode.done = true; __game.mode.result = {stars: 2, summary: 'Landed'}; });
    await page.waitForSelector('#result.show');
    assert.equal(await page.textContent('#again'), 'Next job');
    await page.click('#again');
    assert.equal(await page.evaluate(() => __game.mode.job.id), 'mail');
    await page.reload(); await page.waitForFunction(() => window.__game?.ac);
    assert.deepEqual(await page.evaluate(() => __game.career), {hop: 2}, 'stars survive a reload');

    await page.evaluate(() => { Object.assign(__game.cfg, {mode: 'free', start: 'impact', cine: false, seenMotion: true}); __game.reset(); });
    await page.waitForFunction(() => document.body.dataset.phase === 'crash', null, {timeout: 30000});
    await page.evaluate(() => { __game.cfg.start = 'runway'; __game.reset(); });
    const left = await page.evaluate(() => [__game.aftermath.wrecks.length, __game.fx.decals.length > 0]);
    assert.deepEqual(left, [1, true], 'the wreck and the marks are still there');
    await page.evaluate(() => { __game.cfg.mode = 'school'; __game.reset(); });
    assert.equal(await page.evaluate(() => __game.fx.decals.length), 0, 'lessons get a clean world');
    await page.evaluate(() => { __game.cfg.mode = 'free'; __game.reset(); });
    assert.equal(await page.evaluate(() => __game.aftermath.wrecks.length), 1, 'and the damaged one comes back');
    await page.click('#bMenu'); await page.click('#mClean');
    assert.ok(await page.evaluate(() => __game.aftermath.empty && !__game.fx.decals.length && !__game.world.obst.some(o => o.kind === 'wreck')));

    await page.waitForFunction(() => __game.recorder.frames.length > 12);
    await page.click('#bView'); await page.click('#replay'); await page.click('#playback');
    const at = () => page.evaluate(() => Math.round(__game.replay.position * 1000));
    await page.click('#next'); const a = await at();
    await page.click('#next'); assert.equal(await at(), a + 50, 'one frame forward');
    await page.click('#prev'); assert.equal(await at(), a, 'one frame back');
    await page.keyboard.press('.'); assert.equal(await at(), a + 50);
    await ctx.close();
    console.log('career, lasting damage and frame stepping passed');
  }
  // ---- the world stays clear, controls are big enough and text is readable, in every phase
  await Promise.all([[390, 844], [844, 390], [320, 568], [568, 320]].map(async ([w, h]) => {
    const page = await browser.newPage({viewport: {width: w, height: h}});
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url);
    await page.waitForFunction(() => window.__game?.ac);
    const start = async s => { await page.evaluate(s => { Object.assign(__game.cfg, {start: s, mode: 'free', cine: false, seenMotion: true}); __game.reset(); }, s); };
    const look = async (name, clear) => {
      const r = await page.evaluate(() => {
        const W = innerWidth, H = innerHeight, on = e => e.checkVisibility({visibilityProperty: true, opacityProperty: true}) && e.offsetWidth;
        // anything drawn over the scene canvas counts as covered, found by hit-testing a grid
        let open = 0, all = 0;
        for (let y = 3; y < H; y += 6) for (let x = 3; x < W; x += 6) { all++; const e = document.elementFromPoint(x, y); if (e?.id === 'c' && y < __game.viewHeight) open++; }
        const lum = c => { const f = c.slice(0, 3).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
        const rgb = c => c.match(/[\d.]+/g).map(Number);
        const small = [], tiny = [], faint = [];
        for (const e of document.querySelectorAll('#deck button, #views button, #views select, #result button')) {
          if (!on(e)) continue;
          const b = (e.closest('label') || e).getBoundingClientRect();
          if (b.width < 43.5 || b.height < 43.5) small.push([e.id, b.width, b.height]);
        }
        for (const root of ['deck', 'views', 'result']) for (const e of document.getElementById(root).querySelectorAll('*')) {
          if (!on(e) || e.disabled && e.id !== 'warn' || ![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())) continue;
          const s = getComputedStyle(e);
          if (parseFloat(s.fontSize) < 12) tiny.push([e.id || e.textContent, s.fontSize]);
          let p = e, bg = null;
          while (p && !bg) { const c = rgb(getComputedStyle(p).backgroundColor); if (c.length < 4 || c[3] > .9) bg = c; p = p.parentElement; }
          // gradients: judge against the lightest stop, the worst case for light text
          for (p = e; p && p.id !== 'deck'; p = p.parentElement) { const g = getComputedStyle(p).backgroundImage.match(/rgb\([^)]+\)/); if (g) { bg = rgb(g[0]); break; } if (rgb(getComputedStyle(p).backgroundColor)[3] !== 0) break; }
          const a = lum(rgb(s.color)), d = lum(bg), k = (Math.max(a, d) + .05) / (Math.min(a, d) + .05);
          if (k < 4.5) faint.push([e.id || e.textContent, +k.toFixed(1)]);
        }
        const {ac, cam} = __game;
        const x = (ac.cx - cam.x) * cam.z + W / 2, y = (cam.y - ac.cy) * cam.z + cam.cy;
        return {clear: open / all, small, tiny, faint, hit: document.elementFromPoint(x, y)?.id, phase: document.body.dataset.phase};
      });
      const at = `${w}x${h} ${name}`;
      assert.ok(r.clear >= clear, `${at}: only ${Math.round(r.clear * 100)}% of the screen is clear`);
      assert.deepEqual(r.small, [], `${at}: small targets`);
      assert.deepEqual(r.tiny, [], `${at}: small text`);
      assert.deepEqual(r.faint, [], `${at}: faint text`);
      assert.equal(r.hit, 'c', `${at}: ${r.hit} covers the aircraft`);
      return r;
    };
    const big = Math.min(w, h) >= 390 ? .7 : .57;
    await start('runway'); await page.waitForTimeout(1200);
    assert.equal((await look('ground', big)).phase, 'ground');
    assert.ok(await page.isVisible('#brk') && await page.isHidden('#gear'));
    await start('air'); await page.waitForTimeout(1200);
    assert.equal((await look('air', big)).phase, 'air');
    assert.ok(await page.isHidden('#brk') && await page.isVisible('#gear'));
    assert.ok(await page.isHidden('#views'));
    await page.click('#bView'); assert.ok(await page.isVisible('#views'));
    await page.mouse.click(w / 2, 20); assert.ok(await page.isHidden('#views'), 'touching the world closes the tools');
    await start('impact');
    await page.waitForFunction(() => document.body.dataset.phase === 'crash', null, {timeout: 30000});
    await page.waitForTimeout(1500);
    await look('crash', .6);
    assert.match(await page.textContent('#warn'), /SAFE|IMPACT|LINK/);
    await page.close();
  }));
  // ---- what kills soonest is shown first, even with a fire on board
  {
    const page = await browser.newPage();
    await page.goto(url); await page.waitForFunction(() => window.__game?.ac);
    const seen = await page.evaluate(() => {
      const base = {stall: false, airborne: true, vs: 0, agl: 900, ias: 100, fires: [1], spills: [1], fuel: 50, engines: [{alive: true}, {alive: false}], gearPos: 1, ctl: {engine: true}, spec: {vne: 200, mass: {fuelMax: 100}, gear: {}}};
      return [{stall: true, vs: -30, agl: 50}, {vs: -30, agl: 50}, {}, {fires: []}].map(o => __game.warning({...base, ...o})[0]);
    });
    assert.deepEqual(seen, ['STALL · NOSE DOWN', 'PULL UP', 'FIRE · LAND NOW', 'ENGINE OUT · LAND SOON']);
    await page.close();
  }
  console.log('clear view, sizes, contrast and warning order passed');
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
