import test from 'node:test';
import assert from 'node:assert/strict';
import { isNotificationPath, loginRedirectStatus, notificationAccess } from '../lib/notification-auth.ts';

const verified = { email_confirmed_at: '2026-01-01T00:00:00Z' };

async function check({ user = verified, error = null, cleared = false, session, throws } = {}) {
  const calls = [];
  const client = {
    auth: {
      async getUser() {
        calls.push('getUser');
        if (throws === 'auth') throw new Error('provider details');
        return { data: { user }, error };
      },
    },
    async rpc(...args) {
      calls.push(args);
      if (throws === 'rpc') throw new Error('provider details');
      return session;
    },
  };
  const result = await notificationAccess(client, () => cleared);
  assert.deepEqual(calls, session || throws === 'rpc' ? ['getUser', ['dx_session_active']] : ['getUser']);
  return result;
}

test('notification guard covers list, settings and nested routes only', () => {
  for (const path of ['/notifications', '/notifications/', '/notifications/settings', '/notifications/settings/']) {
    assert.equal(isNotificationPath(path), true, path);
  }
  for (const path of ['/', '/login', '/notifications-old', '/studio/notifications', '/games', '/store']) {
    assert.equal(isNotificationPath(path), false, path);
  }
});

test('redirect never replays an action body on login', () => {
  for (const method of ['GET', 'HEAD']) assert.equal(loginRedirectStatus(method), 307);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) assert.equal(loginRedirectStatus(method), 303);
});

test('guests and unconfirmed accounts must sign in before any session RPC', async () => {
  assert.equal(await check({ user: null }), '/login');
  assert.equal(await check({ user: {}, cleared: true }), '/login');
  assert.equal(await check({ error: { name: 'AuthSessionMissingError' } }), '/login');
  assert.equal(await check({ error: { code: 'email_not_confirmed' } }), '/login');
});

test('expired, revoked and locked sessions use the session notice', async () => {
  const notice = '/login?status=session';
  assert.equal(await check({ error: { name: 'AuthSessionMissingError' }, cleared: true }), notice);
  for (const code of ['bad_jwt', 'session_not_found', 'session_expired', 'user_banned',
    'user_not_found', 'refresh_token_not_found', 'refresh_token_already_used']) {
    assert.equal(await check({ error: { code } }), notice, code);
  }
  assert.equal(await check({ session: { data: false, error: null } }), notice);
});

test('only a verified user and boolean true from the session RPC pass', async () => {
  assert.equal(await check({ session: { data: true, error: null } }), 'active');
  for (const data of [null, undefined, 'true', 1, {}]) {
    assert.equal(await check({ session: { data, error: null } }), 'unavailable');
  }
});

test('provider and RPC failures fail closed without disclosing diagnostics', async () => {
  for (const error of [{ status: 503 }, { status: 401 }, { status: 429 }, { message: 'provider details' }]) {
    assert.equal(await check({ error }), 'unavailable');
  }
  assert.equal(await check({ throws: 'auth' }), 'unavailable');
  assert.equal(await check({ throws: 'rpc' }), 'unavailable');
  assert.equal(await check({ session: { data: true, error: { message: 'provider details' } } }), 'unavailable');
});
