-- Roll back Iteration 59 friend request hardening; existing friendship rows and notifications are preserved.
begin;
drop function if exists public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_v58() rename to dx_platform_release_status;
alter function dx_private.dx_platform_release_status() set schema public;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;

create or replace function public.dx_send_friend_request(p_other_user uuid)
returns text language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid(); v_low uuid; v_high uuid; v_status text; v_requested uuid;
begin
  if v_actor is null or not dx_private.dx_actor_active() or not dx_private.dx_user_is_active(p_other_user) or p_other_user=v_actor
    or dx_private.dx_are_blocked(v_actor,p_other_user) then raise exception 'invalid recipient' using errcode='42501'; end if;
  v_low:=least(v_actor,p_other_user); v_high:=greatest(v_actor,p_other_user);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_low::text||':'||v_high::text,0));
  select status,requested_by into v_status,v_requested from public.dx_friendships where user_low=v_low and user_high=v_high for update;
  if v_status='accepted' then return 'accepted'; end if;
  if v_status='pending' and v_requested<>v_actor then
    update public.dx_friendships set status='accepted',updated_at=now() where user_low=v_low and user_high=v_high;
    insert into public.dx_notifications(user_id,actor_id,kind,payload) values(p_other_user,v_actor,'friend_accepted','{}'::jsonb);
    return 'accepted';
  elsif v_status='pending' then return 'pending'; end if;
  insert into public.dx_friendships(user_low,user_high,requested_by,status) values(v_low,v_high,v_actor,'pending')
  on conflict(user_low,user_high) do update set requested_by=excluded.requested_by,status='pending',updated_at=now();
  insert into public.dx_notifications(user_id,actor_id,kind,payload) values(p_other_user,v_actor,'friend_request','{}'::jsonb);
  return 'pending';
end $$;
revoke all on function public.dx_send_friend_request(uuid) from public,anon,authenticated;
grant execute on function public.dx_send_friend_request(uuid) to authenticated;

create or replace function public.dx_respond_friend_request(p_other_user uuid,p_accept boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid(); v_low uuid; v_high uuid;
begin
  if v_actor is null or not dx_private.dx_actor_active() or p_other_user is null or p_accept is null then raise exception 'forbidden' using errcode='42501'; end if;
  v_low:=least(v_actor,p_other_user); v_high:=greatest(v_actor,p_other_user);
  update public.dx_friendships set status=case when p_accept then 'accepted' else 'rejected' end,updated_at=now()
  where user_low=v_low and user_high=v_high and requested_by=p_other_user and status='pending';
  if not found then return false; end if;
  if p_accept then insert into public.dx_notifications(user_id,actor_id,kind,payload) values(p_other_user,v_actor,'friend_accepted','{}'::jsonb); end if;
  return true;
end $$;
revoke all on function public.dx_respond_friend_request(uuid,boolean) from public,anon,authenticated;
grant execute on function public.dx_respond_friend_request(uuid,boolean) to authenticated;
commit;
