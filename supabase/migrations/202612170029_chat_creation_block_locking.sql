-- Iteration 43: serialize direct-chat creation and group invitations with block/unblock.
-- Lock order is conversation/direct-key first, then the stable user-pair block lock.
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

  v_key:=least(v_actor,p_other_user)::text||':'||greatest(v_actor,p_other_user)::text;
  -- The direct-key lock serializes creation; the conversation row is locked
  -- before the block-pair lock to match the send RPC's global lock order.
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

  if v_id is null then
    raise exception 'conversation unavailable' using errcode='42501';
  end if;

  -- Serialize creation/reactivation with block and unblock. The check occurs
  -- only after both locks are held, so a concurrent block cannot be bypassed.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'dx:block:'||least(v_actor,p_other_user)::text||':'||greatest(v_actor,p_other_user)::text,0
    )
  );
  if dx_private.dx_are_blocked(v_actor,p_other_user) then
    raise exception 'messaging unavailable' using errcode='42501';
  end if;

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

  -- Match block/unblock's pair lock before checking authorization and writing
  -- membership, preventing a concurrent block from racing a group invitation.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'dx:block:'||least(v_actor,p_user_id)::text||':'||greatest(v_actor,p_user_id)::text,0
    )
  );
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

-- Preserve the Iteration 42 readiness function and add a fail-closed race gate.
alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v42;
revoke all on function dx_private.dx_platform_release_status_v42() from public,anon,authenticated;

create or replace function public.dx_platform_release_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_status jsonb;
  v_start_source text;
  v_group_source text;
  v_start_lock_ok boolean;
  v_group_lock_ok boolean;
  v_lock_ok boolean;
  v_ready boolean;
begin
  v_status := dx_private.dx_platform_release_status_v42();

  select pg_catalog.lower(p.prosrc) into v_start_source
  from pg_catalog.pg_proc p
  where p.oid='public.dx_start_direct(uuid)'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_group_source
  from pg_catalog.pg_proc p
  where p.oid='public.dx_add_group_member(uuid,uuid)'::regprocedure;

  v_start_lock_ok :=
    coalesce(position('pg_advisory_xact_lock' in v_start_source)>0,false)
    and coalesce(position('dx:block:' in v_start_source)>0,false)
    and coalesce(position('dx:block:' in v_start_source)<position('dx_are_blocked' in v_start_source),false);
  v_group_lock_ok :=
    coalesce(position('pg_advisory_xact_lock' in v_group_source)>0,false)
    and coalesce(position('dx:block:' in v_group_source)>0,false)
    and coalesce(position('dx:block:' in v_group_source)<position('dx_are_blocked' in v_group_source),false);
  v_lock_ok := v_start_lock_ok and v_group_lock_ok;
  v_ready := coalesce((v_status->>'ready')::boolean,false) and v_lock_ok;

  v_status := pg_catalog.jsonb_set(v_status,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.42'::text),true);
  v_status := pg_catalog.jsonb_set(v_status,'{migration_level}',pg_catalog.to_jsonb(29),true);
  v_status := pg_catalog.jsonb_set(v_status,'{ready}',pg_catalog.to_jsonb(v_ready),true);
  v_status := pg_catalog.jsonb_set(v_status,'{checks,chat_creation_block_locking}',pg_catalog.to_jsonb(v_lock_ok),true);
  return v_status;
end;
$$;

revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
comment on function public.dx_platform_release_status() is
  'Returns sanitized release readiness, including serialized chat creation and block authorization.';

commit;
