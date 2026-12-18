-- Fresh V3 only; fixes private schema access for the RLS helper.
begin;
grant usage on schema dx_private to authenticated;
-- Keep the internal publisher inaccessible despite schema USAGE.
revoke all on function dx_private.dx_publish_home_internal(jsonb,bigint) from public,anon,authenticated;
revoke all on all tables in schema dx_private from public,anon,authenticated;
-- Expose only a boolean for the current actor, never session identifiers.
create function public.dx_session_active() returns boolean language sql stable security definer set search_path='' as $$ select dx_private.dx_actor_active(); $$;
revoke all on function public.dx_session_active() from public,anon,authenticated;
grant execute on function public.dx_session_active() to authenticated;
commit;
