-- Iteration 47 SQL acceptance: ranking inputs, privacy filter and authenticated-only RPC access.
begin;
do $$
declare
  v_source text;
  v_status jsonb;
begin
  if to_regprocedure('public.dx_game_leaderboard_v2(text,text,integer)') is null then
    raise exception 'versioned game leaderboard RPC is missing';
  end if;
  select pg_catalog.lower(p.prosrc) into v_source
  from pg_catalog.pg_proc p
  where p.oid='public.dx_game_leaderboard_v2(text,text,integer)'::regprocedure;
  if position('dx:game-leaderboard-v2' in v_source)=0
    or position('dx_private.dx_actor_active()' in v_source)=0
    or position('dx_private.dx_are_blocked' in v_source)=0 then
    raise exception 'leaderboard does not apply the blocked-member privacy filter';
  end if;
  if position('row_number() over' in v_source)=0
    or position('p_metric not in' in v_source)=0
    or position('greatest(1,least(coalesce(p_limit,20),50))' in v_source)=0 then
    raise exception 'leaderboard ranking, metric validation or limit clamp is missing';
  end if;
  if not has_function_privilege('authenticated','public.dx_game_leaderboard_v2(text,text,integer)','EXECUTE')
    or has_function_privilege('anon','public.dx_game_leaderboard_v2(text,text,integer)','EXECUTE')
    or exists(
      select 1 from pg_catalog.pg_proc p,
        lateral pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
      where p.oid='public.dx_game_leaderboard_v2(text,text,integer)'::regprocedure
        and a.grantee=0 and a.privilege_type='EXECUTE'
    ) then
    raise exception 'leaderboard RPC grants are not authenticated-only';
  end if;
  if has_table_privilege('authenticated','public.dx_game_user_stats','SELECT')
    or has_table_privilege('authenticated','public.dx_game_wallets','SELECT') then
    raise exception 'leaderboard backing tables must remain inaccessible directly';
  end if;
  select public.dx_platform_release_status() into v_status;
  if v_status->>'version' is distinct from '3.0.0-alpha.63'
    or v_status->>'migration_level' is distinct from '52'
    or v_status->'checks'->>'game_leaderboard_privacy' is distinct from 'true' then
    raise exception 'game leaderboard privacy readiness contract failed';
  end if;
end $$;
rollback;
select 'Game leaderboard v2 acceptance passed' as result;
