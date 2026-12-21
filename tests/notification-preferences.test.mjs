import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read=(p)=>readFile(new URL(p,import.meta.url),'utf8');

test('Iteration 50 migration enforces per-user notification preferences at insert time',async()=>{
 const migration=await read('../supabase/migrations/202612170036_notification_preferences_and_filters.sql');
 for(const key of ['friend_activity','direct_messages','group_messages','group_invites','coin_transfers','store_updates','game_results','achievements','system_announcements']) assert.ok(migration.includes(key),`missing preference ${key}`);
 assert.match(migration,/before insert on public\.dx_notifications/);
 assert.match(migration,/dx_notification_preference_gate/);
 assert.match(migration,/return null/);
 assert.match(migration,/dx:notification-preferences:/);
 assert.match(migration,/order by m\.user_id/);
 const chatMigration=await read('../supabase/migrations/202612170028_chat_authorization_locking.sql');
 assert.match(chatMigration,/m\.notifications_enabled/); // Existing conversation-level mute remains in force.
});

test('preference RPCs are active-session guarded and reject unknown or non-boolean input',async()=>{
 const migration=await read('../supabase/migrations/202612170036_notification_preferences_and_filters.sql');
 const setter=migration.slice(migration.indexOf('create or replace function public.dx_notification_preferences_set'),migration.indexOf('$$;',migration.indexOf('create or replace function public.dx_notification_preferences_set'))+3);
 assert.match(setter,/dx_actor_active/);
 assert.match(setter,/pg_advisory_xact_lock/);
 assert.match(setter,/jsonb_object_keys/);
 assert.match(setter,/jsonb_each/);
 assert.match(setter,/invalid notification preferences/);
 assert.match(migration,/revoke all on table dx_private\.dx_notification_preferences from public,anon,authenticated/);
});

test('activity center filters category, unread state and Vietnam-local date range with privacy guard',async()=>{
 const migration=await read('../supabase/migrations/202612170036_notification_preferences_and_filters.sql');
 const search=migration.slice(migration.indexOf('create or replace function public.dx_notification_center_search'),migration.indexOf('$$;',migration.indexOf('create or replace function public.dx_notification_center_search'))+3);
 for(const marker of ['p_category','p_unread_only','p_from','p_to','Asia/Ho_Chi_Minh','dx_private.dx_actor_active()','dx_private.dx_are_blocked']) assert.ok(search.includes(marker),`missing ${marker}`);
 const page=await read('../app/notifications/page.tsx');
 assert.match(page,/dx_notification_center_search/);
 assert.match(page,/name="category"/);
 assert.match(page,/name="unread"/);
 assert.match(page,/name="from"/);
 assert.match(page,/name="to"/);
});

test('admin broadcast is gated by admin slots and campaign key cannot be reused with changed content',async()=>{
 const migration=await read('../supabase/migrations/202612170036_notification_preferences_and_filters.sql');
 const broadcast=migration.slice(migration.indexOf('create or replace function public.dx_admin_broadcast_notification'),migration.indexOf('$$;',migration.indexOf('create or replace function public.dx_admin_broadcast_notification'))+3);
 assert.match(broadcast,/admin_slots/);
 assert.match(broadcast,/dx_notification_enqueue/);
 assert.match(broadcast,/dx_notification_campaigns/);
 assert.match(broadcast,/campaign key reused with different announcement content/);
 const page=await read('../app/studio/notifications/page.tsx');
 const action=await read('../app/studio/notifications/actions.ts');
 assert.match(page,/broadcastAnnouncement/);
 assert.match(action,/dx_admin_broadcast_notification/);
 const campaignPattern = '^[A-Za-z0-9._:-]{8,100}$';
 assert.ok(broadcast.includes(campaignPattern));
 assert.ok(action.includes('/' + campaignPattern + '/.test(campaignKey)'));
});

test('Iteration 50 rollback restores the previous release gate and preserves notification history',async()=>{
 const rollback=await read('../supabase/rollback/202612170036_notification_preferences_and_filters.rollback.sql');
 assert.match(rollback,/dx_platform_release_status_v49/);
 assert.match(rollback,/set schema public/);
 assert.match(rollback,/create or replace function public\.dx_send_message_idempotent/);
 assert.doesNotMatch(rollback,/delete from public\.dx_notifications|truncate public\.dx_notifications/i);
 const runner=await read('../scripts/run-sql-acceptance.mjs');
 assert.match(runner,/notification_preferences\.sql/);
});

test('all final-release SQL acceptance checks target the same version and migration level',async()=>{
 const { readdir } = await import('node:fs/promises');
 const files = await readdir(new URL('../supabase/tests/',import.meta.url));
 for (const file of files.filter((name)=>name.endsWith('.sql'))) {
  const sql = await read(`../supabase/tests/${file}`);
  if (!sql.includes('public.dx_platform_release_status()')) continue;
  assert.match(sql,/3\.0\.0-alpha\.63/,`${file} must expect current release version`);
  assert.match(sql,/migration_level[^\n]*(?:'53'|<> 53)/,`${file} must expect migration level 53`);
 }
});
