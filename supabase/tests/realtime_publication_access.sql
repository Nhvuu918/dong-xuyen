-- Run as postgres after all 36 migrations on a disposable fresh V3 database.
begin;
do $$
declare v_status jsonb; v_checks jsonb; v_count integer;
begin
  if not exists(select 1 from pg_catalog.pg_publication where pubname='supabase_realtime') then
    raise exception 'supabase_realtime publication is missing';
  end if;
  select count(distinct (schemaname,tablename)) into v_count
  from pg_catalog.pg_publication_tables
  where pubname='supabase_realtime' and schemaname='public'
    and tablename in ('dx_messages','dx_notifications');
  if v_count <> 2 then raise exception 'chat and notification tables must be in supabase_realtime'; end if;
  v_status := public.dx_platform_release_status();
  v_checks := v_status->'checks';
  if v_status->>'version' <> '3.0.0-alpha.62' or (v_status->>'migration_level')::integer <> 49 then
    raise exception 'release identity mismatch';
  end if;
  if v_checks->'realtime_publication' is distinct from 'true'::jsonb then
    raise exception 'release readiness must expose successful Realtime publication validation';
  end if;
end $$;
rollback;
select 'Current Realtime publication contract passed' as result;
