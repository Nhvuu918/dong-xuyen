-- Before User Created hook, for new registrations only. Existing logins are unchanged.
begin;
create function public.dx_before_user_created(event jsonb)
returns jsonb language sql immutable security invoker set search_path = '' as $$
  select case
    when pg_catalog.jsonb_typeof(event #> '{user,email}') = 'string'
     and pg_catalog.char_length(event #>> '{user,email}') <= 254
     and (event #>> '{user,email}') collate "C" ~* '^[^@[:space:][:cntrl:]]+@gmail[.]com$'
      then '{}'::jsonb
    else '{"error":{"http_code":403,"message":"Registration requires a Gmail address."}}'::jsonb
  end;
$$;
revoke all on function public.dx_before_user_created(jsonb) from public, anon, authenticated, service_role;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.dx_before_user_created(jsonb) to supabase_auth_admin;

alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v61;
revoke all on function dx_private.dx_platform_release_status_v61() from public, anon, authenticated;

-- This check covers database permissions. Provider activation needs a signup test.
create function public.dx_platform_release_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s jsonb := dx_private.dx_platform_release_status_v61();
  hook oid := pg_catalog.to_regprocedure('public.dx_before_user_created(jsonb)');
  ok boolean;
begin
  ok := hook is not null
    and pg_catalog.has_schema_privilege('supabase_auth_admin','public','USAGE')
    and pg_catalog.has_function_privilege('supabase_auth_admin',hook,'EXECUTE')
    and not pg_catalog.has_function_privilege('authenticated',hook,'EXECUTE')
    and not pg_catalog.has_function_privilege('service_role',hook,'EXECUTE')
    and not pg_catalog.has_function_privilege('anon',hook,'EXECUTE');
  s := pg_catalog.jsonb_set(s,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.61'::text));
  s := pg_catalog.jsonb_set(s,'{migration_level}',pg_catalog.to_jsonb(48));
  s := pg_catalog.jsonb_set(s,'{checks,registration_hook_grants}',pg_catalog.to_jsonb(ok));
  return pg_catalog.jsonb_set(s,'{ready}',pg_catalog.to_jsonb(ok and coalesce((s->>'ready')::boolean,false)));
end $$;
revoke all on function public.dx_platform_release_status() from public, anon, authenticated;
grant execute on function public.dx_platform_release_status() to anon, authenticated;
commit;
