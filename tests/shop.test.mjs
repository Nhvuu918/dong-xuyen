import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync,statSync } from 'node:fs';
import test from 'node:test';
import { artwork, artUrl, collections, designs, matching } from '../lib/cosmetics.ts';
import { safeCosmeticColor } from '../components/cosmetic-helpers.ts';
import { cartSnapshot, matchesQuote, paymentError, retryIdentity, samePurchase, trustedReceipt } from '../lib/store-integrity.ts';

const root=new URL('../',import.meta.url);
const file=path=>new URL(path,root);
test('the offline catalogue is reproducible, unpublished and cannot overwrite seed prices',()=>{
  const run=(...args)=>execFileSync(process.execPath,['--experimental-strip-types','scripts/catalog-proposal.mjs',...args],{cwd:root,encoding:'utf8'});
  const actual=run();
  assert.equal(actual,readFileSync(file('catalog/62o.json'),'utf8'));
  const {items,status}=JSON.parse(actual);
  assert.equal(status,'pending-review');
  assert.equal(items.length,32);
  assert.equal(new Set(items.map(p=>p.slug)).size,32);
  const sql=run('--sql');
  assert.match(sql,/rollback;\s*$/);
  assert.equal(sql.match(/on conflict \(slug\) do nothing;/gi).length,28);
  assert.equal(sql.match(/'archived'/g).length,28);
  assert.doesNotMatch(sql,/\b(commit|update|delete|truncate|drop|active)\b/i);
  for(const p of items.filter(p=>p.action==='reference-only')){
    assert.equal(p.suggested_coins,undefined);
    assert.ok(!sql.includes(p.slug));
  }
});

test('all eight collections have local artwork within budget and distinct sticker files',()=>{
  assert.equal(collections.length,8);
  const assets=new Set();
  for(const item of designs){
    const c=artwork(item);
    assert.ok(c);
    for(const n of item.product_type==='sticker_pack'?[1,2,3]:[1]){
      const url=artUrl(item.product_type,c,n);
      assert.match(url,/^\/shop\/[a-z0-9-]+\.(svg|webp)$/);
      const image=file('public'+url);
      const bytes=statSync(image).size;
      assert.ok(bytes>300 && bytes<85*1024,url);
      if(url.endsWith('.svg'))assert.doesNotMatch(readFileSync(image,'utf8'),/<script|foreignObject|href=(?!"#m")|on[a-z]+=|url\((?!#)/i);
      assets.add(url);
    }
  }
  assert.equal(assets.size,40);
  for(const [name,kib] of [['pho-720.avif',75],['pho-1560.avif',150],['pho-720.webp',135],['pho-1560.webp',250]]){
    assert.ok(statSync(file('public/shop/'+name)).size<=kib*1024);
  }
});

test('untrusted seller data cannot become image URLs, CSS values or unregistered designs',()=>{
  for(const design of ['../pear','//bad.invalid','javascript:alert(1)','url(x)','<svg>','__proto__',{}]){
    const metadata={design,accent:design};
    assert.equal(artwork({title:'x',product_type:'profile_frame',metadata}),undefined);
    assert.equal(safeCosmeticColor(metadata),null);
  }
  assert.equal(artUrl('sticker_pack',collections[1],4),null);
  assert.equal(artUrl('gift',collections[1]),null);
  const seed={title:'Đông Xuyên',product_type:'sticker_pack',metadata:{icon:'flower-2'}};
  assert.equal(artwork(seed)[0],'pear');
  assert.equal(matching(seed,'dong xuyen hoa le'),true);
});

const line={product_id:'one',title:'Lê',product_type:'badge',price_coins:60,giftable:true};
test('cart revisions stop checkout, retry identity binds account, cart, promo and recipient',()=>{
  const other={...line,product_id:'two'};
  assert.equal(cartSnapshot([other,line]),cartSnapshot([line,other]));
  const quote=cartSnapshot([line]);
  assert.equal(matchesQuote([line],quote,true),true);
  for(const change of [{price_coins:61},{giftable:false},{product_id:'two'},{title:'new'},{product_type:'gift'}]){
    assert.equal(matchesQuote([{...line,...change}],quote,true),false);
  }
  assert.equal(matchesQuote([],quote,false),false);
  const id=retryIdentity('a',quote,' p10 ','ABC');
  assert.equal(id,retryIdentity('a',quote,'P10','abc'));
  for(const args of [['b',quote,'P10','abc'],['a',quote,'P11','abc'],['a',quote,'P10','xyz'],['a','other','P10','abc']]){
    assert.notEqual(id,retryIdentity(...args));
  }
  for(const msg of ['insufficient coins','promotion unavailable','recipient unavailable','cart contains unavailable items','checkout key conflict']){
    assert.notEqual(paymentError(msg),'unconfirmed');
  }
  assert.equal(paymentError('timeout'),'unconfirmed');
});

test('receipts must be paid and line amounts, discounts, totals and snapshots must reconcile',()=>{
  const row={title:'Lê',product_type:'badge',quantity:1,unit_price_coins:60,discount_coins:5};
  const detail={status:'paid',id:'id',recipient_id:'self',items:[row],subtotal_coins:60,discount_coins:5,total_coins:55};
  assert.equal(trustedReceipt(detail),true);
  assert.equal(samePurchase([line],detail.items),true);
  assert.equal(samePurchase([line],[{...row,title:'another'}]),false);
  assert.equal(samePurchase([line],[row,row]),false);
  for(const patch of [{status:'pending'},{items:[]},{total_coins:60},{items:[{...row,quantity:2}]},
    {subtotal_coins:61},{discount_coins:6},{items:[{...row,discount_coins:-1}]}]){
    assert.equal(trustedReceipt({...detail,...patch}),false);
  }
});
