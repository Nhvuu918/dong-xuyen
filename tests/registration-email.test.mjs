import test from 'node:test';
import assert from 'node:assert/strict';
import {isRegistrationEmail} from '../lib/account-security.ts';
test('registration requires an exact Gmail domain',()=>{
  assert.ok(isRegistrationEmail('a.b+dx@GMAIL.COM'));
  for(const value of ['@gmail.com','a@other.org','a@sub.gmail.com','a@gmail.com.example','a@@gmail.com','a b@gmail.com','a'.repeat(245)+'@gmail.com'])
    assert.equal(isRegistrationEmail(value),false,value);
});

test('local Supabase uses the registration hook and requires email confirmation', async () => {
  const { readFile } = await import('node:fs/promises');
  const config = await readFile(new URL('../supabase/config.toml', import.meta.url), 'utf8');
  const section = name => config.split('[' + name + ']')[1]?.split('[')[0] ?? '';
  assert.match(section('auth.email'), /^enable_confirmations\s*=\s*true\s*$/m);
  assert.match(section('auth.hook.before_user_created'), /^enabled\s*=\s*true\s*$/m);
  assert.match(section('auth.hook.before_user_created'), /^uri\s*=\s*"pg-functions:\/\/postgres\/public\/dx_before_user_created"\s*$/m);
});
