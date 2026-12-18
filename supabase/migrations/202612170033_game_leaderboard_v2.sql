-- Iteration 47: add privacy-aware overall and per-game leaderboards with deterministic ranking.
begin;

create index dx_game_user_stats_leaderboard_idx
  on public.dx_game_user_stats(game_key,wins desc,games_played desc,updated_at asc,user_id);

create or replace function public.dx_game_leaderboard_v2(
  p_game_key text default null,
  p_metric text default 'xp',
  p_limit integer default 20
)
returns table(
  rank_position bigint,
  user_id uuid,
  display_name text,
  xp bigint,
  coins bigint,
  games_played bigint,
  wins bigint,
  draws bigint,
  losses bigint,
  win_rate numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not dx_private.dx_actor_active() then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_metric is null or p_metric not in ('xp','coins','wins','games') then
    raise exception 'invalid leaderboard metric' using errcode='22023';
  end if;
  if p_game_key is not null and not exists(
    select 1 from public.dx_game_catalog c where c.game_key=p_game_key
  ) then
    raise exception 'unknown game' using errcode='22023';
  end if;

  -- dx:game-leaderboard-v2
  return query
  with scoped_stats as (
    select s.user_id,
      coalesce(sum(s.games_played),0)::bigint as games_played,
      coalesce(sum(s.wins),0)::bigint as wins,
      coalesce(sum(s.draws),0)::bigint as draws,
      coalesce(sum(s.losses),0)::bigint as losses
    from public.dx_game_user_stats s
    where p_game_key is null or s.game_key=p_game_key
    group by s.user_id
  ), scored as (
    select w.user_id,p.display_name,w.xp,w.coins,
      coalesce(s.games_played,0)::bigint as games_played,
      coalesce(s.wins,0)::bigint as wins,
      coalesce(s.draws,0)::bigint as draws,
      coalesce(s.losses,0)::bigint as losses,
      case when coalesce(s.games_played,0)=0 then 0::numeric
        else round(coalesce(s.wins,0)::numeric*100/coalesce(s.games_played,0),1) end as win_rate,
      case p_metric
        when 'xp' then w.xp
        when 'coins' then w.coins
        when 'wins' then coalesce(s.wins,0)::bigint
        when 'games' then coalesce(s.games_played,0)::bigint
      end as metric_value
    from public.dx_game_wallets w
    join public.dx_profiles p on p.user_id=w.user_id
    left join scoped_stats s on s.user_id=w.user_id
    where dx_private.dx_user_is_active(w.user_id)
      and (p_game_key is null or s.user_id is not null)
      and (w.user_id=auth.uid() or not dx_private.dx_are_blocked(auth.uid(),w.user_id))
  )
  select row_number() over(order by x.metric_value desc,x.xp desc,x.wins desc,x.games_played desc,x.user_id) as rank_position,
    x.user_id,x.display_name,x.xp,x.coins,x.games_played,x.wins,x.draws,x.losses,x.win_rate
  from scored x
  order by x.metric_value desc,x.xp desc,x.wins desc,x.games_played desc,x.user_id
  limit greatest(1,least(coalesce(p_limit,20),50));
end;
$$;
revoke all on function public.dx_game_leaderboard_v2(text,text,integer) from public,anon,authenticated;
grant execute on function public.dx_game_leaderboard_v2(text,text,integer) to authenticated;

-- Preserve Iteration 46 readiness and fail closed unless the new leaderboard RPC
-- validates its inputs, hides blocked members and has authenticated-only access.
alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v46;
revoke all on function dx_private.dx_platform_release_status_v46() from public,anon,authenticated;

create or replace function public.dx_platform_release_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_status jsonb;
  v_leaderboard_source text;
  v_source_ok boolean;
  v_grants_ok boolean;
  v_ready boolean;
begin
  v_status:=dx_private.dx_platform_release_status_v46();
  select pg_catalog.lower(p.prosrc) into v_leaderboard_source
  from pg_catalog.pg_proc p
  where p.oid='public.dx_game_leaderboard_v2(text,text,integer)'::regprocedure;

  v_source_ok:=coalesce(position('dx:game-leaderboard-v2' in v_leaderboard_source)>0,false)
    and coalesce(position('dx_private.dx_actor_active()' in v_leaderboard_source)>0,false)
    and coalesce(position('dx_private.dx_are_blocked' in v_leaderboard_source)>0,false)
    and coalesce(position('row_number() over' in v_leaderboard_source)>0,false)
    and coalesce(position('p_metric not in' in v_leaderboard_source)>0,false)
    and coalesce(position('greatest(1,least(coalesce(p_limit,20),50))' in v_leaderboard_source)>0,false);
  v_grants_ok:=pg_catalog.has_function_privilege('authenticated','public.dx_game_leaderboard_v2(text,text,integer)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_game_leaderboard_v2(text,text,integer)','EXECUTE')
    and not exists(
      select 1 from pg_catalog.pg_proc p,
        lateral pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
      where p.oid='public.dx_game_leaderboard_v2(text,text,integer)'::regprocedure
        and a.grantee=0 and a.privilege_type='EXECUTE'
    );
  v_ready:=coalesce((v_status->>'ready')::boolean,false) and v_source_ok and v_grants_ok;

  v_status:=pg_catalog.jsonb_set(v_status,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.46'::text),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{migration_level}',pg_catalog.to_jsonb(33),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{ready}',pg_catalog.to_jsonb(v_ready),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{checks,game_leaderboard_privacy}',pg_catalog.to_jsonb(v_source_ok and v_grants_ok),true);
  return v_status;
end;
$$;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
comment on function public.dx_platform_release_status() is
  'Sanitized release readiness including privacy-aware overall and per-game leaderboard access.';

commit;
