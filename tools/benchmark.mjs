// Run against the actual standalone build without a server or network.
import {chromium} from 'playwright';
import {execFileSync} from 'node:child_process';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=mkdtempSync(join(tmpdir(),'flightio-'));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
try {
  const file=join(dir,'Flightio.html');
  execFileSync(process.execPath,[fileURLToPath(new URL('./standalone.mjs',import.meta.url)),file]);
  const content=readFileSync(file,'utf8');
  const results=[];
  for(const [quality,width,height] of [[1,1280,720],[0,812,375]]){
    for(const scenario of process.argv.length>2?process.argv.slice(2):['air','slide','hillside','hangar']){
      const page=await browser.newPage({viewport:{width,height}});
      const errors=[];
      page.on('pageerror',e=>errors.push(e));
      await page.context().setOffline(true);
      await page.setContent(content);
      await page.waitForFunction(()=>window.__game);
      await page.mouse.click(80,95);
      const stats=await page.evaluate(async ({scenario,quality})=>{
        const g=window.__game;
        Object.assign(g.cfg,{quality,cine:false,seenMotion:true,start:scenario});
        g.reset();
        const frame=()=>new Promise(requestAnimationFrame);
        const times=[];
        let now=await frame(),begin=now;
        const start=g.ac.t;
        while(now-begin<5500){
          const t=await frame();
          times.push(t-now);now=t;
        }
        times.sort((a,b)=>a-b);
        const elapsed=(now-begin)/1000;
        return {fps:+(times.length/elapsed).toFixed(1),
          p95ms:+times[Math.floor(times.length*.95)].toFixed(1),
          simRate:+((g.ac.t-start)/elapsed).toFixed(3),breaks:g.ac.stats.breaks};
      },{scenario,quality});
      await page.close();
      if(errors.length)throw errors[0];
      results.push({scenario,width,height,...stats});
    }
  }
  console.table(results);
} finally {
  await browser.close();
  rmSync(dir,{recursive:true,force:true});
}
