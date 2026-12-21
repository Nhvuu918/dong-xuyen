-- Run as postgres after all ordered migrations on a disposable fresh V3 database.
begin;
do $$
declare v_status jsonb; v_checks jsonb;
begin
  if to_regprocedure('public.dx_platform_release_status()') is null then raise exception 'release readiness RPC missing'; end if;
  if not has_function_privilege('anon','public.dx_platform_release_status()','EXECUTE')
    or not has_function_privilege('authenticated','public.dx_platform_release_status()','EXECUTE') then
    raise exception 'readiness RPC grants are invalid';
  end if;
  if not has_schema_privilege('authenticated','dx_private','USAGE')
    or has_schema_privilege('anon','dx_private','USAGE') then
    raise exception 'private schema helper usage grants are invalid';
  end if;
  if not has_function_privilege('authenticated','dx_private.dx_actor_active()','EXECUTE')
    or not has_function_privilege('authenticated','dx_private.dx_is_conversation_member(uuid)','EXECUTE')
    or not has_function_privilege('authenticated','dx_private.dx_can_view_presence(uuid)','EXECUTE')
    or has_function_privilege('anon','dx_private.dx_actor_active()','EXECUTE')
    or has_function_privilege('anon','dx_private.dx_is_conversation_member(uuid)','EXECUTE')
    or has_function_privilege('anon','dx_private.dx_can_view_presence(uuid)','EXECUTE') then
    raise exception 'private schema helper function grants are invalid';
  end if;
  if exists (
    select 1
    from unnest(array[
      'dx_private.admin_slots','dx_private.cms_revisions','dx_private.cms_drafts',
      'dx_private.media_assets','dx_private.member_media_upload_events','dx_private.user_blocks',
      'dx_private.dx_admin_audit_events','dx_private.member_controls',
      'dx_private.dx_notification_preferences','dx_private.dx_notification_campaigns',
      'dx_private.wall_posts','dx_private.wall_comments','dx_private.wall_reactions','dx_private.wall_reports'
    ]) as private_table(relation_name)
    where has_table_privilege('anon',private_table.relation_name,'SELECT,INSERT,UPDATE,DELETE')
       or has_table_privilege('authenticated',private_table.relation_name,'SELECT,INSERT,UPDATE,DELETE')
  ) then
    raise exception 'private operational tables must not be directly accessible';
  end if;
  if exists (
    select 1
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid=p.pronamespace
    where n.nspname='dx_private'
      and p.oid not in (
        to_regprocedure('dx_private.dx_actor_active()'),
        to_regprocedure('dx_private.dx_is_conversation_member(uuid)'),
        to_regprocedure('dx_private.dx_can_view_presence(uuid)')
      )
      and (has_function_privilege('anon',p.oid,'EXECUTE')
        or has_function_privilege('authenticated',p.oid,'EXECUTE'))
  ) then
    raise exception 'unexpected private helper function execution grant';
  end if;
  if has_function_privilege('authenticated','public.dx_mark_conversation_read(uuid)','EXECUTE')
    or has_function_privilege('anon','public.dx_mark_conversation_read(uuid)','EXECUTE') then
    raise exception 'legacy timestamp-only read RPC must be disabled';
  end if;
  v_status := public.dx_platform_release_status();
  v_checks := v_status->'checks';
  if v_status->>'version' is distinct from '3.0.0-alpha.63' or v_status->'migration_level' is distinct from '52'::jsonb then
    raise exception 'release identity mismatch';
  end if;
  if jsonb_typeof(v_status->'ready') is distinct from 'boolean' or jsonb_typeof(v_checks) is distinct from 'object' then
    raise exception 'invalid readiness response';
  end if;
  if v_checks->'required_tables' is distinct from 'true'::jsonb
    or v_checks->'forced_rls' is distinct from 'true'::jsonb
    or v_checks->'private_schema_isolated' is distinct from 'true'::jsonb
    or v_checks->'private_schema_helpers' is distinct from 'true'::jsonb
    or v_checks->'core_functions' is distinct from 'true'::jsonb
    or v_checks->'storage_buckets' is distinct from 'true'::jsonb
    or v_checks->'member_provisioning_triggers' is distinct from 'true'::jsonb
    or v_checks->'economy_ledger_triggers' is distinct from 'true'::jsonb
    or v_checks->'security_definer_search_path' is distinct from 'true'::jsonb
    or v_checks->'realtime_publication' is distinct from 'true'::jsonb
    or v_checks->'legacy_read_rpc_disabled' is distinct from 'true'::jsonb
    or v_checks->'read_cursor_foreign_key' is distinct from 'true'::jsonb
    or v_checks->'message_idempotency' is distinct from 'true'::jsonb
    or v_checks->'chat_send_authorization_locking' is distinct from 'true'::jsonb
    or v_checks->'chat_creation_block_locking' is distinct from 'true'::jsonb
    or v_checks->'coin_transfer_block_locking' is distinct from 'true'::jsonb
    or v_checks->'coin_ledger_append_only' is distinct from 'true'::jsonb
    or v_checks->'game_completion_serialization' is distinct from 'true'::jsonb
    or v_checks->'game_leaderboard_privacy' is distinct from 'true'::jsonb
    or v_checks->'store_badge_equipment' is distinct from 'true'::jsonb
    or v_checks->'notification_center' is distinct from 'true'::jsonb
    or v_checks->'notification_preferences' is distinct from 'true'::jsonb
    or v_checks->'notification_filters' is distinct from 'true'::jsonb
    or v_checks->'admin_broadcast' is distinct from 'true'::jsonb
    or v_checks->'admin_audit_table' is distinct from 'true'::jsonb
    or v_checks->'admin_audit_triggers' is distinct from 'true'::jsonb
    or v_checks->'admin_audit_immutable' is distinct from 'true'::jsonb
    or v_checks->'admin_audit_rpc' is distinct from 'true'::jsonb
    or v_checks->'member_moderation' is distinct from 'true'::jsonb
    or v_checks->'group_transfer' is distinct from 'true'::jsonb
    or v_checks->'profile_wall' is distinct from 'true'::jsonb
    or v_checks->'wall_notifications' is distinct from 'true'::jsonb
    or v_checks->'wall_media_and_deep_links' is distinct from 'true'::jsonb
    or v_checks->'wall_moderation' is distinct from 'true'::jsonb
    or v_checks->'social_graph_controls' is distinct from 'true'::jsonb
    or v_checks->'friend_notification_hardening' is distinct from 'true'::jsonb
    or v_checks->'store_admin_seller_access' is distinct from 'true'::jsonb
    or v_checks->'registration_hook_grants' is distinct from 'true'::jsonb
    or v_checks->'profile_cosmetic_access' is distinct from 'true'::jsonb
    or v_checks->'data_contract_access' is distinct from 'true'::jsonb then
    raise exception 'one or more required platform checks failed';
  end if;
  -- Fresh CI databases intentionally have no Admin seats yet; this is a deployment bootstrap gate.
  if v_checks->'admin_slots' is distinct from 'false'::jsonb and v_checks->'admin_slots' is distinct from 'true'::jsonb then
    raise exception 'admin slot check must be boolean';
  end if;
  if v_checks->'admin_slots' = 'false'::jsonb and v_status->'ready' = 'true'::jsonb then
    raise exception 'platform cannot be ready before both Admin seats are provisioned';
  end if;
  if v_checks->'admin_slots' = 'true'::jsonb and v_status->'ready' is distinct from 'true'::jsonb then
    raise exception 'platform must be ready when all structural checks and both Admin seats pass';
  end if;
  if v_status ? 'service_role_key' or v_status ? 'users' or v_status ? 'table_names' or v_status ? 'raw_error' then
    raise exception 'readiness response exposes forbidden fields';
  end if;
end $$;
rollback;
select 'Current release candidate contract passed' as result;
