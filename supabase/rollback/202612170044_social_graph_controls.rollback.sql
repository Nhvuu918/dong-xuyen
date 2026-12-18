-- Roll back Iteration 58 social-graph read/unfriend RPCs; existing friendships and block rows are preserved.
begin;
drop function if exists public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_v57() rename to dx_platform_release_status;
alter function dx_private.dx_platform_release_status() set schema public;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;

drop function if exists public.dx_list_blocked_users();
drop function if exists public.dx_get_friendship_state(uuid);
drop function if exists public.dx_remove_friendship(uuid);
commit;
