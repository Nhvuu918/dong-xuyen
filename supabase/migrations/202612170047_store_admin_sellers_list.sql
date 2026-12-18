-- Qualify the admin seat column: user_id is also an OUT parameter.
begin;
create or replace function public.dx_store_admin_sellers_list()
returns table(user_id uuid,store_name text,description text,status text,applied_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() or not exists (
    select 1 from dx_private.admin_slots as seat where seat.user_id = auth.uid()
  ) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return query
    select s.user_id,s.store_name,s.description,s.status,s.applied_at
    from public.dx_store_seller_profiles as s
    order by (s.status='pending') desc,s.applied_at;
end $$;
revoke all on function public.dx_store_admin_sellers_list() from public,anon,authenticated;
grant execute on function public.dx_store_admin_sellers_list() to authenticated;

alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v60;
revoke all on function dx_private.dx_platform_release_status_v60() from public,anon,authenticated;

create function public.dx_platform_release_status() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  s jsonb := dx_private.dx_platform_release_status_v60();
  ok boolean;
begin
  ok := pg_catalog.has_function_privilege('authenticated','public.dx_store_admin_sellers_list()','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_store_admin_sellers_list()','EXECUTE');
  s := pg_catalog.jsonb_set(s,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.60'::text));
  s := pg_catalog.jsonb_set(s,'{migration_level}',pg_catalog.to_jsonb(47));
  s := pg_catalog.jsonb_set(s,'{checks,store_admin_seller_access}',pg_catalog.to_jsonb(ok));
  return pg_catalog.jsonb_set(s,'{ready}',pg_catalog.to_jsonb(ok and coalesce((s->>'ready')::boolean,false)));
end $$;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
commit;
