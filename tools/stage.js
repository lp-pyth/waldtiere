const {default:fs}=await import('fs'); const list=JSON.parse(process.env.LIST);
const W=+(process.env.COLS||3), d=await page.evaluate((list,W)=>{const w=640,h=400,c=document.createElement('canvas');c.width=w*W;c.height=h*Math.ceil(list.length/W);const x=c.getContext('2d');list.forEach(([o,st,v],i)=>{game.show(o,st,v);x.drawImage(document.getElementById('c'),(i%W)*w,Math.floor(i/W)*h,w,h)});return c.toDataURL('image/jpeg',.9)},list,W);
fs.writeFileSync(process.env.OUT,Buffer.from(d.split(',')[1],'base64'));
