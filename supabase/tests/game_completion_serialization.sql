-- Iteration 46 SQL acceptance: game completion bookkeeping is serialized per user.
begin;
do $$
declare
  v_completion text;
  v_ttt text;
  v_gomoku text;
  v_status jsonb;
begin
  select pg_catalog.lower(p.prosrc) into v_completion from pg_catalog.pg_proc p
    where p.oid='dx_private.dx_game_record_completion(uuid,text,text)'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_ttt from pg_catalog.pg_proc p
    where p.oid='public.dx_game_play_move(uuid,integer,integer)'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_gomoku from pg_catalog.pg_proc p
    where p.oid='public.dx_gomoku_play_move(uuid,integer,integer)'::regprocedure;

  if position('dx:game-completion:' in v_completion)=0
    or position('dx:game-completion:' in v_completion)>=position('insert into public.dx_game_user_stats' in v_completion) then
    raise exception 'game completion does not serialize stats before update';
  end if;
  if position('order by u' in v_ttt)=0 or position('dx:game-completion:' in v_ttt)=0
    or position('dx:game-completion:' in v_ttt)>=position('dx_award_game_reward' in v_ttt) then
    raise exception 'Tic-Tac-Toe participant lock/reward ordering is invalid';
  end if;
  if position('order by u' in v_gomoku)=0 or position('dx:game-completion:' in v_gomoku)=0
    or position('dx:game-completion:' in v_gomoku)>=position('dx_award_gomoku_reward' in v_gomoku) then
    raise exception 'Gomoku participant lock/reward ordering is invalid';
  end if;
  if has_function_privilege('anon','dx_private.dx_game_record_completion(uuid,text,text)','EXECUTE')
    or has_function_privilege('authenticated','dx_private.dx_game_record_completion(uuid,text,text)','EXECUTE') then
    raise exception 'private game completion helper must not be directly executable';
  end if;
  select public.dx_platform_release_status() into v_status;
  if v_status->>'version' is distinct from '3.0.0-alpha.63'
    or v_status->>'migration_level' is distinct from '52'
    or v_status->'checks'->>'game_completion_serialization' is distinct from 'true' then
    raise exception 'game completion serialization readiness contract failed';
  end if;
end $$;
rollback;
select 'Game completion serialization acceptance passed' as result;
