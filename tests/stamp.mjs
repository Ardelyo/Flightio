import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {stamped, worker} from '../tools/stamp.mjs';
// Every module is versioned by content; a stale stamp means a phone could load
// a new main.js with an old physics.js. Fix with: node tools/stamp.mjs
assert.equal(readFileSync(new URL('../index.html', import.meta.url), 'utf8'), stamped(), 'index.html is not stamped: run node tools/stamp.mjs');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
assert.equal(sw, worker(), 'sw.js is not stamped: run node tools/stamp.mjs');
for (const f of readdirSync(new URL('../js', import.meta.url))) assert.ok(sw.includes(`./js/${f}?v=`), f + ' is in the offline copy');
console.log('Asset versions match file contents');
