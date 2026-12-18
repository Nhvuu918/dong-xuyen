-- Run after migrations 001-007 in a disposable V3 Supabase project as postgres.
do $$
begin
  if not exists (select 1 from storage.buckets where id='dx-site-media' and public=true and file_size_limit=8388608) then
    raise exception 'dx-site-media bucket configuration missing';
  end if;
  if not exists (
    select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='dx_private' and c.relname='media_assets' and c.relrowsecurity and c.relforcerowsecurity
  ) then raise exception 'media_assets must have RLS and FORCE RLS'; end if;
  if has_table_privilege('anon','dx_private.media_assets','select') or has_table_privilege('authenticated','dx_private.media_assets','select') then
    raise exception 'direct media table access must be denied';
  end if;
  if has_function_privilege('anon','public.dx_list_media_assets(integer)','execute') then
    raise exception 'anonymous media listing must be denied';
  end if;
  if not has_function_privilege('authenticated','public.dx_list_media_assets(integer)','execute') then
    raise exception 'authenticated RPC grant missing';
  end if;
  if not has_function_privilege('authenticated','public.dx_register_media_asset(text,text,text,bigint,text,text)','execute') then
    raise exception 'authenticated registration RPC grant missing';
  end if;
end $$;
