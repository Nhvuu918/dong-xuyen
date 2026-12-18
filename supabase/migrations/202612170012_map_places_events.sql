-- Iteration 19: curated places, events, private check-in rewards and community sharing.
-- Fresh V3 database only. Apply after migrations 001-011.
-- Privacy: only curated place coordinates are public. Member GPS coordinates are transient RPC inputs and are never stored.
begin;

create table public.dx_map_places (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check(slug ~ '^[a-z0-9-]{3,90}$'),
  title text not null check(char_length(btrim(title)) between 2 and 100),
  summary text not null default '' check(char_length(summary)<=300),
  description text not null default '' check(char_length(description)<=3000),
  category text not null check(category in ('culture','nature','food','community','event_space','other')),
  country_code text not null check(country_code ~ '^[A-Z]{2}$'),
  country_name text not null check(char_length(btrim(country_name)) between 2 and 80),
  region text not null default '' check(char_length(region)<=100),
  location_label text not null check(char_length(btrim(location_label)) between 2 and 180),
  latitude double precision not null check(latitude between -90 and 90),
  longitude double precision not null check(longitude between -180 and 180),
  checkin_radius_m integer not null default 300 check(checkin_radius_m between 50 and 1000),
  map_zoom smallint not null default 15 check(map_zoom between 3 and 19),
  featured boolean not null default false,
  status text not null default 'draft' check(status in ('draft','published','archived')),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);
create index dx_map_places_public_idx on public.dx_map_places(status,featured desc,country_code,category,title);
create index dx_map_places_geo_idx on public.dx_map_places(latitude,longitude) where status='published';

create table public.dx_map_events (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references public.dx_map_places(id) on delete restrict,
  slug text not null unique check(slug ~ '^[a-z0-9-]{3,90}$'),
  title text not null check(char_length(btrim(title)) between 3 and 120),
  summary text not null default '' check(char_length(summary)<=400),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  capacity integer check(capacity is null or capacity between 1 and 100000),
  status text not null default 'draft' check(status in ('draft','published','cancelled','archived')),
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check(ends_at>starts_at)
);
create index dx_map_events_public_idx on public.dx_map_events(status,starts_at) where status='published';
create index dx_map_events_place_idx on public.dx_map_events(place_id,starts_at desc);

create table public.dx_map_event_rsvps (
  event_id uuid not null references public.dx_map_events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'going' check(status in ('going','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(event_id,user_id)
);
create index dx_map_event_rsvps_user_idx on public.dx_map_event_rsvps(user_id,updated_at desc);

create table public.dx_map_checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  place_id uuid not null references public.dx_map_places(id) on delete restrict,
  checkin_day date not null,
  idempotency_key uuid not null,
  xp_awarded integer not null default 0 check(xp_awarded between 0 and 15),
  coins_awarded integer not null default 0 check(coins_awarded between 0 and 5),
  created_at timestamptz not null default now(),
  unique(user_id,place_id,checkin_day),
  unique(user_id,idempotency_key)
);
create index dx_map_checkins_user_idx on public.dx_map_checkins(user_id,created_at desc);

create table public.dx_map_checkin_rate_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null default now(),
  attempts smallint not null default 0 check(attempts between 0 and 12)
);

create table public.dx_map_reward_daily (
  user_id uuid not null references auth.users(id) on delete cascade,
  reward_day date not null,
  checkin_count integer not null default 0 check(checkin_count between 0 and 3),
  xp_awarded integer not null default 0 check(xp_awarded between 0 and 15),
  coins_awarded integer not null default 0 check(coins_awarded between 0 and 5),
  primary key(user_id,reward_day)
);

-- All reads and writes are mediated by narrow RPCs; no direct table access from clients.
do $$ declare t text; begin
  foreach t in array array['dx_map_places','dx_map_events','dx_map_event_rsvps','dx_map_checkins','dx_map_checkin_rate_limits','dx_map_reward_daily'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('alter table public.%I force row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
  end loop;
end $$;

create or replace function public.dx_map_places_list(
  p_query text default null,
  p_category text default null,
  p_country_code text default null,
  p_limit integer default 100
) returns table(
  place_id uuid,slug text,title text,summary text,category text,country_code text,country_name text,
  region text,location_label text,latitude double precision,longitude double precision,map_zoom smallint,featured boolean
)
language plpgsql stable security definer set search_path='' as $$
begin
  if p_query is not null and char_length(btrim(p_query))>80 then raise exception 'invalid query' using errcode='22023'; end if;
  if p_category is not null and p_category not in ('culture','nature','food','community','event_space','other') then raise exception 'invalid category' using errcode='22023'; end if;
  if p_country_code is not null and p_country_code !~ '^[A-Z]{2}$' then raise exception 'invalid country' using errcode='22023'; end if;
  return query
  select p.id,p.slug,p.title,p.summary,p.category,p.country_code,p.country_name,p.region,p.location_label,p.latitude,p.longitude,p.map_zoom,p.featured
  from public.dx_map_places p
  where p.status='published'
    and (p_category is null or p.category=p_category)
    and (p_country_code is null or p.country_code=p_country_code)
    and (p_query is null or p.title ilike '%'||btrim(p_query)||'%' or p.summary ilike '%'||btrim(p_query)||'%' or p.region ilike '%'||btrim(p_query)||'%')
  order by p.featured desc,p.country_name,p.region,p.title
  limit greatest(1,least(coalesce(p_limit,100),200));
end $$;
revoke all on function public.dx_map_places_list(text,text,text,integer) from public,anon,authenticated;
grant execute on function public.dx_map_places_list(text,text,text,integer) to anon,authenticated;

create or replace function public.dx_map_place_get(p_slug text)
returns table(
  place_id uuid,slug text,title text,summary text,description text,category text,country_code text,country_name text,
  region text,location_label text,latitude double precision,longitude double precision,map_zoom smallint,featured boolean,checkin_radius_m integer
)
language sql stable security definer set search_path='' as $$
  select p.id,p.slug,p.title,p.summary,p.description,p.category,p.country_code,p.country_name,p.region,p.location_label,
    p.latitude,p.longitude,p.map_zoom,p.featured,p.checkin_radius_m
  from public.dx_map_places p where p.slug=p_slug and p.status='published' limit 1;
$$;
revoke all on function public.dx_map_place_get(text) from public,anon,authenticated;
grant execute on function public.dx_map_place_get(text) to anon,authenticated;

create or replace function public.dx_map_events_list(p_place_id uuid default null,p_limit integer default 50)
returns table(event_id uuid,place_id uuid,place_slug text,place_title text,slug text,title text,summary text,starts_at timestamptz,ends_at timestamptz,capacity integer,going_count bigint,my_status text)
language plpgsql stable security definer set search_path='' as $$
begin
  return query
  select e.id,e.place_id,p.slug,p.title,e.slug,e.title,e.summary,e.starts_at,e.ends_at,e.capacity,
    (select count(*) from public.dx_map_event_rsvps r where r.event_id=e.id and r.status='going'),
    case when dx_private.dx_actor_active() then (select r.status from public.dx_map_event_rsvps r where r.event_id=e.id and r.user_id=auth.uid()) else null end
  from public.dx_map_events e join public.dx_map_places p on p.id=e.place_id
  where e.status='published' and p.status='published' and e.ends_at>=now()
    and (p_place_id is null or e.place_id=p_place_id)
  order by e.starts_at asc limit greatest(1,least(coalesce(p_limit,50),100));
end $$;
revoke all on function public.dx_map_events_list(uuid,integer) from public,anon,authenticated;
grant execute on function public.dx_map_events_list(uuid,integer) to anon,authenticated;

create or replace function public.dx_map_admin_events_list()
returns table(event_id uuid,place_id uuid,place_title text,slug text,title text,summary text,starts_at timestamptz,ends_at timestamptz,capacity integer,status text,going_count bigint)
language plpgsql security definer set search_path='' as $$
begin
  if not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots a where a.user_id=auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  return query select e.id,e.place_id,p.title,e.slug,e.title,e.summary,e.starts_at,e.ends_at,e.capacity,e.status,
    (select count(*) from public.dx_map_event_rsvps r where r.event_id=e.id and r.status='going')
  from public.dx_map_events e join public.dx_map_places p on p.id=e.place_id order by e.starts_at desc;
end $$;
revoke all on function public.dx_map_admin_events_list() from public,anon,authenticated;
grant execute on function public.dx_map_admin_events_list() to authenticated;

create or replace function public.dx_map_admin_places_list()
returns table(place_id uuid,slug text,title text,summary text,description text,category text,country_code text,country_name text,region text,location_label text,latitude double precision,longitude double precision,map_zoom smallint,checkin_radius_m integer,featured boolean,status text)
language plpgsql security definer set search_path='' as $$
begin
  if not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots a where a.user_id=auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
  return query select p.id,p.slug,p.title,p.summary,p.description,p.category,p.country_code,p.country_name,p.region,p.location_label,p.latitude,p.longitude,p.map_zoom,p.checkin_radius_m,p.featured,p.status
    from public.dx_map_places p order by p.updated_at desc,p.title;
end $$;
revoke all on function public.dx_map_admin_places_list() from public,anon,authenticated;
grant execute on function public.dx_map_admin_places_list() to authenticated;

create or replace function public.dx_map_admin_place_save(
  p_place_id uuid,p_slug text,p_title text,p_summary text,p_description text,p_category text,
  p_country_code text,p_country_name text,p_region text,p_location_label text,
  p_latitude double precision,p_longitude double precision,p_map_zoom integer,p_checkin_radius_m integer,
  p_featured boolean,p_status text
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_actor uuid:=auth.uid();
begin
  if v_actor is null or not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots a where a.user_id=v_actor) then raise exception 'forbidden' using errcode='42501'; end if;
  if p_slug is null or p_slug !~ '^[a-z0-9-]{3,90}$' or p_title is null or char_length(btrim(p_title)) not between 2 and 100
    or coalesce(char_length(p_summary),0)>300 or coalesce(char_length(p_description),0)>3000
    or p_category not in ('culture','nature','food','community','event_space','other')
    or p_country_code !~ '^[A-Z]{2}$' or p_country_name is null or char_length(btrim(p_country_name)) not between 2 and 80
    or coalesce(char_length(p_region),0)>100 or p_location_label is null or char_length(btrim(p_location_label)) not between 2 and 180
    or p_latitude is null or p_latitude not between -90 and 90 or p_longitude is null or p_longitude not between -180 and 180
    or p_map_zoom not between 3 and 19 or p_checkin_radius_m not between 50 and 1000
    or p_status not in ('draft','published','archived') or p_featured is null then
    raise exception 'invalid place' using errcode='22023';
  end if;
  if p_place_id is null then
    insert into public.dx_map_places(slug,title,summary,description,category,country_code,country_name,region,location_label,latitude,longitude,map_zoom,checkin_radius_m,featured,status,created_by,updated_by,published_at)
    values(p_slug,btrim(p_title),coalesce(p_summary,''),coalesce(p_description,''),p_category,p_country_code,btrim(p_country_name),coalesce(btrim(p_region),''),btrim(p_location_label),p_latitude,p_longitude,p_map_zoom,p_checkin_radius_m,p_featured,p_status,v_actor,v_actor,case when p_status='published' then now() else null end)
    returning id into v_id;
  else
    update public.dx_map_places set slug=p_slug,title=btrim(p_title),summary=coalesce(p_summary,''),description=coalesce(p_description,''),category=p_category,
      country_code=p_country_code,country_name=btrim(p_country_name),region=coalesce(btrim(p_region),''),location_label=btrim(p_location_label),
      latitude=p_latitude,longitude=p_longitude,map_zoom=p_map_zoom,checkin_radius_m=p_checkin_radius_m,featured=p_featured,status=p_status,
      updated_by=v_actor,updated_at=now(),published_at=case when p_status='published' then coalesce(published_at,now()) else null end
    where id=p_place_id returning id into v_id;
    if v_id is null then raise exception 'place not found' using errcode='P0002'; end if;
  end if;
  return v_id;
end $$;
revoke all on function public.dx_map_admin_place_save(uuid,text,text,text,text,text,text,text,text,text,double precision,double precision,integer,integer,boolean,text) from public,anon,authenticated;
grant execute on function public.dx_map_admin_place_save(uuid,text,text,text,text,text,text,text,text,text,double precision,double precision,integer,integer,boolean,text) to authenticated;

create or replace function public.dx_map_admin_event_save(
  p_event_id uuid,p_place_id uuid,p_slug text,p_title text,p_summary text,p_starts_at timestamptz,p_ends_at timestamptz,p_capacity integer,p_status text
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid; v_actor uuid:=auth.uid();
begin
  if v_actor is null or not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots a where a.user_id=v_actor) then raise exception 'forbidden' using errcode='42501'; end if;
  if p_place_id is null or not exists(select 1 from public.dx_map_places p where p.id=p_place_id and p.status='published')
    or p_slug is null or p_slug !~ '^[a-z0-9-]{3,90}$' or p_title is null or char_length(btrim(p_title)) not between 3 and 120
    or coalesce(char_length(p_summary),0)>400 or p_starts_at is null or p_ends_at is null or p_ends_at<=p_starts_at
    or (p_capacity is not null and p_capacity not between 1 and 100000) or p_status not in ('draft','published','cancelled','archived') then
    raise exception 'invalid event' using errcode='22023';
  end if;
  if p_event_id is null then
    insert into public.dx_map_events(place_id,slug,title,summary,starts_at,ends_at,capacity,status,created_by,updated_by)
    values(p_place_id,p_slug,btrim(p_title),coalesce(p_summary,''),p_starts_at,p_ends_at,p_capacity,p_status,v_actor,v_actor) returning id into v_id;
  else
    update public.dx_map_events set place_id=p_place_id,slug=p_slug,title=btrim(p_title),summary=coalesce(p_summary,''),starts_at=p_starts_at,ends_at=p_ends_at,
      capacity=p_capacity,status=p_status,updated_by=v_actor,updated_at=now() where id=p_event_id returning id into v_id;
    if v_id is null then raise exception 'event not found' using errcode='P0002'; end if;
  end if;
  return v_id;
end $$;
revoke all on function public.dx_map_admin_event_save(uuid,uuid,text,text,text,timestamptz,timestamptz,integer,text) from public,anon,authenticated;
grant execute on function public.dx_map_admin_event_save(uuid,uuid,text,text,text,timestamptz,timestamptz,integer,text) to authenticated;

create or replace function public.dx_map_event_rsvp(p_event_id uuid,p_going boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid(); v_event public.dx_map_events%rowtype; v_count bigint; v_status text;
begin
  if v_actor is null or not dx_private.dx_actor_active() or p_going is null then raise exception 'forbidden' using errcode='42501'; end if;
  select * into v_event from public.dx_map_events where id=p_event_id and status='published' and ends_at>=now() for update;
  if not found or not exists(select 1 from public.dx_map_places p where p.id=v_event.place_id and p.status='published') then raise exception 'event unavailable' using errcode='P0002'; end if;
  if p_going then
    select count(*) into v_count from public.dx_map_event_rsvps r where r.event_id=p_event_id and r.status='going';
    if v_event.capacity is not null and v_count>=v_event.capacity and not exists(select 1 from public.dx_map_event_rsvps r where r.event_id=p_event_id and r.user_id=v_actor and r.status='going') then
      raise exception 'event full' using errcode='23514';
    end if;
    insert into public.dx_map_event_rsvps(event_id,user_id,status) values(p_event_id,v_actor,'going')
    on conflict(event_id,user_id) do update set status='going',updated_at=now();
    v_status:='going';
  else
    insert into public.dx_map_event_rsvps(event_id,user_id,status) values(p_event_id,v_actor,'cancelled')
    on conflict(event_id,user_id) do update set status='cancelled',updated_at=now();
    v_status:='cancelled';
  end if;
  return jsonb_build_object('event_id',p_event_id,'status',v_status);
end $$;
revoke all on function public.dx_map_event_rsvp(uuid,boolean) from public,anon,authenticated;
grant execute on function public.dx_map_event_rsvp(uuid,boolean) to authenticated;

create or replace function public.dx_map_checkin(p_place_id uuid,p_latitude double precision,p_longitude double precision,p_idempotency_key uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_actor uuid:=auth.uid(); v_place public.dx_map_places%rowtype; v_existing public.dx_map_checkins%rowtype;
  v_day date:=(now() at time zone 'utc')::date; v_daily public.dx_map_reward_daily%rowtype;
  v_distance double precision; v_xp integer:=0; v_coins integer:=0; v_id uuid; v_rate public.dx_map_checkin_rate_limits%rowtype;
begin
  if v_actor is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_place_id is null or p_idempotency_key is null or p_latitude is null or p_latitude not between -90 and 90 or p_longitude is null or p_longitude not between -180 and 180 then
    raise exception 'invalid check-in request' using errcode='22023';
  end if;
  select * into v_existing from public.dx_map_checkins where user_id=v_actor and idempotency_key=p_idempotency_key;
  if found then return jsonb_build_object('checkin_id',v_existing.id,'status','already_processed','xp',v_existing.xp_awarded,'coins',v_existing.coins_awarded); end if;
  select * into v_place from public.dx_map_places where id=p_place_id and status='published';
  if not found then raise exception 'place unavailable' using errcode='P0002'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_actor::text,0));
  insert into public.dx_map_checkin_rate_limits(user_id,window_started_at,attempts) values(v_actor,now(),0) on conflict(user_id) do nothing;
  select * into v_rate from public.dx_map_checkin_rate_limits where user_id=v_actor for update;
  if v_rate.window_started_at<=now()-interval '15 minutes' then
    update public.dx_map_checkin_rate_limits set window_started_at=now(),attempts=1 where user_id=v_actor;
  elsif v_rate.attempts>=12 then
    return jsonb_build_object('status','rate_limited','xp',0,'coins',0);
  else
    update public.dx_map_checkin_rate_limits set attempts=attempts+1 where user_id=v_actor;
  end if;
  -- Haversine distance. Client coordinates are used transiently and are deliberately not persisted.
  v_distance:=6371000*2*asin(sqrt(least(1,greatest(0,
    power(sin(radians(p_latitude-v_place.latitude)/2),2)+
    cos(radians(v_place.latitude))*cos(radians(p_latitude))*power(sin(radians(p_longitude-v_place.longitude)/2),2)
  ))));
  if v_distance>v_place.checkin_radius_m then return jsonb_build_object('status','outside_radius','xp',0,'coins',0); end if;
  if exists(select 1 from public.dx_map_checkins c where c.user_id=v_actor and c.place_id=p_place_id and c.checkin_day=v_day) then
    return jsonb_build_object('status','already_checked_in','xp',0,'coins',0);
  end if;
  insert into public.dx_map_reward_daily(user_id,reward_day) values(v_actor,v_day) on conflict(user_id,reward_day) do nothing;
  select * into v_daily from public.dx_map_reward_daily where user_id=v_actor and reward_day=v_day for update;
  if v_daily.checkin_count>=3 then
    return jsonb_build_object('status','daily_limit_reached','xp',0,'coins',0);
  end if;
  v_xp:=least(5,greatest(0,15-v_daily.xp_awarded));
  v_coins:=least(2,greatest(0,5-v_daily.coins_awarded));
  insert into public.dx_map_checkins(user_id,place_id,checkin_day,idempotency_key,xp_awarded,coins_awarded)
  values(v_actor,p_place_id,v_day,p_idempotency_key,v_xp,v_coins) returning id into v_id;
  update public.dx_map_reward_daily set checkin_count=checkin_count+1,xp_awarded=xp_awarded+v_xp,coins_awarded=coins_awarded+v_coins
  where user_id=v_actor and reward_day=v_day;
  if v_xp>0 or v_coins>0 then
    insert into public.dx_game_wallets(user_id,xp,coins) values(v_actor,0,0) on conflict(user_id) do nothing;
    perform set_config('app.dx_wallet_entry_type','quest_reward',true);
    perform set_config('app.dx_wallet_source_type','map_checkin',true);
    perform set_config('app.dx_wallet_source_id',p_place_id::text,true);
    update public.dx_game_wallets set xp=xp+v_xp,coins=coins+v_coins,updated_at=now() where user_id=v_actor;
  end if;
  return jsonb_build_object('checkin_id',v_id,'status','checked_in','xp',v_xp,'coins',v_coins,'distance_m',round(v_distance)::integer);
exception when unique_violation then
  select * into v_existing from public.dx_map_checkins where user_id=auth.uid() and (idempotency_key=p_idempotency_key or (place_id=p_place_id and checkin_day=(now() at time zone 'utc')::date));
  if found then return jsonb_build_object('checkin_id',v_existing.id,'status','already_checked_in','xp',v_existing.xp_awarded,'coins',v_existing.coins_awarded); end if;
  raise;
end $$;
revoke all on function public.dx_map_checkin(uuid,double precision,double precision,uuid) from public,anon,authenticated;
grant execute on function public.dx_map_checkin(uuid,double precision,double precision,uuid) to authenticated;

create or replace function public.dx_map_my_checkins(p_limit integer default 30)
returns table(checkin_id uuid,place_id uuid,place_slug text,place_title text,checkin_day date,xp_awarded integer,coins_awarded integer,created_at timestamptz)
language plpgsql security definer set search_path='' as $$
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  return query select c.id,c.place_id,p.slug,p.title,c.checkin_day,c.xp_awarded,c.coins_awarded,c.created_at
  from public.dx_map_checkins c join public.dx_map_places p on p.id=c.place_id
  where c.user_id=auth.uid() order by c.created_at desc limit greatest(1,least(coalesce(p_limit,30),100));
end $$;
revoke all on function public.dx_map_my_checkins(integer) from public,anon,authenticated;
grant execute on function public.dx_map_my_checkins(integer) to authenticated;

create or replace function public.dx_map_share_place(p_conversation_id uuid,p_place_id uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_place public.dx_map_places%rowtype; v_message uuid;
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  select * into v_place from public.dx_map_places where id=p_place_id and status='published';
  if not found then raise exception 'place unavailable' using errcode='P0002'; end if;
  v_message:=public.dx_send_message(p_conversation_id,'Địa điểm Đông Xuyên: '||v_place.title||E'\n'||v_place.location_label||E'\n/map/'||v_place.slug,null);
  return v_message;
end $$;
revoke all on function public.dx_map_share_place(uuid,uuid) from public,anon,authenticated;
grant execute on function public.dx_map_share_place(uuid,uuid) to authenticated;

commit;
