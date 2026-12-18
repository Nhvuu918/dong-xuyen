import test from 'node:test';
import assert from 'node:assert/strict';
import {wallId,wallUrl,audiences,feelings} from '../lib/wall.ts';
test('wall cursor preserves bigint precision and rejects malformed input',()=>{
  for(const id of ['1','9007199254740993','9223372036854775807'])assert.equal(wallId(id),id);
  for(const id of [null,{},[],1,'0','-1','01','1.2','9223372036854775808','1&thread=3'])assert.equal(wallId(id),null);
});
test('wall pagination separates the post and comment windows',()=>{
  assert.equal(wallUrl('member','45','32','50'),'/members/member?before=45&thread=32&older=50#post-32');
  assert.equal(wallUrl('member',null,null,'50'),'/members/member#wall');
});
test('wall anchor preserves closed thread state when reacting or editing',()=>{
  assert.equal(wallUrl('member','45',null,null,'','32'),'/members/member?before=45#post-32');
  assert.equal(wallUrl('member',null,'10',null,'','32'),'/members/member?thread=10#post-32');
});
test('wall choices expose three scopes and three reactions',()=>{
  assert.deepEqual(Object.keys(audiences),['self','friends','members']);
  assert.deepEqual(Object.keys(feelings),['heart','flower','clap']);
});
