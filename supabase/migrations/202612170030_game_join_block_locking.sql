-- Iteration 44: serialize Tic-Tac-Toe and Gomoku room joins with block/unblock.
-- Lock order: actor join-rate lock -> room row -> stable user-pair block lock.
-- The block state is checked only after the pair lock is held.
begin;

create or replace function public.dx_game_join_by_code(p_room_code text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_room public.dx_game_rooms%rowtype; v_recent integer;
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_room_code is null or p_room_code !~ '^[A-Fa-f0-9]{12}$' then raise exception 'invalid room code' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text||':game-join',0));
  delete from public.dx_game_join_attempts where attempted_at<now()-interval '1 day';
  select count(*) into v_recent from public.dx_game_join_attempts where user_id=auth.uid() and attempted_at>now()-interval '15 minutes';
  if v_recent>=10 then raise exception 'room join rate limit' using errcode='54000'; end if;
  insert into public.dx_game_join_attempts(user_id) values(auth.uid());
  select * into v_room from public.dx_game_rooms where room_code=upper(p_room_code) for update;
  if not found or v_room.status<>'waiting' or v_room.mode<>'multiplayer' or v_room.created_at<now()-interval '24 hours' then raise exception 'room unavailable' using errcode='P0002'; end if;
  if not exists(select 1 from public.dx_game_catalog c where c.game_key=v_room.game_key and c.enabled and c.multiplayer_enabled) then raise exception 'game unavailable' using errcode='55000'; end if;
  if v_room.player_x=auth.uid() then raise exception 'cannot join own room' using errcode='22023'; end if;
  -- Serialize room entry with the same pair lock used by block/unblock.
  -- The room row is already locked; the block check runs only after the pair lock.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'dx:block:'||least(v_room.player_x,auth.uid())::text||':'||greatest(v_room.player_x,auth.uid())::text,0
    )
  );
  if dx_private.dx_are_blocked(v_room.player_x,auth.uid()) then raise exception 'interaction unavailable' using errcode='42501'; end if;
  update public.dx_game_rooms set player_o=auth.uid(),status='active',updated_at=now(),version=version+1 where id=v_room.id;
  return v_room.id;
end $$;
revoke all on function public.dx_game_join_by_code(text) from public,anon,authenticated;
grant execute on function public.dx_game_join_by_code(text) to authenticated;

create or replace function public.dx_gomoku_join_by_code(p_room_code text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_room public.dx_gomoku_rooms%rowtype; v_recent integer;
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_room_code is null or p_room_code !~ '^[A-Fa-f0-9]{12}$' then raise exception 'invalid room code' using errcode='22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text||':gomoku-join',0));
  delete from public.dx_gomoku_join_attempts where attempted_at<now()-interval '1 day';
  select count(*) into v_recent from public.dx_gomoku_join_attempts where user_id=auth.uid() and attempted_at>now()-interval '15 minutes';
  if v_recent>=8 then raise exception 'room join rate limit' using errcode='54000'; end if;
  insert into public.dx_gomoku_join_attempts(user_id) values(auth.uid());
  select * into v_room from public.dx_gomoku_rooms where room_code=upper(p_room_code) for update;
  if not found or v_room.status<>'waiting' or v_room.created_at<now()-interval '24 hours' then raise exception 'room unavailable' using errcode='P0002'; end if;
  if not exists(select 1 from public.dx_game_catalog where game_key='gomoku' and enabled and multiplayer_enabled) then raise exception 'game unavailable' using errcode='55000'; end if;
  if v_room.player_x=auth.uid() then raise exception 'cannot join own room' using errcode='22023'; end if;
  -- Serialize room entry with the same pair lock used by block/unblock.
  -- The room row is already locked; the block check runs only after the pair lock.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'dx:block:'||least(v_room.player_x,auth.uid())::text||':'||greatest(v_room.player_x,auth.uid())::text,0
    )
  );
  if dx_private.dx_are_blocked(v_room.player_x,auth.uid()) then raise exception 'interaction unavailable' using errcode='42501'; end if;
  update public.dx_gomoku_rooms set player_o=auth.uid(),status='active',version=version+1,updated_at=now() where id=v_room.id;
  return v_room.id;
end $$;
revoke all on function public.dx_gomoku_join_by_code(text) from public,anon,authenticated;
grant execute on function public.dx_gomoku_join_by_code(text) to authenticated;

-- Preserve the Iteration 43 readiness contract and add a fail-closed game-join gate.
alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v43;
revoke all on function dx_private.dx_platform_release_status_v43() from public,anon,authenticated;

create or replace function public.dx_platform_release_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_status jsonb;
  v_ttt_source text;
  v_gomoku_source text;
  v_ttt_lock_ok boolean;
  v_gomoku_lock_ok boolean;
  v_lock_ok boolean;
  v_ready boolean;
begin
  v_status := dx_private.dx_platform_release_status_v43();

  select pg_catalog.lower(p.prosrc) into v_ttt_source
  from pg_catalog.pg_proc p
  where p.oid='public.dx_game_join_by_code(text)'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_gomoku_source
  from pg_catalog.pg_proc p
  where p.oid='public.dx_gomoku_join_by_code(text)'::regprocedure;

  v_ttt_lock_ok :=
    coalesce(position('for update' in v_ttt_source)>0,false)
    and coalesce(position('dx:block:' in v_ttt_source)>position('for update' in v_ttt_source),false)
    and coalesce(position('pg_advisory_xact_lock' in substring(v_ttt_source from position('for update' in v_ttt_source) for position('dx_are_blocked' in v_ttt_source)-position('for update' in v_ttt_source)))>0,false)
    and coalesce(position('dx:block:' in v_ttt_source)<position('dx_are_blocked' in v_ttt_source),false);
  v_gomoku_lock_ok :=
    coalesce(position('for update' in v_gomoku_source)>0,false)
    and coalesce(position('dx:block:' in v_gomoku_source)>position('for update' in v_gomoku_source),false)
    and coalesce(position('pg_advisory_xact_lock' in substring(v_gomoku_source from position('for update' in v_gomoku_source) for position('dx_are_blocked' in v_gomoku_source)-position('for update' in v_gomoku_source)))>0,false)
    and coalesce(position('dx:block:' in v_gomoku_source)<position('dx_are_blocked' in v_gomoku_source),false);
  v_lock_ok := v_ttt_lock_ok and v_gomoku_lock_ok;
  v_ready := coalesce((v_status->>'ready')::boolean,false) and v_lock_ok;

  v_status := pg_catalog.jsonb_set(v_status,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.43'::text),true);
  v_status := pg_catalog.jsonb_set(v_status,'{migration_level}',pg_catalog.to_jsonb(30),true);
  v_status := pg_catalog.jsonb_set(v_status,'{ready}',pg_catalog.to_jsonb(v_ready),true);
  v_status := pg_catalog.jsonb_set(v_status,'{checks,game_join_block_locking}',pg_catalog.to_jsonb(v_lock_ok),true);
  return v_status;
end;
$$;

revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
comment on function public.dx_platform_release_status() is
  'Returns sanitized release readiness, including serialized multiplayer room joins and block authorization.';

commit;
