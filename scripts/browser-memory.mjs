import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const b=await chromium.launch({executablePath:'/usr/bin/chromium'});
try {
for (const width of [390,1440]){
 const page=await b.newPage({viewport:{width,height:920}});
 const errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto('http://localhost:3125/games',{waitUntil:'networkidle'});
 await page.locator('.game-card').filter({hasText:'Ghép cặp hoa lê'}).getByText('Bắt đầu chơi').click();
 const panel=page.locator('.memory-panel');
 const cards=panel.locator('.memory-card');
 await cards.first().waitFor();
 assert.equal(await cards.count(),16);
 assert.equal(await panel.locator('small').count(),0);
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 const flip=async i=>{
   const card=cards.nth(i);
   await card.click();
   return card.locator('small').textContent();
 };
 const seen=new Map();
 for(let i=0;i<16;i+=2){
   const first=await flip(i),second=await flip(i+1);
   if(i===0)await panel.screenshot({path:'/tmp/dx-game-'+width+'.png'});
   await page.waitForFunction(()=>!document.querySelector('.memory-card.revealed:not(.matched)'));
   assert.equal(await cards.nth(i).isDisabled(),first===second);
   for(const [name,id] of [[first,i],[second,i+1]])seen.set(name,[...(seen.get(name)||[]),id]);
 }
 assert.equal(seen.size,8);
 for(const pair of seen.values()){
   assert.equal(pair.length,2);
   if(await cards.nth(pair[0]).isEnabled()){
     await flip(pair[0]);await flip(pair[1]);
     await page.waitForFunction(()=>!document.querySelector('.memory-card.revealed:not(.matched)'));
   }
 }
 assert.equal(await panel.locator('.matched').count(),16);
 await panel.locator('.memory-success').waitFor();
 await panel.screenshot({path:'/tmp/dx-won-'+width+'.png'});
 await panel.getByText('Chơi lại').click();
 assert.equal(await panel.locator('small').count(),0);
 assert.match(await panel.locator('.memory-title').innerText(),/0\/8 cặp · 0 lần lật/);
 assert.deepEqual(errors,[]);
 console.log(width,'PASS',Array.from(seen.keys()),'16 cards, 8 pairs, completed, reset');
 await page.close();
}
}finally{await b.close()}
