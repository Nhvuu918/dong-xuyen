-- Roll back Iteration 50 only after application release 3.0.0-alpha.48 is restored.
-- Existing notifications and per-conversation notification settings are preserved.
begin;

drop function if exists public.dx_admin_broadcast_notification(text,text,text);

-- Restore the pre-Iteration-50 chat send body (without the preference-gate lock ordering requirement).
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
revoke all on function public.dx_send_message_idempotent(uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.dx_send_message_idempotent(uuid,text,uuid,uuid) to authenticated;
drop function if exists public.dx_notification_center_search(text,boolean,date,date,integer,timestamptz,uuid);
drop function if exists public.dx_notification_preferences_set(jsonb);
drop function if exists public.dx_notification_preferences_get();
drop trigger if exists dx_notification_preference_gate on public.dx_notifications;
drop function if exists dx_private.dx_notification_preference_gate();
drop table if exists dx_private.dx_notification_campaigns;
drop table if exists dx_private.dx_notification_preferences;

drop function if exists public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_v49() set schema public;
alter function public.dx_platform_release_status_v49() rename to dx_platform_release_status;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;

commit;
