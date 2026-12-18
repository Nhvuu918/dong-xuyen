-- Rollback for Iteration 20 migration 013.
-- Removes only the release-readiness RPC; it does not alter application data.
begin;
revoke all on function public.dx_platform_release_status() from public, anon, authenticated;
drop function if exists public.dx_platform_release_status();
commit;
