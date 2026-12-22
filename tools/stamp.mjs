// Version every script and stylesheet by its content, so a browser that cached
// an older copy of one module never mixes it with newer ones.
// Run before publishing:  node tools/stamp.mjs   (tests/stamp.mjs checks it was run)
import {readFileSync, writeFileSync, readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tag = f => createHash('sha1').update(readFileSync(join(root, f))).digest('hex').slice(0, 8);

export function stamped() {
  let html = readFileSync(join(root, 'index.html'), 'utf8');
  const js = readdirSync(join(root, 'js')).filter(f => f.endsWith('.js')).sort();
  const map = {imports: Object.fromEntries(js.map(f => [`./js/${f}`, `./js/${f}?v=${tag('js/' + f)}`]))};
  const block = `<script type="importmap" id="versions">\n${JSON.stringify(map, null, 1)}\n</script>`;
  html = html.includes('id="versions"')
    ? html.replace(/<script type="importmap" id="versions">[\s\S]*?<\/script>/, block)
    : html.replace('</head>', block + '\n</head>');
  html = html.replace(/src="js\/main\.js(\?v=[^"]*)?"/, `src="js/main.js?v=${tag('js/main.js')}"`);
  for (const css of ['cockpit.css', 'deck.css'])
    html = html.replace(new RegExp(`href="${css.replace('.', '\\.')}(\\?v=[^"]*)?"`), `href="${css}?v=${tag(css)}"`);
  return html;
}

// The offline copy: every file the game loads, by the exact address the page asks for. The
// cache is named after the contents, so any change makes a new one and drops the old.
export function worker(html = stamped()) {
  const map = JSON.parse(html.match(/id="versions">\n([\s\S]*?)\n<\/script>/)[1]).imports;
  const files = ['./', ...Object.values(map).filter(f => !f.includes('/main.js')),
    ...[...html.matchAll(/(?:src|href)="((?:js\/main\.js|cockpit\.css|deck\.css)[^"]*)"/g)].map(m => './' + m[1]),
    './fonts/panel.ttf', './fonts/text.woff2', './fonts/marks.woff2', './icon.svg', './manifest.webmanifest'];
  const id = createHash('sha1').update(html + tag('fonts/panel.ttf') + tag('fonts/text.woff2') + tag('fonts/marks.woff2') + tag('icon.svg') + tag('manifest.webmanifest')).digest('hex').slice(0, 10);
  return readFileSync(join(root, 'tools/sw.template.js'), 'utf8').replace("'__ID__'", `'flightio-${id}'`).replace('[/*FILES*/]', JSON.stringify(files, null, 1));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(join(root, 'index.html'), stamped());
  writeFileSync(join(root, 'sw.js'), worker());
  console.log('index.html and sw.js stamped');
}
