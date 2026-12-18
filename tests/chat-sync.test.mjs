import test from 'node:test';
import assert from 'node:assert/strict';
import {mayAcknowledge,syncLabel} from '../lib/chat-sync.ts';
const visible={online:true,visible:true,focused:true,atEnd:true,historyOpen:false};
test('receipt requires the latest message in the active foreground conversation',()=>{
  assert.equal(mayAcknowledge(visible),true);
  for(const flag of Object.keys(visible)) assert.equal(mayAcknowledge({...visible,[flag]:!visible[flag]}),false,flag);
});
test('offline state takes precedence over stale subscription status',()=>{
  assert.equal(syncLabel(false,true),'Ngoại tuyến');
  assert.equal(syncLabel(false,false),'Ngoại tuyến');
  assert.notEqual(syncLabel(true,false),syncLabel(true,true));
});

import {createChatLink,incomingSince,matchesMember,retryDelay} from '../lib/chat-sync.ts';
test('reconnect delay is bounded even during prolonged outages',()=>{
  assert.deepEqual([0,1,2,3,4,5,100].map(retryDelay),[1000,2000,4000,8000,16000,30000,30000]);
});
test('a failed link retries once, ignores old callbacks and cancels on teardown',()=>{
  const signals=[],jobs=[],states=[];
  const link=createChatLink(fn=>{signals.push(fn);return ()=>fn(false);},(run,ms)=>{
    const job={run,ms,cancelled:false}; jobs.push(job);return ()=>job.cancelled=true;
  },v=>states.push(v));
  link.connect();
  signals[0](false);signals[0](false);
  assert.equal(jobs.length,1);
  jobs[0].run();
  signals[1](true); signals[0](false);
  assert.equal(states.at(-1),true);
  signals[1](false);
  assert.equal(jobs[1].ms,1000);
  link.stop();
  assert.ok(jobs[1].cancelled);
  jobs[1].run();
  assert.equal(signals.length,2);
});
test('native channel recovery cancels replacement timer',()=>{
  let signal,cancelled=false;
  const link=createChatLink(fn=>{signal=fn;return ()=>{};},()=>()=>cancelled=true,()=>{});
  link.connect();signal(false);signal(true);
  assert.ok(cancelled);link.stop();
});
test('member filtering handles Vietnamese diacritics and group roles',()=>{
  const m={display_name:'Đặng Thu Hương',role:'admin'};
  assert.ok(matchesMember(m,' dang thu huong ','admin'));
  assert.ok(!matchesMember(m,'Hương','owner'));
  assert.ok(!matchesMember(m,'Linh',''));
});
test('new message count skips recalls, own messages and older rows',()=>{
  const rows=['a','b','c','d','e'].map(id=>({id,sender_id:id==='c'?'me':'other',deleted_at:id==='e'?'now':null}));
  assert.equal(incomingSince(rows,'b','me'),1);
  assert.equal(incomingSince(rows,'d','me'),0);
  assert.equal(incomingSince(rows,'gone','me'),null);
});
