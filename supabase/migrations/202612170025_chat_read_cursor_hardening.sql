-- Preserve read-cursor semantics for legacy timestamp-only receipts and retire the old RPC.
begin;

-- Preserve the old last_read_at meaning for messages sharing its timestamp.
-- The composite cursor uses (created_at, id), so backfill the greatest id at that timestamp.
update public.dx_conversation_members cm
set last_read_message_id = (
  select m.id
  from public.dx_messages m
  where m.conversation_id = cm.conversation_id
    and m.created_at = cm.last_read_at
  order by m.id desc
  limit 1
)
where cm.last_read_at is not null
  and cm.last_read_message_id is null
  and exists (
    select 1 from public.dx_messages m
    where m.conversation_id = cm.conversation_id
      and m.created_at = cm.last_read_at
  );

-- New clients must acknowledge the actual last message reached, not a timestamp-only room marker.
revoke all on function public.dx_mark_conversation_read(uuid) from public, anon, authenticated;

create or replace function public.dx_read_through(p_room uuid,p_message uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid(); v_time timestamptz;
begin
  if v_actor is null or not dx_private.dx_is_conversation_member(p_room) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  select m.created_at into v_time from public.dx_messages m
    where m.id=p_message and m.conversation_id=p_room;
  if not found then raise exception 'invalid cursor' using errcode='22023'; end if;
  -- The conditional UPDATE serializes competing tabs. A late receipt cannot rewind the cursor.
  update public.dx_conversation_members cm
    set last_read_at=v_time,last_read_message_id=p_message
    where cm.conversation_id=p_room and cm.user_id=v_actor and cm.left_at is null
      and v_time>=cm.joined_at and (cm.last_read_at is null or cm.last_read_at<v_time or
        (cm.last_read_at=v_time and (cm.last_read_message_id is null or cm.last_read_message_id<p_message)));
  return true;
end $$;

create or replace function public.dx_list_conversations()
returns table(conversation_id uuid,kind text,title text,description text,last_message_at timestamptz,last_message_preview text,unread_count bigint,member_count bigint)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  return query
  select c.id,c.kind,
    case when c.kind='direct' then coalesce((select p.display_name from public.dx_conversation_members other join public.dx_profiles p on p.user_id=other.user_id
      where other.conversation_id=c.id and other.user_id<>auth.uid() limit 1),'Trò chuyện') else c.title end,
    c.description,c.last_message_at,
    (select case when m.deleted_at is null then left(m.body,180) else '[Tin nhắn đã được thu hồi]' end from public.dx_messages m where m.conversation_id=c.id order by m.created_at desc,m.id desc limit 1),
    (select count(*) from public.dx_messages m where m.conversation_id=c.id and m.sender_id<>auth.uid() and m.deleted_at is null
      and (m.created_at>greatest(cm.joined_at,cm.last_read_at)
        or (cm.last_read_at>=cm.joined_at and m.created_at=cm.last_read_at and
          (cm.last_read_message_id is null or m.id>cm.last_read_message_id)))),
    (select count(*) from public.dx_conversation_members x where x.conversation_id=c.id and x.left_at is null)
  from public.dx_conversations c join public.dx_conversation_members cm on cm.conversation_id=c.id
  where cm.user_id=auth.uid() and cm.left_at is null and c.archived_at is null
  order by coalesce(c.last_message_at,c.created_at) desc;
end $$;

create or replace function public.dx_platform_release_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_required_tables text[] := array[
    'public.site_public_content',
    'public.dx_profiles',
    'public.dx_conversations',
    'public.dx_conversation_members',
    'public.dx_messages',
    'public.dx_friendships',
    'public.dx_notifications',
    'public.dx_user_presence',
    'public.dx_community_reports',
    'public.dx_game_catalog',
    'public.dx_game_rooms',
    'public.dx_game_join_attempts',
    'public.dx_game_moves',
    'public.dx_game_wallets',
    'public.dx_game_reward_daily',
    'public.dx_game_rewards',
    'public.dx_gomoku_rooms',
    'public.dx_gomoku_join_attempts',
    'public.dx_gomoku_moves',
    'public.dx_gomoku_rewards',
    'public.dx_game_user_stats',
    'public.dx_game_achievements',
    'public.dx_game_user_achievements',
    'public.dx_game_quests',
    'public.dx_game_user_quests',
    'public.dx_game_meta_rewards',
    'public.dx_coin_ledger',
    'public.dx_store_categories',
    'public.dx_store_seller_profiles',
    'public.dx_store_products',
    'public.dx_store_cart_items',
    'public.dx_store_promotions',
    'public.dx_store_orders',
    'public.dx_store_order_items',
    'public.dx_store_entitlements',
    'public.dx_store_promotion_redemptions',
    'public.dx_store_coin_transfers',
    'public.dx_map_places',
    'public.dx_map_events',
    'public.dx_map_event_rsvps',
    'public.dx_map_checkins',
    'public.dx_map_checkin_rate_limits',
    'public.dx_map_reward_daily'
  ];
  v_rls_tables text[] := array[
    'public.site_public_content',
    'public.dx_profiles',
    'public.dx_conversations',
    'public.dx_conversation_members',
    'public.dx_messages',
    'public.dx_friendships',
    'public.dx_notifications',
    'public.dx_user_presence',
    'public.dx_community_reports',
    'public.dx_game_catalog',
    'public.dx_game_rooms',
    'public.dx_game_join_attempts',
    'public.dx_game_moves',
    'public.dx_game_wallets',
    'public.dx_game_reward_daily',
    'public.dx_game_rewards',
    'public.dx_gomoku_rooms',
    'public.dx_gomoku_join_attempts',
    'public.dx_gomoku_moves',
    'public.dx_gomoku_rewards',
    'public.dx_game_user_stats',
    'public.dx_game_achievements',
    'public.dx_game_user_achievements',
    'public.dx_game_quests',
    'public.dx_game_user_quests',
    'public.dx_game_meta_rewards',
    'public.dx_coin_ledger',
    'public.dx_store_categories',
    'public.dx_store_seller_profiles',
    'public.dx_store_products',
    'public.dx_store_cart_items',
    'public.dx_store_promotions',
    'public.dx_store_orders',
    'public.dx_store_order_items',
    'public.dx_store_entitlements',
    'public.dx_store_promotion_redemptions',
    'public.dx_store_coin_transfers',
    'public.dx_map_places',
    'public.dx_map_events',
    'public.dx_map_event_rsvps',
    'public.dx_map_checkins',
    'public.dx_map_checkin_rate_limits',
    'public.dx_map_reward_daily',
    'dx_private.cms_drafts',
    'dx_private.media_assets'
  ];
  v_private_tables text[] := array[
    'dx_private.admin_slots',
    'dx_private.cms_revisions',
    'dx_private.cms_drafts',
    'dx_private.media_assets',
    'dx_private.member_media_upload_events',
    'dx_private.user_blocks'
  ];
  v_required_functions text[] := array[
    'public.dx_session_active()',
    'public.dx_is_admin()',
    'public.dx_publish_home(jsonb,bigint)',
    'public.dx_save_home_draft(jsonb,bigint)',
    'public.dx_register_media_asset(text,text,text,bigint,text,text)',
    'public.dx_send_message(uuid,text,uuid)',
    'public.dx_read_through(uuid,uuid)',
    'public.dx_chat_history(uuid,uuid,text,boolean)',
    'public.dx_create_group(text,text,uuid[])',
    'public.dx_game_play_move(uuid,integer,integer)',
    'public.dx_gomoku_play_move(uuid,integer,integer)',
    'public.dx_store_checkout(uuid,uuid,text)',
    'public.dx_store_coin_transfer(uuid,integer,text,uuid)',
    'public.dx_map_event_rsvp(uuid,boolean)',
    'public.dx_map_checkin(uuid,double precision,double precision,uuid)',
    'public.dx_platform_release_status()'
  ];
  v_missing_tables integer;
  v_unprotected_tables integer;
  v_missing_functions integer;
  v_tables_ok boolean;
  v_rls_ok boolean;
  v_private_access_ok boolean;
  v_private_helpers_ok boolean;
  v_functions_ok boolean;
  v_storage_ok boolean;
  v_admin_slots_ok boolean;
  v_auth_triggers_ok boolean;
  v_ledger_triggers_ok boolean;
  v_security_definer_path_ok boolean;
  v_realtime_publication_ok boolean;
  v_legacy_read_rpc_disabled boolean;
  v_unsafe_security_definers integer;
begin
  select pg_catalog.count(*) into v_missing_tables
  from pg_catalog.unnest(v_required_tables) as required(relation_name)
  where pg_catalog.to_regclass(required.relation_name) is null;

  select pg_catalog.count(*) into v_unprotected_tables
  from pg_catalog.unnest(v_rls_tables) as required(relation_name)
  left join pg_catalog.pg_class c on c.oid = pg_catalog.to_regclass(required.relation_name)
  where c.oid is null or c.relrowsecurity is not true or c.relforcerowsecurity is not true;

  select pg_catalog.count(*) into v_missing_functions
  from pg_catalog.unnest(v_required_functions) as required(signature)
  where pg_catalog.to_regprocedure(required.signature) is null;

  select pg_catalog.count(*) into v_unsafe_security_definers
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public','dx_private')
    and p.prosecdef
    and not (coalesce(p.proconfig, array[]::text[]) @> array['search_path=""']::text[]);

  v_security_definer_path_ok := v_unsafe_security_definers = 0;
  v_tables_ok := v_missing_tables = 0;
  v_rls_ok := v_unprotected_tables = 0;
  v_functions_ok := v_missing_functions = 0;

  -- The application subscribes to message and notification row changes.
  -- A missing publication/table silently degrades chat updates while the app appears ready.
  select
    exists(select 1 from pg_catalog.pg_publication p where p.pubname='supabase_realtime')
    and (
      select pg_catalog.count(*) = 2
      from pg_catalog.pg_publication_tables pt
      where pt.pubname='supabase_realtime'
        and pt.schemaname='public'
        and pt.tablename in ('dx_messages','dx_notifications')
    )
  into v_realtime_publication_ok;

  -- The old timestamp-only read RPC bypasses the message cursor and must remain unavailable.
  select not pg_catalog.has_function_privilege('authenticated','public.dx_mark_conversation_read(uuid)','EXECUTE')
     and not pg_catalog.has_function_privilege('anon','public.dx_mark_conversation_read(uuid)','EXECUTE')
  into v_legacy_read_rpc_disabled;

  -- Authenticated users need schema USAGE to invoke the narrowly-scoped helpers
  -- referenced by RLS policies. That does not grant access to private tables.
  select
    pg_catalog.has_schema_privilege('authenticated','dx_private','USAGE')
    and not pg_catalog.has_schema_privilege('anon','dx_private','USAGE')
    and not exists (
      select 1
      from pg_catalog.unnest(v_private_tables) as required(relation_name)
      where pg_catalog.has_table_privilege('anon',required.relation_name,'SELECT,INSERT,UPDATE,DELETE')
         or pg_catalog.has_table_privilege('authenticated',required.relation_name,'SELECT,INSERT,UPDATE,DELETE')
    )
  into v_private_access_ok;

  -- Only the three helpers needed by RLS may be executed by authenticated users.
  -- Anonymous users must not execute any of them.
  select
    pg_catalog.has_function_privilege('authenticated','dx_private.dx_actor_active()','EXECUTE')
    and pg_catalog.has_function_privilege('authenticated','dx_private.dx_is_conversation_member(uuid)','EXECUTE')
    and pg_catalog.has_function_privilege('authenticated','dx_private.dx_can_view_presence(uuid)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','dx_private.dx_actor_active()','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','dx_private.dx_is_conversation_member(uuid)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','dx_private.dx_can_view_presence(uuid)','EXECUTE')
    and not exists (
      select 1
      from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid=p.pronamespace
      where n.nspname='dx_private'
        and p.oid not in (
          pg_catalog.to_regprocedure('dx_private.dx_actor_active()'),
          pg_catalog.to_regprocedure('dx_private.dx_is_conversation_member(uuid)'),
          pg_catalog.to_regprocedure('dx_private.dx_can_view_presence(uuid)')
        )
        and (
          pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE')
          or pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE')
        )
    )
  into v_private_helpers_ok;

  select
    pg_catalog.count(*) = 2
    and pg_catalog.bool_and(
      (b.id='dx-site-media' and b.public is true and b.file_size_limit=8388608
        and b.allowed_mime_types @> array['image/jpeg','image/png','image/webp']::text[])
      or
      (b.id='dx-member-media' and b.public is true and b.file_size_limit=5242880
        and b.allowed_mime_types @> array['image/jpeg','image/png','image/webp']::text[])
    )
  into v_storage_ok
  from storage.buckets b
  where b.id in ('dx-site-media','dx-member-media');

  select pg_catalog.count(*) = 2 into v_admin_slots_ok
  from dx_private.admin_slots a
  where dx_private.dx_user_is_active(a.user_id);

  select pg_catalog.count(*) = 2 into v_auth_triggers_ok
  from pg_catalog.pg_trigger t
  join pg_catalog.pg_class c on c.oid=t.tgrelid
  join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  where n.nspname='auth' and c.relname='users' and not t.tgisinternal and t.tgenabled<>'D'
    and t.tgname in ('dx_verified_member_after_insert','dx_verified_member_after_confirm');

  select pg_catalog.count(*) = 2 into v_ledger_triggers_ok
  from pg_catalog.pg_trigger t
  join pg_catalog.pg_class c on c.oid=t.tgrelid
  join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and not t.tgisinternal and t.tgenabled<>'D'
    and ((c.relname='dx_game_wallets' and t.tgname='dx_wallet_ledger_insert_update')
      or (c.relname='dx_game_rewards' and t.tgname='dx_game_reward_completion_trigger'));

  return pg_catalog.jsonb_build_object(
    'version','3.0.0-alpha.38',
    'migration_level',25,
    'ready',v_tables_ok and v_rls_ok and v_private_access_ok and v_functions_ok and v_storage_ok
      and v_admin_slots_ok and v_auth_triggers_ok and v_ledger_triggers_ok
      and v_private_helpers_ok and v_security_definer_path_ok and v_realtime_publication_ok
      and v_legacy_read_rpc_disabled,
    'checks',pg_catalog.jsonb_build_object(
      'required_tables',v_tables_ok,
      'forced_rls',v_rls_ok,
      'private_schema_isolated',v_private_access_ok,
      'private_schema_helpers',v_private_helpers_ok,
      'core_functions',v_functions_ok,
      'storage_buckets',v_storage_ok,
      'admin_slots',v_admin_slots_ok,
      'member_provisioning_triggers',v_auth_triggers_ok,
      'economy_ledger_triggers',v_ledger_triggers_ok,
      'security_definer_search_path',v_security_definer_path_ok,
      'realtime_publication',v_realtime_publication_ok,
      'legacy_read_rpc_disabled',v_legacy_read_rpc_disabled
    )
  );
end;
$$;

revoke all on function public.dx_platform_release_status() from public, anon, authenticated;
grant execute on function public.dx_platform_release_status() to anon, authenticated;
comment on function public.dx_platform_release_status() is
  'Returns aggregate release readiness across shipped modules, including cursor-based read receipts and disabled legacy timestamp-only read RPC, without exposing user data, credentials or raw errors.';

commit;
