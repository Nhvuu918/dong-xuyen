-- Iteration 46: serialize cross-game completion stats, achievements, quests and rewards per user.
-- Lock order: room row -> completion advisory locks in UUID order -> daily reward row -> wallet rows in UUID order.
begin;

create or replace function dx_private.dx_game_record_completion(p_user_id uuid,p_game_key text,p_result text)
returns void language plpgsql security definer set search_path='' as $$
declare v_games integer; v_wins integer; v_achievement record; v_quest record; v_period_start date; v_progress integer; v_completed timestamptz; v_increment integer;
begin
  if p_user_id is null or p_game_key is null or p_result is null or p_result not in ('win','loss','draw') then
    raise exception 'invalid game completion' using errcode='22023';
  end if;
  -- Serialize each user's stats, achievement unlocks and quest progress across all games.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('dx:game-completion:'||p_user_id::text,0));
  insert into public.dx_game_user_stats(user_id,game_key,games_played,wins,draws,losses,updated_at)
  values(p_user_id,p_game_key,1,case when p_result='win' then 1 else 0 end,case when p_result='draw' then 1 else 0 end,case when p_result='loss' then 1 else 0 end,now())
  on conflict(user_id,game_key) do update set games_played=public.dx_game_user_stats.games_played+1,
    wins=public.dx_game_user_stats.wins+excluded.wins,draws=public.dx_game_user_stats.draws+excluded.draws,
    losses=public.dx_game_user_stats.losses+excluded.losses,updated_at=now();
  select coalesce(sum(s.games_played),0)::integer,coalesce(sum(s.wins),0)::integer into v_games,v_wins
  from public.dx_game_user_stats s where s.user_id=p_user_id;
  for v_achievement in select a.* from public.dx_game_achievements a where a.enabled and (a.scope_game_key is null or a.scope_game_key=p_game_key)
    and case when a.metric='games' then (case when a.scope_game_key is null then v_games else coalesce((select games_played from public.dx_game_user_stats where user_id=p_user_id and game_key=a.scope_game_key),0) end)>=a.target
    else (case when a.scope_game_key is null then v_wins else coalesce((select wins from public.dx_game_user_stats where user_id=p_user_id and game_key=a.scope_game_key),0) end)>=a.target end
  loop
    insert into public.dx_game_user_achievements(user_id,achievement_key) values(p_user_id,v_achievement.achievement_key)
    on conflict(user_id,achievement_key) do nothing;
    if found then perform dx_private.dx_award_game_meta(p_user_id,'achievement:'||p_user_id::text||':'||v_achievement.achievement_key,v_achievement.reward_xp,v_achievement.reward_coins); end if;
  end loop;
  for v_quest in select q.* from public.dx_game_quests q where q.enabled and (q.scope_game_key is null or q.scope_game_key=p_game_key)
    and (q.metric='plays' or (q.metric='wins' and p_result='win'))
  loop
    v_period_start:=case when v_quest.period='daily' then (now() at time zone 'utc')::date else date_trunc('week',now() at time zone 'utc')::date end;
    insert into public.dx_game_user_quests(user_id,quest_key,period_start,progress) values(p_user_id,v_quest.quest_key,v_period_start,0)
    on conflict(user_id,quest_key,period_start) do nothing;
    update public.dx_game_user_quests set progress=least(v_quest.target,progress+1),
      completed_at=case when progress+1>=v_quest.target then now() else null end
    where user_id=p_user_id and quest_key=v_quest.quest_key and period_start=v_period_start and completed_at is null
    returning progress,completed_at into v_progress,v_completed;
    if found and v_completed is not null then
      perform dx_private.dx_award_game_meta(p_user_id,'quest:'||p_user_id::text||':'||v_quest.quest_key||':'||v_period_start::text,v_quest.reward_xp,v_quest.reward_coins);
    end if;
  end loop;
end $$;
revoke all on function dx_private.dx_game_record_completion(uuid,text,text) from public,anon,authenticated;

create or replace function public.dx_game_play_move(p_room_id uuid,p_cell integer,p_expected_version integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_room public.dx_game_rooms%rowtype; v_mark text; v_board jsonb; v_winner text; v_ai_cell integer; v_next_version integer;
  v_xp integer; v_coins integer; v_game public.dx_game_catalog%rowtype; v_reward_user uuid;
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_cell is null or p_expected_version is null or p_cell not between 0 and 8 or p_expected_version<0 then raise exception 'invalid move' using errcode='22023'; end if;
  select * into v_room from public.dx_game_rooms where id=p_room_id for update;
  if not found or (v_room.player_x<>auth.uid() and v_room.player_o is distinct from auth.uid()) then raise exception 'room unavailable' using errcode='42501'; end if;
  if v_room.status<>'active' then raise exception 'game is not active' using errcode='55000'; end if;
  select * into v_game from public.dx_game_catalog where game_key=v_room.game_key;
  if v_room.version<>p_expected_version then raise exception 'stale game state' using errcode='40001'; end if;
  if v_room.board->p_cell<>'null'::jsonb then raise exception 'cell occupied' using errcode='22023'; end if;
  if auth.uid()=v_room.player_x then v_mark:='X'; else v_mark:='O'; end if;
  if v_room.current_turn<>v_mark then raise exception 'not your turn' using errcode='55000'; end if;
  v_board:=jsonb_set(v_room.board,array[p_cell::text],to_jsonb(v_mark),false);
  v_next_version:=v_room.version+1;
  insert into public.dx_game_moves(room_id,move_no,player_id,mark,cell,board_after)
  values(v_room.id,v_next_version,auth.uid(),v_mark,p_cell,v_board);
  v_winner:=dx_private.dx_ttt_winner(v_board);

  if v_room.mode='solo' and v_winner is null then
    v_ai_cell:=dx_private.dx_ttt_ai_cell(v_board);
    if v_ai_cell is not null then
      v_board:=jsonb_set(v_board,array[v_ai_cell::text],to_jsonb('O'::text),false);
      v_next_version:=v_next_version+1;
      insert into public.dx_game_moves(room_id,move_no,player_id,mark,cell,board_after)
      values(v_room.id,v_next_version,null,'O',v_ai_cell,v_board);
      v_winner:=dx_private.dx_ttt_winner(v_board);
    end if;
  end if;

  update public.dx_game_rooms set board=v_board,version=v_next_version,
    current_turn=case when v_winner is null then case when v_room.mode='solo' then 'X' when v_mark='X' then 'O' else 'X' end else current_turn end,
    status=case when v_winner is null then 'active' else 'finished' end,
    winner=v_winner,finished_at=case when v_winner is null then null else now() end,updated_at=now()
  where id=v_room.id;

  if v_winner is not null then
    -- Acquire all completion locks in UUID order before any reward or wallet row is touched.
    if v_room.mode='solo' then
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('dx:game-completion:'||auth.uid()::text,0));
    else
      for v_reward_user in
        select u from unnest(array[v_room.player_x,v_room.player_o]) as participants(u) order by u
      loop
        perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('dx:game-completion:'||v_reward_user::text,0));
      end loop;
    end if;

    if v_winner='draw' then
      v_xp:=floor(v_game.reward_xp*0.5)::integer; v_coins:=floor(v_game.reward_coins*0.5)::integer;
    elsif v_room.mode='solo' and v_winner='X' then
      v_xp:=v_game.reward_xp+5; v_coins:=v_game.reward_coins+2;
    elsif v_room.mode='solo' then
      v_xp:=floor(v_game.reward_xp*0.2)::integer; v_coins:=floor(v_game.reward_coins*0.2)::integer;
    else
      v_xp:=0; v_coins:=0;
    end if;
    if v_room.mode='solo' then
      perform dx_private.dx_award_game_reward(v_room.id,auth.uid(),v_xp,v_coins,case when v_winner='draw' then 'draw' when v_winner='X' then 'win' else 'loss' end);
    else
      -- Stable participant order also keeps wallet row locks consistent with Coin transfers.
      for v_reward_user in
        select u from unnest(array[v_room.player_x,v_room.player_o]) as participants(u) order by u
      loop
        if v_winner='draw' then
          perform dx_private.dx_award_game_reward(v_room.id,v_reward_user,v_xp,v_coins,'draw');
        elsif (v_winner='X' and v_reward_user=v_room.player_x) or (v_winner='O' and v_reward_user=v_room.player_o) then
          perform dx_private.dx_award_game_reward(v_room.id,v_reward_user,v_game.reward_xp,v_game.reward_coins,'win');
        else
          perform dx_private.dx_award_game_reward(v_room.id,v_reward_user,floor(v_game.reward_xp*0.2)::integer,floor(v_game.reward_coins*0.2)::integer,'loss');
        end if;
      end loop;
    end if;
  end if;
  return public.dx_game_room_get(v_room.id);
end $$;
revoke all on function public.dx_game_play_move(uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.dx_game_play_move(uuid,integer,integer) to authenticated;

create or replace function public.dx_gomoku_play_move(p_room_id uuid,p_cell integer,p_expected_version integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_room public.dx_gomoku_rooms%rowtype; v_board jsonb; v_mark text; v_winner text; v_version integer; v_xp integer; v_coins integer; v_reward public.dx_game_catalog%rowtype; v_reward_user uuid;
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_cell is null or p_cell not between 0 and 224 or p_expected_version is null or p_expected_version<0 then raise exception 'invalid move' using errcode='22023'; end if;
  select * into v_room from public.dx_gomoku_rooms where id=p_room_id for update;
  if not found or (v_room.player_x<>auth.uid() and v_room.player_o is distinct from auth.uid()) then raise exception 'room unavailable' using errcode='42501'; end if;
  if v_room.status<>'active' then raise exception 'game is not active' using errcode='55000'; end if;
  if v_room.version<>p_expected_version then raise exception 'stale game state' using errcode='40001'; end if;
  if v_room.board->p_cell<>'null'::jsonb then raise exception 'cell occupied' using errcode='22023'; end if;
  v_mark:=case when v_room.player_x=auth.uid() then 'X' else 'O' end;
  if v_room.current_turn<>v_mark then raise exception 'not your turn' using errcode='55000'; end if;
  v_board:=jsonb_set(v_room.board,array[p_cell::text],to_jsonb(v_mark),false);
  v_version:=v_room.version+1;
  insert into public.dx_gomoku_moves(room_id,move_no,player_id,mark,cell) values(v_room.id,v_version,auth.uid(),v_mark,p_cell);
  v_winner:=dx_private.dx_gomoku_winner(v_board,p_cell);
  update public.dx_gomoku_rooms set board=v_board,version=v_version,current_turn=case when v_winner is null then case when v_mark='X' then 'O' else 'X' end else current_turn end,
    status=case when v_winner is null then 'active' else 'finished' end,winner=v_winner,finished_at=case when v_winner is null then null else now() end,updated_at=now()
  where id=v_room.id;
  if v_winner is not null then
    select * into v_reward from public.dx_game_catalog where game_key='gomoku';
    -- Pre-lock both participants in UUID order to avoid cross-room deadlocks.
    for v_reward_user in
      select u from unnest(array[v_room.player_x,v_room.player_o]) as participants(u) order by u
    loop
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('dx:game-completion:'||v_reward_user::text,0));
    end loop;

    if v_winner='draw' then
      v_xp:=floor(v_reward.reward_xp*0.5)::integer; v_coins:=floor(v_reward.reward_coins*0.5)::integer;
    else
      v_xp:=v_reward.reward_xp; v_coins:=v_reward.reward_coins;
    end if;
    -- Award and update stats in the same stable user order; all changes remain atomic with the move.
    for v_reward_user in
      select u from unnest(array[v_room.player_x,v_room.player_o]) as participants(u) order by u
    loop
      if v_winner='draw' then
        perform dx_private.dx_award_gomoku_reward(v_room.id,v_reward_user,v_xp,v_coins,'draw');
        perform dx_private.dx_game_record_completion(v_reward_user,'gomoku','draw');
      elsif (v_winner='X' and v_reward_user=v_room.player_x) or (v_winner='O' and v_reward_user=v_room.player_o) then
        perform dx_private.dx_award_gomoku_reward(v_room.id,v_reward_user,v_xp,v_coins,'win');
        perform dx_private.dx_game_record_completion(v_reward_user,'gomoku','win');
      else
        perform dx_private.dx_award_gomoku_reward(v_room.id,v_reward_user,floor(v_xp*0.2)::integer,floor(v_coins*0.2)::integer,'loss');
        perform dx_private.dx_game_record_completion(v_reward_user,'gomoku','loss');
      end if;
    end loop;
  end if;
  return public.dx_gomoku_room_get(v_room.id);
end $$;
revoke all on function public.dx_gomoku_play_move(uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.dx_gomoku_play_move(uuid,integer,integer) to authenticated;

-- Preserve the previous release gate for rollback and add a fail-closed game-completion check.
alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v45;
revoke all on function dx_private.dx_platform_release_status_v45() from public,anon,authenticated;

create or replace function public.dx_platform_release_status()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_status jsonb;
  v_completion_source text;
  v_ttt_source text;
  v_gomoku_source text;
  v_completion_lock_ok boolean;
  v_ttt_order_ok boolean;
  v_gomoku_order_ok boolean;
  v_ready boolean;
begin
  v_status:=dx_private.dx_platform_release_status_v45();
  select pg_catalog.lower(p.prosrc) into v_completion_source
    from pg_catalog.pg_proc p where p.oid='dx_private.dx_game_record_completion(uuid,text,text)'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_ttt_source
    from pg_catalog.pg_proc p where p.oid='public.dx_game_play_move(uuid,integer,integer)'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_gomoku_source
    from pg_catalog.pg_proc p where p.oid='public.dx_gomoku_play_move(uuid,integer,integer)'::regprocedure;

  v_completion_lock_ok:=coalesce(position('dx:game-completion:' in v_completion_source)>0,false)
    and coalesce(position('dx:game-completion:' in v_completion_source)<position('insert into public.dx_game_user_stats' in v_completion_source),false);
  v_ttt_order_ok:=coalesce(position('dx:game-completion:' in v_ttt_source)>0,false)
    and coalesce(position('order by u' in v_ttt_source)>0,false)
    and coalesce(position('dx:game-completion:' in v_ttt_source)<position('dx_award_game_reward' in v_ttt_source),false);
  v_gomoku_order_ok:=coalesce(position('dx:game-completion:' in v_gomoku_source)>0,false)
    and coalesce(position('order by u' in v_gomoku_source)>0,false)
    and coalesce(position('dx:game-completion:' in v_gomoku_source)<position('dx_award_gomoku_reward' in v_gomoku_source),false);
  v_ready:=coalesce((v_status->>'ready')::boolean,false) and v_completion_lock_ok and v_ttt_order_ok and v_gomoku_order_ok;

  v_status:=pg_catalog.jsonb_set(v_status,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.45'::text),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{migration_level}',pg_catalog.to_jsonb(32),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{ready}',pg_catalog.to_jsonb(v_ready),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{checks,game_completion_serialization}',pg_catalog.to_jsonb(v_completion_lock_ok and v_ttt_order_ok and v_gomoku_order_ok),true);
  return v_status;
end;
$$;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
comment on function public.dx_platform_release_status() is
  'Sanitized release readiness including per-user serialized game completion, achievement, quest and reward processing.';

commit;
