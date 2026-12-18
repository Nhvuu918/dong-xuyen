-- Roll back Iteration 43 after deploying the alpha.41 application first.
-- Restores Iteration 42 direct-chat creation and group invitation behavior.
begin;

create or replace function public.dx_start_direct(p_other_user uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_key text;
  v_id uuid;
begin
  if v_actor is null or not dx_private.dx_actor_active()
    or not dx_private.dx_user_is_active(p_other_user) or p_other_user=v_actor then
    raise exception 'invalid participant' using errcode='42501';
  end if;
  if dx_private.dx_are_blocked(v_actor,p_other_user) then
    raise exception 'messaging unavailable' using errcode='42501';
  end if;

  v_key:=least(v_actor,p_other_user)::text||':'||greatest(v_actor,p_other_user)::text;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_key,0));

  insert into public.dx_conversations(kind,title,created_by,direct_key)
  values('direct','Trò chuyện',v_actor,v_key)
  on conflict(direct_key) do nothing
  returning id into v_id;

  if v_id is null then
    select c.id into v_id
    from public.dx_conversations c
    where c.direct_key=v_key
    for update;
  end if;

  -- The conversation lock is always acquired before membership upserts.
  insert into public.dx_conversation_members(conversation_id,user_id,role)
  values(v_id,v_actor,'member'),(v_id,p_other_user,'member')
  on conflict(conversation_id,user_id) do update set left_at=null;
  return v_id;
end;
$$;

create or replace function public.dx_add_group_member(p_conversation_id uuid,p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid:=auth.uid();
  v_kind text;
  v_role text;
begin
  if v_actor is null or not dx_private.dx_actor_active()
    or not dx_private.dx_user_is_active(p_user_id) then
    raise exception 'forbidden' using errcode='42501';
  end if;

  select c.kind into v_kind
  from public.dx_conversations c
  where c.id=p_conversation_id and c.archived_at is null
  for update;
  if v_kind is distinct from 'group' then
    raise exception 'group admin required' using errcode='42501';
  end if;

  select m.role into v_role
  from public.dx_conversation_members m
  where m.conversation_id=p_conversation_id and m.user_id=v_actor and m.left_at is null
  for update;
  if v_role is null or v_role not in ('owner','admin') then
    raise exception 'group admin required' using errcode='42501';
  end if;
  if dx_private.dx_are_blocked(v_actor,p_user_id) then
    raise exception 'blocked participant' using errcode='42501';
  end if;
  if not exists(select 1 from public.dx_conversation_members m
      where m.conversation_id=p_conversation_id and m.user_id=p_user_id and m.left_at is null)
    and (select count(*) from public.dx_conversation_members m
      where m.conversation_id=p_conversation_id and m.left_at is null)>=50 then
    raise exception 'group member limit reached' using errcode='54000';
  end if;

  insert into public.dx_conversation_members(conversation_id,user_id,role)
  values(p_conversation_id,p_user_id,'member')
  on conflict(conversation_id,user_id) do update set left_at=null;
  insert into public.dx_notifications(user_id,actor_id,kind,entity_id,payload)
  select p_user_id,v_actor,'group_invite',p_conversation_id,jsonb_build_object('title',c.title)
  from public.dx_conversations c where c.id=p_conversation_id;
  return true;
end;
$$;

revoke all on function public.dx_start_direct(uuid) from public,anon,authenticated;
grant execute on function public.dx_start_direct(uuid) to authenticated;
revoke all on function public.dx_add_group_member(uuid,uuid) from public,anon,authenticated;
grant execute on function public.dx_add_group_member(uuid,uuid) to authenticated;

alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v43;
revoke all on function dx_private.dx_platform_release_status_v43() from public,anon,authenticated;
alter function dx_private.dx_platform_release_status_v42() set schema public;
alter function public.dx_platform_release_status_v42() rename to dx_platform_release_status;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;

commit;
