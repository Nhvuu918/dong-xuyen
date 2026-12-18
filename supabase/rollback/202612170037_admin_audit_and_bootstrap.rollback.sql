-- Roll back Iteration 51 only after application release 3.0.0-alpha.50 is restored.
-- Admin assignment is intentionally untouched. Audit history is exported before rollback if retention is required.
begin;

do $$
declare v_table text; v_trigger text; v_tables text[]:=array[
  'public.site_public_content','dx_private.cms_drafts','dx_private.media_assets',
  'public.dx_map_places','public.dx_map_events','public.dx_game_catalog',
  'public.dx_store_categories','public.dx_store_products','public.dx_store_promotions',
  'public.dx_community_reports','dx_private.dx_notification_campaigns'
];
begin
  foreach v_table in array v_tables loop
    if pg_catalog.to_regclass(v_table) is not null then
      v_trigger:='dx_admin_audit_'||replace(v_table,'.','_');
      execute pg_catalog.format('drop trigger if exists %I on %s',v_trigger,v_table::regclass);
    end if;
  end loop;
end;
$$;

drop function if exists public.dx_admin_audit_list(bigint,integer);
drop function if exists public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_v50() set schema public;
alter function public.dx_platform_release_status_v50() rename to dx_platform_release_status;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;

drop trigger if exists dx_admin_audit_immutable_rows on dx_private.dx_admin_audit_events;
drop trigger if exists dx_admin_audit_immutable_truncate on dx_private.dx_admin_audit_events;
drop function if exists dx_private.dx_admin_audit_capture();
drop function if exists dx_private.dx_reject_admin_audit_mutation();
drop table if exists dx_private.dx_admin_audit_events;

commit;
