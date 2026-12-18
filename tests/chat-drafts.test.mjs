import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHAT_DRAFT_MAX_CODE_POINTS, CHAT_DRAFT_TTL_MS, chatDraftKey, chatDraftPrefix,
  listChatDrafts, parseChatDraft, readChatDraft, restoreChatDraft, saveChatDraft,
} from '../lib/chat-drafts.ts';

const user='30000000-0000-4000-8000-000000000001';
const room='30000000-0000-4000-8000-000000000002';
const tabA='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const tabB='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
class MemoryStorage {
  data=new Map();
  get length(){return this.data.size;}
  key(index){return [...this.data.keys()][index] ?? null;}
  getItem(key){return this.data.has(key)?this.data.get(key):null;}
  setItem(key,value){this.data.set(String(key),String(value));}
  removeItem(key){this.data.delete(key);}
}
const record=(tabId,body,updatedAt=1000)=>({version:1,userId:user,conversationId:room,tabId,body,updatedAt});

test('draft keys are scoped to the authenticated account, conversation and tab',()=>{
  assert.notEqual(chatDraftKey(user,room,tabA),chatDraftKey('30000000-0000-4000-8000-000000000003',room,tabA));
  assert.notEqual(chatDraftKey(user,room,tabA),chatDraftKey(user,'30000000-0000-4000-8000-000000000004',tabA));
  assert.notEqual(chatDraftKey(user,room,tabA),chatDraftKey(user,room,tabB));
  assert.equal(chatDraftKey('../admin',room,tabA),null);
  assert.equal(chatDraftKey(user,room,'short'),null);
});

test('draft parser validates shape, scope, length and seven-day expiry',()=>{
  const valid=JSON.stringify(record(tabA,'Xin chào 🌸',2000));
  assert.equal(parseChatDraft(valid,user,room,3000)?.body,'Xin chào 🌸');
  assert.equal(parseChatDraft(valid,'30000000-0000-4000-8000-000000000003',room,3000),null);
  assert.equal(parseChatDraft(JSON.stringify({...record(tabA,'x',2000),version:2}),user,room,3000),null);
  assert.equal(parseChatDraft(JSON.stringify(record(tabA,'x',3000+5*60_000+1)),user,room,3000),null);
  assert.equal(parseChatDraft(JSON.stringify(record(tabA,'x',3000-CHAT_DRAFT_TTL_MS-1)),user,room,3000),null);
  assert.equal(parseChatDraft(JSON.stringify(record(tabA,'🌸'.repeat(CHAT_DRAFT_MAX_CODE_POINTS+1))),user,room,3000),null);
  assert.equal(parseChatDraft('{broken',user,room,3000),null);
});

test('draft is saved per tab and restored after a reload using the same tab key',()=>{
  const storage=new MemoryStorage();
  const key=chatDraftKey(user,room,tabA);
  assert.equal(saveChatDraft(storage,key,record(tabA,'Bản nháp đang soạn'),2000),true);
  assert.equal(saveChatDraft(storage,chatDraftKey(user,room,tabB),record(tabA,'Sai khóa',2000),2000),false);
  assert.equal(saveChatDraft(storage,chatDraftKey(user,room,tabB),record(tabA,'Sai khóa',2000),2000),false);
  assert.equal(readChatDraft(storage,key,user,room,2500)?.body,'Bản nháp đang soạn');
});

test('other-tab drafts are discoverable without overwriting the current tab draft',()=>{
  const storage=new MemoryStorage();
  saveChatDraft(storage,chatDraftKey(user,room,tabA),record(tabA,'Bản nháp cũ',1000),1000);
  saveChatDraft(storage,chatDraftKey(user,room,tabB),record(tabB,'Bản nháp mới',2000),2000);
  const found=listChatDrafts(storage,user,room,tabA,2500);
  assert.equal(found.length,1);
  assert.equal(found[0].body,'Bản nháp mới');
});

test('restoring a draft moves it to the current tab and removes the old copy',()=>{
  const storage=new MemoryStorage();
  const source=record(tabA,'Khôi phục từ tab cũ',1000);
  const sourceKey=chatDraftKey(user,room,tabA);
  const targetKey=chatDraftKey(user,room,tabB);
  saveChatDraft(storage,sourceKey,source,1000);
  assert.equal(restoreChatDraft(storage,source,targetKey,tabB,3000),true);
  assert.equal(storage.getItem(sourceKey),null);
  assert.equal(readChatDraft(storage,targetKey,user,room,3000)?.body,'Khôi phục từ tab cũ');
});

test('empty drafts clear storage and oldest drafts are pruned beyond the per-room cap',()=>{
  const storage=new MemoryStorage();
  for(let i=0;i<7;i++){
    const tab=`tab_${String(i).padStart(8,'0')}`;
    saveChatDraft(storage,chatDraftKey(user,room,tab),record(tab,`draft ${i}`,1000+i),1000+i);
  }
  assert.equal(listChatDrafts(storage,user,room,undefined,2000).length,5);
  const newest=chatDraftKey(user,room,'tab_0000006');
  assert.equal(saveChatDraft(storage,newest,record('tab_0000006','',3000),3000),true);
  assert.equal(storage.getItem(newest),null);
});

test('stale recovery selection cannot overwrite a newer draft from its source tab',()=>{
  const storage=new MemoryStorage();
  const sourceKey=chatDraftKey(user,room,tabA);
  const targetKey=chatDraftKey(user,room,tabB);
  saveChatDraft(storage,sourceKey,record(tabA,'Bản nháp ban đầu',1000),1000);
  const stale=readChatDraft(storage,sourceKey,user,room,1000);
  saveChatDraft(storage,sourceKey,record(tabA,'Bản nháp mới hơn',2000),2000);
  assert.equal(restoreChatDraft(storage,stale,targetKey,tabB,3000),false);
  assert.equal(readChatDraft(storage,sourceKey,user,room,3000)?.body,'Bản nháp mới hơn');
  assert.equal(storage.getItem(targetKey),null);
});


test('recovery never overwrites a non-empty draft already in the current tab',()=>{
  const storage=new MemoryStorage();
  const source=record(tabA,'Bản nháp từ tab khác',1000);
  const sourceKey=chatDraftKey(user,room,tabA);
  const targetKey=chatDraftKey(user,room,tabB);
  saveChatDraft(storage,sourceKey,source,1000);
  saveChatDraft(storage,targetKey,record(tabB,'Bản nháp đang soạn ở tab này',2000),2000);
  assert.equal(restoreChatDraft(storage,source,targetKey,tabB,3000),false);
  assert.equal(readChatDraft(storage,targetKey,user,room,3000)?.body,'Bản nháp đang soạn ở tab này');
  assert.equal(readChatDraft(storage,sourceKey,user,room,3000)?.body,'Bản nháp từ tab khác');
});

test('duplicated sessionStorage tab ids are separated by the live-tab handshake', async()=>{
  const { claimChatDraftTabIdentity, CHAT_DRAFT_TAB_SESSION_KEY } = await import('../lib/chat-drafts.ts');
  const listeners = new Set();
  class FakeChannel {
    closed=false;
    handler=null;
    constructor(){ listeners.add(this); }
    addEventListener(type,fn){ if(type==='message') this.handler=fn; }
    removeEventListener(type,fn){ if(type==='message'&&this.handler===fn) this.handler=null; }
    postMessage(data){
      for(const peer of listeners){
        if(peer!==this&&!peer.closed&&peer.handler) peer.handler({data});
      }
    }
    close(){ this.closed=true; listeners.delete(this); }
  }
  const sessionA=new MemoryStorage();
  const sessionB=new MemoryStorage();
  sessionA.setItem(CHAT_DRAFT_TAB_SESSION_KEY,tabA);
  // Simulate a duplicated browser tab: sessionStorage was copied byte-for-byte.
  sessionB.setItem(CHAT_DRAFT_TAB_SESSION_KEY,tabA);
  const idsA=['nonce_tab_A'];
  const idsB=['nonce_tab_B','cccccccc-cccc-4ccc-8ccc-cccccccccccc'];
  const identityA=await claimChatDraftTabIdentity(sessionA,()=>new FakeChannel(),()=>idsA.shift()||'nonce_fallback_A',5);
  const identityB=await claimChatDraftTabIdentity(sessionB,()=>new FakeChannel(),()=>idsB.shift()||'nonce_fallback_B',5);
  assert.equal(identityA.tabId,tabA);
  assert.equal(identityB.tabId,'cccccccc-cccc-4ccc-8ccc-cccccccccccc');
  assert.notEqual(identityA.tabId,identityB.tabId);
  assert.equal(sessionA.getItem(CHAT_DRAFT_TAB_SESSION_KEY),identityA.tabId);
  assert.equal(sessionB.getItem(CHAT_DRAFT_TAB_SESSION_KEY),identityB.tabId);
  identityA.close();
  identityB.close();
});


test('draft recovery remains available when BroadcastChannel is unavailable', async()=>{
  const { claimChatDraftTabIdentity, CHAT_DRAFT_TAB_SESSION_KEY } = await import('../lib/chat-drafts.ts');
  const session=new MemoryStorage();
  session.setItem(CHAT_DRAFT_TAB_SESSION_KEY,tabA);
  const identity=await claimChatDraftTabIdentity(session,()=>{throw new Error('blocked');},()=>tabB,5);
  assert.equal(identity.tabId,tabA);
  assert.equal(session.getItem(CHAT_DRAFT_TAB_SESSION_KEY),tabA);
  identity.close();
});


test('pending send idempotency metadata survives draft reload and cross-tab recovery',()=>{
  const storage=new MemoryStorage();
  const source={...record(tabA,'Tin nhắn chưa rõ kết quả gửi',5000),
    clientMessageId:'40000000-0000-4000-8000-000000000001',
    replyTo:'30000000-0000-4000-8000-000000000009'};
  const sourceKey=chatDraftKey(user,room,tabA);
  const targetKey=chatDraftKey(user,room,tabB);
  assert.equal(saveChatDraft(storage,sourceKey,source,5000),true);
  const restored=readChatDraft(storage,sourceKey,user,room,6000);
  assert.equal(restored?.clientMessageId,source.clientMessageId);
  assert.equal(restored?.replyTo,source.replyTo);
  assert.equal(restoreChatDraft(storage,restored,targetKey,tabB,7000),true);
  const recovered=readChatDraft(storage,targetKey,user,room,7000);
  assert.equal(recovered?.clientMessageId,source.clientMessageId);
  assert.equal(recovered?.replyTo,source.replyTo);
});

test('pending send metadata rejects malformed message keys and reply targets',()=>{
  const base=record(tabA,'Retry safely',5000);
  assert.equal(parseChatDraft(JSON.stringify({...base,clientMessageId:'not-a-uuid'}),user,room,6000),null);
  assert.equal(parseChatDraft(JSON.stringify({...base,replyTo:'../other-room'}),user,room,6000),null);
  const storage=new MemoryStorage();
  const key=chatDraftKey(user,room,tabA);
  assert.equal(saveChatDraft(storage,key,{...base,clientMessageId:'bad-key'},5000),false);
  assert.equal(saveChatDraft(storage,key,{...base,replyTo:'bad-reply'},5000),false);
});
