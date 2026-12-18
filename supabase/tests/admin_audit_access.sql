-- Run as postgres after all 40 ordered migrations on a disposable fresh V3 database.
begin;
do $$
declare v_status jsonb; v_checks jsonb; v_trigger_count integer;
begin
  if to_regclass('dx_private.dx_admin_audit_events') is null then
    raise exception 'private Admin audit table is missing';
  end if;
  if not exists(select 1 from pg_catalog.pg_class c
    where c.oid='dx_private.dx_admin_audit_events'::regclass and c.relrowsecurity and c.relforcerowsecurity) then
    raise exception 'Admin audit table must use ENABLE and FORCE RLS';
  end if;
  if has_table_privilege('anon','dx_private.dx_admin_audit_events','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    or has_table_privilege('authenticated','dx_private.dx_admin_audit_events','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    or has_sequence_privilege('anon','dx_private.dx_admin_audit_events_id_seq','USAGE,SELECT,UPDATE')
    or has_sequence_privilege('authenticated','dx_private.dx_admin_audit_events_id_seq','USAGE,SELECT,UPDATE') then
    raise exception 'Admin audit table and sequence must not have direct client privileges';
  end if;
  select count(*)::integer into v_trigger_count
  from pg_catalog.pg_trigger t
  where not t.tgisinternal and t.tgenabled<>'D'
    and (t.tgname like 'dx_admin_audit_public_%' or t.tgname like 'dx_admin_audit_dx_private_%');
  if v_trigger_count<>11 then raise exception 'expected 11 active Admin audit capture triggers; found %',v_trigger_count; end if;
  if not exists(select 1 from pg_catalog.pg_trigger t where t.tgrelid='dx_private.dx_admin_audit_events'::regclass and t.tgname='dx_admin_audit_immutable_rows' and not t.tgisinternal and t.tgenabled<>'D')
    or not exists(select 1 from pg_catalog.pg_trigger t where t.tgrelid='dx_private.dx_admin_audit_events'::regclass and t.tgname='dx_admin_audit_immutable_truncate' and not t.tgisinternal and t.tgenabled<>'D') then
    raise exception 'Admin audit immutability triggers are incomplete';
  end if;
  if pg_catalog.strpos(pg_catalog.lower(pg_get_functiondef('public.dx_is_admin()'::regprocedure)),'slot=1')>0
    or pg_catalog.strpos(pg_catalog.lower(pg_get_functiondef('public.dx_is_admin()'::regprocedure)),'slot=2')>0 then
    raise exception 'Admin seats must have equal application privileges';
  end if;
  if not has_function_privilege('authenticated','public.dx_admin_audit_list(bigint,integer)','EXECUTE')
    or has_function_privilege('anon','public.dx_admin_audit_list(bigint,integer)','EXECUTE') then
    raise exception 'Admin audit reader must be authenticated-only';
  end if;
  if has_function_privilege('anon','dx_private.dx_admin_audit_capture()','EXECUTE')
    or has_function_privilege('authenticated','dx_private.dx_admin_audit_capture()','EXECUTE') then
    raise exception 'Admin audit trigger function must not be directly executable by clients';
  end if;
  v_status:=public.dx_platform_release_status();
  v_checks:=v_status->'checks';
  if v_status->>'version'<>'3.0.0-alpha.59' or (v_status->>'migration_level')::integer <> 46 then
    raise exception 'Iteration 51 release identity mismatch';
  end if;
  if v_checks->'admin_audit_table' is distinct from 'true'::jsonb
    or v_checks->'admin_audit_triggers' is distinct from 'true'::jsonb
    or v_checks->'admin_audit_immutable' is distinct from 'true'::jsonb
    or v_checks->'admin_audit_rpc' is distinct from 'true'::jsonb then
    raise exception 'Admin audit release readiness contract failed';
  end if;
end $$;
rollback;
select 'Iteration 51 Admin audit access contract passed' as result;
