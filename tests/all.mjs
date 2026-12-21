// Runs every test file in this folder, one process each. Run: node tests/all.mjs
import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const dir = fileURLToPath(new URL('.', import.meta.url));
let failed = 0;
for (const f of readdirSync(dir).filter(f => f.endsWith('.mjs') && f !== 'all.mjs').sort()) {
  const r = spawnSync(process.execPath, [dir + f], {encoding: 'utf8'});
  const ok = r.status === 0;
  if (!ok) failed++;
  console.log((ok ? 'pass ' : 'FAIL ') + f);
  if (!ok) console.log((r.stdout + r.stderr).split('\n').slice(-25).join('\n'));
}
process.exit(failed ? 1 : 0);
