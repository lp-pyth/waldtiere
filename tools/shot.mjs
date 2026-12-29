// usage: node shot.mjs out-prefix scenario.js  -- scenario body gets (page, snap, sleep, sim)
import p from 'puppeteer-core'; import fs from 'fs';
const [out,file]=process.argv.slice(2);
const b=await p.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist','--window-size=1440,900','--mute-audio',...(process.env.FREE?['--disable-gpu-vsync','--disable-frame-rate-limit']:[])]});
const kill=setTimeout(()=>{console.log('TIMEOUT');b.process()?.kill('SIGKILL');process.exit(1)},50000);
const page=await b.newPage();await page.setViewport({width:1440,height:900,deviceScaleFactor:+(process.env.DPR||1)});const seen=new Set();
page.on('console',m=>{const t=m.text();if(['error','warn'].includes(m.type())&&!seen.has(t)){seen.add(t);console.log(m.type(),t.slice(0,1500))}});page.on('pageerror',e=>console.log('PAGEERR',e.stack?.slice(0,900)));
await page.setRequestInterception(true);page.on('request',r=>{const u=new URL(r.url()),T={js:'application/javascript',html:'text/html',css:'text/css',json:'application/json'};if(u.pathname.includes('/opened/'))return r.abort();const f=process.env.BASE&&process.env.BASE+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname));if(f&&u.hostname.endsWith('.localhost')&&fs.existsSync(f)&&fs.statSync(f).isFile())return r.respond({status:200,contentType:T[f.split('.').pop()]||'application/octet-stream',body:fs.readFileSync(f)});r.continue()});
const t0=Date.now();await page.goto(process.env.URL||'http://waldtiere.localhost');
await page.waitForFunction('globalThis.game||/could not/.test(document.getElementById("status").textContent)',{timeout:25000}).catch(()=>console.log('no game'));if(process.env.V)page.on('response',r=>r.status()>399&&console.log(r.status(),r.url()));console.log('load',Date.now()-t0);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const snap=async n=>{await page.screenshot({path:`${out}-${n}.jpg`,type:'jpeg',quality:88});};
try{await new (Object.getPrototypeOf(async function(){}).constructor)('page','snap','sleep',fs.readFileSync(file,'utf8'))(page,snap,sleep)}catch(e){console.log('ERR',e.message)}
clearTimeout(kill);await Promise.race([b.close(),sleep(1500)]);b.process()?.kill('SIGKILL');process.exit(0);
