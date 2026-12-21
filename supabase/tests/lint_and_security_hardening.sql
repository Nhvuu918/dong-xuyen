-- Iteration 62E acceptance: seller sale-state oracle closure, helper outputs, indexes, and release gate.
begin;
do $$
declare
  s1 uuid:='51000000-0000-4000-8000-000000000001';
  s2 uuid:='51000000-0000-4000-8000-000000000002';
  buyer uuid:='51000000-0000-4000-8000-000000000003';
  sess_s1 uuid:='51000000-0000-4000-8000-000000000011';
  sess_s2 uuid:='51000000-0000-4000-8000-000000000012';
  prod uuid;
  ord uuid;
  claims_s2 text;
  rel jsonb;
begin
  -- Verify release gate 051
  select public.dx_platform_release_status() into rel;
  if rel->>'version'<>'3.0.0-alpha.63' or (rel->>'migration_level')::int <> 53
     or coalesce((rel->'checks'->>'lint_security_hardening')::boolean,false) is not true then
    raise exception 'release status mismatch for 051: %', rel;
  end if;

  -- Verify IMMUTABLE Tic-Tac-Toe winning helper & Gomoku winner helper
  if dx_private.dx_ttt_find_winning_cell('["X","X",null,null,null,null,null,null,null]'::jsonb,'X')<>2 then
    raise exception 'dx_ttt_find_winning_cell failed for X';
  end if;
  if dx_private.dx_ttt_find_winning_cell('["O","O",null,null,null,null,null,null,null]'::jsonb,'Z') is not null then
    raise exception 'dx_ttt_find_winning_cell accepted invalid mark';
  end if;
  if dx_private.dx_gomoku_winner(
    jsonb_set(jsonb_set(jsonb_set(jsonb_set(jsonb_set(
      (select jsonb_agg('null'::jsonb) from generate_series(0,224)),
      '{0}','"X"'),'{1}','"X"'),'{2}','"X"'),'{3}','"X"'),'{4}','"X"'),
    4
  )<>'X' then
    raise exception 'dx_gomoku_winner failed horizontal 5-in-a-row';
  end if;

  -- Verify indexes
  if pg_catalog.to_regclass('public.dx_notifications_user_feed_idx') is null
     or pg_catalog.to_regclass('public.dx_friendships_user_high_status_idx') is null
     or pg_catalog.to_regclass('public.dx_notifications_user_created_idx') is not null then
    raise exception 'expected index state mismatch for 051';
  end if;

  -- Verify seller ownership check closes product-type-immutability oracle
  insert into auth.users(id,email,email_confirmed_at) values
    (s1,'s1-051@gmail.com',now()),(s2,'s2-051@gmail.com',now()),(buyer,'b-051@gmail.com',now());
  insert into auth.sessions(id,user_id) values (sess_s1,s1),(sess_s2,s2);
  insert into public.dx_profiles(user_id,display_name) values (s1,'Seller 1'),(s2,'Seller 2'),(buyer,'Buyer')
  on conflict (user_id) do update set display_name=excluded.display_name;
  insert into public.dx_store_seller_profiles(user_id,store_name,description,status) values
    (s1,'Shop 1','D1','approved'),(s2,'Shop 2','D2','approved');
  insert into public.dx_store_products(seller_id,category_id,slug,title,description,product_type,price_coins,giftable,status,metadata)
  values (s1,(select id from public.dx_store_categories where slug='badge' limit 1),'s1-prod-051','Badge 051','Desc','badge',10,true,'active','{}'::jsonb)
  returning id into prod;
  insert into public.dx_store_orders(buyer_id,recipient_id,subtotal_coins,discount_coins,total_coins,idempotency_key)
  values (buyer,buyer,10,0,10,gen_random_uuid()) returning id into ord;
  insert into public.dx_store_entitlements(owner_id,product_id,order_id,status)
  values (buyer,prod,ord,'active');

  claims_s2:=json_build_object('sub',s2::text,'session_id',sess_s2::text,'role','authenticated')::text;
  perform set_config('request.jwt.claims',claims_s2,true);
  set local role authenticated;
  begin
    -- Seller 2 probes Seller 1's sold product with a different product_type -> must get 42501, NOT 22023.
    perform public.dx_store_seller_product_save(prod,'badge','Hijack','Desc','gift',20,true,'{}'::jsonb);
    raise exception 'seller 2 edited seller 1 product';
  exception
    when insufficient_privilege then null;
    when others then raise exception 'oracle leak or wrong sqlstate: % %', sqlstate, sqlerrm;
  end;
  reset role;
end $$;
rollback;
