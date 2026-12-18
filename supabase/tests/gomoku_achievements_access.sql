-- Run after migrations 001-010 on a disposable fresh V3 Supabase project.
begin;
do $$
declare v_rel text; v_has_rls boolean; v_force_rls boolean;
begin
  if not exists(select 1 from public.dx_game_catalog where game_key='gomoku' and solo_enabled=false and multiplayer_enabled=true and ranked=true) then
    raise exception 'gomoku catalog seed or mode contract missing';
  end if;
  foreach v_rel in array array[
    'dx_gomoku_rooms','dx_gomoku_join_attempts','dx_gomoku_moves','dx_gomoku_rewards',
    'dx_game_user_stats','dx_game_achievements','dx_game_user_achievements','dx_game_quests','dx_game_user_quests','dx_game_meta_rewards'
  ] loop
    select c.relrowsecurity,c.relforcerowsecurity into v_has_rls,v_force_rls
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname=v_rel;
    if not coalesce(v_has_rls,false) or not coalesce(v_force_rls,false) then
      raise exception 'RLS/FORCE RLS missing on %',v_rel;
    end if;
  end loop;
  if has_function_privilege('anon','public.dx_gomoku_create_room(text)','EXECUTE') then raise exception 'anon can create Gomoku room'; end if;
  if has_function_privilege('anon','public.dx_gomoku_play_move(uuid,integer,integer)','EXECUTE') then raise exception 'anon can submit Gomoku move'; end if;
  if not has_function_privilege('authenticated','public.dx_gomoku_play_move(uuid,integer,integer)','EXECUTE') then raise exception 'authenticated cannot call Gomoku move RPC'; end if;
  if not exists(select 1 from public.dx_game_quests where quest_key='daily-play') then raise exception 'daily quest seed missing'; end if;
  if not exists(select 1 from public.dx_game_achievements where achievement_key='first-game') then raise exception 'achievement seed missing'; end if;
end $$;
rollback;
