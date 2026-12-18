import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const migration = await readFile(new URL('../supabase/migrations/202612170028_chat_authorization_locking.sql', import.meta.url), 'utf8');
const rollback = await readFile(new URL('../supabase/rollback/202612170028_chat_authorization_locking.rollback.sql', import.meta.url), 'utf8');
const communitySql = await readFile(new URL('../supabase/tests/community_access.sql', import.meta.url), 'utf8');
const release = await readFile(new URL('../lib/release.ts', import.meta.url), 'utf8');
const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

test('chat send serializes with leave, archive and membership changes', () => {
  assert.match(migration, /from public\.dx_conversations c[\s\S]*?for update/i);
  assert.match(migration, /from public\.dx_conversation_members m[\s\S]*?for share/i);
  assert.match(migration, /last_message_at=now\(\)/i);
});

test('direct chat send and block mutations share the same pair advisory lock', () => {
  for (const fn of ['dx_send_message_idempotent', 'dx_block_user', 'dx_unblock_user']) {
    const start = migration.indexOf(`create or replace function public.${fn}`);
    assert.notEqual(start, -1, `${fn} definition exists`);
    const end = migration.indexOf('$$;', start);
    const body = migration.slice(start, end + 3);
    assert.match(body, /pg_advisory_xact_lock/);
    assert.match(body, /dx:block:/);
  }
});

test('all conversation membership mutations lock the conversation before changing members', () => {
  for (const fn of ['dx_start_direct', 'dx_add_group_member', 'dx_leave_conversation', 'dx_remove_group_member', 'dx_set_conversation_notifications']) {
    const start = migration.indexOf(`create or replace function public.${fn}`);
    assert.notEqual(start, -1, `${fn} definition exists`);
    const end = migration.indexOf('$$;', start);
    assert.match(migration.slice(start, end + 3), /for update/i, `${fn} locks the conversation row`);
  }
});

test('a blocked direct-chat retry can recover its already committed idempotent result', () => {
  const replay = migration.indexOf('return v_existing.id;');
  const blockCheck = migration.indexOf("dx_private.dx_are_blocked(v_actor,v_peer)");
  assert.ok(replay >= 0 && blockCheck > replay, 'new blocked sends are denied only after existing retries are resolved');
});

test('chat authorization lock contract is included in database readiness', () => {
  assert.match(migration, /chat_send_authorization_locking/);
  assert.match(migration, /dx_platform_release_status_v40/);
  assert.match(migration, /'3\.0\.0-alpha\.41'::text/);
  assert.match(migration, /to_jsonb\(28\)/);
});

test('SQL acceptance covers the deployed lock protocol and archived direct-send denial', () => {
  assert.match(communitySql, /chat send must lock conversation and sender membership/);
  assert.match(communitySql, /direct-message send, block and unblock must share the pair lock/);
  assert.match(communitySql, /all conversation membership and notification mutations must lock the conversation first/);
  assert.match(communitySql, /message was accepted in an archived conversation/);
  assert.match(communitySql, /message was accepted after the sender left the group/);
  assert.match(communitySql, /message was accepted after the sender was removed/);
  assert.match(communitySql, /direct message was accepted while the peer was blocked/);
  assert.match(communitySql, /blocked direct-message retry did not return the original committed message/);
});

test('rollback restores the prior idempotent send and readiness contract', () => {
  assert.match(rollback, /dx_platform_release_status_v40/);
  assert.match(rollback, /create or replace function public\.dx_send_message_idempotent/);
  assert.match(rollback, /create or replace function public\.dx_block_user/);
  assert.match(rollback, /create or replace function public\.dx_unblock_user/);
});


test('Iteration 43 serializes direct-chat creation and group invitations with block/unblock', async () => {
  const next = await readFile(new URL('../supabase/migrations/202612170029_chat_creation_block_locking.sql', import.meta.url), 'utf8');
  const rollbackNext = await readFile(new URL('../supabase/rollback/202612170029_chat_creation_block_locking.rollback.sql', import.meta.url), 'utf8');
  const community = await readFile(new URL('../supabase/tests/community_access.sql', import.meta.url), 'utf8');
  for (const fn of ['dx_start_direct','dx_add_group_member']) {
    const start = next.indexOf(`create or replace function public.${fn}`);
    const end = next.indexOf('$$;', start);
    const body = next.slice(start, end + 3);
    assert.ok(body.indexOf('dx:block:') >= 0 && body.indexOf('dx:block:') < body.indexOf('dx_are_blocked'));
    assert.match(body, /pg_advisory_xact_lock/);
  }
  assert.match(next, /chat_creation_block_locking/);
  assert.match(next, /'3\.0\.0-alpha\.42'::text/);
  assert.match(next, /to_jsonb\(29\)/);
  assert.match(rollbackNext, /dx_platform_release_status_v42/);
  assert.match(community, /group invitation is not serialized with block\/unblock/);
});
