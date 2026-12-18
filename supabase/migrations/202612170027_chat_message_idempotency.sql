-- Iteration 41: make chat message submission idempotent across retries.
-- Existing message rows receive opaque client IDs; message content and history remain unchanged.
begin;

alter table public.dx_messages
  add column client_message_id uuid not null default pg_catalog.gen_random_uuid();

create unique index dx_messages_sender_client_message_uidx
  on public.dx_messages(sender_id,client_message_id);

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
  v_existing record;
begin
  if v_actor is null
    or not dx_private.dx_actor_active()
    or p_client_message_id is null
    or p_body is null
    or char_length(btrim(p_body)) not between 1 and 4000 then
    raise exception 'invalid message' using errcode='22023';
  end if;

  select c.kind into v_kind
  from public.dx_conversations c
  join public.dx_conversation_members m on m.conversation_id=c.id
  where c.id=p_conversation_id
    and m.user_id=v_actor
    and m.left_at is null
    and c.archived_at is null;

  if v_kind is null then
    raise exception 'conversation unavailable' using errcode='42501';
  end if;

  if v_kind='direct'
    and (select count(*) from public.dx_conversation_members m
         where m.conversation_id=p_conversation_id and m.left_at is null)<>2 then
    raise exception 'conversation unavailable' using errcode='42501';
  end if;

  if v_kind='direct'
    and exists(
      select 1 from public.dx_conversation_members m
      where m.conversation_id=p_conversation_id
        and m.user_id<>v_actor
        and m.left_at is null
        and dx_private.dx_are_blocked(v_actor,m.user_id)
    ) then
    raise exception 'messaging unavailable' using errcode='42501';
  end if;

  -- Serialize concurrent retries using the same actor-scoped key.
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

revoke all on function public.dx_send_message_idempotent(uuid,text,uuid,uuid)
  from public,anon,authenticated;
grant execute on function public.dx_send_message_idempotent(uuid,text,uuid,uuid)
  to authenticated;
revoke all on function public.dx_send_message(uuid,text,uuid)
  from public,anon,authenticated;

-- Preserve the prior release contract and add an explicit idempotency readiness gate.
alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v39;
revoke all on function dx_private.dx_platform_release_status_v39() from public,anon,authenticated;

create or replace function public.dx_platform_release_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_status jsonb;
  v_column_ok boolean;
  v_index_ok boolean;
  v_idempotency_ok boolean;
  v_ready boolean;
begin
  v_status := dx_private.dx_platform_release_status_v39();

  select exists(
    select 1 from pg_catalog.pg_attribute a
    where a.attrelid='public.dx_messages'::regclass
      and a.attname='client_message_id'
      and a.attnotnull
      and not a.attisdropped
  ) into v_column_ok;

  select exists(
    select 1 from pg_catalog.pg_indexes i
    where i.schemaname='public'
      and i.tablename='dx_messages'
      and i.indexname='dx_messages_sender_client_message_uidx'
      and i.indexdef ilike '%CREATE UNIQUE INDEX%'
      and i.indexdef ilike '%(sender_id, client_message_id)%'
  ) into v_index_ok;

  v_idempotency_ok := v_column_ok and v_index_ok;
  v_ready := coalesce((v_status->>'ready')::boolean,false) and v_idempotency_ok;

  v_status := pg_catalog.jsonb_set(v_status,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.40'::text),true);
  v_status := pg_catalog.jsonb_set(v_status,'{migration_level}',pg_catalog.to_jsonb(27),true);
  v_status := pg_catalog.jsonb_set(v_status,'{ready}',pg_catalog.to_jsonb(v_ready),true);
  v_status := pg_catalog.jsonb_set(v_status,'{checks,message_idempotency}',pg_catalog.to_jsonb(v_idempotency_ok),true);
  return v_status;
end;
$$;

revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
comment on function public.dx_platform_release_status() is
  'Returns sanitized aggregate release readiness, including idempotent chat message submission integrity.';

commit;
