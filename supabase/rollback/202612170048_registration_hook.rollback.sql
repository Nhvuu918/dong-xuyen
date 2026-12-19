-- Disable the Before User Created hook in Auth first. No users or sessions change.
-- Keep shared schema USAGE, which other provider hooks may also depend on.
begin;
drop function public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_v61() rename to dx_platform_release_status;
alter function dx_private.dx_platform_release_status() set schema public;
revoke all on function public.dx_platform_release_status() from public, anon, authenticated;
grant execute on function public.dx_platform_release_status() to anon, authenticated;
drop function public.dx_before_user_created(jsonb);
commit;
