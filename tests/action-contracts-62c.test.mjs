import test from 'node:test';
import assert from 'node:assert/strict';
import { notificationFailurePath } from '../lib/notification-return.ts';
import { gameMoveError } from '../lib/game-move-error.ts';

const origin = 'https://qa.invalid';
const cursor = '30000000-0000-4000-8000-000000000001';
const before = '2026-10-01T12:00:00.123456+00:00';
test('read failures preserve only known filters and a complete, precise cursor', () => {
  const filters = { category: 'friends', unread: '1', from: '2026-01-01', to: '2026-08-10', before, cursor };
  const path = '/notifications?' + new URLSearchParams(filters);
  for (const prefix of ['', origin]) {
    const result = notificationFailurePath('read_failed', prefix + path + '&token=private&status=bad#x', origin);
    assert.equal(result, '/notifications?' + new URLSearchParams({ status: 'read_failed', ...filters }));
  }
});
test('untrusted redirects, mixed filters and malformed pagination are discarded', () => {
  for (const input of ['//else.invalid', 'https://else.invalid/notifications?unread=1', '/notifications/settings',
    '/notifications?category=wall&category=games&before=2026-06-01&cursor=' + cursor,
    '/notifications?from=2026-02-30&cursor=' + cursor, '/notifications?from=2020-01-01&to=2026-02-02',
    '/notifications?before=' + encodeURIComponent(before), '/notifications?return_to=//else.invalid', null]) {
    assert.equal(notificationFailurePath('invalid', input, origin), '/notifications?status=invalid');
  }
});
test('XO and Caro distinguish stale, inactive, wrong turn, login and permission errors', async () => {
  for (const [code, message, expected] of [['40001','','stale'], ['22023','','invalid_move'],
    ['42501','room unavailable','permission_denied'], ['42501','forbidden','auth'],
    ['PGRST301','','auth'], ['55000','not your turn','invalid_move'], ['unknown','internal','move_failed']]) {
    assert.equal(await gameMoveError({ code, message }, async () => 'finished'), expected);
  }
  for (const [status, expected] of [['waiting','inactive'], ['abandoned','inactive'], ['finished','finished'], [null,'move_failed']]) {
    assert.equal(await gameMoveError({ code:'55000', message:'game is not active' }, async () => status), expected);
  }
});
