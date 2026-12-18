import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');

test('Iteration 58 migration adds unfriend, friendship direction and blocked user list RPCs', async () => {
  const migration = await read('../supabase/migrations/202612170044_social_graph_controls.sql');
  for (const marker of [
    'public.dx_remove_friendship',
    'public.dx_get_friendship_state',
    'public.dx_list_blocked_users',
    'social_graph_controls',
    "'3.0.0-alpha.57'::text",
    'pg_catalog.to_jsonb(44)',
  ]) {
    assert.ok(migration.includes(marker), `missing marker ${marker}`);
  }
});

test('Iteration 58 rollback removes social graph RPCs while preserving friendships and blocks', async () => {
  const rollback = await read('../supabase/rollback/202612170044_social_graph_controls.rollback.sql');
  assert.match(rollback, /dx_platform_release_status_v57/);
  assert.match(rollback, /drop function if exists public\.dx_list_blocked_users\(\)/);
  assert.match(rollback, /drop function if exists public\.dx_get_friendship_state\(uuid\)/);
  assert.match(rollback, /drop function if exists public\.dx_remove_friendship\(uuid\)/);
  assert.doesNotMatch(rollback, /delete from public\.dx_friendships|delete from dx_private\.user_blocks/i);
});

test('community actions and UI support unfriend, cancel request, incoming accept/reject and unblock', async () => {
  const actions = await read('../app/community/actions.ts');
  const community = await read('../app/community/page.tsx');
  const member = await read('../app/members/[id]/page.tsx');
  assert.match(actions, /export async function removeFriend/);
  assert.match(actions, /export async function unblockMember/);
  assert.match(actions, /dx_remove_friendship/);
  assert.match(actions, /dx_unblock_user/);
  assert.match(community, /dx_list_blocked_users/);
  assert.match(community, /unblockMember/);
  assert.match(community, /removeFriend/);
  assert.match(member, /dx_get_friendship_state/);
  assert.match(member, /Hủy lời mời/);
  assert.match(member, /Hủy kết bạn/);
});
