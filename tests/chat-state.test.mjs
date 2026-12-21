import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeMessages, available, seen, eventKey, unreadStart, sendKey } from '../lib/chat-state.ts';
import { parseChatDraft } from '../lib/chat-drafts.ts';

const first = '2026-01-01T01:01:01.000001Z';
const next = '2026-01-01T01:01:01.000002Z';
const row = {
  id: 'b',
  sender_id: 'you',
  sender_name: 'An',
  body: 'Trà',
  reply_to: 'a',
  created_at: first,
  edited_at: null,
  deleted_at: null,
};

test('merge orders by microsecond then UUID, ignores duplicates and caps the window', () => {
  const newer = { ...row, id: 'a', created_at: next };
  const messages = mergeMessages([], [newer, row, { ...row, id: 'c' }, row]);
  assert.deepEqual(
    messages.map((m) => m.id),
    ['b', 'c', 'a'],
  );
  assert.equal(mergeMessages(messages, [row]), messages);
  assert.equal(mergeMessages(messages, [newer], true).length, 1);
  assert.equal(
    mergeMessages(
      [],
      Array.from({ length: 95 }, (_, i) => ({ ...row, id: String(i) })),
    ).length,
    80,
  );
});
test('late edits cannot undo a newer edit or expose a recalled message or quote', () => {
  const edit = { ...row, body: 'Mới', edited_at: next };
  const current = mergeMessages([edit], [row, { ...row, edited_at: first }]);
  assert.equal(current[0].body, 'Mới');
  const recalled = mergeMessages(current, [{ ...row, deleted_at: next }]);
  assert.equal(recalled[0].reply_to, null);
  assert.equal(recalled[0].body, 'Tin nhắn đã được thu hồi');
  assert.equal(mergeMessages(recalled, [edit], true), recalled);
});
test('unread boundary ignores own rows and recalls', () => {
  assert.equal(
    unreadStart([row, { ...row, id: 'c', sender_id: 'me' }, { ...row, id: 'd', deleted_at: next }], 'me', 1),
    'b',
  );
  assert.equal(unreadStart([row], 'me', 0), '');
});
test('only a confirmed direct cursor covering the message implies seen', () => {
  assert.equal(seen(row, null), false);
  assert.equal(seen(row, { last_read_at: next, last_read_message_id: null }), false);
  assert.equal(seen(row, { last_read_at: first, last_read_message_id: 'a' }), false);
  assert.equal(seen(row, { last_read_at: first, last_read_message_id: 'b' }), true);
  assert.equal(seen(row, { last_read_at: next, last_read_message_id: 'a' }), true);
});
test('a direct conversation with a suppressed peer never reaches the preview', () => {
  assert.equal(available({ kind: 'direct', other_user_id: null }), false);
  assert.equal(available({ kind: 'direct', other_user_id: 'visible' }), true);
  assert.equal(available({ kind: 'group' }), true);
});
test('Enter guards Vietnamese and Chinese composition, repeat, legacy key and newline', () => {
  assert.equal(sendKey('Enter', false, false, false, 13), true);
  for (const args of [
    [true, false, false, 13],
    [false, true, false, 13],
    [false, false, true, 13],
    [false, false, false, 229],
  ])
    assert.equal(sendKey('Enter', ...args), false);
  assert.equal(sendKey('Process', false, false, false, 0), false);
});
test('socket deduplication distinguishes rooms and edit versions', () => {
  const hint = { room: 'room1', id: 'b', version: first };
  assert.notEqual(eventKey(hint), eventKey({ ...hint, version: next }));
  assert.notEqual(eventKey(hint), eventKey({ ...hint, room: 'room2' }));
});
test('uncertain retry retains the exact key only in its own account and room', () => {
  const userId = crypto.randomUUID(),
    conversationId = crypto.randomUUID(),
    clientMessageId = crypto.randomUUID();
  const raw = JSON.stringify({
    version: 1,
    userId,
    conversationId,
    tabId: 'localtab1',
    body: 'Đông 川',
    updatedAt: Date.now(),
    clientMessageId,
    awaitingReceipt: true,
  });
  assert.equal(parseChatDraft(raw, userId, conversationId).clientMessageId, clientMessageId);
  assert.equal(parseChatDraft(raw, userId, conversationId).awaitingReceipt, true);
  assert.equal(parseChatDraft(raw, crypto.randomUUID(), conversationId), null);
  assert.equal(parseChatDraft(raw, userId, crypto.randomUUID()), null);
});
test('disposing a pending tab claim cannot rotate the draft namespace', async () => {
  const { claimChatDraftTabIdentity } = await import('../lib/chat-drafts.ts');
  const aborted = new AbortController();
  const fake = {
    getItem: () => 'existing-tab',
    setItem() {
      throw Error('retired probe wrote the namespace');
    },
  };
  let closed = false;
  const pending = claimChatDraftTabIdentity(
    fake,
    () => ({
      postMessage() {},
      addEventListener() {},
      removeEventListener() {},
      close() {
        closed = true;
      },
    }),
    () => crypto.randomUUID(),
    1,
    aborted.signal,
  );
  aborted.abort();
  assert.ok(closed);
  await assert.rejects(pending, { name: 'AbortError' });
});

test('realtime sync attaches the browser JWT before subscribing and on token refresh', async () => {
  const { readFileSync } = await import('node:fs');
  const sync = readFileSync(new URL('../components/community-sync.tsx', import.meta.url), 'utf8');
  assert.match(sync, /void client\.realtime\.setAuth\(\)\.then\(attach,/);
  assert.match(sync, /TOKEN_REFRESHED[\s\S]{0,120}client\.realtime\.setAuth\(session\.access_token\)/);
  assert.ok(sync.indexOf('const attach = () =>') < sync.indexOf('channel.subscribe('));
});
