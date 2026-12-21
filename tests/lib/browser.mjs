// Serves the repo and opens Chromium for the browser checks. Needs Playwright.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname, join, normalize} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';

const root = fileURLToPath(new URL('../..', import.meta.url));
const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2'};
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '') || 'index.html';
  try { const body = await readFile(join(root, path)); res.writeHead(200, {'content-type': types[extname(path)] || 'application/octet-stream'}); res.end(body); }
  catch { res.writeHead(404); res.end(); }
}).listen(0);
export const url = `http://localhost:${server.address().port}/index.html`;

let chromium;
try { ({chromium} = createRequire(import.meta.url)('playwright')); }
catch { console.log('Playwright not installed, skipped'); server.close(); process.exit(0); }
export const browser = await chromium.launch(process.env.CHROMIUM_PATH ? {executablePath:process.env.CHROMIUM_PATH} : {});
export const errors = [];
// most checks are about a returning player; someone without a save gets the first flight
const known = {storageState: {cookies: [], origins: [{origin: new URL(url).origin, localStorage: [{name: 'flightio', value: '{"v":2,"cfg":{"mode":"free"}}'}]}]}};
const open = browser.newContext.bind(browser);
export const fresh = o => open({deviceScaleFactor: process.env.SHOTS ? 2 : 1, ...o});
browser.newContext = o => fresh({...known, serviceWorkers: 'block', ...o});
browser.newPage = async o => (await browser.newContext(o)).newPage();
export const finish = async () => { await browser.close(); server.close(); };
