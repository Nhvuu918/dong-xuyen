import test from 'node:test';
import assert from 'node:assert/strict';
import { communityReportPath, isCommunityUuid, normalizeCommunityMessage, normalizeMemberSearch, isAllowedMemberImage, MAX_MEMBER_IMAGE_BYTES } from '../lib/community-security.ts';
import { readFile } from 'node:fs/promises';

const migration = new URL('../supabase/migrations/202612170008_community_platform.sql', import.meta.url);
const source = await readFile(migration, 'utf8');

test('accepts canonical UUID and rejects malformed identifiers', () => {
  assert.equal(isCommunityUuid('30000000-0000-4000-8000-000000000001'), true);
  assert.equal(isCommunityUuid('30000000-0000-4000-8000-00000000000z'), false);
  assert.equal(isCommunityUuid('../admin'), false);
});
test('normalizes messages and enforces Unicode code-point length', () => {
  assert.equal(normalizeCommunityMessage('  Xin chào 🌸  '), 'Xin chào 🌸');
  assert.equal(normalizeCommunityMessage('  '), null);
  assert.equal(normalizeCommunityMessage('🌸'.repeat(4001)), null);
  assert.equal(normalizeCommunityMessage(null), null);
});
test('member search strips control characters and requires two characters', () => {
  assert.equal(normalizeMemberSearch('  An\nBình  '), 'AnBình');
  assert.equal(normalizeMemberSearch(' A '), null);
});
test('member media allowlist and size limit are strict', () => {
  assert.equal(isAllowedMemberImage('image/webp', 1024), true);
  assert.equal(isAllowedMemberImage('image/svg+xml', 1024), false);
  assert.equal(isAllowedMemberImage('image/png', MAX_MEMBER_IMAGE_BYTES + 1), false);
});
test('migration creates the mandatory main hall and verified-member trigger', () => {
  assert.match(source, /system_key='main'/);
  assert.match(source, /create trigger dx_verified_member_after_(insert|confirm)/i);
  assert.match(source, /insert into public\.dx_conversation_members/i);
});
test('message and membership tables enforce RLS and deny direct writes', () => {
  assert.match(source, /alter table public\.dx_messages force row level security/i);
  assert.match(source, /alter table public\.dx_conversation_members force row level security/i);
  assert.match(source, /revoke all on public\.dx_conversations[\s\S]*from public,anon,authenticated/i);
});
test('community RPCs cover direct chat, groups, friends, moderation and presence', () => {
  for (const fn of ['dx_get_member_profile','dx_set_group_member_role','dx_start_direct','dx_create_group','dx_send_message','dx_send_friend_request','dx_block_user','dx_report_community_item','dx_touch_presence','dx_admin_review_community_report']) {
    assert.match(source, new RegExp(`function public\\.${fn}\\(`, 'i'));
  }
});


test('Iteration 41 adds an actor-scoped idempotent chat send RPC and readiness gate', async()=>{
  const migration = await readFile(new URL('../supabase/migrations/202612170027_chat_message_idempotency.sql', import.meta.url),'utf8');
  const rollback = await readFile(new URL('../supabase/rollback/202612170027_chat_message_idempotency.rollback.sql', import.meta.url),'utf8');
  const actions = await readFile(new URL('../app/community/actions.ts', import.meta.url),'utf8');
  const chat = await readFile(new URL('../components/community-chat.tsx', import.meta.url),'utf8');
  assert.match(migration,/add column client_message_id uuid not null default pg_catalog\.gen_random_uuid\(\)/i);
  assert.match(migration,/create unique index dx_messages_sender_client_message_uidx/i);
  assert.match(migration,/pg_advisory_xact_lock[\s\S]*p_client_message_id/i);
  assert.match(migration,/idempotency key reused with different message content/i);
  assert.match(migration,/revoke all on function public\.dx_send_message\(uuid,text,uuid\)/i);
  assert.match(migration,/dx_platform_release_status_v39/);
  assert.match(migration,/message_idempotency/);
  assert.match(actions,/dx_send_message_idempotent/);
  assert.match(actions,/p_client_message_id: clientMessageId/);
  assert.match(chat,/name="client_message_id"/);
  assert.match(chat,/clientMessageId:pendingMessageId/);
  assert.match(rollback,/drop function if exists public\.dx_send_message_idempotent/i);
});

test('report redirects use only validated room IDs and the exact target profile', () => {
  const id = '30000000-0000-4000-8000-000000000001';
  const room = '30000000-0000-4000-8000-000000000002';
  assert.equal(communityReportPath('user', id, '/members/' + id), '/members/' + id);
  for (const path of ['//other.invalid', 'https://other.invalid', '/members/' + room, '/community/../studio', null]) {
    assert.equal(communityReportPath('user', id, path), '/community');
    assert.equal(communityReportPath('message', id, path, room), '/community/' + room);
    assert.equal(communityReportPath('message', id, path, path), '/community');
    assert.equal(communityReportPath('conversation', room, path), '/community/' + room);
  }
});
