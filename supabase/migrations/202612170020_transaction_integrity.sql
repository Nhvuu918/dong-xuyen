-- Serialize cart updates, check-ins and event edits with their competing operations.
begin;
create or replace function public.dx_store_cart_add(p_product_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_product public.dx_store_products%rowtype; v_count integer;
begin
  if v_user is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text||':store-checkout',0));
  select * into v_product from public.dx_store_products where id=p_product_id and status='active' for share;
  if not found or v_product.seller_id=v_user or (v_product.seller_id is not null and (not dx_private.dx_user_is_active(v_product.seller_id) or not exists(select 1 from public.dx_store_seller_profiles sp where sp.user_id=v_product.seller_id and sp.status='approved')))
    or (v_product.stock_count is not null and v_product.stock_count<1) or exists(select 1 from public.dx_store_entitlements e where e.owner_id=v_user and e.product_id=p_product_id and e.status='active') then
    raise exception 'product unavailable' using errcode='22023';
  end if;
  select count(*) into v_count from public.dx_store_cart_items where user_id=v_user;
  if v_count>=20 and not exists(select 1 from public.dx_store_cart_items where user_id=v_user and product_id=p_product_id) then
    raise exception 'cart limit' using errcode='54000';
  end if;
  insert into public.dx_store_cart_items(user_id,product_id) values(v_user,p_product_id) on conflict do nothing;
  return true;
end $$;

create or replace function public.dx_store_cart_remove(p_product_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text||':store-checkout',0));
  delete from public.dx_store_cart_items where user_id=auth.uid() and product_id=p_product_id;
  return found;
end $$;

create or replace function public.dx_store_checkout(p_idempotency_key uuid,p_recipient_id uuid default null,p_promo_code text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_user uuid:=auth.uid(); v_recipient uuid; v_existing public.dx_store_orders%rowtype; v_order uuid;
  v_subtotal integer; v_discount integer:=0; v_total integer; v_promo public.dx_store_promotions%rowtype;
  v_code text; v_balance bigint; v_count integer; v_item record; v_seller record;
begin
  if v_user is null or not dx_private.dx_actor_active() or p_idempotency_key is null or (p_promo_code is not null and char_length(p_promo_code)>24) then raise exception 'forbidden' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text||':store-checkout',0));
  select * into v_existing from public.dx_store_orders where buyer_id=v_user and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.recipient_id is distinct from coalesce(p_recipient_id,v_user)
      or (select code from public.dx_store_promotions where id=v_existing.promotion_id)
        is distinct from nullif(upper(btrim(p_promo_code)),'') then
      raise exception 'checkout key conflict' using errcode='22023';
    end if;
    return jsonb_build_object('order_id',v_existing.id,'total_coins',v_existing.total_coins,
      'discount_coins',v_existing.discount_coins,'status',v_existing.status,'idempotent',true);
  end if;
  v_recipient:=coalesce(p_recipient_id,v_user);
  if v_recipient<>v_user then
    if not dx_private.dx_user_is_active(v_recipient) or dx_private.dx_are_blocked(v_user,v_recipient)
      or not exists(select 1 from public.dx_friendships f where f.user_low=least(v_user,v_recipient) and f.user_high=greatest(v_user,v_recipient) and f.status='accepted') then
      raise exception 'recipient unavailable' using errcode='42501';
    end if;
  end if;
  perform 1 from public.dx_store_cart_items where user_id=v_user for update;
  perform 1 from public.dx_store_products p join public.dx_store_cart_items ci on ci.product_id=p.id
    where ci.user_id=v_user order by p.id for update of p;
  select count(*),coalesce(sum(p.price_coins),0) into v_count,v_subtotal
  from public.dx_store_cart_items ci join public.dx_store_products p on p.id=ci.product_id
  where ci.user_id=v_user and p.status='active' and (p.stock_count is null or p.stock_count>0)
    and (p.seller_id is null or (p.seller_id<>v_user and dx_private.dx_user_is_active(p.seller_id) and exists(select 1 from public.dx_store_seller_profiles sp where sp.user_id=p.seller_id and sp.status='approved')))
    and (v_recipient=v_user or p.giftable)
    and not exists(select 1 from public.dx_store_entitlements e where e.owner_id=v_recipient and e.product_id=p.id and e.status='active');
  if v_count=0 or v_count<>(select count(*) from public.dx_store_cart_items where user_id=v_user) then raise exception 'cart contains unavailable items' using errcode='22023'; end if;
  if p_promo_code is not null and btrim(p_promo_code)<>'' then
    v_code:=upper(btrim(p_promo_code));
    select * into v_promo from public.dx_store_promotions where code=v_code and enabled for update;
    if not found or now()<v_promo.starts_at or now()>v_promo.ends_at
      or (v_promo.max_redemptions is not null and (select count(*) from public.dx_store_promotion_redemptions where promotion_id=v_promo.id)>=v_promo.max_redemptions)
      or (select count(*) from public.dx_store_promotion_redemptions where promotion_id=v_promo.id and user_id=v_user)>=v_promo.per_user_limit then
      raise exception 'promotion unavailable' using errcode='22023';
    end if;
    v_discount:=least(v_subtotal, v_promo.max_discount_coins, floor(v_subtotal::numeric*v_promo.discount_bps/10000)::integer);
  end if;
  v_total:=v_subtotal-v_discount;
  insert into public.dx_game_wallets(user_id)
    select v_user union select p.seller_id from public.dx_store_cart_items ci
    join public.dx_store_products p on p.id=ci.product_id
    where ci.user_id=v_user and p.seller_id is not null
    order by 1 on conflict(user_id) do nothing;
  perform 1 from public.dx_game_wallets w where w.user_id in (
    select v_user union select p.seller_id from public.dx_store_cart_items ci join public.dx_store_products p on p.id=ci.product_id where ci.user_id=v_user and p.seller_id is not null
  ) order by w.user_id for update;
  select coins into v_balance from public.dx_game_wallets where user_id=v_user;
  if coalesce(v_balance,0)<v_total then raise exception 'insufficient coins' using errcode='P0001'; end if;
  insert into public.dx_store_orders(buyer_id,recipient_id,subtotal_coins,discount_coins,total_coins,promotion_id,idempotency_key)
  values(v_user,v_recipient,v_subtotal,v_discount,v_total,v_promo.id,p_idempotency_key) returning id into v_order;

  with lines as (
    select p.*, row_number() over(order by p.id) rn,
      sum(p.price_coins) over(order by p.id rows between unbounded preceding and current row) cumulative_price
    from public.dx_store_cart_items ci join public.dx_store_products p on p.id=ci.product_id
    where ci.user_id=v_user
  ), allocated as (
    select lines.*, greatest(0,least(price_coins,v_discount-(cumulative_price-price_coins))) line_discount
    from lines
  )
  insert into public.dx_store_order_items(order_id,product_id,seller_id,title_snapshot,product_type,unit_price_coins,discount_coins,seller_credit_coins,platform_fee_coins)
  select v_order,id,seller_id,title,product_type,price_coins,line_discount,
    case when seller_id is null then 0 else floor((price_coins-line_discount)*0.90)::integer end,
    case when seller_id is null then 0 else (price_coins-line_discount)-floor((price_coins-line_discount)*0.90)::integer end
  from allocated;

  insert into public.dx_store_entitlements(owner_id,product_id,order_id)
  select v_recipient,oi.product_id,v_order from public.dx_store_order_items oi where oi.order_id=v_order;
  update public.dx_store_products p set stock_count=p.stock_count-1,updated_at=now()
  where p.stock_count is not null and exists(select 1 from public.dx_store_order_items oi where oi.order_id=v_order and oi.product_id=p.id);
  if v_total>0 then
    perform set_config('app.dx_wallet_entry_type','purchase',true);
    perform set_config('app.dx_wallet_source_type','store_order',true);
    perform set_config('app.dx_wallet_source_id',v_order::text,true);
    update public.dx_game_wallets set coins=coins-v_total,updated_at=now() where user_id=v_user;
  end if;
  for v_seller in select seller_id,sum(seller_credit_coins)::bigint amount from public.dx_store_order_items where order_id=v_order and seller_id is not null group by seller_id order by seller_id loop
    if v_seller.amount>0 then
      perform set_config('app.dx_wallet_entry_type','seller_sale',true);
      perform set_config('app.dx_wallet_source_type','store_order',true);
      perform set_config('app.dx_wallet_source_id',v_order::text,true);
      update public.dx_game_wallets set coins=coins+v_seller.amount,updated_at=now() where user_id=v_seller.seller_id;
    end if;
  end loop;
  if v_promo.id is not null then
    insert into public.dx_store_promotion_redemptions(promotion_id,user_id,order_id,discount_coins) values(v_promo.id,v_user,v_order,v_discount);
  end if;
  delete from public.dx_store_cart_items where user_id=v_user;
  return jsonb_build_object('order_id',v_order,'total_coins',v_total,'discount_coins',v_discount,'status','paid','idempotent',false);
end $$;

create or replace function public.dx_store_coin_transfer(p_recipient uuid,p_amount integer,p_note text,p_idempotency_key uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_id uuid; v_balance bigint; v_sent bigint;
begin
 if v_user is null or not dx_private.dx_actor_active() or p_recipient is null or p_recipient=v_user or p_idempotency_key is null
   or p_amount is null or p_amount not between 1 and 100 or p_note is null or char_length(p_note)>120 then
   raise exception 'invalid transfer' using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text||':coin-gift',0));
 select id into v_id from public.dx_store_coin_transfers where sender_id=v_user and idempotency_key=p_idempotency_key;
 if found then
   if not exists(select 1 from public.dx_store_coin_transfers t where t.id=v_id
     and t.recipient_id=p_recipient and t.amount_coins=p_amount and t.note=btrim(p_note)) then
     raise exception 'transfer key conflict' using errcode='22023';
   end if;
   return v_id;
 end if;
 if not dx_private.dx_user_is_active(p_recipient) or dx_private.dx_are_blocked(v_user,p_recipient)
   or not exists(select 1 from public.dx_friendships f where f.user_low=least(v_user,p_recipient) and f.user_high=greatest(v_user,p_recipient) and f.status='accepted') then
   raise exception 'recipient unavailable' using errcode='42501';
 end if;
 select coalesce(sum(amount_coins),0) into v_sent from public.dx_store_coin_transfers where sender_id=v_user and created_at>=date_trunc('day',now() at time zone 'utc') at time zone 'utc';
 if v_sent+p_amount>300 then raise exception 'daily gift limit' using errcode='54000'; end if;
 insert into public.dx_game_wallets(user_id) select u from unnest(array[v_user,p_recipient]) u order by u on conflict(user_id) do nothing;
 perform 1 from public.dx_game_wallets where user_id in (v_user,p_recipient) order by user_id for update;
 select coins into v_balance from public.dx_game_wallets where user_id=v_user;
 if v_balance<p_amount then raise exception 'insufficient coins' using errcode='P0001'; end if;
 insert into public.dx_store_coin_transfers(sender_id,recipient_id,amount_coins,note,idempotency_key)
 values(v_user,p_recipient,p_amount,btrim(p_note),p_idempotency_key) returning id into v_id;
 perform set_config('app.dx_wallet_entry_type','coin_gift_sent',true);
 perform set_config('app.dx_wallet_source_type','coin_transfer',true);
 perform set_config('app.dx_wallet_source_id',v_id::text,true);
 update public.dx_game_wallets set coins=coins-p_amount,updated_at=now() where user_id=v_user;
 perform set_config('app.dx_wallet_entry_type','coin_gift_received',true);
 update public.dx_game_wallets set coins=coins+p_amount,updated_at=now() where user_id=p_recipient;
 return v_id;
end $$;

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
    perform 1 from public.dx_map_events where id=p_event_id for update;
    if not found then raise exception 'event not found' using errcode='P0002'; end if;
    if p_capacity is not null and p_capacity < (select count(*) from public.dx_map_event_rsvps
      where event_id=p_event_id and status='going') then
      raise exception 'capacity below attendance' using errcode='23514';
    end if;
    update public.dx_map_events set place_id=p_place_id,slug=p_slug,title=btrim(p_title),summary=coalesce(p_summary,''),starts_at=p_starts_at,ends_at=p_ends_at,
      capacity=p_capacity,status=p_status,updated_by=v_actor,updated_at=now() where id=p_event_id returning id into v_id;
    if v_id is null then raise exception 'event not found' using errcode='P0002'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.dx_map_checkin(p_place_id uuid,p_latitude double precision,p_longitude double precision,p_idempotency_key uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_actor uuid:=auth.uid(); v_place public.dx_map_places%rowtype; v_existing public.dx_map_checkins%rowtype;
  v_day date:=(now() at time zone 'utc')::date; v_daily public.dx_map_reward_daily%rowtype;
  v_distance double precision; v_xp integer:=0; v_coins integer:=0; v_id uuid; v_rate public.dx_map_checkin_rate_limits%rowtype;
begin
  if v_actor is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_place_id is null or p_idempotency_key is null or p_latitude is null or p_latitude not between -90 and 90 or p_longitude is null or p_longitude is null or p_longitude not between -180 and 180 then
    raise exception 'invalid check-in request' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(v_actor::text,0));
  select * into v_existing from public.dx_map_checkins where user_id=v_actor and idempotency_key=p_idempotency_key;
  if found and v_existing.place_id<>p_place_id then
    raise exception 'checkin key conflict' using errcode='22023';
  end if;
  if found then return jsonb_build_object('checkin_id',v_existing.id,'status','already_processed','xp',v_existing.xp_awarded,'coins',v_existing.coins_awarded); end if;
  select * into v_place from public.dx_map_places where id=p_place_id and status='published' for share;
  if not found then raise exception 'place unavailable' using errcode='P0002'; end if;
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
end $$;

create or replace function public.dx_platform_release_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_required_tables text[] := array[
    'public.site_public_content',
    'public.dx_profiles',
    'public.dx_conversations',
    'public.dx_conversation_members',
    'public.dx_messages',
    'public.dx_friendships',
    'public.dx_notifications',
    'public.dx_user_presence',
    'public.dx_community_reports',
    'public.dx_game_catalog',
    'public.dx_game_rooms',
    'public.dx_game_join_attempts',
    'public.dx_game_moves',
    'public.dx_game_wallets',
    'public.dx_game_reward_daily',
    'public.dx_game_rewards',
    'public.dx_gomoku_rooms',
    'public.dx_gomoku_join_attempts',
    'public.dx_gomoku_moves',
    'public.dx_gomoku_rewards',
    'public.dx_game_user_stats',
    'public.dx_game_achievements',
    'public.dx_game_user_achievements',
    'public.dx_game_quests',
    'public.dx_game_user_quests',
    'public.dx_game_meta_rewards',
    'public.dx_coin_ledger',
    'public.dx_store_categories',
    'public.dx_store_seller_profiles',
    'public.dx_store_products',
    'public.dx_store_cart_items',
    'public.dx_store_promotions',
    'public.dx_store_orders',
    'public.dx_store_order_items',
    'public.dx_store_entitlements',
    'public.dx_store_promotion_redemptions',
    'public.dx_store_coin_transfers',
    'public.dx_map_places',
    'public.dx_map_events',
    'public.dx_map_event_rsvps',
    'public.dx_map_checkins',
    'public.dx_map_checkin_rate_limits',
    'public.dx_map_reward_daily'
  ];
  v_rls_tables text[] := array[
    'public.site_public_content',
    'public.dx_profiles',
    'public.dx_conversations',
    'public.dx_conversation_members',
    'public.dx_messages',
    'public.dx_friendships',
    'public.dx_notifications',
    'public.dx_user_presence',
    'public.dx_community_reports',
    'public.dx_game_catalog',
    'public.dx_game_rooms',
    'public.dx_game_join_attempts',
    'public.dx_game_moves',
    'public.dx_game_wallets',
    'public.dx_game_reward_daily',
    'public.dx_game_rewards',
    'public.dx_gomoku_rooms',
    'public.dx_gomoku_join_attempts',
    'public.dx_gomoku_moves',
    'public.dx_gomoku_rewards',
    'public.dx_game_user_stats',
    'public.dx_game_achievements',
    'public.dx_game_user_achievements',
    'public.dx_game_quests',
    'public.dx_game_user_quests',
    'public.dx_game_meta_rewards',
    'public.dx_coin_ledger',
    'public.dx_store_categories',
    'public.dx_store_seller_profiles',
    'public.dx_store_products',
    'public.dx_store_cart_items',
    'public.dx_store_promotions',
    'public.dx_store_orders',
    'public.dx_store_order_items',
    'public.dx_store_entitlements',
    'public.dx_store_promotion_redemptions',
    'public.dx_store_coin_transfers',
    'public.dx_map_places',
    'public.dx_map_events',
    'public.dx_map_event_rsvps',
    'public.dx_map_checkins',
    'public.dx_map_checkin_rate_limits',
    'public.dx_map_reward_daily',
    'dx_private.cms_drafts',
    'dx_private.media_assets'
  ];
  v_private_tables text[] := array[
    'dx_private.admin_slots',
    'dx_private.cms_revisions',
    'dx_private.cms_drafts',
    'dx_private.media_assets',
    'dx_private.member_media_upload_events',
    'dx_private.user_blocks'
  ];
  v_required_functions text[] := array[
    'public.dx_session_active()',
    'public.dx_is_admin()',
    'public.dx_publish_home(jsonb,bigint)',
    'public.dx_save_home_draft(jsonb,bigint)',
    'public.dx_register_media_asset(text,text,text,bigint,text,text)',
    'public.dx_send_message(uuid,text,uuid)',
    'public.dx_create_group(text,text,uuid[])',
    'public.dx_game_play_move(uuid,integer,integer)',
    'public.dx_gomoku_play_move(uuid,integer,integer)',
    'public.dx_store_checkout(uuid,uuid,text)',
    'public.dx_store_coin_transfer(uuid,integer,text,uuid)',
    'public.dx_map_event_rsvp(uuid,boolean)',
    'public.dx_map_checkin(uuid,double precision,double precision,uuid)',
    'public.dx_platform_release_status()'
  ];
  v_missing_tables integer;
  v_unprotected_tables integer;
  v_missing_functions integer;
  v_tables_ok boolean;
  v_rls_ok boolean;
  v_private_access_ok boolean;
  v_private_helpers_ok boolean;
  v_functions_ok boolean;
  v_storage_ok boolean;
  v_admin_slots_ok boolean;
  v_auth_triggers_ok boolean;
  v_ledger_triggers_ok boolean;
  v_security_definer_path_ok boolean;
  v_realtime_publication_ok boolean;
  v_unsafe_security_definers integer;
begin
  select pg_catalog.count(*) into v_missing_tables
  from pg_catalog.unnest(v_required_tables) as required(relation_name)
  where pg_catalog.to_regclass(required.relation_name) is null;

  select pg_catalog.count(*) into v_unprotected_tables
  from pg_catalog.unnest(v_rls_tables) as required(relation_name)
  left join pg_catalog.pg_class c on c.oid = pg_catalog.to_regclass(required.relation_name)
  where c.oid is null or c.relrowsecurity is not true or c.relforcerowsecurity is not true;

  select pg_catalog.count(*) into v_missing_functions
  from pg_catalog.unnest(v_required_functions) as required(signature)
  where pg_catalog.to_regprocedure(required.signature) is null;

  select pg_catalog.count(*) into v_unsafe_security_definers
  from pg_catalog.pg_proc p
  join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public','dx_private')
    and p.prosecdef
    and not (coalesce(p.proconfig, array[]::text[]) @> array['search_path=""']::text[]);

  v_security_definer_path_ok := v_unsafe_security_definers = 0;
  v_tables_ok := v_missing_tables = 0;
  v_rls_ok := v_unprotected_tables = 0;
  v_functions_ok := v_missing_functions = 0;

  -- The application subscribes to message and notification row changes.
  -- A missing publication/table silently degrades chat updates while the app appears ready.
  select
    exists(select 1 from pg_catalog.pg_publication p where p.pubname='supabase_realtime')
    and (
      select pg_catalog.count(*) = 2
      from pg_catalog.pg_publication_tables pt
      where pt.pubname='supabase_realtime'
        and pt.schemaname='public'
        and pt.tablename in ('dx_messages','dx_notifications')
    )
  into v_realtime_publication_ok;

  -- Authenticated users need schema USAGE to invoke the narrowly-scoped helpers
  -- referenced by RLS policies. That does not grant access to private tables.
  select
    pg_catalog.has_schema_privilege('authenticated','dx_private','USAGE')
    and not pg_catalog.has_schema_privilege('anon','dx_private','USAGE')
    and not exists (
      select 1
      from pg_catalog.unnest(v_private_tables) as required(relation_name)
      where pg_catalog.has_table_privilege('anon',required.relation_name,'SELECT,INSERT,UPDATE,DELETE')
         or pg_catalog.has_table_privilege('authenticated',required.relation_name,'SELECT,INSERT,UPDATE,DELETE')
    )
  into v_private_access_ok;

  -- Only the three helpers needed by RLS may be executed by authenticated users.
  -- Anonymous users must not execute any of them.
  select
    pg_catalog.has_function_privilege('authenticated','dx_private.dx_actor_active()','EXECUTE')
    and pg_catalog.has_function_privilege('authenticated','dx_private.dx_is_conversation_member(uuid)','EXECUTE')
    and pg_catalog.has_function_privilege('authenticated','dx_private.dx_can_view_presence(uuid)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','dx_private.dx_actor_active()','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','dx_private.dx_is_conversation_member(uuid)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','dx_private.dx_can_view_presence(uuid)','EXECUTE')
    and not exists (
      select 1
      from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid=p.pronamespace
      where n.nspname='dx_private'
        and p.oid not in (
          pg_catalog.to_regprocedure('dx_private.dx_actor_active()'),
          pg_catalog.to_regprocedure('dx_private.dx_is_conversation_member(uuid)'),
          pg_catalog.to_regprocedure('dx_private.dx_can_view_presence(uuid)')
        )
        and (
          pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE')
          or pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE')
        )
    )
  into v_private_helpers_ok;

  select
    pg_catalog.count(*) = 2
    and pg_catalog.bool_and(
      (b.id='dx-site-media' and b.public is true and b.file_size_limit=8388608
        and b.allowed_mime_types @> array['image/jpeg','image/png','image/webp']::text[])
      or
      (b.id='dx-member-media' and b.public is true and b.file_size_limit=5242880
        and b.allowed_mime_types @> array['image/jpeg','image/png','image/webp']::text[])
    )
  into v_storage_ok
  from storage.buckets b
  where b.id in ('dx-site-media','dx-member-media');

  select pg_catalog.count(*) = 2 into v_admin_slots_ok
  from dx_private.admin_slots a
  where dx_private.dx_user_is_active(a.user_id);

  select pg_catalog.count(*) = 2 into v_auth_triggers_ok
  from pg_catalog.pg_trigger t
  join pg_catalog.pg_class c on c.oid=t.tgrelid
  join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  where n.nspname='auth' and c.relname='users' and not t.tgisinternal and t.tgenabled<>'D'
    and t.tgname in ('dx_verified_member_after_insert','dx_verified_member_after_confirm');

  select pg_catalog.count(*) = 2 into v_ledger_triggers_ok
  from pg_catalog.pg_trigger t
  join pg_catalog.pg_class c on c.oid=t.tgrelid
  join pg_catalog.pg_namespace n on n.oid=c.relnamespace
  where n.nspname='public' and not t.tgisinternal and t.tgenabled<>'D'
    and ((c.relname='dx_game_wallets' and t.tgname='dx_wallet_ledger_insert_update')
      or (c.relname='dx_game_rewards' and t.tgname='dx_game_reward_completion_trigger'));

  return pg_catalog.jsonb_build_object(
    'version','3.0.0-alpha.31',
    'migration_level',20,
    'ready',v_tables_ok and v_rls_ok and v_private_access_ok and v_functions_ok and v_storage_ok
      and v_admin_slots_ok and v_auth_triggers_ok and v_ledger_triggers_ok
      and v_private_helpers_ok and v_security_definer_path_ok and v_realtime_publication_ok,
    'checks',pg_catalog.jsonb_build_object(
      'required_tables',v_tables_ok,
      'forced_rls',v_rls_ok,
      'private_schema_isolated',v_private_access_ok,
      'private_schema_helpers',v_private_helpers_ok,
      'core_functions',v_functions_ok,
      'storage_buckets',v_storage_ok,
      'admin_slots',v_admin_slots_ok,
      'member_provisioning_triggers',v_auth_triggers_ok,
      'economy_ledger_triggers',v_ledger_triggers_ok,
      'security_definer_search_path',v_security_definer_path_ok,
      'realtime_publication',v_realtime_publication_ok
    )
  );
end;
$$;

revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
comment on function public.dx_platform_release_status() is
  'Returns aggregate release readiness across all shipped modules, including privileged-function search_path hardening, without exposing user data, table names, credentials or raw errors.';

commit;
