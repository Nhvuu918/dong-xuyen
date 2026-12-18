-- Iteration 42: serialize chat authorization against membership, archive and block changes.
-- The conversation row is the first lock for every send; membership changes already lock it first.
-- Direct-message block/unblock RPCs share a stable pair advisory lock with the send RPC.
begin;

create or replace function public.dx_send_message_idempotent(
  p_conversation_id uuid,
  p_body text,
  p_reply_to uuid,
  p_client_message_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_kind text;
  v_id uuid;
  v_peer uuid;
  v_active_members integer;
  v_existing record;
begin
  if v_actor is null
    or not dx_private.dx_actor_active()
    or p_client_message_id is null
    or p_body is null
    or char_length(btrim(p_body)) not between 1 and 4000 then
    raise exception 'invalid message' using errcode='22023';
  end if;

  -- Serialize sends with leave/archive/group-membership changes. This also
  -- prevents a SHARE-to-UPDATE lock upgrade deadlock on last_message_at.
  select c.kind into v_kind
  from public.dx_conversations c
  where c.id=p_conversation_id and c.archived_at is null
  for update;

  if v_kind is null then
    raise exception 'conversation unavailable' using errcode='42501';
  end if;

  -- Hold the sender membership stable until the message transaction commits.
  perform m.user_id
  from public.dx_conversation_members m
  where m.conversation_id=p_conversation_id
    and m.user_id=v_actor
    and m.left_at is null
  for share;

  if not found then
    raise exception 'conversation unavailable' using errcode='42501';
  end if;

  if v_kind='direct' then
    select count(*)::integer into v_active_members
    from public.dx_conversation_members m
    where m.conversation_id=p_conversation_id and m.left_at is null;

    select m.user_id into v_peer
    from public.dx_conversation_members m
    where m.conversation_id=p_conversation_id
      and m.user_id<>v_actor and m.left_at is null
    order by m.joined_at
    limit 1;

    if v_active_members<>2 or v_peer is null then
      raise exception 'conversation unavailable' using errcode='42501';
    end if;

    -- Same pair lock is taken by block/unblock. A block therefore commits
    -- either before this authorization check or after this message send.
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(
        'dx:block:'||least(v_actor,v_peer)::text||':'||greatest(v_actor,v_peer)::text,0
      )
    );

  end if;

  -- Serialize concurrent retries using the same actor-scoped client key.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_actor::text||':message:'||p_client_message_id::text,0)
  );

  select m.id,m.conversation_id,m.body,m.reply_to
    into v_existing
  from public.dx_messages m
  where m.sender_id=v_actor and m.client_message_id=p_client_message_id
  for update;

  if found then
    if v_existing.conversation_id<>p_conversation_id
      or v_existing.body<>btrim(p_body)
      or v_existing.reply_to is distinct from p_reply_to then
      raise exception 'idempotency key reused with different message content' using errcode='22023';
    end if;
    return v_existing.id;
  end if;

  -- A replay of an already committed send remains recoverable even if a block
  -- was applied afterwards; this branch never creates a new message.
  if v_kind='direct' and dx_private.dx_are_blocked(v_actor,v_peer) then
    raise exception 'messaging unavailable' using errcode='42501';
  end if;

  if p_reply_to is not null and not exists(
    select 1 from public.dx_messages r
    where r.id=p_reply_to and r.conversation_id=p_conversation_id
  ) then
    raise exception 'invalid reply target' using errcode='22023';
  end if;

  insert into public.dx_messages(
    conversation_id,sender_id,body,reply_to,client_message_id
  )
  values(
    p_conversation_id,v_actor,btrim(p_body),p_reply_to,p_client_message_id
  )
  returning id into v_id;

  update public.dx_conversations
    set last_message_at=now()
  where id=p_conversation_id;

  insert into public.dx_notifications(user_id,actor_id,kind,entity_id,payload)
  select m.user_id,v_actor,'message',p_conversation_id,jsonb_build_object('message_id',v_id)
  from public.dx_conversation_members m
  where m.conversation_id=p_conversation_id
    and m.user_id<>v_actor
    and m.left_at is null
    and m.notifications_enabled;

  return v_id;
end;
$$;

create or replace function public.dx_block_user(p_other_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active()
    or p_other_user=auth.uid() or not dx_private.dx_user_is_active(p_other_user) then
    raise exception 'invalid user' using errcode='22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'dx:block:'||least(auth.uid(),p_other_user)::text||':'||greatest(auth.uid(),p_other_user)::text,0
    )
  );

  insert into dx_private.user_blocks(blocker_id,blocked_id)
  values(auth.uid(),p_other_user) on conflict do nothing;
  delete from public.dx_friendships
  where user_low=least(auth.uid(),p_other_user)
    and user_high=greatest(auth.uid(),p_other_user);
  return true;
end;
$$;

create or replace function public.dx_unblock_user(p_other_user uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then
    raise exception 'forbidden' using errcode='42501';
  end if;

  if p_other_user is not null and p_other_user<>auth.uid() then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(
        'dx:block:'||least(auth.uid(),p_other_user)::text||':'||greatest(auth.uid(),p_other_user)::text,0
      )
    );
  end if;

  delete from dx_private.user_blocks
  where blocker_id=auth.uid() and blocked_id=p_other_user;
  return found;
end;
$$;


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

create or replace function public.dx_leave_conversation(p_conversation_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid:=auth.uid();
  v_kind text;
  v_role text;
  v_next uuid;
begin
  if v_actor is null or not dx_private.dx_actor_active() then
    raise exception 'forbidden' using errcode='42501';
  end if;

  select c.kind into v_kind
  from public.dx_conversations c
  where c.id=p_conversation_id
  for update;
  if not found then return false; end if;

  select m.role into v_role
  from public.dx_conversation_members m
  where m.conversation_id=p_conversation_id and m.user_id=v_actor and m.left_at is null
  for update;
  if not found then return false; end if;
  if v_kind='system' then
    raise exception 'cannot leave the system hall' using errcode='42501';
  end if;

  if v_role='owner' then
    select m.user_id into v_next
    from public.dx_conversation_members m
    where m.conversation_id=p_conversation_id and m.user_id<>v_actor and m.left_at is null
    order by m.joined_at
    limit 1
    for update;
    if v_next is not null then
      update public.dx_conversation_members set role='owner'
      where conversation_id=p_conversation_id and user_id=v_next;
    else
      update public.dx_conversations set archived_at=now() where id=p_conversation_id;
    end if;
  end if;

  update public.dx_conversation_members set left_at=now()
  where conversation_id=p_conversation_id and user_id=v_actor;
  return true;
end;
$$;

create or replace function public.dx_remove_group_member(p_conversation_id uuid,p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_actor_role text;
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then
    raise exception 'forbidden' using errcode='42501';
  end if;

  select c.kind into v_kind
  from public.dx_conversations c
  where c.id=p_conversation_id and c.archived_at is null
  for update;
  if v_kind is distinct from 'group' then
    raise exception 'group admin required' using errcode='42501';
  end if;

  select m.role into v_actor_role
  from public.dx_conversation_members m
  where m.conversation_id=p_conversation_id and m.user_id=auth.uid() and m.left_at is null
  for update;
  if v_actor_role is null or v_actor_role not in ('owner','admin') or p_user_id=auth.uid() then
    raise exception 'group admin required' using errcode='42501';
  end if;

  update public.dx_conversation_members set left_at=now()
  where conversation_id=p_conversation_id and user_id=p_user_id
    and left_at is null and role<>'owner';
  return found;
end;
$$;

create or replace function public.dx_set_conversation_notifications(p_conversation_id uuid,p_enabled boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conversation_id uuid;
  v_actor uuid:=auth.uid();
begin
  if v_actor is null or not dx_private.dx_actor_active() then
    raise exception 'forbidden' using errcode='42501';
  end if;

  select c.id into v_conversation_id
  from public.dx_conversations c
  where c.id=p_conversation_id and c.archived_at is null
  for update;
  if not found then return false; end if;

  update public.dx_conversation_members
  set notifications_enabled=p_enabled
  where conversation_id=v_conversation_id and user_id=v_actor and left_at is null;
  return found;
end;
$$;

revoke all on function public.dx_send_message_idempotent(uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.dx_send_message_idempotent(uuid,text,uuid,uuid) to authenticated;
revoke all on function public.dx_block_user(uuid) from public,anon,authenticated;
grant execute on function public.dx_block_user(uuid) to authenticated;
revoke all on function public.dx_unblock_user(uuid) from public,anon,authenticated;
grant execute on function public.dx_unblock_user(uuid) to authenticated;
revoke all on function public.dx_start_direct(uuid) from public,anon,authenticated;
grant execute on function public.dx_start_direct(uuid) to authenticated;
revoke all on function public.dx_add_group_member(uuid,uuid) from public,anon,authenticated;
grant execute on function public.dx_add_group_member(uuid,uuid) to authenticated;
revoke all on function public.dx_leave_conversation(uuid) from public,anon,authenticated;
grant execute on function public.dx_leave_conversation(uuid) to authenticated;
revoke all on function public.dx_remove_group_member(uuid,uuid) from public,anon,authenticated;
grant execute on function public.dx_remove_group_member(uuid,uuid) to authenticated;
revoke all on function public.dx_set_conversation_notifications(uuid,boolean) from public,anon,authenticated;
grant execute on function public.dx_set_conversation_notifications(uuid,boolean) to authenticated;

-- Preserve the previous readiness contract and fail closed if the lock protocol drifts.
alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v40;
revoke all on function dx_private.dx_platform_release_status_v40() from public,anon,authenticated;

create or replace function public.dx_platform_release_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_status jsonb;
  v_send_source text;
  v_block_source text;
  v_unblock_source text;
  v_membership_locks_ok boolean;
  v_lock_ok boolean;
  v_ready boolean;
begin
  v_status := dx_private.dx_platform_release_status_v40();

  select pg_catalog.lower(p.prosrc) into v_send_source
  from pg_catalog.pg_proc p
  where p.oid='public.dx_send_message_idempotent(uuid,text,uuid,uuid)'::regprocedure;

  select pg_catalog.lower(p.prosrc) into v_block_source
  from pg_catalog.pg_proc p
  where p.oid='public.dx_block_user(uuid)'::regprocedure;

  select pg_catalog.lower(p.prosrc) into v_unblock_source
  from pg_catalog.pg_proc p
  where p.oid='public.dx_unblock_user(uuid)'::regprocedure;

  select count(*)=5 and coalesce(pg_catalog.bool_and(position('for update' in pg_catalog.lower(p.prosrc))>0),false)
  into v_membership_locks_ok
  from pg_catalog.pg_proc p
  where p.oid in (
    'public.dx_start_direct(uuid)'::regprocedure,
    'public.dx_add_group_member(uuid,uuid)'::regprocedure,
    'public.dx_leave_conversation(uuid)'::regprocedure,
    'public.dx_remove_group_member(uuid,uuid)'::regprocedure,
    'public.dx_set_conversation_notifications(uuid,boolean)'::regprocedure
  );

  v_lock_ok :=
    coalesce(position('for update' in v_send_source)>0,false)
    and coalesce(position('for share' in v_send_source)>0,false)
    and coalesce(position('pg_advisory_xact_lock' in v_send_source)>0,false)
    and coalesce(position('dx:block:' in v_send_source)>0,false)
    and coalesce(position('pg_advisory_xact_lock' in v_block_source)>0,false)
    and coalesce(position('dx:block:' in v_block_source)>0,false)
    and coalesce(position('pg_advisory_xact_lock' in v_unblock_source)>0,false)
    and coalesce(position('dx:block:' in v_unblock_source)>0,false)
    and coalesce(v_membership_locks_ok,false);

  v_ready := coalesce((v_status->>'ready')::boolean,false) and v_lock_ok;
  v_status := pg_catalog.jsonb_set(v_status,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.41'::text),true);
  v_status := pg_catalog.jsonb_set(v_status,'{migration_level}',pg_catalog.to_jsonb(28),true);
  v_status := pg_catalog.jsonb_set(v_status,'{ready}',pg_catalog.to_jsonb(v_ready),true);
  v_status := pg_catalog.jsonb_set(v_status,'{checks,chat_send_authorization_locking}',pg_catalog.to_jsonb(v_lock_ok),true);
  return v_status;
end;
$$;

revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
comment on function public.dx_platform_release_status() is
  'Returns sanitized release readiness, including serialized chat membership and block authorization.';

commit;
