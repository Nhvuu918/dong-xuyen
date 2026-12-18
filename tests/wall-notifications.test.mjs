import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (p) => readFile(new URL(p, import.meta.url), 'utf8');

test('Iteration 55 migration adds wall notifications, preference gating and block-pair serialization', async () => {
  const migration = await read('../supabase/migrations/202612170041_wall_notifications_and_hardening.sql');
  for (const marker of [
    'wall_comment', 'wall_reaction', 'wall_activity', 'dx:block:',
    'dx_notification_enqueue', 'dx_notification_preference_gate',
    'dx_notification_center_search', 'dx_wall_write', 'wall_notifications',
    "'3.0.0-alpha.54'::text", 'pg_catalog.to_jsonb(41)',
  ]) {
    assert.ok(migration.includes(marker), `missing marker ${marker}`);
  }
  const writeBody = migration.slice(
    migration.indexOf('create or replace function public.dx_wall_write'),
    migration.indexOf('$$;', migration.indexOf('create or replace function public.dx_wall_write')) + 3,
  );
  assert.ok(writeBody.indexOf("'dx:block:'") > writeBody.indexOf('for update'));
  assert.ok(writeBody.indexOf("'dx:block:'") < writeBody.indexOf('dx_private.wall_visible'));
  assert.match(writeBody, /actor_id<>item\.author/);
});

test('Iteration 55 rollback restores prior wall/notification RPCs without deleting history', async () => {
  const rollback = await read('../supabase/rollback/202612170041_wall_notifications_and_hardening.rollback.sql');
  assert.match(rollback, /dx_platform_release_status_v54/);
  assert.match(rollback, /create or replace function public\.dx_wall_write/);
  assert.match(rollback, /create or replace function public\.dx_notification_preferences_set/);
  assert.doesNotMatch(rollback, /delete from public\.dx_notifications|truncate public\.dx_notifications/i);
});

test('wall actions verify active session and validate inputs before calling RPC', async () => {
  const actions = await read('../app/members/actions.ts');
  assert.match(actions, /dx_session_active/);
  assert.ok(actions.indexOf('dx_session_active') < actions.indexOf("client.rpc('dx_wall_write'"));
  assert.match(actions, /Object\.hasOwn\(audiences,value\)/);
  assert.match(actions, /Object\.hasOwn\(feelings,value\)/);
});

test('own member profile loads equipped cosmetics and links notifications', async () => {
  const page = await read('../app/members/[id]/page.tsx');
  assert.match(page, /dx_store_my_items/);
  assert.match(page, /equipped_frame_title/);
  assert.match(page, /equipped_theme_title/);
  assert.match(page, /equipped_badge_title/);
  assert.match(page, /href="\/notifications"/);
});

test('notification center and settings expose wall category and wall_activity preference', async () => {
  const page = await read('../app/notifications/page.tsx');
  const settings = await read('../app/notifications/settings/page.tsx');
  const actions = await read('../app/notifications/actions.ts');
  assert.match(page, /'wall'/);
  assert.match(page, /value="wall"/);
  assert.match(page, /case 'wall_comment'/);
  assert.match(page, /case 'wall_reaction'/);
  assert.match(settings, /wall_activity/);
  assert.match(actions, /'wall_activity'/);
});
