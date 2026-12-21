import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stamped} from '../tools/stamp.mjs';
// Every module is versioned by content; a stale stamp means a phone could load
// a new main.js with an old physics.js. Fix with: node tools/stamp.mjs
assert.equal(readFileSync(new URL('../index.html', import.meta.url), 'utf8'), stamped(), 'index.html is not stamped: run node tools/stamp.mjs');
console.log('Asset versions match file contents');
