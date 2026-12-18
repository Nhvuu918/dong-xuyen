-- Roll back Iteration 57 only before any wall reports are recorded.
begin;
lock table dx_private.wall_reports in access exclusive mode;
do $$ begin
  if exists(select 1 from dx_private.wall_reports) then
    raise exception 'Wall reports present. Use a forward fix.';
  end if;
end $$;

drop function if exists public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_v56() rename to dx_platform_release_status;
alter function dx_private.dx_platform_release_status() set schema public;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;

drop function if exists public.dx_admin_moderate_wall_report(uuid,text);
drop function if exists public.dx_admin_list_wall_reports(integer);
drop function if exists public.dx_wall_report(text,bigint,bigint,text,text);
drop table if exists dx_private.wall_reports;
commit;
