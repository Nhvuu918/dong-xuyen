-- Iteration 50 SQL acceptance: preferences, category/date filters and admin announcements.
begin;
do $$
declare
  v_gate text;
  v_get text;
  v_set text;
  v_search text;
  v_broadcast text;
  v_send_message text;
  v_status jsonb;
  v_trigger_count integer;
begin
  if pg_catalog.to_regclass('dx_private.dx_notification_preferences') is null
    or pg_catalog.to_regclass('dx_private.dx_notification_campaigns') is null then
    raise exception 'private notification preference/campaign tables are missing';
  end if;
  if has_table_privilege('authenticated','dx_private.dx_notification_preferences','SELECT')
    or has_table_privilege('authenticated','dx_private.dx_notification_preferences','INSERT')
    or has_table_privilege('authenticated','dx_private.dx_notification_preferences','DELETE')
    or has_table_privilege('authenticated','dx_private.dx_notification_campaigns','SELECT')
    or has_table_privilege('authenticated','dx_private.dx_notification_campaigns','DELETE') then
    raise exception 'private notification tables are exposed to authenticated users';
  end if;

  select pg_catalog.lower(p.prosrc) into v_gate from pg_catalog.pg_proc p
    where p.oid='dx_private.dx_notification_preference_gate()'::regprocedure;
  if position('direct_messages' in v_gate)=0 or position('group_messages' in v_gate)=0
    or position('coin_transfers' in v_gate)=0 or position('system_announcements' in v_gate)=0
    or position('return null' in v_gate)=0 then
    raise exception 'notification insert gate does not enforce all preference categories';
  end if;
  select count(*) into v_trigger_count from pg_catalog.pg_trigger t
    where t.tgrelid='public.dx_notifications'::regclass and t.tgname='dx_notification_preference_gate'
      and not t.tgisinternal and t.tgenabled<>'D';
  if v_trigger_count<>1 then raise exception 'notification preference gate trigger is missing or disabled'; end if;

  select pg_catalog.lower(p.prosrc) into v_get from pg_catalog.pg_proc p
    where p.oid='public.dx_notification_preferences_get()'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_set from pg_catalog.pg_proc p
    where p.oid='public.dx_notification_preferences_set(jsonb)'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_search from pg_catalog.pg_proc p
    where p.oid='public.dx_notification_center_search(text,boolean,date,date,integer,timestamptz,uuid)'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_broadcast from pg_catalog.pg_proc p
    where p.oid='public.dx_admin_broadcast_notification(text,text,text)'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_send_message from pg_catalog.pg_proc p
    where p.oid='public.dx_send_message_idempotent(uuid,text,uuid,uuid)'::regprocedure;
  if position('pg_advisory_xact_lock' in v_gate)=0
    or position('pg_advisory_xact_lock' in v_set)=0 then
    raise exception 'preference changes and notification inserts must share a per-user serialization lock';
  end if;
  if position('dx_actor_active' in v_get)=0 or position('dx_actor_active' in v_set)=0
    or position('jsonb_object_keys' in v_set)=0 or position('jsonb_each' in v_set)=0 then
    raise exception 'notification preference RPCs must validate active sessions and strict JSON input';
  end if;
  if position('notifications_enabled' in v_send_message)=0 then
    raise exception 'existing per-conversation notification mute was not preserved';
  end if;
  if position('order by m.user_id' in v_send_message)=0 then
    raise exception 'multi-recipient chat notification inserts must acquire preference locks in UUID order';
  end if;
  if position('p_category' in v_search)=0 or position('p_unread_only' in v_search)=0
    or position('p_from' in v_search)=0 or position('p_to' in v_search)=0
    or position('dx_are_blocked' in v_search)=0 or position('dx_actor_active' in v_search)=0 then
    raise exception 'notification search must support category/date/unread filters and actor privacy';
  end if;
  if position('admin_slots' in v_broadcast)=0 or position('dx_notification_enqueue' in v_broadcast)=0
    or position('dx_notification_campaigns' in v_broadcast)=0
    or position('campaign key reused with different announcement content' in v_broadcast)=0 then
    raise exception 'admin broadcast must be admin-only and campaign-idempotent';
  end if;

  if not has_function_privilege('authenticated','public.dx_notification_preferences_get()','EXECUTE')
    or not has_function_privilege('authenticated','public.dx_notification_preferences_set(jsonb)','EXECUTE')
    or not has_function_privilege('authenticated','public.dx_notification_center_search(text,boolean,date,date,integer,timestamptz,uuid)','EXECUTE')
    or not has_function_privilege('authenticated','public.dx_admin_broadcast_notification(text,text,text)','EXECUTE')
    or has_function_privilege('anon','public.dx_notification_preferences_get()','EXECUTE')
    or has_function_privilege('anon','public.dx_notification_preferences_set(jsonb)','EXECUTE')
    or has_function_privilege('anon','public.dx_notification_center_search(text,boolean,date,date,integer,timestamptz,uuid)','EXECUTE')
    or has_function_privilege('anon','public.dx_admin_broadcast_notification(text,text,text)','EXECUTE') then
    raise exception 'notification preference/filter/admin RPC grants are not restricted to authenticated';
  end if;

  select public.dx_platform_release_status() into v_status;
  if v_status->>'version' is distinct from '3.0.0-alpha.62'
    or v_status->>'migration_level' is distinct from '49'
    or v_status->'checks'->>'notification_preferences' is distinct from 'true'
    or v_status->'checks'->>'notification_filters' is distinct from 'true'
    or v_status->'checks'->>'admin_broadcast' is distinct from 'true' then
    raise exception 'notification preferences release readiness contract failed';
  end if;
end $$;
rollback;
select 'Notification preferences acceptance passed' as result;
