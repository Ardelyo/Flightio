// Every line the game can show has an Indonesian version, numbers land in the right place,
// and vibration follows its rules. Run: node tests/lang.mjs
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {tr, setLang, missing, compile, deviceLang} from '../js/i18n.js';
import {ID, ID_HELP} from '../js/id.js';
import {MODES, LESSONS} from '../js/modes.js';
import {JOBS} from '../js/career.js';
import {SPECS} from '../js/aircraft.js';
import {Haptics, thump} from '../js/haptics.js';

const src = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
setLang('id');
const seen = [], say = s => { seen.push(s); tr(s); };
const quoted = (text, re = /'((?:[^'\\]|\\.)*)'/g) => [...text.matchAll(re)].map(m => m[1]);
// events, warnings and commands, read out of the source so a new one cannot be forgotten
for (const f of ['aircraft', 'aftermath']) for (const m of src(`js/${f}.js`).matchAll(/\bsay\('([^']+)'/g)) say(m[1].replace(/ · $/, ''));
const main = src('js/main.js'), body = (name, text = main) => { const i = text.indexOf(name); assert.ok(i >= 0, name); return text.slice(i, text.indexOf('\n}', i)); };
for (const m of main.matchAll(/toast\('([^']+)'/g)) say(m[1] === 'Experimental gravity: ' ? m[1] + '1.62 m/s²' : m[1]);
for (const s of [...quoted(body('function warning(')), ...quoted(body('function guide('))]) if (/^[A-Z]{2,}/.test(s)) say(s);
for (const s of quoted(src('js/first.js'))) if (/^[A-Z]{3,}/.test(s)) say(s);
const plane = {spec: SPECS.meridian, world: {runways: [{x0: 0, x1: 2800, name: 'ALFA'}]}, agl: 40, cx: -4900};
for (const L of Object.values(LESSONS)) { say(L.title.split(' · ')[0]); for (const [, , c] of L.steps) say('1/7 ' + (typeof c === 'function' ? c(plane) : c).replace('NaN', '120')); }
for (const [, a, b] of MODES) { say(a); say(b); }
for (const j of JOBS) { say(j.name); say(j.brief); }
for (const s of Object.values(SPECS)) say(s.sub);
for (const s of ['LAND ON AIM · 4.9 KM', 'FLY TO ALFA · 3.0 KM', 'LAND · 1200 M LEFT', 'PAST BRAVO · LAND SAFELY', 'Touchdown -212 fpm · firm', 'Crashed after gear jam · 80% survived · score 24',
  'Landed after engine fire · touchdown B · score 88', 'Safe, but the job is at BRAVO', 'Landed at ALFA · touchdown C · touch down softer for more stars', 'Safe landing off the runway · touchdown A · reach BRAVO for more stars',
  'Touchdown A (96) · 140 fpm · 1.21 g · 2 bounces, 0.3 m', 'Touchdown grade B. Next, learn to take off.', 'Stall 12.1 s · First contact 14.0 s', 'Landed · grade A']) say(s);
// crash reasons: every sentence in verdict.js, with sample values in place of ${…}
for (const m of src('js/verdict.js').matchAll(/s = (`[^`]+`|'[^']+')/g)) {
  const line = m[1].slice(1, -1); if (line.includes('${hit}')) continue;
  say(line.replace(/\$\{Math[^}]*\}/g, '5.2').replace(/\$\{[^}]*\}/g, '120')); say('After the engine fire, ' + line[0].toLowerCase() + line.slice(1).replace(/\$\{Math[^}]*\}/g, '5.2').replace(/\$\{[^}]*\}/g, '120'));
}
for (const t of quoted(src('js/verdict.js').match(/THINGS = \{[\s\S]*?\}/)[0])) say(`It hit ${t} at 90 kt. Climb sooner.`);
say('It hit an old wreck at 90 kt. Repair the world in the Menu to clear old wrecks.');
assert.deepEqual([...missing], [], 'lines without an Indonesian version');
// the page's fixed text
const html = src('index.html').split('<body>')[1].replace(/<(script|svg)[\s\S]*?<\/\1>/g, '').replace(/<p class="help" data-help="(\w+)">[\s\S]*?<\/p>/g, (_, k) => { assert.ok(ID_HELP[k], 'help: ' + k); return ''; }).replace(/<(\w+)[^>]*translate="no"[^>]*>[^<]*<\/\1>/g, '');
for (const m of html.matchAll(/>([^<]+)</g)) if (m[1].trim() && m[1].trim() !== 'FLIGHTIO') tr(m[1]);
for (const m of html.matchAll(/(?:aria-label|title)="([^"]+)"/g)) tr(m[1]);
assert.deepEqual([...missing].filter(s => s !== 'FLIGHTIO'), [], 'page text without an Indonesian version');

assert.equal(tr('WAIT FOR 135 KT'), 'TUNGGU 135 KT');
assert.equal(tr('PAST BRAVO · LAND SAFELY'), 'BRAVO TERLEWAT · MENDARAT AMAN');
assert.deepEqual(compile({'a 1 of 2': 'dari 2, 1'}).get('a # of #'), ['dari ', 1, ', ', 0, ''], 'numbers may change places');
for (const [en, id] of Object.entries(ID)) assert.ok(id.trim(), en);
// a command has to fit the display: two lines at most
for (const s of seen) if (s === s.toUpperCase()) assert.ok(tr(s).length <= 34, `${tr(s)} is too long for the display`);
setLang('en'); assert.equal(tr('PULL UP'), 'PULL UP');
assert.deepEqual([['id-ID', 'en'], ['en-US'], ['fr', 'id'], ['fr'], []].map(deviceLang), ['id', 'en', 'id', 'en', 'en']);

// ---- vibration: harder is longer, danger interrupts, small things never cut a big one short
const log = [], h = new Haptics(p => log.push(p));
assert.ok(thump(100) < thump(400) && thump(400) < thump(900) && thump(5000) <= 160);
h.impact(100, 0); h.detent(10); h.touchdown(300, 20); h.stall(30);
assert.equal(log.length, 1, 'nothing talks over an impact');
h.stall(1000); h.stall(1050); assert.equal(log.length, 2, 'the shaker does not restart itself');
h.touchdown(300, 1060); assert.equal(log.length, 3);
h.stop(); assert.equal(log.at(-1), 0); h.stop(); assert.equal(log.length, 4, 'silence is sent once');
h.on = false; h.impact(100, 9000); assert.equal(log.length, 4);
console.log(`${seen.length} lines translated, vibration rules passed`);
