-- Migration 052 acceptance: atomic checkout quote, price_changed/cart_changed,
-- promo change, idempotent retry, legacy bypass refusal, and release gate 52.
begin;
do $$
declare
  buyer uuid:='52000000-0000-4000-8000-000000000001';
  other uuid:='52000000-0000-4000-8000-000000000002';
  sess_b uuid:='52000000-0000-4000-8000-000000000011';
  p1 uuid;
  p2 uuid;
  promo_code text:='QA52PROMO';
  rel jsonb;
  q jsonb;
  res jsonb;
  res_retry jsonb;
  idem uuid:=gen_random_uuid();
  bal_before bigint;
  bal_after bigint;
  caught boolean;
begin
  select public.dx_platform_release_status() into rel;
  if rel->>'version'<>'3.0.0-alpha.63' or (rel->>'migration_level')::int <> 52
     or coalesce((rel->'checks'->>'checkout_pricing_integrity')::boolean,false) is not true then
    raise exception 'release status mismatch for 052: %', rel;
  end if;

  if has_function_privilege('anon','public.dx_store_checkout(uuid,uuid,text)','EXECUTE')
     or has_function_privilege('authenticated','public.dx_store_checkout(uuid,uuid,text)','EXECUTE') then
    raise exception 'legacy 3-arg dx_store_checkout must remain revoked';
  end if;
  if has_function_privilege('anon','public.dx_store_checkout(uuid,uuid,text,jsonb,integer,integer)','EXECUTE')
     or not has_function_privilege('authenticated','public.dx_store_checkout(uuid,uuid,text,jsonb,integer,integer)','EXECUTE') then
    raise exception 'hardened 6-arg dx_store_checkout grants invalid';
  end if;
  if has_function_privilege('anon','public.dx_store_checkout_quote(uuid,text)','EXECUTE')
     or not has_function_privilege('authenticated','public.dx_store_checkout_quote(uuid,text)','EXECUTE') then
    raise exception 'dx_store_checkout_quote grants invalid';
  end if;

  -- Legacy 3-arg RPC fails even for privileged internal callers.
  caught:=false;
  begin
    perform public.dx_store_checkout(gen_random_uuid(),null,null);
  exception when sqlstate '22023' then
    caught:=sqlerrm='checkout_quote_required';
  end;
  if not caught then raise exception 'legacy checkout did not refuse bypass'; end if;

  insert into auth.users(id,email,email_confirmed_at) values
    (buyer,'buyer-052@gmail.com',now()),(other,'other-052@gmail.com',now());
  insert into auth.sessions(id,user_id) values (sess_b,buyer);
  insert into public.dx_profiles(user_id,display_name) values (buyer,'Buyer 052'),(other,'Other 052')
    on conflict (user_id) do update set display_name=excluded.display_name;
  insert into public.dx_game_wallets(user_id,coins) values (buyer,500)
    on conflict (user_id) do update set coins=500;
  insert into public.dx_store_products(seller_id,category_id,slug,title,description,product_type,price_coins,giftable,status,metadata)
    values (null,(select id from public.dx_store_categories where slug='badge' limit 1),'qa52-prod-1','Badge 052 A','Desc','badge',100,true,'active','{}'::jsonb)
    returning id into p1;
  insert into public.dx_store_products(seller_id,category_id,slug,title,description,product_type,price_coins,giftable,status,metadata)
    values (null,(select id from public.dx_store_categories where slug='badge' limit 1),'qa52-prod-2','Badge 052 B','Desc','badge',80,true,'active','{}'::jsonb)
    returning id into p2;
  insert into public.dx_store_promotions(code,title,discount_bps,max_discount_coins,per_user_limit,starts_at,ends_at,enabled)
    values (promo_code,'Promo 052',2000,50,1,now()-interval '1 hour',now()+interval '1 hour',true);

  perform set_config('request.jwt.claims',jsonb_build_object('sub',buyer::text,'session_id',sess_b::text,'role','authenticated')::text,true);
  perform set_config('role','authenticated',true);

  -- Put p1 in cart and fetch server quote with promo (100 - 20 = 80).
  perform public.dx_store_cart_add(p1);
  q:=public.dx_store_checkout_quote(null,promo_code);
  if (q->>'subtotal_coins')::int<>100 or (q->>'discount_coins')::int<>20 or (q->>'total_coins')::int<>80 then
    raise exception 'unexpected quote: %', q;
  end if;

  -- Price increase before commit -> price_changed, zero debit, zero orders.
  perform set_config('role','postgres',true);
  update public.dx_store_products set price_coins=120 where id=p1;
  perform set_config('role','authenticated',true);
  caught:=false;
  begin
    perform public.dx_store_checkout(gen_random_uuid(),null,promo_code,q->'items',100,80);
  exception when sqlstate '40001' then
    caught:=sqlerrm='price_changed';
  end;
  if not caught then raise exception 'price increase was not rejected'; end if;

  -- Price decrease before commit -> price_changed, zero debit.
  perform set_config('role','postgres',true);
  update public.dx_store_products set price_coins=90 where id=p1;
  perform set_config('role','authenticated',true);
  caught:=false;
  begin
    perform public.dx_store_checkout(gen_random_uuid(),null,promo_code,q->'items',100,80);
  exception when sqlstate '40001' then
    caught:=sqlerrm='price_changed';
  end;
  if not caught then raise exception 'price decrease was not rejected'; end if;

  -- Restore price to 100, change promo discount -> price_changed.
  perform set_config('role','postgres',true);
  update public.dx_store_products set price_coins=100 where id=p1;
  update public.dx_store_promotions set discount_bps=1000 where code=promo_code;
  perform set_config('role','authenticated',true);
  caught:=false;
  begin
    perform public.dx_store_checkout(gen_random_uuid(),null,promo_code,q->'items',100,80);
  exception when sqlstate '40001' then
    caught:=sqlerrm='price_changed';
  end;
  if not caught then raise exception 'promo change was not rejected'; end if;

  -- Restore promo, add p2 to cart -> cart_changed.
  perform set_config('role','postgres',true);
  update public.dx_store_promotions set discount_bps=2000 where code=promo_code;
  perform set_config('role','authenticated',true);
  perform public.dx_store_cart_add(p2);
  caught:=false;
  begin
    perform public.dx_store_checkout(gen_random_uuid(),null,promo_code,q->'items',100,80);
  exception when sqlstate '40001' then
    caught:=sqlerrm='cart_changed';
  end;
  if not caught then raise exception 'cart composition change was not rejected'; end if;

  -- Remove p2, verify no debit/orders happened during rejected attempts, then commit with fresh quote.
  perform public.dx_store_cart_remove(p2);
  perform set_config('role','postgres',true);
  select coins into bal_before from public.dx_game_wallets where user_id=buyer;
  if bal_before<>500 or exists(select 1 from public.dx_store_orders where buyer_id=buyer) then
    raise exception 'rejected checkout mutated wallet or orders';
  end if;
  perform set_config('role','authenticated',true);

  -- Commit succeeds with exact matching quote.
  res:=public.dx_store_checkout(idem,null,promo_code,q->'items',100,80);
  if res->>'status'<>'paid' or (res->>'total_coins')::int<>80 or (res->>'discount_coins')::int<>20 or (res->>'idempotent')::boolean then
    raise exception 'valid quoted checkout failed: %', res;
  end if;

  -- Timeout retry with same idempotency key succeeds even though cart is now empty.
  res_retry:=public.dx_store_checkout(idem,null,promo_code,q->'items',100,80);
  if res_retry->>'order_id'<>res->>'order_id' or not (res_retry->>'idempotent')::boolean then
    raise exception 'idempotent retry failed: %', res_retry;
  end if;

  -- Tampering expected total on retry raises checkout key conflict.
  caught:=false;
  begin
    perform public.dx_store_checkout(idem,null,promo_code,q->'items',100,70);
  exception when sqlstate '22023' then
    caught:=sqlerrm='checkout key conflict';
  end;
  if not caught then raise exception 'tampered retry was not rejected'; end if;

  -- Verify single debit, single order, single entitlement.
  perform set_config('role','postgres',true);
  select coins into bal_after from public.dx_game_wallets where user_id=buyer;
  if bal_after<>420
     or (select count(*) from public.dx_store_orders where buyer_id=buyer)<>1
     or (select count(*) from public.dx_store_entitlements where owner_id=buyer and product_id=p1)<>1
     or (select count(*) from public.dx_coin_ledger where user_id=buyer and entry_type='purchase')<>1 then
    raise exception 'ledger/inventory consistency mismatch after 052 checkout: bal=%', bal_after;
  end if;
end $$;
rollback;
select 'Migration 052 checkout pricing integrity contract passed' as result;
