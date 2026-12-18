-- Roll back Iteration 44 after deploying application release 3.0.0-alpha.42 first.
-- Restores the prior game-room join behavior and Iteration 43 readiness contract.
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
  if dx_private.dx_are_blocked(v_room.player_x,auth.uid()) then raise exception 'interaction unavailable' using errcode='42501'; end if;
  update public.dx_gomoku_rooms set player_o=auth.uid(),status='active',version=version+1,updated_at=now() where id=v_room.id;
  return v_room.id;
end $$;
revoke all on function public.dx_gomoku_join_by_code(text) from public,anon,authenticated;
grant execute on function public.dx_gomoku_join_by_code(text) to authenticated;

revoke all on function public.dx_game_join_by_code(text) from public,anon,authenticated;
grant execute on function public.dx_game_join_by_code(text) to authenticated;
revoke all on function public.dx_gomoku_join_by_code(text) from public,anon,authenticated;
grant execute on function public.dx_gomoku_join_by_code(text) to authenticated;

alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v44;
revoke all on function dx_private.dx_platform_release_status_v44() from public,anon,authenticated;
alter function dx_private.dx_platform_release_status_v43() set schema public;
alter function public.dx_platform_release_status_v43() rename to dx_platform_release_status;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;

commit;
