-- Roll back Iteration 49 only after deploying application release 3.0.0-alpha.47.
-- Existing notification rows, event kinds, dedupe keys and the unique index are retained as data.
begin;

drop trigger if exists dx_notifications_coin_transfer on public.dx_store_coin_transfers;
drop trigger if exists dx_notifications_store_entitlement on public.dx_store_entitlements;
drop trigger if exists dx_notifications_ttt_result on public.dx_game_rooms;
drop trigger if exists dx_notifications_gomoku_result on public.dx_gomoku_rooms;
drop trigger if exists dx_notifications_achievement_unlock on public.dx_game_user_achievements;

drop function if exists dx_private.dx_notify_coin_transfer();
drop function if exists dx_private.dx_notify_store_entitlement();
drop function if exists dx_private.dx_notify_game_result();
drop function if exists dx_private.dx_notify_achievement_unlock();
drop function if exists dx_private.dx_notification_enqueue(uuid,uuid,text,uuid,jsonb,text);
drop function if exists public.dx_notification_center_get(integer,timestamptz,uuid);
drop function if exists public.dx_mark_all_notifications_read();

drop function if exists public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_v48() rename to dx_platform_release_status;
alter function dx_private.dx_platform_release_status() set schema public;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;

-- Additive notification data and its dedupe index are intentionally preserved.
commit;
