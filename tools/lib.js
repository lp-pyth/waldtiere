await page.evaluate(()=>{game.setPlaying(true);game.wolf.t=1e9}); 
const put=(x,y,z,f)=>page.evaluate((x,y,z,f)=>{const m=game.me;m.pos.set(x,y,z);if(f)m.fwd.set(...f);},x,y,z,f);
const cam=(yaw,pitch,dist)=>page.evaluate((a,b,c)=>{game.cam.yaw=a;game.cam.pitch=b;game.cam.dist=c;game.cam.cur=c},yaw,pitch,dist);
const key=(k,on)=>page.evaluate((k,on)=>{if(on){game.keys.add(k);game.pressed.add(k)}else game.keys.delete(k)},k,on);
const info=async(l)=>console.log(l,await page.evaluate(()=>{const m=game.me,f=a=>a.toArray().map(x=>+x.toFixed(2));return JSON.stringify({pos:f(m.pos),up:f(m.up),v:+m.speed.toFixed(2),g:m.grounded,s:m.surface,fps:game.fps|0,sc:+game.scale.toFixed(2)})}));

await page.evaluate(()=>{game.setPlaying(true);window.__t=performance.now();const q=[];window.requestAnimationFrame=f=>{q.push(f);return 1};window.tick=()=>{__t+=1000/60;const l=q.splice(0);l.forEach(f=>f(__t));};});await sleep(300);
const film=async(name,cols,rows,every,o={})=>{const d=await page.evaluate((cols,rows,every,o)=>{const W=480,H=360,c=document.createElement('canvas');c.width=W*cols;c.height=H*rows;const x=c.getContext('2d'),g=game.renderer.domElement;
 for(let i=0;i<cols*rows;i++){for(let k=0;k<every;k++){if(o.yaw!=null){game.cam.yaw=o.rel?Math.atan2(game.me.fwd.x,game.me.fwd.z)+o.yaw:o.yaw;game.cam.pitch=o.pitch??.08;game.cam.zoom=o.dist??1}if(o.at&&o.at[i*every+k])eval(o.at[i*every+k]);tick()}const h=g.height*(o.zoom??.62),w=h*W/H;x.drawImage(g,(g.width-w)/2,(g.height-h)/2,w,h,(i%cols)*W,(i/cols|0)*H,W,H)}return c.toDataURL('image/jpeg',.88)},cols,rows,every,o);
 (await import('fs')).writeFileSync((process.env.OUT||'../out')+'/f-'+name+'.jpg',Buffer.from(d.split(',')[1],'base64'))};
const run=(n)=>page.evaluate(n=>{for(let i=0;i<n;i++)tick()},n);


const {default:fs}=await import('fs');
const grab=async(name)=>{const d=await page.evaluate(()=>{tick();const g=game.renderer.domElement,c=document.createElement('canvas');c.width=960;c.height=600;c.getContext('2d').drawImage(g,0,0,960,600);return c.toDataURL('image/jpeg',.88)});fs.writeFileSync((process.env.OUT||'../out')+'/v-'+name+'.jpg',Buffer.from(d.split(',')[1],'base64'))};
const at=async(x,z,yaw,pitch,dist,n=25,dy=.05)=>{await page.evaluate(async(x,z,yaw,pitch,dist,dy)=>{const {height}=await import('/src/world.js');const m=game.me;m.pos.set(x,height(x,z)+dy,z);m.up.set(0,1,0);m.grounded=true;m.speed=0;window.__c=[yaw,pitch,dist]},x,z,yaw,pitch,dist,dy);await page.evaluate(n=>{for(let i=0;i<n;i++){[game.cam.yaw,game.cam.pitch,game.cam.zoom]=__c;tick()}},n)};
const day=async(d,clock,kind)=>{await page.evaluate((d,clock,kind)=>{const g=game;g.S.day=d;g.S.clock=clock;g.season.snow=null;g.season.leaves=null;g.season.green=g.season.brown=null;if(kind){g.weather.set(kind);g.weather.hurry=99;for(let i=0;i<500;i++)g.weather.update(1/60,g.look)}},d,clock,kind)};
await page.evaluate(()=>{game.wolf.t=1e9});
