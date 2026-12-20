-- Iteration 49 SQL acceptance: notification event delivery is transactional, private and deduplicated.
begin;
do $$
declare
  v_enqueue text;
  v_center text;
  v_mark_all text;
  v_status jsonb;
  v_trigger_count integer;
begin
  if not exists(select 1 from pg_catalog.pg_attribute a where a.attrelid='public.dx_notifications'::regclass
    and a.attname='dedupe_key' and a.atttypid='text'::regtype and not a.attisdropped) then
    raise exception 'notification dedupe key column is missing';
  end if;
  if not exists(select 1 from pg_catalog.pg_indexes i where i.schemaname='public'
    and i.indexname='dx_notifications_user_dedupe_uidx' and i.indexdef ilike '%unique%') then
    raise exception 'notification idempotency unique index is missing';
  end if;
  select pg_catalog.lower(p.prosrc) into v_enqueue from pg_catalog.pg_proc p
    where p.oid='dx_private.dx_notification_enqueue(uuid,uuid,text,uuid,jsonb,text)'::regprocedure;
  if position('dx_are_blocked' in v_enqueue)=0 or position('dx_user_is_active' in v_enqueue)=0
    or position('on conflict(user_id,dedupe_key)' in v_enqueue)=0 then
    raise exception 'notification enqueue must enforce actor privacy and deduplicate events';
  end if;
  select pg_catalog.lower(p.prosrc) into v_center from pg_catalog.pg_proc p
    where p.oid='public.dx_notification_center_get(integer,timestamptz,uuid)'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_mark_all from pg_catalog.pg_proc p
    where p.oid='public.dx_mark_all_notifications_read()'::regprocedure;
  if position('dx_private.dx_actor_active()' in v_center)=0 or position('unread_count' in v_center)=0
    or position('dx_are_blocked' in v_center)=0 or position('limit v_limit' in v_center)=0 then
    raise exception 'notification center must be active-session guarded, bounded and privacy-aware';
  end if;
  if position('user_id=auth.uid()' in v_mark_all)=0 or position('read_at is null' in v_mark_all)=0 then
    raise exception 'mark-all-read must update only the current user unread notifications';
  end if;
  select count(*) into v_trigger_count from pg_catalog.pg_trigger t
    where not t.tgisinternal and t.tgenabled<>'D' and t.tgname in (
      'dx_notifications_coin_transfer','dx_notifications_store_entitlement','dx_notifications_ttt_result',
      'dx_notifications_gomoku_result','dx_notifications_achievement_unlock'
    );
  if v_trigger_count<>5 then raise exception 'transactional notification event triggers are incomplete'; end if;
  if has_function_privilege('authenticated','dx_private.dx_notification_enqueue(uuid,uuid,text,uuid,jsonb,text)','EXECUTE')
    or has_function_privilege('anon','dx_private.dx_notification_enqueue(uuid,uuid,text,uuid,jsonb,text)','EXECUTE')
    or has_table_privilege('authenticated','public.dx_notifications','INSERT')
    or has_table_privilege('authenticated','public.dx_notifications','UPDATE')
    or has_table_privilege('authenticated','public.dx_notifications','DELETE') then
    raise exception 'notification table writes or internal enqueue helper are exposed';
  end if;
  if not has_function_privilege('authenticated','public.dx_notification_center_get(integer,timestamptz,uuid)','EXECUTE')
    or has_function_privilege('anon','public.dx_notification_center_get(integer,timestamptz,uuid)','EXECUTE')
    or not has_function_privilege('authenticated','public.dx_mark_all_notifications_read()','EXECUTE')
    or has_function_privilege('anon','public.dx_mark_all_notifications_read()','EXECUTE') then
    raise exception 'notification center RPC grants are not authenticated-only';
  end if;
  select public.dx_platform_release_status() into v_status;
  if v_status->>'version' is distinct from '3.0.0-alpha.63'
    or v_status->>'migration_level' is distinct from '51'
    or v_status->'checks'->>'notification_center' is distinct from 'true' then
    raise exception 'notification center release readiness contract failed';
  end if;
end $$;
rollback;
select 'Notification center acceptance passed' as result;
