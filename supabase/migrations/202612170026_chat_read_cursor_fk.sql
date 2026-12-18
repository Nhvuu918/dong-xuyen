-- Enforce that a read cursor can only reference a message in the same conversation.
-- This prevents corrupt or cross-room cursor IDs from silently changing unread counts.
begin;

create unique index dx_messages_conversation_id_id_uidx
  on public.dx_messages(conversation_id,id);

alter table public.dx_conversation_members
  add constraint dx_conversation_members_read_cursor_fk
  foreign key (conversation_id,last_read_message_id)
  references public.dx_messages(conversation_id,id)
  on delete no action
  not valid;

alter table public.dx_conversation_members
  validate constraint dx_conversation_members_read_cursor_fk;

-- Keep the established release contract intact, but move its implementation into
-- the private schema so the public RPC can add the new cursor-integrity gate.
alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v38;
revoke all on function dx_private.dx_platform_release_status_v38() from public,anon,authenticated;

create or replace function public.dx_platform_release_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_status jsonb;
  v_cursor_fk_ok boolean;
  v_ready boolean;
begin
  v_status := dx_private.dx_platform_release_status_v38();

  select exists(
    select 1
    from pg_catalog.pg_constraint c
    where c.conname='dx_conversation_members_read_cursor_fk'
      and c.conrelid='public.dx_conversation_members'::regclass
      and c.confrelid='public.dx_messages'::regclass
      and c.contype='f'
      and c.convalidated
  ) into v_cursor_fk_ok;

  v_ready := coalesce((v_status->>'ready')::boolean,false) and v_cursor_fk_ok;
  v_status := pg_catalog.jsonb_set(v_status,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.39'::text),true);
  v_status := pg_catalog.jsonb_set(v_status,'{migration_level}',pg_catalog.to_jsonb(26),true);
  v_status := pg_catalog.jsonb_set(v_status,'{ready}',pg_catalog.to_jsonb(v_ready),true);
  v_status := pg_catalog.jsonb_set(v_status,'{checks,read_cursor_foreign_key}',pg_catalog.to_jsonb(v_cursor_fk_ok),true);
  return v_status;
end;
$$;

revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
comment on function public.dx_platform_release_status() is
  'Returns sanitized aggregate release readiness, including a validated same-conversation foreign key for message read cursors.';

commit;
