import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const read=(p)=>readFile(new URL(p,import.meta.url),'utf8');

test('Iteration 49 notification migration adds event kinds, dedupe and privacy-aware event helper',async()=>{
 const migration=await read('../supabase/migrations/202612170035_notification_center.sql');
 for(const marker of ['coin_received','store_item_received','game_result','achievement_unlocked','dedupe_key','dx_private.dx_notification_enqueue','dx_private.dx_are_blocked','on conflict(user_id,dedupe_key)']) assert.ok(migration.includes(marker),`missing ${marker}`);
 for(const trigger of ['dx_notifications_coin_transfer','dx_notifications_store_entitlement','dx_notifications_ttt_result','dx_notifications_gomoku_result','dx_notifications_achievement_unlock']) assert.ok(migration.includes(trigger));
 assert.match(migration,/after insert on public\.dx_store_coin_transfers/);
 assert.match(migration,/after insert on public\.dx_store_entitlements/);
 assert.match(migration,/after update of status on public\.dx_game_rooms/);
 assert.match(migration,/after update of status on public\.dx_gomoku_rooms/);
 assert.match(migration,/after insert on public\.dx_game_user_achievements/);
});

test('notification center RPC is session guarded, bounded, privacy-aware and supports mark-all-read',async()=>{
 const migration=await read('../supabase/migrations/202612170035_notification_center.sql');
 const center=migration.slice(migration.indexOf('create or replace function public.dx_notification_center_get'),migration.indexOf('$$;',migration.indexOf('create or replace function public.dx_notification_center_get'))+3).toLowerCase();
 assert.match(center,/dx_private\.dx_actor_active\(\)/);
 assert.match(center,/dx_private\.dx_are_blocked/);
 assert.match(center,/greatest\(1,least\(coalesce\(p_limit,30\),50\)\)/);
 assert.match(center,/unread_count/);
 assert.match(center,/p_before_created_at/);
 assert.match(center,/p_before_id/);
 const mark=migration.slice(migration.indexOf('create or replace function public.dx_mark_all_notifications_read'),migration.indexOf('$$;',migration.indexOf('create or replace function public.dx_mark_all_notifications_read'))+3).toLowerCase();
 assert.match(mark,/user_id=auth\.uid\(\)/);
 assert.match(mark,/read_at is null/);
});

test('notification UI provides read state, mark-all, event links and realtime refresh',async()=>{
 const page=await read('../app/notifications/page.tsx');
 const actions=await read('../app/notifications/actions.ts');
 assert.match(page,/dx_notification_center_search/);
 assert.match(page,/CommunitySync/);
 assert.match(page,/olderHref/);
 assert.match(page,/p_before_created_at/);
 assert.match(page,/Đánh dấu tất cả đã đọc/);
 assert.match(page,/Đánh dấu đã đọc/);
 assert.match(page,/coin_received/);
 assert.match(page,/store_item_received/);
 assert.match(page,/game_result/);
 assert.match(page,/achievement_unlocked/);
 assert.match(actions,/dx_mark_notification_read/);
 assert.match(actions,/dx_mark_all_notifications_read/);
});

test('notification route is reachable from primary app modules',async()=>{
 for(const path of ['../app/home.tsx','../app/community/page.tsx','../app/community/[id]/page.tsx','../app/games/page.tsx','../app/store/page.tsx','../app/account/page.tsx','../app/map/page.tsx']) {
  assert.match(await read(path),/href="\/notifications"/);
 }
});

test('notification migration is reversible without deleting user notification history and included in SQL acceptance',async()=>{
 const migration=await read('../supabase/migrations/202612170035_notification_center.sql');
 const rollback=await read('../supabase/rollback/202612170035_notification_center.rollback.sql');
 const sql=await read('../supabase/tests/notifications_center.sql');
 const runner=await read('../scripts/run-sql-acceptance.mjs');
 assert.match(migration,/'3\.0\.0-alpha\.48'::text/);
 assert.match(migration,/to_jsonb\(35\)/);
 assert.match(migration,/dx_notification_center_get\(integer,timestamptz,uuid\)/);
 assert.match(rollback,/Existing notification rows, event kinds, dedupe keys and the unique index are retained/);
 assert.doesNotMatch(rollback,/delete from public\.dx_notifications|truncate public\.dx_notifications/i);
 assert.match(sql,/notification center release readiness contract failed/);
 assert.match(runner,/notifications_center\.sql/);
});
