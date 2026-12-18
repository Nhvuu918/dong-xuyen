-- Roll back Iteration 47 after deploying application release 3.0.0-alpha.45 first.
begin;

drop function if exists public.dx_game_leaderboard_v2(text,text,integer);
drop index if exists public.dx_game_user_stats_leaderboard_idx;

drop function if exists public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_v46() rename to dx_platform_release_status;
alter function dx_private.dx_platform_release_status() set schema public;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;

commit;
