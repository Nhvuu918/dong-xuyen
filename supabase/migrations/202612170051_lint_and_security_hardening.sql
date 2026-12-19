-- Iteration 62E: PL/pgSQL lint hardening, seller product ownership oracle fix, and EXPLAIN-verified indexes.
-- Keep runtime_version 3.0.0-alpha.63, signatures, RLS, grants, and transaction guarantees unchanged.
begin;

-- 1. Remove shadowed loop variable and STABLE to_jsonb() call inside IMMUTABLE helper.
create or replace function dx_private.dx_ttt_find_winning_cell(p_board jsonb,p_mark text)
returns integer language plpgsql immutable security definer set search_path='' as $$
declare v_try jsonb; v_mark jsonb;
begin
  if p_mark not in ('X','O') then return null; end if;
  v_mark:=case when p_mark='X' then '"X"'::jsonb else '"O"'::jsonb end;
  for i in 0..8 loop
    if p_board->i='null'::jsonb then
      v_try:=jsonb_set(p_board,array[i::text],v_mark,false);
      if dx_private.dx_ttt_winner(v_try)=p_mark then return i; end if;
    end if;
  end loop;
  return null;
end $$;
revoke all on function dx_private.dx_ttt_find_winning_cell(jsonb,text) from public,anon,authenticated;

-- 2. Remove shadowed loop variable v_step.
create or replace function dx_private.dx_gomoku_winner(p_board jsonb,p_last_cell integer)
returns text language plpgsql immutable security definer set search_path='' as $$
declare v_mark text; v_row integer; v_col integer; v_dr integer; v_dc integer; v_sign integer; v_r integer; v_c integer; v_count integer; v_idx integer;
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

-- 3. Remove unused v_increment and never-read v_progress from dx_game_record_completion.
create or replace function dx_private.dx_game_record_completion(p_user_id uuid,p_game_key text,p_result text)
returns void language plpgsql security definer set search_path='' as $$
declare v_games integer; v_wins integer; v_achievement record; v_quest record; v_period_start date; v_completed timestamptz;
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
    returning completed_at into v_completed;
    if found and v_completed is not null then
      perform dx_private.dx_award_game_meta(p_user_id,'quest:'||p_user_id::text||':'||v_quest.quest_key||':'||v_period_start::text,v_quest.reward_xp,v_quest.reward_coins);
    end if;
  end loop;
end $$;
revoke all on function dx_private.dx_game_record_completion(uuid,text,text) from public,anon,authenticated;

-- 4. Remove unused v_item from dx_store_checkout.
create or replace function public.dx_store_checkout(p_idempotency_key uuid,p_recipient_id uuid default null,p_promo_code text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_user uuid:=auth.uid(); v_recipient uuid; v_existing public.dx_store_orders%rowtype; v_order uuid;
  v_subtotal integer; v_discount integer:=0; v_total integer; v_promo public.dx_store_promotions%rowtype;
  v_code text; v_balance bigint; v_count integer; v_seller record;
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
revoke all on function public.dx_store_checkout(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.dx_store_checkout(uuid,uuid,text) to authenticated;

-- 5. Remove never-read v_seller and verify seller ownership before checking product_type immutability (closes sale-state oracle).
create or replace function public.dx_store_seller_product_save(p_product_id uuid,p_category_slug text,p_title text,p_description text,p_type text,p_price integer,p_giftable boolean,p_metadata jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_category uuid; v_id uuid;
begin
 if v_user is null or not dx_private.dx_actor_active() or p_category_slug is null or p_type is null or p_price is null or p_category_slug !~ '^[a-z0-9-]{2,40}$'
  or p_title is null or char_length(btrim(p_title)) not between 2 and 80 or p_description is null or char_length(p_description)>800
  or p_type not in ('profile_frame','profile_theme','sticker_pack','badge','gift') or p_price not between 1 and 100000
  or p_giftable is null or p_metadata is null or jsonb_typeof(p_metadata)<>'object' or octet_length(p_metadata::text)>4000 then
  raise exception 'invalid product' using errcode='22023'; end if;
 perform 1 from public.dx_store_seller_profiles where user_id=v_user and status='approved';
 if not found then raise exception 'seller not approved' using errcode='42501'; end if;
 select id into v_category from public.dx_store_categories where slug=p_category_slug and enabled;
 if not found then raise exception 'category unavailable' using errcode='22023'; end if;
 if p_product_id is null then
  v_id:=gen_random_uuid();
  insert into public.dx_store_products(id,seller_id,category_id,slug,title,description,product_type,price_coins,giftable,status,metadata)
  values(v_id,v_user,v_category,'seller-'||replace(v_id::text,'-',''),btrim(p_title),p_description,p_type,p_price,p_giftable,'pending',p_metadata);
 else
  perform 1 from public.dx_store_products where id=p_product_id and seller_id=v_user and status<>'archived' for update;
  if not found then raise exception 'product unavailable' using errcode='42501'; end if;
  if exists(select 1 from public.dx_store_entitlements e join public.dx_store_products p on p.id=e.product_id where p.id=p_product_id and p.seller_id=v_user and p.product_type<>p_type) then
    raise exception 'product type is immutable after sale' using errcode='22023';
  end if;
  update public.dx_store_products set category_id=v_category,title=btrim(p_title),description=p_description,product_type=p_type,
   price_coins=p_price,giftable=p_giftable,status='pending',metadata=p_metadata,updated_at=now()
  where id=p_product_id and seller_id=v_user and status<>'archived' returning id into v_id;
  if v_id is null then raise exception 'product unavailable' using errcode='42501'; end if;
 end if;
 return v_id;
end $$;
revoke all on function public.dx_store_seller_product_save(uuid,text,text,text,text,integer,boolean,jsonb) from public,anon,authenticated;
grant execute on function public.dx_store_seller_product_save(uuid,text,text,text,text,integer,boolean,jsonb) to authenticated;

-- 6. EXPLAIN-verified indexes: full notification feed pagination + friendships user_high lookup; drop redundant prefix index.
create index if not exists dx_notifications_user_feed_idx
  on public.dx_notifications(user_id,created_at desc,id desc);
drop index if exists public.dx_notifications_user_created_idx;
create index if not exists dx_friendships_user_high_status_idx
  on public.dx_friendships(user_high,status,created_at desc);

-- 7. Advance migration_level to 51 while keeping runtime_version 3.0.0-alpha.63.
alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v62c;
revoke all on function dx_private.dx_platform_release_status_v62c() from public,anon,authenticated;
create function public.dx_platform_release_status() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 s jsonb:=dx_private.dx_platform_release_status_v62c();
 ok boolean;
begin
 select exists(
   select 1 from pg_catalog.pg_proc p
   where p.oid=pg_catalog.to_regprocedure('public.dx_store_seller_product_save(uuid,text,text,text,text,integer,boolean,jsonb)')
     and p.prosecdef and p.proconfig @> array['search_path=""']
     and p.prosrc like '%and p.seller_id=v_user%'
 )
 and not exists (
   select from (values
    ('dx_private.dx_ttt_find_winning_cell(jsonb,text)',false,false),
    ('dx_private.dx_gomoku_winner(jsonb,integer)',false,false),
    ('dx_private.dx_game_record_completion(uuid,text,text)',false,false),
    ('public.dx_store_checkout(uuid,uuid,text)',false,true),
    ('public.dx_store_seller_product_save(uuid,text,text,text,text,integer,boolean,jsonb)',false,true)
   ) as expected(signature,anon_ok,auth_ok)
   left join pg_catalog.pg_proc p on p.oid=pg_catalog.to_regprocedure(expected.signature)
   where p.oid is null or not p.prosecdef
     or (p.proconfig @> array['search_path=""']) is not true
     or pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE') is distinct from expected.anon_ok
     or pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE') is distinct from expected.auth_ok
 )
 and pg_catalog.to_regclass('public.dx_notifications_user_feed_idx') is not null
 and pg_catalog.to_regclass('public.dx_friendships_user_high_status_idx') is not null
 into ok;
 s:=pg_catalog.jsonb_set(s,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.63'::text));
 s:=pg_catalog.jsonb_set(s,'{migration_level}',pg_catalog.to_jsonb(51));
 s:=pg_catalog.jsonb_set(s,'{checks,lint_security_hardening}',pg_catalog.to_jsonb(ok));
 return pg_catalog.jsonb_set(s,'{ready}',pg_catalog.to_jsonb(ok and coalesce((s->>'ready')::boolean,false)));
end $$;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
notify pgrst, 'reload schema';
commit;
