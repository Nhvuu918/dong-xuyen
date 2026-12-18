-- Rollback for Iteration 19 map and events migration.
-- This removes map places, events, RSVP and check-in history, including rewards already granted.
-- Use only in a disposable environment or after an explicit data-retention decision.
begin;
revoke all on function public.dx_map_share_place(uuid,uuid) from public,anon,authenticated;
revoke all on function public.dx_map_my_checkins(integer) from public,anon,authenticated;
revoke all on function public.dx_map_checkin(uuid,double precision,double precision,uuid) from public,anon,authenticated;
revoke all on function public.dx_map_event_rsvp(uuid,boolean) from public,anon,authenticated;
revoke all on function public.dx_map_admin_event_save(uuid,uuid,text,text,text,timestamptz,timestamptz,integer,text) from public,anon,authenticated;
revoke all on function public.dx_map_admin_place_save(uuid,text,text,text,text,text,text,text,text,text,double precision,double precision,integer,integer,boolean,text) from public,anon,authenticated;
revoke all on function public.dx_map_admin_places_list() from public,anon,authenticated;
revoke all on function public.dx_map_admin_events_list() from public,anon,authenticated;
revoke all on function public.dx_map_events_list(uuid,integer) from public,anon,authenticated;
revoke all on function public.dx_map_place_get(text) from public,anon,authenticated;
revoke all on function public.dx_map_places_list(text,text,text,integer) from public,anon,authenticated;
drop function if exists public.dx_map_share_place(uuid,uuid);
drop function if exists public.dx_map_my_checkins(integer);
drop function if exists public.dx_map_checkin(uuid,double precision,double precision,uuid);
drop function if exists public.dx_map_event_rsvp(uuid,boolean);
drop function if exists public.dx_map_admin_event_save(uuid,uuid,text,text,text,timestamptz,timestamptz,integer,text);
drop function if exists public.dx_map_admin_place_save(uuid,text,text,text,text,text,text,text,text,text,double precision,double precision,integer,integer,boolean,text);
drop function if exists public.dx_map_admin_places_list();
drop function if exists public.dx_map_admin_events_list();
drop function if exists public.dx_map_events_list(uuid,integer);
drop function if exists public.dx_map_place_get(text);
drop function if exists public.dx_map_places_list(text,text,text,integer);
drop table if exists public.dx_map_reward_daily;
drop table if exists public.dx_map_checkin_rate_limits;
drop table if exists public.dx_map_checkins;
drop table if exists public.dx_map_event_rsvps;
drop table if exists public.dx_map_events;
drop table if exists public.dx_map_places;
commit;
