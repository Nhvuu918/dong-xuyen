import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');

test('Iteration 59 migration serializes friend requests with block/unblock and uses dx_notification_enqueue', async () => {
  const migration = await read('../supabase/migrations/202612170045_friend_notifications_and_session_hardening.sql');
  for (const marker of [
    'public.dx_send_friend_request',
    'public.dx_respond_friend_request',
    'dx:block:',
    'dx_notification_enqueue',
    'friend_notification_hardening',
    "'3.0.0-alpha.58'::text",
    'pg_catalog.to_jsonb(45)',
  ]) {
    assert.ok(migration.includes(marker), `missing marker ${marker}`);
  }
});

test('friend notifications deep-link to sender profile and accepted friends expose coin gift shortcut', async () => {
  const notifications = await read('../app/notifications/page.tsx');
  const member = await read('../app/members/[id]/page.tsx');
  const wallet = await read('../app/store/wallet/page.tsx');
  const coinForm = await read('../components/coin-transfer-form.tsx');
  const store = await read('../app/store/page.tsx');
  assert.match(notifications, /case 'friend_request':[\s\S]*\/members\/\$\{item\.actor_id\}/);
  assert.match(member, /\/store\/wallet\?to=/);
  assert.match(wallet, /dx_list_friends/);
  assert.match(wallet, /initialRecipient/);
  assert.match(coinForm, /dx-coin-friends/);
  assert.match(store, /dx-store-friends/);
});

test('all Studio pages and actions enforce confirmed email and dx_session_active', async () => {
  for (const file of [
    '../app/studio/page.tsx',
    '../app/studio/actions.ts',
    '../app/studio/media/page.tsx',
    '../app/studio/media/actions.ts',
    '../app/studio/games/page.tsx',
    '../app/studio/games/actions.ts',
    '../app/studio/map/page.tsx',
  ]) {
    const src = await read(file);
    assert.match(src, /email_confirmed_at/, `${file} missing email_confirmed_at check`);
    assert.match(src, /dx_session_active/, `${file} missing dx_session_active check`);
  }
});
