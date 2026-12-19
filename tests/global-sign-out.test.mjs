import test from 'node:test';
import assert from 'node:assert/strict';
import { globalSignOut } from '../lib/global-sign-out.ts';

const endpoint = 'https://qa.invalid/auth/v1/logout?scope=global';

async function attempt({ status = 204, method = 'POST', url = endpoint, error = null, skip = false } = {}) {
  const logout = globalSignOut(async () => new Response(null, { status }));
  const calls = [];
  const confirmed = await logout.run({ auth: {
    async signOut(options) {
      calls.push(options);
      if (!skip) await logout.fetch(url, { method });
      return { error };
    },
  } });
  assert.deepEqual(calls, [{ scope: 'global' }]);
  return confirmed;
}

test('global sign-out requires both a successful provider response and SDK result', async () => {
  assert.equal(await attempt(), true);
  for (const status of [401, 403, 404, 429, 500, 503]) assert.equal(await attempt({ status }), false);
  assert.equal(await attempt({ error: new Error('provider details') }), false);
  assert.equal(await attempt({ skip: true }), false);
  assert.equal(await attempt({ method: 'GET' }), false);
  assert.equal(await attempt({ url: endpoint.replace('global', 'local') }), false);
  assert.equal(await attempt({ url: endpoint.replace('logout', 'user') }), false);
});

test('provider acknowledgement cannot carry over to another call or mask exceptions', async () => {
  const logout = globalSignOut(async () => new Response(null, { status: 204 }));
  const client = signOut => ({ auth: { signOut } });
  assert.equal(await logout.run(client(async () => {
    await logout.fetch(new Request(endpoint, { method: 'POST' }));
    return { error: null };
  })), true);
  assert.equal(await logout.run(client(async () => ({ error: null }))), false);
  assert.equal(await logout.run(client(async () => { throw new Error('internal'); })), false);
});
