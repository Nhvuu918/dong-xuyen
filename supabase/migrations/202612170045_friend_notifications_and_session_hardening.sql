-- Iteration 59: serialize friend requests/responses with block/unblock and route friend notifications through dx_notification_enqueue.
begin;

create or replace function public.dx_send_friend_request(p_other_user uuid)
returns text language plpgsql security definer set search_path='' as $$
declare
  v_actor uuid:=auth.uid();
  v_low uuid;
  v_high uuid;
  v_status text;
  v_requested uuid;
  v_bucket text:=pg_catalog.to_char(clock_timestamp() at time zone 'UTC','YYYYMMDDHH24MI');
begin
  if v_actor is null or not dx_private.dx_actor_active() or p_other_user is null or p_other_user=v_actor then
    raise exception 'invalid recipient' using errcode='42501';
  end if;
  v_low:=least(v_actor,p_other_user);
  v_high:=greatest(v_actor,p_other_user);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('dx:block:'||v_low::text||':'||v_high::text,0));
  if not dx_private.dx_user_is_active(p_other_user) or dx_private.dx_are_blocked(v_actor,p_other_user) then
    raise exception 'invalid recipient' using errcode='42501';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_low::text||':'||v_high::text,0));
  select status,requested_by into v_status,v_requested from public.dx_friendships where user_low=v_low and user_high=v_high for update;
  if v_status='accepted' then return 'accepted'; end if;
  if v_status='pending' and v_requested<>v_actor then
    update public.dx_friendships set status='accepted',updated_at=now() where user_low=v_low and user_high=v_high;
    perform dx_private.dx_notification_enqueue(
      p_other_user,v_actor,'friend_accepted',null,'{}'::jsonb,
      'friend-accepted:'||v_actor::text||':'||p_other_user::text||':'||v_bucket
    );
    return 'accepted';
  elsif v_status='pending' then
    return 'pending';
  end if;
  insert into public.dx_friendships(user_low,user_high,requested_by,status) values(v_low,v_high,v_actor,'pending')
  on conflict(user_low,user_high) do update set requested_by=excluded.requested_by,status='pending',updated_at=now();
  perform dx_private.dx_notification_enqueue(
    p_other_user,v_actor,'friend_request',null,'{}'::jsonb,
    'friend-request:'||v_actor::text||':'||p_other_user::text||':'||v_bucket
  );
  return 'pending';
end $$;
revoke all on function public.dx_send_friend_request(uuid) from public,anon,authenticated;
grant execute on function public.dx_send_friend_request(uuid) to authenticated;

create or replace function public.dx_respond_friend_request(p_other_user uuid,p_accept boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  v_actor uuid:=auth.uid();
  v_low uuid;
  v_high uuid;
  v_bucket text:=pg_catalog.to_char(clock_timestamp() at time zone 'UTC','YYYYMMDDHH24MI');
begin
  if v_actor is null or not dx_private.dx_actor_active() or p_other_user is null or p_other_user=v_actor or p_accept is null then
    raise exception 'forbidden' using errcode='42501';
  end if;
  v_low:=least(v_actor,p_other_user);
  v_high:=greatest(v_actor,p_other_user);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('dx:block:'||v_low::text||':'||v_high::text,0));
  if dx_private.dx_are_blocked(v_actor,p_other_user) or (p_accept and not dx_private.dx_user_is_active(p_other_user)) then
    return false;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_low::text||':'||v_high::text,0));
  update public.dx_friendships set status=case when p_accept then 'accepted' else 'rejected' end,updated_at=now()
  where user_low=v_low and user_high=v_high and requested_by=p_other_user and status='pending';
  if not found then return false; end if;
  if p_accept then
    perform dx_private.dx_notification_enqueue(
      p_other_user,v_actor,'friend_accepted',null,'{}'::jsonb,
      'friend-accepted:'||v_actor::text||':'||p_other_user::text||':'||v_bucket
    );
  end if;
  return true;
end $$;
revoke all on function public.dx_respond_friend_request(uuid,boolean) from public,anon,authenticated;
grant execute on function public.dx_respond_friend_request(uuid,boolean) to authenticated;

alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v58;
revoke all on function dx_private.dx_platform_release_status_v58() from public,anon,authenticated;
create function public.dx_platform_release_status() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  s jsonb:=dx_private.dx_platform_release_status_v58();
  v_send_src text;
  v_resp_src text;
  ok boolean;
begin
  select pg_catalog.lower(p.prosrc) into v_send_src from pg_catalog.pg_proc p
    where p.oid='public.dx_send_friend_request(uuid)'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_resp_src from pg_catalog.pg_proc p
    where p.oid='public.dx_respond_friend_request(uuid,boolean)'::regprocedure;
  ok:=coalesce(position('dx:block:' in v_send_src)>0,false)
    and coalesce(position('dx_notification_enqueue' in v_send_src)>0,false)
    and coalesce(position('dx:block:' in v_resp_src)>0,false)
    and coalesce(position('dx_notification_enqueue' in v_resp_src)>0,false)
    and pg_catalog.has_function_privilege('authenticated','public.dx_send_friend_request(uuid)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_send_friend_request(uuid)','EXECUTE')
    and pg_catalog.has_function_privilege('authenticated','public.dx_respond_friend_request(uuid,boolean)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_respond_friend_request(uuid,boolean)','EXECUTE');
  s:=pg_catalog.jsonb_set(s,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.58'::text),true);
  s:=pg_catalog.jsonb_set(s,'{migration_level}',pg_catalog.to_jsonb(45),true);
  s:=pg_catalog.jsonb_set(s,'{checks,friend_notification_hardening}',pg_catalog.to_jsonb(ok),true);
  return pg_catalog.jsonb_set(s,'{ready}',pg_catalog.to_jsonb(ok and coalesce((s->>'ready')::boolean,false)),true);
end $$;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
commit;
