import test from 'node:test';
import assert from 'node:assert/strict';
import { safePaper, paperKey, excerpt, papers } from '../lib/chat-display.ts';
test('paper preference is unique to actor and conversation',()=>{
  assert.notEqual(paperKey('a','1'),paperKey('b','1'));
  assert.notEqual(paperKey('a','1'),paperKey('a','2'));
});
test('only declared backgrounds can be selected',()=>{
  for (const key of Object.keys(papers)) assert.equal(safePaper(key),key);
  for (const value of ['constructor','__proto__',null,'url(other)',{}]) assert.equal(safePaper(value),'plain');
});
test('quotes never include deleted text',()=>{
  assert.equal(excerpt({deleted_at:'now',body:'private'}),'Tin nhắn đã được thu hồi');
  assert.match(excerpt(),/ngoài phần đang xem/);
});
test('quoted text is bounded without splitting emoji',()=>{
  assert.equal(excerpt({body:'  Hoa   lê\ntrắng '}),'Hoa lê trắng');
  assert.equal(excerpt({body:'🌸'.repeat(100)}),'🌸'.repeat(96)+'…');
});

import {matchParts,historyPage} from '../lib/chat-display.ts';
test('history uses the last visible row for the next cursor',()=>{
  const rows=Array.from({length:31},(_,i)=>({id:String(i)}));
  assert.equal(historyPage(rows).next,'29');
  assert.equal(historyPage(rows).items.length,30);
  assert.equal(historyPage(rows.slice(0,30)).next,null);
  assert.equal(historyPage([]).next,null);
});
test('history strips recalled content and references',()=>{
  const row=historyPage([{deleted_at:'now',body:'not visible',reply_to:'private'}]).items[0];
  assert.equal(row.reply_to,null);
  assert.equal(row.body,'Tin nhắn đã được thu hồi');
});
test('highlight treats punctuation literally and preserves letter case',()=>{
  assert.deepEqual(matchParts('Lê (a+b) LÊ','lê'),['','Lê',' (a+b) ','LÊ','']);
  assert.deepEqual(matchParts('a [.*] b','[.*]'),['a ','[.*]',' b']);
  assert.deepEqual(matchParts('x',''),['x']);
});
