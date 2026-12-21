import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(path, 'utf8');
test('Studio moderation keeps the current page and uses a separate password session for erasure', () => {
  const server = read('app/studio/members/actions.ts');
  assert.doesNotMatch(server, /redirect\(|revalidatePath|service_role/i);
  assert.match(server, /persistSession:\s*false/);
  assert.match(server, /auth\.data\.user\?\.id\s*!==\s*user\.id/);
  assert.match(server, /scope:\s*'local'/);
  assert.match(server, /dx_admin_pending_media/);
  assert.match(server, /dx_session_active/);
  assert.match(server, /dx_is_admin/);
  const desk = read('app/studio/members/desk.tsx');
  assert.match(desk, /crypto.randomUUID/);
  assert.match(desk, /inflight\.current/);
  assert.doesNotMatch(desk, /localStorage|sessionStorage|router.refresh/);
});
test('chat reads private invalidation hints without trusting a socket or repeating delivery labels', () => {
  const chat = read('components/community-chat.tsx');
  const sync = read('components/community-sync.tsx');
  assert.doesNotMatch(chat, /Đã gửi|router\.refresh/);
  assert.match(chat, /seen\(/);
  assert.match(chat, /locked_member_ids/);
  assert.match(chat, /peer_locked/);
  assert.match(sync, /dx_inbox_versions/);
  assert.match(sync, /client.realtime.setAuth\(\)/);
  assert.match(sync, /TOKEN_REFRESHED/);
  assert.match(read('lib/chat-data.ts'), /dx_chat_inbox/);
});
test('053 rollback refuses completed deletion, leaves audit, orders and ledger intact', () => {
  const sql = read('supabase/migrations/202612170053_account_lifecycle.sql');
  const undo = read('supabase/rollback/202612170053_account_lifecycle.rollback.sql');
  assert.doesNotMatch(
    sql,
    /\b(delete from|update|truncate)\s+(?:public\.|dx_private\.)?(?:dx_coin_ledger|dx_store_orders|dx_admin_audit_events|admin_slots)\b/i,
  );
  assert.match(undo, /completed_at is not null[\s\S]*55000[\s\S]*drop table dx_private.deletion_requests/i);
  assert.doesNotMatch(undo, /delete from auth\.users|update auth\.users/i);
});
