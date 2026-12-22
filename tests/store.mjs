// The Android package and the look of the game: one type family with every symbol in it, the back
// key, the pause when the app goes to the background, and the limits Google Play sets.
import {readFileSync, readdirSync} from 'node:fs';
import {browser, url, errors, finish} from './lib/browser.mjs';
let failed = 0;
const check = (name, ok, note = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${note !== '' ? ' (' + note + ')' : ''}`); if (!ok) failed++; };
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

// text
const code = ['index.html', 'cockpit.css', 'deck.css', ...readdirSync(new URL('../js', import.meta.url)).map(f => 'js/' + f)].map(f => [f, read(f)]);
const stray = code.filter(([, s]) => /monospace|system-ui|Menlo|Segoe|Roboto|backdrop-filter: *blur/.test(s)).map(c => c[0]);
check('no fallback fonts or glass blur', !stray.length, stray.join(' '));

// listing
const list = JSON.parse(read('store/listing.json'));
for (const [lang, t] of Object.entries(list)) {
  check(`${lang}: listing fits the limits`, t.title.length <= 30 && t.short.length <= 80 && t.full.length <= 4000, `${t.title.length}/${t.short.length}/${t.full.length}`);
}
const manifest = read('android/app/src/main/AndroidManifest.xml').replace(/<!--[\s\S]*?-->/g, '');
check('the app asks for vibration only', [...manifest.matchAll(/permission\.([A-Z_]+)/g)].map(m => m[1]).join() === 'VIBRATE');

const page = await browser.newPage({viewport: {width: 390, height: 780}});
page.on('pageerror', e => errors.push(e.message));
await page.goto(url);
await page.waitForFunction(() => window.__game?.ac);
const fonts = await page.evaluate(async () => {
  const text = '←↑→↓↗▲▶▼◀●★☆✕';
  await Promise.all(['16px Panel', '16px Text'].flatMap(f => [document.fonts.load(f, 'Ag'), document.fonts.load(f, text)]));
  const c = document.createElement('canvas').getContext('2d');
  // a glyph the family has is as wide whichever font would stand in for it
  return ['Panel', 'Text'].map(f => [...text + '−×½¼°·'].filter(ch => {
    const w = s => { c.font = `100px ${f},${s}`; return c.measureText(ch).width; };
    return w('serif') !== w('monospace');
  }).join(''));
});
check('both faces have every symbol', fonts.join('') === '', fonts.join(' / '));

const open = () => page.evaluate(() => document.getElementById('menu').open);
check('back opens the menu', await page.evaluate(() => window.__back()) === true && await open());
check('back again leaves the game', await page.evaluate(() => window.__back()) === false);
await page.click('#mClose');
await page.evaluate(() => window.__pause());
check('the background pauses the flight', await open());
await page.evaluate(() => window.__pause());
check('pausing twice stays paused', await open());
check('no page errors', !errors.length, errors.join('; '));
await finish();
process.exit(failed ? 1 : 0);
