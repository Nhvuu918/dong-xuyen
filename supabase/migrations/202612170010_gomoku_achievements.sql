-- Iteration 17: server-authoritative Gomoku, achievements and recurring quests.
-- Apply after migrations 001-009 on a disposable fresh V3 Supabase project.
begin;

alter table public.dx_game_catalog drop constraint if exists dx_game_catalog_game_key_check;
alter table public.dx_game_catalog add constraint dx_game_catalog_game_key_check
  check (game_key in ('tic-tac-toe','memory-pairs','gomoku'));

insert into public.dx_game_catalog(game_key,title,description,enabled,solo_enabled,multiplayer_enabled,ranked,reward_xp,reward_coins,sort_order)
values ('gomoku','Cờ Caro 15×15','Đấu trí năm quân liên tiếp cùng bạn bè trên bàn cờ 15×15.',true,false,true,true,35,10,15)
on conflict(game_key) do update set title=excluded.title,description=excluded.description,enabled=excluded.enabled,
 solo_enabled=excluded.solo_enabled,multiplayer_enabled=excluded.multiplayer_enabled,ranked=excluded.ranked,
 reward_xp=excluded.reward_xp,reward_coins=excluded.reward_coins,sort_order=excluded.sort_order,updated_at=now();

create table public.dx_gomoku_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique check(room_code ~ '^[A-F0-9]{12}$'),
  mode text not null default 'multiplayer' check(mode='multiplayer'),
  visibility text not null default 'private' check(visibility in ('private','public')),
  status text not null check(status in ('waiting','active','finished','abandoned')),
  created_by uuid not null references auth.users(id) on delete restrict,
  player_x uuid not null references auth.users(id) on delete restrict,
  player_o uuid references auth.users(id) on delete restrict,
  board jsonb not null default '[null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null]'::jsonb,
  current_turn text not null default 'X' check(current_turn in ('X','O')),
  winner text check(winner in ('X','O','draw')),
  version integer not null default 0 check(version>=0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz,
  check(jsonb_typeof(board)='array' and jsonb_array_length(board)=225),
  check(player_o is null or player_o<>player_x),
  check(status<>'waiting' or player_o is null),
  check(status<>'active' or player_o is not null),
  check((status='finished' and winner is not null and finished_at is not null) or (status<>'finished' and winner is null and finished_at is null))
);
create index dx_gomoku_rooms_waiting_idx on public.dx_gomoku_rooms(created_at desc) where status='waiting' and visibility='public';
create index dx_gomoku_rooms_x_idx on public.dx_gomoku_rooms(player_x,created_at desc);
create index dx_gomoku_rooms_o_idx on public.dx_gomoku_rooms(player_o,created_at desc) where player_o is not null;

create table public.dx_gomoku_join_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  attempted_at timestamptz not null default now()
);
create index dx_gomoku_join_attempts_user_time_idx on public.dx_gomoku_join_attempts(user_id,attempted_at desc);

create table public.dx_gomoku_moves (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.dx_gomoku_rooms(id) on delete cascade,
  move_no integer not null check(move_no>0),
  player_id uuid references auth.users(id) on delete set null,
  mark text not null check(mark in ('X','O')),
  cell smallint not null check(cell between 0 and 224),
  created_at timestamptz not null default now(),
  unique(room_id,move_no), unique(room_id,cell)
);

create table public.dx_gomoku_rewards (
  id bigint generated always as identity primary key,
  room_id uuid not null references public.dx_gomoku_rooms(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  xp integer not null check(xp>=0),
  coins integer not null check(coins>=0),
  result text not null check(result in ('win','loss','draw')),
  created_at timestamptz not null default now(),
  unique(room_id,user_id)
);

create table public.dx_game_user_stats (
  user_id uuid not null references auth.users(id) on delete cascade,
  game_key text not null references public.dx_game_catalog(game_key) on delete cascade,
  games_played integer not null default 0 check(games_played>=0),
  wins integer not null default 0 check(wins>=0),
  draws integer not null default 0 check(draws>=0),
  losses integer not null default 0 check(losses>=0),
  updated_at timestamptz not null default now(),
  primary key(user_id,game_key)
);

create table public.dx_game_achievements (
  achievement_key text primary key check(achievement_key ~ '^[a-z0-9-]{2,48}$'),
  title text not null check(char_length(title) between 1 and 80),
  description text not null check(char_length(description) between 1 and 240),
  scope_game_key text references public.dx_game_catalog(game_key) on delete cascade,
  metric text not null check(metric in ('games','wins')),
  target integer not null check(target between 1 and 100000),
  reward_xp integer not null default 0 check(reward_xp between 0 and 100),
  reward_coins integer not null default 0 check(reward_coins between 0 and 50),
  enabled boolean not null default true,
  sort_order integer not null default 100
);
create table public.dx_game_user_achievements (
  user_id uuid not null references auth.users(id) on delete cascade,
  achievement_key text not null references public.dx_game_achievements(achievement_key) on delete cascade,
  unlocked_at timestamptz not null default now(),
  primary key(user_id,achievement_key)
);

create table public.dx_game_quests (
  quest_key text primary key check(quest_key ~ '^[a-z0-9-]{2,48}$'),
  title text not null check(char_length(title) between 1 and 80),
  description text not null check(char_length(description) between 1 and 240),
  period text not null check(period in ('daily','weekly')),
  scope_game_key text references public.dx_game_catalog(game_key) on delete cascade,
  metric text not null check(metric in ('plays','wins')),
  target integer not null check(target between 1 and 100),
  reward_xp integer not null default 0 check(reward_xp between 0 and 100),
  reward_coins integer not null default 0 check(reward_coins between 0 and 50),
  enabled boolean not null default true,
  sort_order integer not null default 100
);
create table public.dx_game_user_quests (
  user_id uuid not null references auth.users(id) on delete cascade,
  quest_key text not null references public.dx_game_quests(quest_key) on delete cascade,
  period_start date not null,
  progress integer not null default 0 check(progress>=0),
  completed_at timestamptz,
  primary key(user_id,quest_key,period_start)
);
create table public.dx_game_meta_rewards (
  event_key text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  xp integer not null default 0 check(xp>=0),
  coins integer not null default 0 check(coins>=0),
  created_at timestamptz not null default now()
);

alter table public.dx_gomoku_rooms enable row level security;
alter table public.dx_gomoku_rooms force row level security;
alter table public.dx_gomoku_join_attempts enable row level security;
alter table public.dx_gomoku_join_attempts force row level security;
alter table public.dx_gomoku_moves enable row level security;
alter table public.dx_gomoku_moves force row level security;
alter table public.dx_gomoku_rewards enable row level security;
alter table public.dx_gomoku_rewards force row level security;
alter table public.dx_game_user_stats enable row level security;
alter table public.dx_game_user_stats force row level security;
alter table public.dx_game_achievements enable row level security;
alter table public.dx_game_achievements force row level security;
alter table public.dx_game_user_achievements enable row level security;
alter table public.dx_game_user_achievements force row level security;
alter table public.dx_game_quests enable row level security;
alter table public.dx_game_quests force row level security;
alter table public.dx_game_user_quests enable row level security;
alter table public.dx_game_user_quests force row level security;
alter table public.dx_game_meta_rewards enable row level security;
alter table public.dx_game_meta_rewards force row level security;
revoke all on public.dx_gomoku_rooms,public.dx_gomoku_join_attempts,public.dx_gomoku_moves,public.dx_gomoku_rewards,
 public.dx_game_user_stats,public.dx_game_achievements,public.dx_game_user_achievements,public.dx_game_quests,
 public.dx_game_user_quests,public.dx_game_meta_rewards from public,anon,authenticated;

create or replace function dx_private.dx_gomoku_winner(p_board jsonb,p_last_cell integer)
returns text language plpgsql immutable security definer set search_path='' as $$
declare v_mark text; v_row integer; v_col integer; v_dr integer; v_dc integer; v_sign integer; v_step integer; v_r integer; v_c integer; v_count integer; v_idx integer;
begin
  if jsonb_typeof(p_board)<>'array' or jsonb_array_length(p_board)<>225 or p_last_cell not between 0 and 224 then raise exception 'invalid gomoku board' using errcode='22023'; end if;
  v_mark:=p_board->>p_last_cell;
  if v_mark is null or v_mark not in ('X','O') then raise exception 'last cell is empty' using errcode='22023'; end if;
  v_row:=p_last_cell/15; v_col:=p_last_cell%15;
  for v_dr,v_dc in select d.dr,d.dc from (values (1,0),(0,1),(1,1),(1,-1)) as d(dr,dc) loop
    v_count:=1;
    for v_sign in select s from (values(-1),(1)) as signs(s) loop
      for v_step in 1..4 loop
        v_r:=v_row+(v_dr*v_step*v_sign); v_c:=v_col+(v_dc*v_step*v_sign);
        exit when v_r<0 or v_r>=15 or v_c<0 or v_c>=15;
        v_idx:=v_r*15+v_c;
        exit when p_board->>v_idx is distinct from v_mark;
        v_count:=v_count+1;
      end loop;
    end loop;
    if v_count>=5 then return v_mark; end if;
  end loop;
  if not exists(select 1 from jsonb_array_elements(p_board) as cells(value) where cells.value='null'::jsonb) then return 'draw'; end if;
  return null;
end $$;
revoke all on function dx_private.dx_gomoku_winner(jsonb,integer) from public,anon,authenticated;

create or replace function dx_private.dx_award_gomoku_reward(p_room_id uuid,p_user_id uuid,p_xp integer,p_coins integer,p_result text)
returns void language plpgsql security definer set search_path='' as $$
declare v_inserted bigint; v_day public.dx_game_reward_daily%rowtype; v_xp integer; v_coins integer;
begin
  insert into public.dx_gomoku_rewards(room_id,user_id,xp,coins,result) values(p_room_id,p_user_id,0,0,p_result)
  on conflict(room_id,user_id) do nothing returning id into v_inserted;
  if v_inserted is null then return; end if;
  insert into public.dx_game_reward_daily(user_id,reward_day) values(p_user_id,(now() at time zone 'utc')::date)
  on conflict(user_id,reward_day) do nothing;
  select * into v_day from public.dx_game_reward_daily where user_id=p_user_id and reward_day=(now() at time zone 'utc')::date for update;
  if v_day.games_count>=10 then v_xp:=0; v_coins:=0;
  else v_xp:=least(greatest(p_xp,0),greatest(0,250-v_day.xp_awarded)); v_coins:=least(greatest(p_coins,0),greatest(0,80-v_day.coins_awarded)); end if;
  update public.dx_game_reward_daily set games_count=games_count+1,xp_awarded=xp_awarded+v_xp,coins_awarded=coins_awarded+v_coins
  where user_id=p_user_id and reward_day=(now() at time zone 'utc')::date;
  update public.dx_gomoku_rewards set xp=v_xp,coins=v_coins where id=v_inserted;
  insert into public.dx_game_wallets(user_id,xp,coins,updated_at) values(p_user_id,v_xp,v_coins,now())
  on conflict(user_id) do update set xp=public.dx_game_wallets.xp+excluded.xp,coins=public.dx_game_wallets.coins+excluded.coins,updated_at=now();
end $$;
revoke all on function dx_private.dx_award_gomoku_reward(uuid,uuid,integer,integer,text) from public,anon,authenticated;

create or replace function dx_private.dx_award_game_meta(p_user_id uuid,p_event_key text,p_xp integer,p_coins integer)
returns void language plpgsql security definer set search_path='' as $$
declare v_inserted text; v_day public.dx_game_reward_daily%rowtype; v_xp integer; v_coins integer;
begin
  insert into public.dx_game_meta_rewards(event_key,user_id,xp,coins) values(p_event_key,p_user_id,0,0)
  on conflict(event_key) do nothing returning event_key into v_inserted;
  if v_inserted is null then return; end if;
  insert into public.dx_game_reward_daily(user_id,reward_day) values(p_user_id,(now() at time zone 'utc')::date)
  on conflict(user_id,reward_day) do nothing;
  select * into v_day from public.dx_game_reward_daily where user_id=p_user_id and reward_day=(now() at time zone 'utc')::date for update;
  if v_day.games_count>=10 then v_xp:=0; v_coins:=0;
  else v_xp:=least(greatest(p_xp,0),greatest(0,250-v_day.xp_awarded)); v_coins:=least(greatest(p_coins,0),greatest(0,80-v_day.coins_awarded)); end if;
  update public.dx_game_reward_daily set xp_awarded=xp_awarded+v_xp,coins_awarded=coins_awarded+v_coins
  where user_id=p_user_id and reward_day=(now() at time zone 'utc')::date;
  update public.dx_game_meta_rewards set xp=v_xp,coins=v_coins where event_key=p_event_key;
  insert into public.dx_game_wallets(user_id,xp,coins,updated_at) values(p_user_id,v_xp,v_coins,now())
  on conflict(user_id) do update set xp=public.dx_game_wallets.xp+excluded.xp,coins=public.dx_game_wallets.coins+excluded.coins,updated_at=now();
end $$;
revoke all on function dx_private.dx_award_game_meta(uuid,text,integer,integer) from public,anon,authenticated;

create or replace function dx_private.dx_game_record_completion(p_user_id uuid,p_game_key text,p_result text)
returns void language plpgsql security definer set search_path='' as $$
declare v_games integer; v_wins integer; v_achievement record; v_quest record; v_period_start date; v_progress integer; v_completed timestamptz; v_increment integer;
begin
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

insert into public.dx_game_achievements(achievement_key,title,description,scope_game_key,metric,target,reward_xp,reward_coins,sort_order) values
 ('first-game','Bước chân đầu tiên','Hoàn thành ván có lưu kết quả đầu tiên.',null,'games',1,10,2,10),
 ('first-win','Chiến thắng đầu tiên','Giành chiến thắng đầu tiên.',null,'wins',1,20,5,20),
 ('ten-games','Người kiên trì','Hoàn thành 10 ván có lưu kết quả.',null,'games',10,30,8,30),
 ('gomoku-win','Kỳ thủ Caro','Thắng một ván Cờ Caro 15×15.','gomoku','wins',1,25,6,40),
 ('gomoku-five','Kỳ thủ bền bỉ','Thắng 5 ván Cờ Caro 15×15.','gomoku','wins',5,60,15,50)
on conflict(achievement_key) do update set title=excluded.title,description=excluded.description,scope_game_key=excluded.scope_game_key,
 metric=excluded.metric,target=excluded.target,reward_xp=excluded.reward_xp,reward_coins=excluded.reward_coins,enabled=true,sort_order=excluded.sort_order;

insert into public.dx_game_quests(quest_key,title,description,period,scope_game_key,metric,target,reward_xp,reward_coins,sort_order) values
 ('daily-play','Khởi động mỗi ngày','Hoàn thành 1 ván có lưu kết quả hôm nay.','daily',null,'plays',1,8,2,10),
 ('daily-win','Thắng một ván','Giành 1 chiến thắng hôm nay.','daily',null,'wins',1,12,3,20),
 ('weekly-play','Tuần lễ năng động','Hoàn thành 5 ván có lưu kết quả trong tuần.','weekly',null,'plays',5,35,8,30),
 ('weekly-gomoku','Thử thách Caro','Hoàn thành 2 ván Cờ Caro trong tuần.','weekly','gomoku','plays',2,25,6,40)
on conflict(quest_key) do update set title=excluded.title,description=excluded.description,period=excluded.period,scope_game_key=excluded.scope_game_key,
 metric=excluded.metric,target=excluded.target,reward_xp=excluded.reward_xp,reward_coins=excluded.reward_coins,enabled=true,sort_order=excluded.sort_order;

create or replace function public.dx_gomoku_create_room(p_visibility text default 'private')
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_code text; v_recent integer;
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_visibility not in ('private','public') then raise exception 'invalid visibility' using errcode='22023'; end if;
  if not exists(select 1 from public.dx_game_catalog where game_key='gomoku' and enabled and multiplayer_enabled) then raise exception 'game unavailable' using errcode='55000'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text||':gomoku-create',0));
  select count(*) into v_recent from public.dx_gomoku_rooms where created_by=auth.uid() and created_at>now()-interval '1 hour';
  if v_recent>=12 then raise exception 'room creation rate limit' using errcode='54000'; end if;
  v_id:=gen_random_uuid(); v_code:=upper(substr(replace(v_id::text,'-',''),1,12));
  insert into public.dx_gomoku_rooms(id,room_code,visibility,status,created_by,player_x)
  values(v_id,v_code,p_visibility,'waiting',auth.uid(),auth.uid());
  return v_id;
end $$;
revoke all on function public.dx_gomoku_create_room(text) from public,anon,authenticated;
grant execute on function public.dx_gomoku_create_room(text) to authenticated;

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

create or replace function public.dx_gomoku_room_get(p_room_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_room public.dx_gomoku_rooms%rowtype;
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  select * into v_room from public.dx_gomoku_rooms r where r.id=p_room_id and (r.player_x=auth.uid() or r.player_o=auth.uid());
  if not found then raise exception 'room unavailable' using errcode='42501'; end if;
  return jsonb_build_object('id',v_room.id,'room_code',v_room.room_code,'visibility',v_room.visibility,'status',v_room.status,
    'player_x',v_room.player_x,'player_o',v_room.player_o,'board',v_room.board,'current_turn',v_room.current_turn,
    'winner',v_room.winner,'version',v_room.version,'created_at',v_room.created_at,
    'moves',(select coalesce(jsonb_agg(jsonb_build_object('move_no',m.move_no,'mark',m.mark,'cell',m.cell,'player_id',m.player_id,'created_at',m.created_at) order by m.move_no),'[]'::jsonb) from public.dx_gomoku_moves m where m.room_id=v_room.id));
end $$;
revoke all on function public.dx_gomoku_room_get(uuid) from public,anon,authenticated;
grant execute on function public.dx_gomoku_room_get(uuid) to authenticated;

create or replace function public.dx_gomoku_play_move(p_room_id uuid,p_cell integer,p_expected_version integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_room public.dx_gomoku_rooms%rowtype; v_board jsonb; v_mark text; v_winner text; v_version integer; v_xp integer; v_coins integer; v_reward public.dx_game_catalog%rowtype;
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
    if v_winner='draw' then
      v_xp:=floor(v_reward.reward_xp*0.5)::integer; v_coins:=floor(v_reward.reward_coins*0.5)::integer;
      perform dx_private.dx_award_gomoku_reward(v_room.id,v_room.player_x,v_xp,v_coins,'draw');
      perform dx_private.dx_award_gomoku_reward(v_room.id,v_room.player_o,v_xp,v_coins,'draw');
      perform dx_private.dx_game_record_completion(v_room.player_x,'gomoku','draw');
      perform dx_private.dx_game_record_completion(v_room.player_o,'gomoku','draw');
    else
      v_xp:=v_reward.reward_xp; v_coins:=v_reward.reward_coins;
      perform dx_private.dx_award_gomoku_reward(v_room.id,case when v_winner='X' then v_room.player_x else v_room.player_o end,v_xp,v_coins,'win');
      perform dx_private.dx_award_gomoku_reward(v_room.id,case when v_winner='X' then v_room.player_o else v_room.player_x end,floor(v_xp*0.2)::integer,floor(v_coins*0.2)::integer,'loss');
      perform dx_private.dx_game_record_completion(case when v_winner='X' then v_room.player_x else v_room.player_o end,'gomoku','win');
      perform dx_private.dx_game_record_completion(case when v_winner='X' then v_room.player_o else v_room.player_x end,'gomoku','loss');
    end if;
  end if;
  return public.dx_gomoku_room_get(v_room.id);
end $$;
revoke all on function public.dx_gomoku_play_move(uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.dx_gomoku_play_move(uuid,integer,integer) to authenticated;

create or replace function public.dx_gomoku_room_list()
returns table(id uuid,room_code text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  return query select r.id,r.room_code,r.created_at from public.dx_gomoku_rooms r where r.status='waiting' and r.visibility='public'
    and exists(select 1 from public.dx_game_catalog c where c.game_key='gomoku' and c.enabled and c.multiplayer_enabled)
    and r.created_at>now()-interval '24 hours' and r.created_by<>auth.uid() and not dx_private.dx_are_blocked(r.created_by,auth.uid())
    order by r.created_at desc limit 20;
end $$;
revoke all on function public.dx_gomoku_room_list() from public,anon,authenticated;
grant execute on function public.dx_gomoku_room_list() to authenticated;

create or replace function public.dx_gomoku_history(p_limit integer default 10)
returns table(id uuid,status text,winner text,created_at timestamptz,finished_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  return query select r.id,r.status,r.winner,r.created_at,r.finished_at from public.dx_gomoku_rooms r
    where r.player_x=auth.uid() or r.player_o=auth.uid() order by r.created_at desc limit greatest(1,least(coalesce(p_limit,10),30));
end $$;
revoke all on function public.dx_gomoku_history(integer) from public,anon,authenticated;
grant execute on function public.dx_gomoku_history(integer) to authenticated;

create or replace function public.dx_game_achievements_get()
returns table(achievement_key text,title text,description text,scope_game_key text,metric text,target integer,reward_xp integer,reward_coins integer,unlocked_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  return query select a.achievement_key,a.title,a.description,a.scope_game_key,a.metric,a.target,a.reward_xp,a.reward_coins,u.unlocked_at
    from public.dx_game_achievements a left join public.dx_game_user_achievements u on u.achievement_key=a.achievement_key and u.user_id=auth.uid()
    where a.enabled order by a.sort_order,a.achievement_key;
end $$;
revoke all on function public.dx_game_achievements_get() from public,anon,authenticated;
grant execute on function public.dx_game_achievements_get() to authenticated;

create or replace function public.dx_game_quests_get()
returns table(quest_key text,title text,description text,period text,scope_game_key text,metric text,target integer,current_progress integer,completed_at timestamptz,period_start date,reward_xp integer,reward_coins integer)
language plpgsql stable security definer set search_path='' as $$
declare v_today date:=(now() at time zone 'utc')::date;
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  return query select q.quest_key,q.title,q.description,q.period,q.scope_game_key,q.metric,q.target,coalesce(u.progress,0),u.completed_at,
    case when q.period='daily' then v_today else date_trunc('week',v_today::timestamp)::date end,q.reward_xp,q.reward_coins
  from public.dx_game_quests q left join public.dx_game_user_quests u on u.user_id=auth.uid() and u.quest_key=q.quest_key
    and u.period_start=case when q.period='daily' then v_today else date_trunc('week',v_today::timestamp)::date end
  where q.enabled order by q.sort_order,q.quest_key;
end $$;
revoke all on function public.dx_game_quests_get() from public,anon,authenticated;
grant execute on function public.dx_game_quests_get() to authenticated;


-- Enforce the Gomoku capability contract even when edited from the Admin Studio.
alter table public.dx_game_catalog add constraint dx_game_catalog_gomoku_mode_check
  check(game_key<>'gomoku' or (solo_enabled=false and multiplayer_enabled=true));

-- Existing Tic-Tac-Toe reward ledger becomes the common completion event source
-- for achievements and quests. The insert is idempotent because the reward ledger
-- already has a unique(room_id,user_id) constraint.
create or replace function dx_private.dx_on_game_reward_insert()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_game_key text;
begin
  select r.game_key into v_game_key from public.dx_game_rooms r where r.id=new.room_id;
  if v_game_key is not null then perform dx_private.dx_game_record_completion(new.user_id,v_game_key,new.result); end if;
  return new;
end $$;
revoke all on function dx_private.dx_on_game_reward_insert() from public,anon,authenticated;
drop trigger if exists dx_game_reward_completion_trigger on public.dx_game_rewards;
create trigger dx_game_reward_completion_trigger after insert on public.dx_game_rewards
for each row execute function dx_private.dx_on_game_reward_insert();

create or replace function public.dx_game_admin_update_quest(
  p_quest_key text,p_enabled boolean,p_target integer,p_reward_xp integer,p_reward_coins integer
) returns void language plpgsql security definer set search_path='' as $$
begin
  if not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid()) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_quest_key is null or p_enabled is null or p_target is null or p_target not between 1 and 100
    or p_reward_xp is null or p_reward_xp not between 0 and 100 or p_reward_coins is null or p_reward_coins not between 0 and 50 then
    raise exception 'invalid quest configuration' using errcode='22023';
  end if;
  update public.dx_game_quests set enabled=p_enabled,target=p_target,reward_xp=p_reward_xp,reward_coins=p_reward_coins
    where quest_key=p_quest_key;
  if not found then raise exception 'quest not found' using errcode='P0002'; end if;
end $$;
revoke all on function public.dx_game_admin_update_quest(text,boolean,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.dx_game_admin_update_quest(text,boolean,integer,integer,integer) to authenticated;

create or replace function public.dx_game_admin_quests_list()
returns table(quest_key text,title text,description text,period text,metric text,target integer,reward_xp integer,reward_coins integer,enabled boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid()) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return query select q.quest_key,q.title,q.description,q.period,q.metric,q.target,q.reward_xp,q.reward_coins,q.enabled
    from public.dx_game_quests q order by q.sort_order,q.quest_key;
end $$;
revoke all on function public.dx_game_admin_quests_list() from public,anon,authenticated;
grant execute on function public.dx_game_admin_quests_list() to authenticated;

create or replace function public.dx_game_admin_update_achievement(
  p_achievement_key text,p_enabled boolean,p_target integer,p_reward_xp integer,p_reward_coins integer
) returns void language plpgsql security definer set search_path='' as $$
begin
  if not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid()) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_achievement_key is null or p_enabled is null or p_target is null or p_target not between 1 and 100000
    or p_reward_xp is null or p_reward_xp not between 0 and 100 or p_reward_coins is null or p_reward_coins not between 0 and 50 then
    raise exception 'invalid achievement configuration' using errcode='22023';
  end if;
  update public.dx_game_achievements set enabled=p_enabled,target=p_target,reward_xp=p_reward_xp,reward_coins=p_reward_coins
    where achievement_key=p_achievement_key;
  if not found then raise exception 'achievement not found' using errcode='P0002'; end if;
end $$;
revoke all on function public.dx_game_admin_update_achievement(text,boolean,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.dx_game_admin_update_achievement(text,boolean,integer,integer,integer) to authenticated;

create or replace function public.dx_game_admin_achievements_list()
returns table(achievement_key text,title text,description text,metric text,target integer,reward_xp integer,reward_coins integer,enabled boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  if not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid()) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return query select a.achievement_key,a.title,a.description,a.metric,a.target,a.reward_xp,a.reward_coins,a.enabled
    from public.dx_game_achievements a order by a.sort_order,a.achievement_key;
end $$;
revoke all on function public.dx_game_admin_achievements_list() from public,anon,authenticated;
grant execute on function public.dx_game_admin_achievements_list() to authenticated;

commit;
