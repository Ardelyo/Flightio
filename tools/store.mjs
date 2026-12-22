// Draws the launcher icons and the Play Store pictures from the real game, so the listing never
// shows something the game does not do.   node tools/store.mjs [icons|shots]
import {readFileSync, mkdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {browser, fresh, url, finish} from '../tests/lib/browser.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), only = process.argv[2];

async function svg(name, size, file, clear = true) {
  const page = await (await fresh({viewport: {width: size, height: size}, deviceScaleFactor: 1})).newPage();
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>` + readFileSync(join(root, 'store', name), 'utf8'));
  await page.screenshot({path: join(root, file), omitBackground: clear});
  await page.close();
}
if (only !== 'shots') {
  const res = 'android/app/src/main/res/drawable-xxxhdpi/';
  await Promise.all([
    svg('icon-square.svg', 512, 'store/icon-512.png'),
    ...['foreground', 'background', 'monochrome'].map(k => svg(`icon-${k}.svg`, 432, `${res}icon_${k}.png`)),
  ]);
}

async function game(w, h, dpr, lang, cfg) {
  const context = await fresh({viewport: {width: w, height: h}, deviceScaleFactor: dpr, serviceWorkers: 'block'});
  await context.addInitScript(c => localStorage.setItem('flightio', JSON.stringify({v: 2, cfg: c, best: {}, career: {}})),
    {mode: 'free', seenMotion: true, landed: true, quality: 2, cine: false, sound: false, vibrate: false, lang, ...cfg});
  const page = await context.newPage();
  await page.goto(url);
  await page.waitForFunction(() => window.__game?.ac);
  // a slow computer must not make the pictures blurry: keep the sharpest drawing
  await page.evaluate(() => { const r = window.__game.R; Object.defineProperty(r, 'quality', {get: () => 1, set() {}}); r.resize(); });
  return page;
}
const wait = ms => page => page.waitForTimeout(ms);
const camera = name => async page => {
  await page.evaluate(n => { const c = document.getElementById('camera'); c.value = n; c.dispatchEvent(new Event('change', {bubbles: true})); }, name);
  await page.waitForTimeout(1500);
};
const crash = more => async page => { await page.waitForFunction(() => window.__game.ac.dead, null, {timeout: 40000}); await more(page); };
// landscape 1920x1080 and portrait 1080x1920: the sizes Play asks games for
const WIDE = [960, 540, 2], TALL = [360, 640, 3];
const SHOTS = [
  ['1-runway', WIDE, {plane: 'meridian', start: 'runway'}, wait(900)],
  ['2-sunset', WIDE, {plane: 'finch', start: 'runway', tod: 1}, wait(900)],
  ['3-cabin', WIDE, {plane: 'meridian', start: 'air'}, camera('cabin')],
  ['4-breakup', WIDE, {plane: 'meridian', start: 'impact', people: false}, crash(wait(900))],
  ['5-climb', TALL, {plane: 'finch', start: 'air'}, wait(700)],
  ['6-menu', TALL, {plane: 'finch', start: 'runway'}, async page => { await page.click('#bMenu'); await page.waitForTimeout(700); }],
  ['7-report', TALL, {plane: 'finch', start: 'impact', people: false}, async page => { await page.waitForSelector('#result.crash', {timeout: 40000}); await page.waitForTimeout(700); }],
  ['8-water', TALL, {plane: 'arrow', start: 'water'}, wait(1300)],
];
if (only !== 'icons') {
  const jobs = ['en', 'id'].flatMap(lang => SHOTS.map(s => [lang, ...s]));
  jobs.push(['', 'feature']);
  for (const l of ['en', 'id']) mkdirSync(join(root, 'store/shots', l), {recursive: true});
  await Promise.all([0, 1, 2].map(async () => {
    for (let job; (job = jobs.shift());) {
      const [lang, name, size, cfg, act] = job;
      if (name === 'feature') {
        const page = await game(1024, 500, 2, 'en', {plane: 'meridian', start: 'air'});
        await page.waitForTimeout(900);
        await page.evaluate(() => {
          document.getElementById('bHide').click(); document.getElementById('focus').style.visibility = 'hidden';
          const t = document.createElement('div'); t.textContent = 'Flightio';
          t.style.cssText = 'position:fixed;left:610px;top:212px;z-index:9;color:#fff;font:116px/1 Panel';
          document.body.append(t);
        });
        await page.waitForTimeout(500);
        // drawn at twice the size and scaled down, so the small lettering stays clean
        const big = (await page.screenshot({type: 'png'})).toString('base64');
        await page.context().close();
        const flat = await (await fresh({viewport: {width: 1024, height: 500}, deviceScaleFactor: 1})).newPage();
        await flat.setContent(`<style>body{margin:0}img{display:block;width:1024px}</style><img src="data:image/png;base64,${big}">`);
        await flat.waitForFunction(() => document.images[0].complete);
        await flat.screenshot({path: join(root, 'store/feature-1024x500.jpg'), type: 'jpeg', quality: 93});
        continue;
      }
      const page = await game(...size, lang, cfg);
      await act(page);
      await page.screenshot({path: join(root, 'store/shots', lang, name + '.jpg'), type: 'jpeg', quality: 90});
      await page.context().close();
    }
  }));
}
await finish();
