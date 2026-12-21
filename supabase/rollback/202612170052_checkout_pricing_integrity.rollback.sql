-- Rollback migration 052 -> 051: restores legacy 3-argument dx_store_checkout and release gate 51.
begin;

drop function if exists public.dx_store_checkout(uuid,uuid,text,jsonb,integer,integer);
drop function if exists public.dx_store_checkout_quote(uuid,text);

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

drop function if exists public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_v62op() rename to dx_platform_release_status;
alter function dx_private.dx_platform_release_status() set schema public;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
notify pgrst, 'reload schema';
commit;
