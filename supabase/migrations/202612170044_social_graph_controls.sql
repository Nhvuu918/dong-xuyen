-- Iteration 58: complete social graph management (unfriend, cancel outgoing request, friendship direction, blocked user list).
begin;

create function public.dx_remove_friendship(p_other_user uuid)
returns boolean
language plpgsql security definer set search_path='' as $$
declare
  v_actor uuid:=auth.uid();
  v_low uuid;
  v_high uuid;
begin
  if v_actor is null or not dx_private.dx_actor_active() or p_other_user is null or p_other_user=v_actor then
    raise exception 'forbidden' using errcode='42501';
  end if;
  v_low:=least(v_actor,p_other_user);
  v_high:=greatest(v_actor,p_other_user);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_low::text||':'||v_high::text,0));
  delete from public.dx_friendships f
  where f.user_low=v_low and f.user_high=v_high
    and (f.status='accepted' or (f.status='pending' and f.requested_by=v_actor));
  return found;
end $$;
revoke all on function public.dx_remove_friendship(uuid) from public,anon,authenticated;
grant execute on function public.dx_remove_friendship(uuid) to authenticated;

create function public.dx_get_friendship_state(p_other_user uuid)
returns text
language plpgsql stable security definer set search_path='' as $$
declare
  v_actor uuid:=auth.uid();
  v_status text;
  v_requested uuid;
begin
  if v_actor is null or not dx_private.dx_actor_active() or p_other_user is null or p_other_user=v_actor then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if dx_private.dx_are_blocked(v_actor,p_other_user) then
    return 'blocked';
  end if;
  select f.status,f.requested_by into v_status,v_requested
  from public.dx_friendships f
  where f.user_low=least(v_actor,p_other_user)
    and f.user_high=greatest(v_actor,p_other_user);
  if not found then return 'none'; end if;
  if v_status='pending' then
    return case when v_requested=v_actor then 'outgoing' else 'incoming' end;
  end if;
  return v_status;
end $$;
revoke all on function public.dx_get_friendship_state(uuid) from public,anon,authenticated;
grant execute on function public.dx_get_friendship_state(uuid) to authenticated;

create function public.dx_list_blocked_users()
returns table(user_id uuid,display_name text,blocked_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=auth.uid();
begin
  if v_actor is null or not dx_private.dx_actor_active() then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return query
  select p.user_id,p.display_name,b.created_at
  from dx_private.user_blocks b
  join public.dx_profiles p on p.user_id=b.blocked_id
  where b.blocker_id=v_actor
    and dx_private.dx_user_is_active(b.blocked_id)
  order by b.created_at desc,p.display_name;
end $$;
revoke all on function public.dx_list_blocked_users() from public,anon,authenticated;
grant execute on function public.dx_list_blocked_users() to authenticated;

alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v57;
revoke all on function dx_private.dx_platform_release_status_v57() from public,anon,authenticated;
create function public.dx_platform_release_status() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  s jsonb:=dx_private.dx_platform_release_status_v57();
  ok boolean;
begin
  ok:=pg_catalog.has_function_privilege('authenticated','public.dx_remove_friendship(uuid)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_remove_friendship(uuid)','EXECUTE')
    and pg_catalog.has_function_privilege('authenticated','public.dx_get_friendship_state(uuid)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_get_friendship_state(uuid)','EXECUTE')
    and pg_catalog.has_function_privilege('authenticated','public.dx_list_blocked_users()','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_list_blocked_users()','EXECUTE');
  s:=pg_catalog.jsonb_set(s,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.57'::text),true);
  s:=pg_catalog.jsonb_set(s,'{migration_level}',pg_catalog.to_jsonb(44),true);
  s:=pg_catalog.jsonb_set(s,'{checks,social_graph_controls}',pg_catalog.to_jsonb(ok),true);
  return pg_catalog.jsonb_set(s,'{ready}',pg_catalog.to_jsonb(ok and coalesce((s->>'ready')::boolean,false)),true);
end $$;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
commit;
