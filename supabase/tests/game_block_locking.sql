-- Iteration 44 SQL acceptance: multiplayer game joins share the block/unblock pair lock.
begin;
do $$
declare
  v_ttt text;
  v_gomoku text;
  v_status jsonb;
  v_ttt_pair integer;
  v_gomoku_pair integer;
begin
  select lower(p.prosrc) into v_ttt
  from pg_catalog.pg_proc p where p.oid='public.dx_game_join_by_code(text)'::regprocedure;
  select lower(p.prosrc) into v_gomoku
  from pg_catalog.pg_proc p where p.oid='public.dx_gomoku_join_by_code(text)'::regprocedure;

  v_ttt_pair:=position('dx:block:' in v_ttt);
  v_gomoku_pair:=position('dx:block:' in v_gomoku);
  if v_ttt_pair=0 or position('for update' in v_ttt)>=v_ttt_pair or v_ttt_pair>=position('dx_are_blocked' in v_ttt)
    or position('pg_advisory_xact_lock' in substring(v_ttt from position('for update' in v_ttt) for position('dx_are_blocked' in v_ttt)-position('for update' in v_ttt)))=0 then
    raise exception 'Tic-Tac-Toe join is not serialized with block/unblock';
  end if;
  if v_gomoku_pair=0 or position('for update' in v_gomoku)>=v_gomoku_pair or v_gomoku_pair>=position('dx_are_blocked' in v_gomoku)
    or position('pg_advisory_xact_lock' in substring(v_gomoku from position('for update' in v_gomoku) for position('dx_are_blocked' in v_gomoku)-position('for update' in v_gomoku)))=0 then
    raise exception 'Gomoku join is not serialized with block/unblock';
  end if;
  if not has_function_privilege('authenticated','public.dx_game_join_by_code(text)','EXECUTE')
    or has_function_privilege('anon','public.dx_game_join_by_code(text)','EXECUTE') then
    raise exception 'Tic-Tac-Toe join RPC grants are invalid';
  end if;
  if not has_function_privilege('authenticated','public.dx_gomoku_join_by_code(text)','EXECUTE')
    or has_function_privilege('anon','public.dx_gomoku_join_by_code(text)','EXECUTE') then
    raise exception 'Gomoku join RPC grants are invalid';
  end if;
  select public.dx_platform_release_status() into v_status;
  if v_status->>'version' is distinct from '3.0.0-alpha.63'
    or v_status->>'migration_level' is distinct from '52'
    or v_status->'checks'->>'game_join_block_locking' is distinct from 'true'
    or v_status->'checks'->>'coin_transfer_block_locking' is distinct from 'true'
    or v_status->'checks'->>'coin_ledger_append_only' is distinct from 'true'
    or v_status->'checks'->>'game_completion_serialization' is distinct from 'true' then
    raise exception 'game join/block release readiness contract is incomplete';
  end if;
end $$;
rollback;
