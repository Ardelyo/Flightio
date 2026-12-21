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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(join(root, 'index.html'), stamped());
  console.log('index.html stamped');
}
