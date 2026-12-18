-- Iteration 16: Game Center V1 (Tic-Tac-Toe ranked rooms + server-authoritative rewards).
-- Apply after 001-008 on a disposable fresh V3 Supabase project only.
begin;

create table public.dx_game_catalog (
  game_key text primary key check (game_key in ('tic-tac-toe','memory-pairs')),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 500),
  enabled boolean not null default true,
  solo_enabled boolean not null default true,
  multiplayer_enabled boolean not null default false,
  ranked boolean not null default false,
  reward_xp integer not null default 0 check (reward_xp between 0 and 1000),
  reward_coins integer not null default 0 check (reward_coins between 0 and 1000),
  sort_order integer not null default 100,
  updated_at timestamptz not null default now()
);

insert into public.dx_game_catalog(game_key,title,description,enabled,solo_enabled,multiplayer_enabled,ranked,reward_xp,reward_coins,sort_order)
values
 ('tic-tac-toe','Cờ XO 3×3','Đấu trí nhanh với máy hoặc thách đấu thành viên khác.',true,true,true,true,25,8,10),
 ('memory-pairs','Ghép cặp hoa lê','Trò chơi luyện trí nhớ nhẹ nhàng theo chủ đề Đông Xuyên.',true,true,false,false,0,0,20)
on conflict(game_key) do update set title=excluded.title,description=excluded.description,enabled=excluded.enabled,
 solo_enabled=excluded.solo_enabled,multiplayer_enabled=excluded.multiplayer_enabled,ranked=excluded.ranked,
 reward_xp=excluded.reward_xp,reward_coins=excluded.reward_coins,sort_order=excluded.sort_order,updated_at=now();

create table public.dx_game_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique check (room_code ~ '^[A-F0-9]{12}$'),
  game_key text not null references public.dx_game_catalog(game_key),
  mode text not null check(mode in ('solo','multiplayer')),
  visibility text not null default 'private' check(visibility in ('private','public')),
  status text not null check(status in ('waiting','active','finished','abandoned')),
  created_by uuid not null references auth.users(id) on delete restrict,
  player_x uuid not null references auth.users(id) on delete restrict,
  player_o uuid references auth.users(id) on delete restrict,
  board jsonb not null default '[null,null,null,null,null,null,null,null,null]'::jsonb,
  current_turn text not null default 'X' check(current_turn in ('X','O')),
  winner text check(winner in ('X','O','draw')),
  version integer not null default 0 check(version >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz,
  check (jsonb_typeof(board)='array' and jsonb_array_length(board)=9),
  check ((mode='solo' and status<>'waiting' and player_o is null) or mode='multiplayer'),
  check (player_o is null or player_o<>player_x),
  check (status<>'waiting' or (mode='multiplayer' and player_o is null)),
  check (status<>'active' or (mode='solo' or player_o is not null)),
  check ((status='finished' and winner is not null and finished_at is not null) or (status<>'finished' and winner is null and finished_at is null))
);
create index dx_game_rooms_public_waiting_idx on public.dx_game_rooms(created_at desc) where status='waiting' and visibility='public';
create index dx_game_rooms_created_by_idx on public.dx_game_rooms(created_by,created_at desc);
create index dx_game_rooms_player_x_history_idx on public.dx_game_rooms(player_x,created_at desc);
create index dx_game_rooms_player_o_history_idx on public.dx_game_rooms(player_o,created_at desc) where player_o is not null;

create table public.dx_game_join_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index dx_game_join_attempts_user_time_idx on public.dx_game_join_attempts(user_id,attempted_at desc);
create index dx_game_join_attempts_time_idx on public.dx_game_join_attempts(attempted_at);

create table public.dx_game_moves (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.dx_game_rooms(id) on delete cascade,
  move_no integer not null check(move_no > 0),
  player_id uuid references auth.users(id) on delete set null,
  mark text not null check(mark in ('X','O')),
  cell smallint not null check(cell between 0 and 8),
  board_after jsonb not null check(jsonb_typeof(board_after)='array' and jsonb_array_length(board_after)=9),
  created_at timestamptz not null default now(),
  unique(room_id,move_no),
  unique(room_id,cell)
);

create table public.dx_game_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  xp bigint not null default 0 check(xp >= 0),
  coins bigint not null default 0 check(coins >= 0),
  updated_at timestamptz not null default now()
);

create index dx_game_wallets_leaderboard_idx on public.dx_game_wallets(xp desc,coins desc,updated_at asc);

create table public.dx_game_reward_daily (
  user_id uuid not null references auth.users(id) on delete cascade,
  reward_day date not null default (now() at time zone 'utc')::date,
  games_count integer not null default 0 check(games_count >= 0),
  xp_awarded integer not null default 0 check(xp_awarded between 0 and 250),
  coins_awarded integer not null default 0 check(coins_awarded between 0 and 80),
  primary key(user_id,reward_day)
);

create table public.dx_game_rewards (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.dx_game_rooms(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  xp integer not null check(xp >= 0),
  coins integer not null check(coins >= 0),
  result text not null check(result in ('win','loss','draw')),
  created_at timestamptz not null default now(),
  unique(room_id,user_id)
);
create index dx_game_rewards_user_idx on public.dx_game_rewards(user_id,created_at desc);

alter table public.dx_game_catalog enable row level security;
alter table public.dx_game_catalog force row level security;
alter table public.dx_game_rooms enable row level security;
alter table public.dx_game_rooms force row level security;
alter table public.dx_game_join_attempts enable row level security;
alter table public.dx_game_join_attempts force row level security;
alter table public.dx_game_moves enable row level security;
alter table public.dx_game_moves force row level security;
alter table public.dx_game_wallets enable row level security;
alter table public.dx_game_wallets force row level security;
alter table public.dx_game_rewards enable row level security;
alter table public.dx_game_rewards force row level security;
alter table public.dx_game_reward_daily enable row level security;
alter table public.dx_game_reward_daily force row level security;
revoke all on public.dx_game_catalog,public.dx_game_rooms,public.dx_game_join_attempts,public.dx_game_moves,public.dx_game_wallets,public.dx_game_rewards,public.dx_game_reward_daily from public,anon,authenticated;

create or replace function dx_private.dx_ttt_winner(p_board jsonb)
returns text language plpgsql immutable security definer set search_path='' as $$
declare v_line integer[]; v_a text; v_b text; v_c text;
begin
  if jsonb_typeof(p_board)<>'array' or jsonb_array_length(p_board)<>9 then raise exception 'invalid board' using errcode='22023'; end if;
  for v_line in select x from (values
    (array[0,1,2]),(array[3,4,5]),(array[6,7,8]),
    (array[0,3,6]),(array[1,4,7]),(array[2,5,8]),
    (array[0,4,8]),(array[2,4,6])
  ) as lines(x) loop
    v_a:=p_board->>v_line[1]; v_b:=p_board->>v_line[2]; v_c:=p_board->>v_line[3];
    if v_a in ('X','O') and v_a=v_b and v_b=v_c then return v_a; end if;
  end loop;
  if not exists(select 1 from jsonb_array_elements(p_board) as cells(value) where cells.value='null'::jsonb) then return 'draw'; end if;
  return null;
end $$;
revoke all on function dx_private.dx_ttt_winner(jsonb) from public,anon,authenticated;

create or replace function dx_private.dx_ttt_find_winning_cell(p_board jsonb,p_mark text)
returns integer language plpgsql immutable security definer set search_path='' as $$
declare i integer; v_try jsonb;
begin
  for i in 0..8 loop
    if p_board->i='null'::jsonb then
      v_try:=jsonb_set(p_board,array[i::text],to_jsonb(p_mark),false);
      if dx_private.dx_ttt_winner(v_try)=p_mark then return i; end if;
    end if;
  end loop;
  return null;
end $$;
revoke all on function dx_private.dx_ttt_find_winning_cell(jsonb,text) from public,anon,authenticated;

create or replace function dx_private.dx_ttt_ai_cell(p_board jsonb)
returns integer language plpgsql immutable security definer set search_path='' as $$
declare v_cell integer;
begin
  v_cell:=dx_private.dx_ttt_find_winning_cell(p_board,'O');
  if v_cell is not null then return v_cell; end if;
  v_cell:=dx_private.dx_ttt_find_winning_cell(p_board,'X');
  if v_cell is not null then return v_cell; end if;
  if p_board->4='null'::jsonb then return 4; end if;
  foreach v_cell in array array[0,2,6,8,1,3,5,7] loop
    if p_board->v_cell='null'::jsonb then return v_cell; end if;
  end loop;
  return null;
end $$;
revoke all on function dx_private.dx_ttt_ai_cell(jsonb) from public,anon,authenticated;

create or replace function dx_private.dx_award_game_reward(p_room_id uuid,p_user_id uuid,p_xp integer,p_coins integer,p_result text)
returns void language plpgsql security definer set search_path='' as $$
declare v_inserted bigint; v_day public.dx_game_reward_daily%rowtype; v_xp integer; v_coins integer;
begin
  insert into public.dx_game_rewards(room_id,user_id,xp,coins,result)
  values(p_room_id,p_user_id,0,0,p_result)
  on conflict(room_id,user_id) do nothing returning id into v_inserted;
  if v_inserted is null then return; end if;

  insert into public.dx_game_reward_daily(user_id,reward_day)
  values(p_user_id,(now() at time zone 'utc')::date)
  on conflict(user_id,reward_day) do nothing;
  select * into v_day from public.dx_game_reward_daily
  where user_id=p_user_id and reward_day=(now() at time zone 'utc')::date for update;

  if v_day.games_count>=10 then
    v_xp:=0; v_coins:=0;
  else
    v_xp:=least(greatest(p_xp,0),greatest(0,250-v_day.xp_awarded));
    v_coins:=least(greatest(p_coins,0),greatest(0,80-v_day.coins_awarded));
  end if;
  update public.dx_game_reward_daily set games_count=games_count+1,
    xp_awarded=xp_awarded+v_xp,coins_awarded=coins_awarded+v_coins
  where user_id=p_user_id and reward_day=(now() at time zone 'utc')::date;
  update public.dx_game_rewards set xp=v_xp,coins=v_coins where id=v_inserted;
  insert into public.dx_game_wallets(user_id,xp,coins,updated_at)
  values(p_user_id,v_xp,v_coins,now())
  on conflict(user_id) do update set xp=public.dx_game_wallets.xp+excluded.xp,
    coins=public.dx_game_wallets.coins+excluded.coins,updated_at=now();
end $$;
revoke all on function dx_private.dx_award_game_reward(uuid,uuid,integer,integer,text) from public,anon,authenticated;

-- Public catalog exposes only non-sensitive game metadata.
create or replace function public.dx_game_catalog_list()
returns table(game_key text,title text,description text,solo_enabled boolean,multiplayer_enabled boolean,ranked boolean,sort_order integer)
language sql stable security definer set search_path='' as $$
  select c.game_key,c.title,c.description,c.solo_enabled,c.multiplayer_enabled,c.ranked,c.sort_order
  from public.dx_game_catalog c where c.enabled=true order by c.sort_order,c.title;
$$;
revoke all on function public.dx_game_catalog_list() from public,anon,authenticated;
grant execute on function public.dx_game_catalog_list() to anon,authenticated;

create or replace function public.dx_game_wallet_get()
returns table(xp bigint,coins bigint)
language plpgsql security definer set search_path='' as $$
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  insert into public.dx_game_wallets(user_id) values(auth.uid()) on conflict(user_id) do nothing;
  return query select w.xp,w.coins from public.dx_game_wallets w where w.user_id=auth.uid();
end $$;
revoke all on function public.dx_game_wallet_get() from public,anon,authenticated;
grant execute on function public.dx_game_wallet_get() to authenticated;

create or replace function public.dx_game_create_room(p_game_key text,p_mode text,p_visibility text default 'private')
returns uuid language plpgsql security definer set search_path='' as $$
declare v_game public.dx_game_catalog%rowtype; v_id uuid; v_code text; v_recent integer;
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text||':game-room',0));
  select count(*) into v_recent from public.dx_game_rooms where created_by=auth.uid() and created_at>now()-interval '1 hour';
  if v_recent>=20 then raise exception 'room creation rate limit' using errcode='54000'; end if;
  select * into v_game from public.dx_game_catalog where game_key=p_game_key and enabled=true;
  if not found then raise exception 'game unavailable' using errcode='22023'; end if;
  if p_mode not in ('solo','multiplayer') or (p_mode='solo' and not v_game.solo_enabled) or (p_mode='multiplayer' and not v_game.multiplayer_enabled) then
    raise exception 'mode unavailable' using errcode='22023';
  end if;
  if p_game_key<>'tic-tac-toe' then raise exception 'server game engine not available' using errcode='0A000'; end if;
  if p_visibility not in ('private','public') then raise exception 'invalid visibility' using errcode='22023'; end if;
  if p_mode='solo' then p_visibility:='private'; end if;
  v_id:=gen_random_uuid();
  v_code:=upper(substr(replace(v_id::text,'-',''),1,12));
  insert into public.dx_game_rooms(id,room_code,game_key,mode,visibility,status,created_by,player_x)
  values(v_id,v_code,p_game_key,p_mode,p_visibility,case when p_mode='solo' then 'active' else 'waiting' end,auth.uid(),auth.uid());
  return v_id;
end $$;
revoke all on function public.dx_game_create_room(text,text,text) from public,anon,authenticated;
grant execute on function public.dx_game_create_room(text,text,text) to authenticated;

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

create or replace function public.dx_game_room_get(p_room_id uuid)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare v_room public.dx_game_rooms%rowtype;
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  select * into v_room from public.dx_game_rooms r where r.id=p_room_id and (r.player_x=auth.uid() or r.player_o=auth.uid());
  if not found then raise exception 'room unavailable' using errcode='42501'; end if;
  return jsonb_build_object(
    'id',v_room.id,'room_code',v_room.room_code,'game_key',v_room.game_key,'mode',v_room.mode,
    'visibility',v_room.visibility,'status',v_room.status,'player_x',v_room.player_x,'player_o',v_room.player_o,
    'board',v_room.board,'current_turn',v_room.current_turn,'winner',v_room.winner,'version',v_room.version,
    'moves',(select coalesce(jsonb_agg(jsonb_build_object('move_no',m.move_no,'mark',m.mark,'cell',m.cell,'player_id',m.player_id,'created_at',m.created_at) order by m.move_no),'[]'::jsonb) from public.dx_game_moves m where m.room_id=v_room.id)
  );
end $$;
revoke all on function public.dx_game_room_get(uuid) from public,anon,authenticated;
grant execute on function public.dx_game_room_get(uuid) to authenticated;

create or replace function public.dx_game_play_move(p_room_id uuid,p_cell integer,p_expected_version integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_room public.dx_game_rooms%rowtype; v_mark text; v_board jsonb; v_winner text; v_ai_cell integer; v_next_version integer;
  v_xp integer; v_coins integer; v_game public.dx_game_catalog%rowtype;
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
      if v_winner='draw' then
        perform dx_private.dx_award_game_reward(v_room.id,v_room.player_x,v_xp,v_coins,'draw');
        perform dx_private.dx_award_game_reward(v_room.id,v_room.player_o,v_xp,v_coins,'draw');
      else
        perform dx_private.dx_award_game_reward(v_room.id,case when v_winner='X' then v_room.player_x else v_room.player_o end,v_game.reward_xp,v_game.reward_coins,'win');
        perform dx_private.dx_award_game_reward(v_room.id,case when v_winner='X' then v_room.player_o else v_room.player_x end,floor(v_game.reward_xp*0.2)::integer,floor(v_game.reward_coins*0.2)::integer,'loss');
      end if;
    end if;
  end if;
  return public.dx_game_room_get(v_room.id);
end $$;
revoke all on function public.dx_game_play_move(uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.dx_game_play_move(uuid,integer,integer) to authenticated;

create or replace function public.dx_game_leaderboard(p_limit integer default 20)
returns table(user_id uuid,display_name text,xp bigint,coins bigint)
language plpgsql stable security definer set search_path='' as $$
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  return query select w.user_id,p.display_name,w.xp,w.coins
  from public.dx_game_wallets w join public.dx_profiles p on p.user_id=w.user_id
  where dx_private.dx_user_is_active(w.user_id)
  order by w.xp desc,w.coins desc,w.updated_at asc limit greatest(1,least(coalesce(p_limit,20),50));
end $$;
revoke all on function public.dx_game_leaderboard(integer) from public,anon,authenticated;
grant execute on function public.dx_game_leaderboard(integer) to authenticated;

create or replace function public.dx_game_room_list()
returns table(id uuid,room_code text,game_key text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  return query select r.id,r.room_code,r.game_key,r.created_at
  from public.dx_game_rooms r where r.status='waiting' and r.mode='multiplayer' and r.visibility='public'
  and exists(select 1 from public.dx_game_catalog c where c.game_key=r.game_key and c.enabled and c.multiplayer_enabled)
  and r.created_at>now()-interval '24 hours' and r.created_by<>auth.uid() and not dx_private.dx_are_blocked(r.created_by,auth.uid())
  order by r.created_at desc limit 30;
end $$;
revoke all on function public.dx_game_room_list() from public,anon,authenticated;
grant execute on function public.dx_game_room_list() to authenticated;

create or replace function public.dx_game_history(p_limit integer default 20)
returns table(room_id uuid,game_key text,mode text,status text,winner text,created_at timestamptz,finished_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  return query select r.id,r.game_key,r.mode,r.status,r.winner,r.created_at,r.finished_at
  from public.dx_game_rooms r where r.player_x=auth.uid() or r.player_o=auth.uid()
  order by r.created_at desc limit greatest(1,least(coalesce(p_limit,20),50));
end $$;
revoke all on function public.dx_game_history(integer) from public,anon,authenticated;
grant execute on function public.dx_game_history(integer) to authenticated;

create or replace function public.dx_game_admin_catalog_list()
returns table(game_key text,title text,description text,enabled boolean,solo_enabled boolean,multiplayer_enabled boolean,ranked boolean,reward_xp integer,reward_coins integer,sort_order integer)
language plpgsql stable security definer set search_path='' as $$
begin
  if not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid()) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return query select c.game_key,c.title,c.description,c.enabled,c.solo_enabled,c.multiplayer_enabled,c.ranked,c.reward_xp,c.reward_coins,c.sort_order
  from public.dx_game_catalog c order by c.sort_order,c.title;
end $$;
revoke all on function public.dx_game_admin_catalog_list() from public,anon,authenticated;
grant execute on function public.dx_game_admin_catalog_list() to authenticated;

create or replace function public.dx_game_admin_update_config(
  p_game_key text,p_enabled boolean,p_solo_enabled boolean,p_multiplayer_enabled boolean,p_reward_xp integer,p_reward_coins integer
) returns void language plpgsql security definer set search_path='' as $$
declare v_ranked boolean;
begin
  if not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid()) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_enabled is null or p_solo_enabled is null or p_multiplayer_enabled is null
    or p_reward_xp is null or p_reward_coins is null
    or p_reward_xp not between 0 and 100 or p_reward_coins not between 0 and 50 then
    raise exception 'invalid game configuration' using errcode='22023';
  end if;
  select ranked into v_ranked from public.dx_game_catalog where game_key=p_game_key for update;
  if not found then raise exception 'game not found' using errcode='P0002'; end if;
  if p_game_key='memory-pairs' and p_multiplayer_enabled then
    raise exception 'memory pairs is single-player only' using errcode='22023';
  end if;
  if not v_ranked and (p_reward_xp<>0 or p_reward_coins<>0) then
    raise exception 'practice game cannot issue rewards' using errcode='22023';
  end if;
  if not p_solo_enabled and not p_multiplayer_enabled then
    raise exception 'at least one mode must remain enabled' using errcode='22023';
  end if;
  update public.dx_game_catalog set enabled=p_enabled,solo_enabled=p_solo_enabled,multiplayer_enabled=p_multiplayer_enabled,
    reward_xp=p_reward_xp,reward_coins=p_reward_coins,updated_at=now() where game_key=p_game_key;
end $$;
revoke all on function public.dx_game_admin_update_config(text,boolean,boolean,boolean,integer,integer) from public,anon,authenticated;
grant execute on function public.dx_game_admin_update_config(text,boolean,boolean,boolean,integer,integer) to authenticated;

create or replace function public.dx_game_admin_set_enabled(p_game_key text,p_enabled boolean)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid()) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  update public.dx_game_catalog set enabled=p_enabled,updated_at=now() where game_key=p_game_key;
  if not found then raise exception 'game not found' using errcode='P0002'; end if;
end $$;
revoke all on function public.dx_game_admin_set_enabled(text,boolean) from public,anon,authenticated;
grant execute on function public.dx_game_admin_set_enabled(text,boolean) to authenticated;

commit;
