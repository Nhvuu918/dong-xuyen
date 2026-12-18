-- Iteration 51: immutable, privacy-minimized audit trail for the two equal Admin seats.
-- Admin assignment is bootstrapped separately by a one-time operator-run SQL script.
begin;

create table dx_private.dx_admin_audit_events (
  id bigint generated always as identity primary key,
  actor_user_id uuid not null references auth.users(id) on delete restrict,
  actor_slot smallint not null check (actor_slot in (1,2)),
  action text not null check (char_length(action) between 1 and 120),
  target_table text not null check (char_length(target_table) between 1 and 120),
  target_key text not null default 'unknown' check (char_length(target_key) between 1 and 200),
  transaction_id bigint not null,
  created_at timestamptz not null default now()
);

alter table dx_private.dx_admin_audit_events enable row level security;
alter table dx_private.dx_admin_audit_events force row level security;
revoke all on table dx_private.dx_admin_audit_events from public, anon, authenticated;
revoke all on sequence dx_private.dx_admin_audit_events_id_seq from public, anon, authenticated;
create index dx_admin_audit_events_created_idx on dx_private.dx_admin_audit_events(id desc);

create or replace function dx_private.dx_admin_audit_capture()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_slot smallint;
  v_row jsonb;
  v_target_key text;
begin
  if v_actor is null or not dx_private.dx_actor_active() then return null; end if;
  select a.slot into v_slot
  from dx_private.admin_slots a
  where a.user_id=v_actor;
  if not found then return null; end if;

  if tg_op='DELETE' then v_row:=pg_catalog.to_jsonb(old);
  else v_row:=pg_catalog.to_jsonb(new);
  end if;

  v_target_key:=left(coalesce(
    v_row->>'id',v_row->>'user_id',v_row->>'product_id',v_row->>'campaign_key',
    v_row->>'code',v_row->>'slug',v_row->>'key',v_row->>'conversation_id','unknown'
  ),200);

  insert into dx_private.dx_admin_audit_events(
    actor_user_id,actor_slot,action,target_table,target_key,transaction_id
  ) values (
    v_actor,v_slot,
    left(pg_catalog.lower(tg_table_schema||'.'||tg_table_name||':'||tg_op),120),
    left(tg_table_schema||'.'||tg_table_name,120),
    v_target_key,pg_catalog.txid_current()
  );
  return null;
end;
$$;
revoke all on function dx_private.dx_admin_audit_capture() from public,anon,authenticated;

create or replace function dx_private.dx_reject_admin_audit_mutation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  raise exception 'admin audit events are append-only' using errcode='55000';
end;
$$;
revoke all on function dx_private.dx_reject_admin_audit_mutation() from public,anon,authenticated;

create trigger dx_admin_audit_immutable_rows
  before update or delete on dx_private.dx_admin_audit_events
  for each row execute function dx_private.dx_reject_admin_audit_mutation();
create trigger dx_admin_audit_immutable_truncate
  before truncate on dx_private.dx_admin_audit_events
  for each statement execute function dx_private.dx_reject_admin_audit_mutation();

-- Only metadata and stable identifiers are recorded; content, message bodies,
-- email addresses, moderation details and payment/coin values are never copied.
do $$
declare
  v_table text;
  v_trigger text;
  v_tables text[]:=array[
    'public.site_public_content',
    'dx_private.cms_drafts',
    'dx_private.media_assets',
    'public.dx_map_places',
    'public.dx_map_events',
    'public.dx_game_catalog',
    'public.dx_store_categories',
    'public.dx_store_products',
    'public.dx_store_promotions',
    'public.dx_community_reports',
    'dx_private.dx_notification_campaigns'
  ];
begin
  foreach v_table in array v_tables loop
    if pg_catalog.to_regclass(v_table) is null then
      raise exception 'required Admin audit target is missing: %',v_table;
    end if;
    v_trigger:='dx_admin_audit_'||replace(v_table,'.','_');
    execute pg_catalog.format('drop trigger if exists %I on %s',v_trigger,v_table::regclass);
    execute pg_catalog.format(
      'create trigger %I after insert or update or delete on %s for each row execute function dx_private.dx_admin_audit_capture()',
      v_trigger,v_table::regclass
    );
  end loop;
end;
$$;

create or replace function public.dx_admin_audit_list(
  p_before_id bigint default null,
  p_limit integer default 50
)
returns table(
  id bigint,
  actor_user_id uuid,
  actor_slot smallint,
  action text,
  target_table text,
  target_key text,
  transaction_id bigint,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active()
    or not exists(select 1 from dx_private.admin_slots a where a.user_id=auth.uid()) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return query
  select e.id,e.actor_user_id,e.actor_slot,e.action,e.target_table,e.target_key,e.transaction_id,e.created_at
  from dx_private.dx_admin_audit_events e
  where p_before_id is null or e.id<p_before_id
  order by e.id desc
  limit greatest(1,least(coalesce(p_limit,50),100));
end;
$$;
revoke all on function public.dx_admin_audit_list(bigint,integer) from public,anon,authenticated;
grant execute on function public.dx_admin_audit_list(bigint,integer) to authenticated;

-- Extend the release gate without dropping the previously accumulated checks.
alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v50;
revoke all on function dx_private.dx_platform_release_status_v50() from public,anon,authenticated;

create or replace function public.dx_platform_release_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_status jsonb;
  v_table_ok boolean;
  v_triggers_ok boolean;
  v_rpc_ok boolean;
  v_immutable_ok boolean;
  v_ready boolean;
begin
  v_status:=dx_private.dx_platform_release_status_v50();

  v_table_ok:=pg_catalog.to_regclass('dx_private.dx_admin_audit_events') is not null
    and exists(select 1 from pg_catalog.pg_class c where c.oid='dx_private.dx_admin_audit_events'::regclass
      and c.relrowsecurity and c.relforcerowsecurity)
    and not pg_catalog.has_table_privilege('anon','dx_private.dx_admin_audit_events','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    and not pg_catalog.has_table_privilege('authenticated','dx_private.dx_admin_audit_events','SELECT,INSERT,UPDATE,DELETE,TRUNCATE');

  select pg_catalog.count(*)=11 into v_triggers_ok
  from pg_catalog.pg_trigger t
  join pg_catalog.pg_class c on c.oid=t.tgrelid
  join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  where not t.tgisinternal and t.tgenabled<>'D'
    and (t.tgname like 'dx_admin_audit_public_%' or t.tgname like 'dx_admin_audit_dx_private_%');

  v_immutable_ok:=exists(select 1 from pg_catalog.pg_trigger t
      where t.tgrelid='dx_private.dx_admin_audit_events'::regclass
        and t.tgname='dx_admin_audit_immutable_rows' and not t.tgisinternal and t.tgenabled<>'D')
    and exists(select 1 from pg_catalog.pg_trigger t
      where t.tgrelid='dx_private.dx_admin_audit_events'::regclass
        and t.tgname='dx_admin_audit_immutable_truncate' and not t.tgisinternal and t.tgenabled<>'D');

  v_rpc_ok:=pg_catalog.has_function_privilege('authenticated','public.dx_admin_audit_list(bigint,integer)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_admin_audit_list(bigint,integer)','EXECUTE')
    and coalesce((select pg_catalog.strpos(pg_catalog.lower(p.prosrc),'admin_slots')>0
      from pg_catalog.pg_proc p where p.oid='public.dx_admin_audit_list(bigint,integer)'::regprocedure),false);

  v_ready:=coalesce((v_status->>'ready')::boolean,false)
    and v_table_ok and v_triggers_ok and v_immutable_ok and v_rpc_ok;
  v_status:=pg_catalog.jsonb_set(v_status,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.50'::text),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{migration_level}',pg_catalog.to_jsonb(37),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{ready}',pg_catalog.to_jsonb(v_ready),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{checks,admin_audit_table}',pg_catalog.to_jsonb(v_table_ok),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{checks,admin_audit_triggers}',pg_catalog.to_jsonb(v_triggers_ok),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{checks,admin_audit_immutable}',pg_catalog.to_jsonb(v_immutable_ok),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{checks,admin_audit_rpc}',pg_catalog.to_jsonb(v_rpc_ok),true);
  return v_status;
end;
$$;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
comment on function public.dx_platform_release_status() is
  'Sanitized release readiness including immutable two-Admin audit events and the admin-only audit reader.';

commit;
