import test from 'node:test';
import assert from 'node:assert/strict';
import {isRegistrationEmail} from '../lib/account-security.ts';
test('registration requires an exact Gmail domain',()=>{
  assert.ok(isRegistrationEmail('a.b+dx@GMAIL.COM'));
  for(const value of ['@gmail.com','a@other.org','a@sub.gmail.com','a@gmail.com.example','a@@gmail.com','a b@gmail.com','a'.repeat(245)+'@gmail.com'])
    assert.equal(isRegistrationEmail(value),false,value);
});
