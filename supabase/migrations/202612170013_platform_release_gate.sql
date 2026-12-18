-- Iteration 20: public, non-sensitive readiness contract for deployment checks.
-- Fresh V3 database only. Apply after migrations 001-012.
begin;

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
    'public.dx_game_wallets',
    'public.dx_game_rooms',
    'public.dx_gomoku_rooms',
    'public.dx_game_achievements',
    'public.dx_coin_ledger',
    'public.dx_store_products',
    'public.dx_store_orders',
    'public.dx_store_entitlements',
    'public.dx_map_places',
    'public.dx_map_events',
    'public.dx_map_checkins',
    'dx_private.admin_slots',
    'storage.buckets',
    'storage.objects'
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
    'public.dx_game_wallets',
    'public.dx_game_rooms',
    'public.dx_gomoku_rooms',
    'public.dx_game_achievements',
    'public.dx_coin_ledger',
    'public.dx_store_products',
    'public.dx_store_orders',
    'public.dx_store_entitlements',
    'public.dx_map_places',
    'public.dx_map_events',
    'public.dx_map_checkins'
  ];
  v_required_functions text[] := array[
    'public.dx_session_active()',
    'public.dx_is_admin()',
    'public.dx_publish_home(jsonb,bigint)',
    'public.dx_list_conversations()',
    'public.dx_game_catalog_list()',
    'public.dx_store_catalog_list(text)',
    'public.dx_map_places_list(text,text,text,integer)',
    'dx_private.dx_user_is_active(uuid)'
  ];
  v_missing_tables integer;
  v_unprotected_tables integer;
  v_missing_functions integer;
  v_tables_ok boolean;
  v_rls_ok boolean;
  v_functions_ok boolean;
  v_storage_ok boolean;
  v_admin_slots_ok boolean;
  v_auth_triggers_ok boolean;
begin
  select count(*) into v_missing_tables
  from pg_catalog.unnest(v_required_tables) as required(relation_name)
  where pg_catalog.to_regclass(required.relation_name) is null;

  select count(*) into v_unprotected_tables
  from pg_catalog.unnest(v_rls_tables) as required(relation_name)
  left join pg_catalog.pg_class c on c.oid = pg_catalog.to_regclass(required.relation_name)
  where c.oid is null or c.relrowsecurity is not true or c.relforcerowsecurity is not true;

  select count(*) into v_missing_functions
  from pg_catalog.unnest(v_required_functions) as required(signature)
  where pg_catalog.to_regprocedure(required.signature) is null;

  v_tables_ok := v_missing_tables = 0;
  v_rls_ok := v_unprotected_tables = 0;
  v_functions_ok := v_missing_functions = 0;

  select pg_catalog.count(*) = 2 into v_admin_slots_ok
  from dx_private.admin_slots a
  where dx_private.dx_user_is_active(a.user_id);
  select pg_catalog.count(*) = 2 into v_storage_ok from storage.buckets where id in ('dx-site-media','dx-member-media');
  select pg_catalog.count(*) = 2 into v_auth_triggers_ok
  from pg_catalog.pg_trigger t
  join pg_catalog.pg_class c on c.oid = t.tgrelid
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'auth' and c.relname = 'users' and not t.tgisinternal and t.tgenabled <> 'D'
    and t.tgname in ('dx_verified_member_after_insert','dx_verified_member_after_confirm');

  return pg_catalog.jsonb_build_object(
    'version', '3.0.0-alpha.22',
    'migration_level', 13,
    'ready', v_tables_ok and v_rls_ok and v_functions_ok and v_storage_ok and v_admin_slots_ok and v_auth_triggers_ok,
    'checks', pg_catalog.jsonb_build_object(
      'required_tables', v_tables_ok,
      'forced_rls', v_rls_ok,
      'core_functions', v_functions_ok,
      'storage_buckets', v_storage_ok,
      'admin_slots', v_admin_slots_ok,
      'member_provisioning_triggers', v_auth_triggers_ok
    )
  );
end;
$$;

revoke all on function public.dx_platform_release_status() from public, anon, authenticated;
grant execute on function public.dx_platform_release_status() to anon, authenticated;
comment on function public.dx_platform_release_status() is
  'Returns only aggregate schema/RLS readiness flags; never returns table names, credentials, user data or exception details.';

commit;
