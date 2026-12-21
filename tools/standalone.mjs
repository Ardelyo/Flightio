// Bundle the static game for offline use without third-party build tools.
// Data modules cannot resolve relative URLs, so give each local module a
// bare name and resolve it through the document's embedded import map.
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const root=fileURLToPath(new URL('..',import.meta.url));
const read=path=>readFileSync(join(root,path),'utf8');
const uri=(mime,bytes)=>'data:'+mime+';base64,'+Buffer.from(bytes).toString('base64');
const imports={};
for(const file of readdirSync(join(root,'js')).filter(f=>f.endsWith('.js'))){
  const source=read('js/'+file).replace(/(from\s*['"])\.\//g,'$1flightio/');
  imports['flightio/'+file]=uri('text/javascript',source);
}
const font=uri('font/ttf',readFileSync(join(root,'fonts/panel.ttf')));
const css=read('cockpit.css').replace('fonts/panel.ttf',font)+'\n'+read('deck.css');
const html=read('index.html')
  .replace(/<link rel="manifest".*?>/,'')
  .replace('href="icon.svg"','href="'+uri('image/svg+xml',read('icon.svg'))+'"')
  .replace(/<link rel="stylesheet"[^>]+>\s*<link rel="stylesheet"[^>]+>/,
    ()=>'<style>/*'+read('fonts/OFL.txt')+'*/\n'+css+'</style>')
  .replace(/<script type="importmap"[\s\S]*?<\/script>/,
    ()=>'<script type="importmap">'+JSON.stringify({imports})+'</script>')
  .replace(/<script type="module" src="js\/main.js[^"]*"><\/script>/,
    '<script type="module">import "flightio/main.js";</script>');
writeFileSync(process.argv[2]||'Flightio.html',html);
