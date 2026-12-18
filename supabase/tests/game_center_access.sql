-- Static/database contract checks for Iteration 16. Run after migration 009 in disposable V3.
do $$
declare v_name text; v_rls boolean; v_force boolean; v_privileges text[];
begin
  if not exists(select 1 from public.dx_game_catalog where game_key='tic-tac-toe' and enabled and solo_enabled and multiplayer_enabled and ranked) then
    raise exception 'tic-tac-toe catalog seed missing';
  end if;
  if not exists(select 1 from public.dx_game_catalog where game_key='memory-pairs' and enabled and solo_enabled and not multiplayer_enabled and not ranked) then
    raise exception 'memory-pairs catalog seed missing';
  end if;
  foreach v_name in array array['dx_game_catalog','dx_game_rooms','dx_game_join_attempts','dx_game_moves','dx_game_wallets','dx_game_rewards','dx_game_reward_daily'] loop
    select c.relrowsecurity,c.relforcerowsecurity into v_rls,v_force
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname=v_name;
    if not coalesce(v_rls,false) or not coalesce(v_force,false) then raise exception 'RLS/FORCE RLS missing on %',v_name; end if;
    if has_table_privilege('anon','public.'||v_name,'select') or has_table_privilege('authenticated','public.'||v_name,'insert')
      or has_table_privilege('authenticated','public.'||v_name,'update') or has_table_privilege('authenticated','public.'||v_name,'delete') then
      raise exception 'unexpected direct table privilege on %',v_name;
    end if;
  end loop;
  if not has_function_privilege('anon','public.dx_game_catalog_list()','execute') then raise exception 'public catalog must be readable to guests'; end if;
  if has_function_privilege('anon','public.dx_game_create_room(text,text,text)','execute') then raise exception 'guest must not create ranked rooms'; end if;
  if not has_function_privilege('authenticated','public.dx_game_play_move(uuid,integer,integer)','execute') then raise exception 'authenticated move RPC missing'; end if;
  if has_function_privilege('authenticated','dx_private.dx_award_game_reward(uuid,uuid,integer,integer,text)','execute') then raise exception 'private reward helper must not be executable by clients'; end if;
end $$;

-- Manual integration cases in a disposable Supabase project:
-- 1) Guest can call dx_game_catalog_list but cannot create rooms or read wallets.
-- 2) Verified member A creates solo room; only A can read/move it.
-- 3) Member B cannot read A's room and cannot join it via code because solo rooms are not waiting.
-- 4) Member A creates a multiplayer room; B joins by room code; C cannot read room state.
-- 5) Wrong-turn, occupied-cell, invalid-cell and stale-version moves fail.
-- 6) Concurrent requests using the same expected version: exactly one move commits.
-- 7) Winner/draw reward is inserted once per participant and wallet changes once.
-- 8) Per-user UTC daily cap is at most 10 rewarded completions, 250 XP and 80 coins.
-- 9) Room code join attempts are limited to 10 per 15 minutes per member.
-- 10) Two Admins can enable/disable catalog entries; ordinary members cannot.
