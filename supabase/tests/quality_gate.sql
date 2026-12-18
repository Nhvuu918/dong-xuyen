-- Run after migrations in disposable Supabase, as postgres. Catalog checks only.
begin;
do $$ begin
 if not has_schema_privilege('authenticated','dx_private','USAGE') then raise exception 'RLS helper schema inaccessible'; end if;
 if has_function_privilege('authenticated','dx_private.dx_publish_home_internal(jsonb,bigint)','EXECUTE') then raise exception 'internal publisher exposed'; end if;
 if has_function_privilege('anon','public.dx_session_active()','EXECUTE') then raise exception 'anonymous session RPC exposed'; end if;
 if has_table_privilege('authenticated','public.dx_profiles','UPDATE') then raise exception 'direct profile writes exposed'; end if;
 if has_table_privilege('authenticated','dx_private.admin_slots','SELECT') then raise exception 'admin slots exposed'; end if;
 if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='dx_profiles' and c.relrowsecurity and c.relforcerowsecurity) then raise exception 'RLS missing'; end if;
end $$;
rollback;
