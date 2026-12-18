import {chromium} from 'playwright-core';
import assert from 'node:assert/strict';
const b=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});
try {
for(const width of [390,1440]){
const p=await b.newPage({viewport:{width,height:880}});
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
for(const route of ['/','/login','/games','/community','/map','/store','/notifications','/account']){
const r=await p.goto('http://localhost:3124'+route,{waitUntil:'networkidle'});
const overflow=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
console.log(width,route,r.status(),new URL(p.url()).pathname,overflow,await p.title());
const gated=['/community','/account'].includes(route);assert.equal(r.status(),gated?503:200);assert.ok(overflow<=1);if(gated)assert.match(r.headers()['cache-control'],/no-store/);
if(route==='/'){
await p.screenshot({path:'/tmp/dx-home'+width+'.png'});
await p.getByRole('button',{name:'Diện mạo'}).click();
await p.locator('#appearance select').first().selectOption({index:1});
await p.reload({waitUntil:'networkidle'});
await p.getByRole('button',{name:'Diện mạo'}).click();
assert.equal(await p.locator('#appearance select').first().evaluate(x=>x.selectedIndex),1);
console.log('Palette persisted');
}
}
assert.deepEqual(errors,[]);
await p.close();
}
}finally{await b.close()}
