-- Catalog/privilege checks for migration 006. Run as postgres after migrations 001-006.
do $$
declare
  v_table_oid oid;
  v_fn oid;
  v_is_definer boolean;
  v_config text[];
begin
  v_table_oid := to_regclass('dx_private.cms_drafts');
  if v_table_oid is null then raise exception 'cms_drafts table missing'; end if;
  if has_table_privilege('anon', v_table_oid, 'select')
     or has_table_privilege('anon', v_table_oid, 'insert')
     or has_table_privilege('authenticated', v_table_oid, 'select')
     or has_table_privilege('authenticated', v_table_oid, 'insert')
     or has_table_privilege('authenticated', v_table_oid, 'update')
     or has_table_privilege('authenticated', v_table_oid, 'delete') then
    raise exception 'direct cms_drafts table privileges must remain revoked';
  end if;
  foreach v_fn in array array[
    to_regprocedure('public.dx_save_home_draft(jsonb,bigint)')::oid,
    to_regprocedure('public.dx_get_home_draft()')::oid,
    to_regprocedure('public.dx_delete_home_draft()')::oid
  ] loop
    if v_fn is null then raise exception 'required draft RPC missing'; end if;
    select p.prosecdef,p.proconfig into v_is_definer,v_config from pg_proc p where p.oid=v_fn;
    if not v_is_definer then raise exception 'draft RPC must be SECURITY DEFINER'; end if;
    if not coalesce(v_config @> array['search_path=""'],false) then
      raise exception 'draft RPC must pin an empty search_path';
    end if;
    if not has_function_privilege('authenticated',v_fn,'execute') then
      raise exception 'authenticated must be able to call draft RPC';
    end if;
    if has_function_privilege('anon',v_fn,'execute') then
      raise exception 'anon must not be able to call draft RPC';
    end if;
  end loop;
end $$;
