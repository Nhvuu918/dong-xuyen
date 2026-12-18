-- Iteration 18: Commerce & Virtual Economy
-- Fresh V3 database only. Apply after migrations 001-010.
-- Digital goods only: no physical shipping, cash-out, or real-money payment processing.
begin;

-- Append-only wallet audit ledger. Existing balances are captured as opening balances.
create table public.dx_coin_ledger (
  id bigint generated always as identity primary key,
  event_key uuid not null default gen_random_uuid() unique,
  user_id uuid not null references auth.users(id) on delete restrict,
  delta_coins bigint not null default 0,
  delta_xp bigint not null default 0,
  balance_after_coins bigint not null check(balance_after_coins>=0),
  balance_after_xp bigint not null check(balance_after_xp>=0),
  entry_type text not null check(entry_type in ('opening_balance','game_reward','achievement_reward','quest_reward','purchase','seller_sale','coin_gift_sent','coin_gift_received','admin_adjustment')),
  source_type text not null default 'system' check(char_length(source_type) between 1 and 40),
  source_id text,
  note text not null default '' check(char_length(note)<=160),
  created_at timestamptz not null default now(),
  check(delta_coins<>0 or delta_xp<>0)
);
create index dx_coin_ledger_user_created_idx on public.dx_coin_ledger(user_id,created_at desc,id desc);
insert into public.dx_coin_ledger(user_id,delta_coins,delta_xp,balance_after_coins,balance_after_xp,entry_type,source_type,note)
select user_id,coins,xp,coins,xp,'opening_balance','migration','Opening balance before commerce ledger'
from public.dx_game_wallets where coins<>0 or xp<>0;

create or replace function dx_private.dx_log_wallet_delta()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  v_coins bigint;
  v_xp bigint;
  v_type text;
  v_source text;
  v_source_id text;
begin
  if tg_op='INSERT' then
    v_coins:=new.coins; v_xp:=new.xp;
  else
    v_coins:=new.coins-old.coins; v_xp:=new.xp-old.xp;
  end if;
  if v_coins=0 and v_xp=0 then return new; end if;
  v_type:=coalesce(nullif(current_setting('app.dx_wallet_entry_type',true),''),'game_reward');
  if v_type not in ('game_reward','achievement_reward','quest_reward','purchase','seller_sale','coin_gift_sent','coin_gift_received','admin_adjustment') then v_type:='admin_adjustment'; end if;
  v_source:=coalesce(nullif(current_setting('app.dx_wallet_source_type',true),''),'wallet_update');
  v_source_id:=nullif(current_setting('app.dx_wallet_source_id',true),'');
  insert into public.dx_coin_ledger(user_id,delta_coins,delta_xp,balance_after_coins,balance_after_xp,entry_type,source_type,source_id)
  values(new.user_id,v_coins,v_xp,new.coins,new.xp,v_type,left(v_source,40),v_source_id);
  return new;
end $$;
revoke all on function dx_private.dx_log_wallet_delta() from public,anon,authenticated;
create trigger dx_wallet_ledger_insert_update after insert or update of coins,xp on public.dx_game_wallets
for each row execute function dx_private.dx_log_wallet_delta();

create table public.dx_store_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check(slug ~ '^[a-z0-9-]{2,40}$'),
  title text not null check(char_length(btrim(title)) between 1 and 60),
  description text not null default '' check(char_length(description)<=240),
  sort_order integer not null default 100,
  enabled boolean not null default true
);
insert into public.dx_store_categories(slug,title,description,sort_order) values
 ('profile-style','Diện mạo hồ sơ','Khung avatar và phong cách trang cá nhân.',10),
 ('sticker-pack','Sticker','Bộ sticker dùng trong cộng đồng.',20),
 ('badge','Huy hiệu','Huy hiệu trang trí hồ sơ thành viên.',30),
 ('gift','Quà tặng','Vật phẩm số có thể tặng bạn bè.',40)
on conflict(slug) do update set title=excluded.title,description=excluded.description,sort_order=excluded.sort_order;

create table public.dx_store_seller_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  store_name text not null check(char_length(btrim(store_name)) between 2 and 60),
  description text not null default '' check(char_length(description)<=500),
  status text not null default 'pending' check(status in ('pending','approved','suspended','rejected')),
  applied_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null
);

create table public.dx_store_products (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid references auth.users(id) on delete restrict,
  category_id uuid not null references public.dx_store_categories(id) on delete restrict,
  slug text not null unique check(slug ~ '^[a-z0-9-]{3,90}$'),
  title text not null check(char_length(btrim(title)) between 2 and 80),
  description text not null default '' check(char_length(description)<=800),
  product_type text not null check(product_type in ('profile_frame','profile_theme','sticker_pack','badge','gift')),
  price_coins integer not null check(price_coins between 1 and 100000),
  stock_count integer check(stock_count is null or stock_count between 0 and 1000000),
  giftable boolean not null default true,
  status text not null default 'draft' check(status in ('draft','pending','active','rejected','archived')),
  metadata jsonb not null default '{}'::jsonb check(jsonb_typeof(metadata)='object' and octet_length(metadata::text)<=4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index dx_store_products_catalog_idx on public.dx_store_products(status,category_id,created_at desc);
create index dx_store_products_seller_idx on public.dx_store_products(seller_id,status,updated_at desc);

alter table public.dx_profiles
  add column equipped_frame_product_id uuid references public.dx_store_products(id) on delete set null,
  add column equipped_theme_product_id uuid references public.dx_store_products(id) on delete set null;

create table public.dx_store_cart_items (
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.dx_store_products(id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key(user_id,product_id)
);

create table public.dx_store_promotions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check(code ~ '^[A-Z0-9-]{3,24}$'),
  discount_bps integer not null check(discount_bps between 1 and 5000),
  max_discount_coins integer not null check(max_discount_coins between 1 and 100000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  max_redemptions integer check(max_redemptions is null or max_redemptions between 1 and 1000000),
  per_user_limit integer not null default 1 check(per_user_limit between 1 and 20),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  check(ends_at>starts_at)
);

create table public.dx_store_orders (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references auth.users(id) on delete restrict,
  recipient_id uuid not null references auth.users(id) on delete restrict,
  status text not null default 'paid' check(status in ('paid','refunded','cancelled')),
  subtotal_coins integer not null check(subtotal_coins>=0),
  discount_coins integer not null default 0 check(discount_coins>=0),
  total_coins integer not null check(total_coins>=0),
  promotion_id uuid references public.dx_store_promotions(id) on delete set null,
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  unique(buyer_id,idempotency_key),
  check(subtotal_coins-discount_coins=total_coins)
);
create index dx_store_orders_buyer_idx on public.dx_store_orders(buyer_id,created_at desc);
create index dx_store_orders_recipient_idx on public.dx_store_orders(recipient_id,created_at desc);

create table public.dx_store_order_items (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.dx_store_orders(id) on delete restrict,
  product_id uuid not null references public.dx_store_products(id) on delete restrict,
  seller_id uuid references auth.users(id) on delete restrict,
  title_snapshot text not null,
  product_type text not null,
  quantity integer not null default 1 check(quantity=1),
  unit_price_coins integer not null check(unit_price_coins>0),
  discount_coins integer not null default 0 check(discount_coins>=0),
  seller_credit_coins integer not null default 0 check(seller_credit_coins>=0),
  platform_fee_coins integer not null default 0 check(platform_fee_coins>=0),
  unique(order_id,product_id)
);

create table public.dx_store_entitlements (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  product_id uuid not null references public.dx_store_products(id) on delete restrict,
  order_id uuid not null references public.dx_store_orders(id) on delete restrict,
  status text not null default 'active' check(status in ('active','revoked')),
  acquired_at timestamptz not null default now(),
  unique(owner_id,product_id)
);
create index dx_store_entitlements_owner_idx on public.dx_store_entitlements(owner_id,status,acquired_at desc);

create table public.dx_store_promotion_redemptions (
  id bigint generated always as identity primary key,
  promotion_id uuid not null references public.dx_store_promotions(id) on delete restrict,
  user_id uuid not null references auth.users(id) on delete restrict,
  order_id uuid not null unique references public.dx_store_orders(id) on delete restrict,
  discount_coins integer not null check(discount_coins>=0),
  created_at timestamptz not null default now()
);
create index dx_store_promo_user_idx on public.dx_store_promotion_redemptions(promotion_id,user_id,created_at desc);

create table public.dx_store_coin_transfers (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete restrict,
  recipient_id uuid not null references auth.users(id) on delete restrict,
  amount_coins integer not null check(amount_coins between 1 and 100),
  note text not null default '' check(char_length(note)<=120),
  idempotency_key uuid not null,
  created_at timestamptz not null default now(),
  unique(sender_id,idempotency_key),
  check(sender_id<>recipient_id)
);
create index dx_store_coin_transfers_sender_idx on public.dx_store_coin_transfers(sender_id,created_at desc);
create index dx_store_coin_transfers_recipient_idx on public.dx_store_coin_transfers(recipient_id,created_at desc);

-- Seed platform-owned digital goods. Images can be attached later through Media Library.
insert into public.dx_store_products(seller_id,category_id,slug,title,description,product_type,price_coins,giftable,status,metadata)
select null,c.id,'pear-blossom-frame','Khung Hoa Lê','Khung avatar trắng ngà với họa tiết hoa lê.', 'profile_frame',120,true,'active','{"accent":"#B49A6B","icon":"flower-2"}'::jsonb
from public.dx_store_categories c where c.slug='profile-style'
on conflict(slug) do nothing;
insert into public.dx_store_products(seller_id,category_id,slug,title,description,product_type,price_coins,giftable,status,metadata)
select null,c.id,'jade-river-theme','Thanh Ngọc','Tông xanh ngọc thanh lịch cho hồ sơ cá nhân.', 'profile_theme',180,true,'active','{"accent":"#476B59","icon":"waves"}'::jsonb
from public.dx_store_categories c where c.slug='profile-style'
on conflict(slug) do nothing;
insert into public.dx_store_products(seller_id,category_id,slug,title,description,product_type,price_coins,giftable,status,metadata)
select null,c.id,'pear-sticker-pack','Sticker Hoa Lê','Bộ sticker chủ đề hoa lê cho cộng đồng.', 'sticker_pack',90,true,'active','{"accent":"#D9E4D7","icon":"flower-2"}'::jsonb
from public.dx_store_categories c where c.slug='sticker-pack'
on conflict(slug) do nothing;
insert into public.dx_store_products(seller_id,category_id,slug,title,description,product_type,price_coins,giftable,status,metadata)
select null,c.id,'first-light-badge','Huy hiệu Bình Minh','Huy hiệu ghi dấu hành trình Đông Xuyên.', 'badge',60,true,'active','{"accent":"#D9B879","icon":"sunrise"}'::jsonb
from public.dx_store_categories c where c.slug='badge'
on conflict(slug) do nothing;

-- Restrict direct access. All mutations go through SECURITY DEFINER RPCs.
do $$ declare t text; begin
  foreach t in array array['dx_coin_ledger','dx_store_categories','dx_store_seller_profiles','dx_store_products','dx_store_cart_items','dx_store_promotions','dx_store_orders','dx_store_order_items','dx_store_entitlements','dx_store_promotion_redemptions','dx_store_coin_transfers'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('alter table public.%I force row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
  end loop;
end $$;

create or replace function public.dx_store_catalog_list(p_category text default null)
returns table(product_id uuid,slug text,title text,description text,product_type text,price_coins integer,giftable boolean,category_slug text,category_title text,seller_name text,metadata jsonb)
language plpgsql stable security definer set search_path='' as $$
begin
  if p_category is not null and p_category !~ '^[a-z0-9-]{2,40}$' then raise exception 'invalid category' using errcode='22023'; end if;
  return query select p.id,p.slug,p.title,p.description,p.product_type,p.price_coins,p.giftable,c.slug,c.title,
    coalesce(s.store_name,'Đông Xuyên'),p.metadata
  from public.dx_store_products p join public.dx_store_categories c on c.id=p.category_id
  left join public.dx_store_seller_profiles s on s.user_id=p.seller_id
  where p.status='active' and c.enabled
    and (p.seller_id is null or (dx_private.dx_user_is_active(p.seller_id) and exists(select 1 from public.dx_store_seller_profiles sp where sp.user_id=p.seller_id and sp.status='approved')))
    and (p_category is null or c.slug=p_category)
  order by c.sort_order,p.created_at desc;
end $$;
revoke all on function public.dx_store_catalog_list(text) from public,anon,authenticated;
grant execute on function public.dx_store_catalog_list(text) to anon,authenticated;

create or replace function public.dx_store_cart_add(p_product_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_product public.dx_store_products%rowtype; v_count integer;
begin
  if v_user is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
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
revoke all on function public.dx_store_cart_add(uuid) from public,anon,authenticated;
grant execute on function public.dx_store_cart_add(uuid) to authenticated;

create or replace function public.dx_store_cart_remove(p_product_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  delete from public.dx_store_cart_items where user_id=auth.uid() and product_id=p_product_id;
  return found;
end $$;
revoke all on function public.dx_store_cart_remove(uuid) from public,anon,authenticated;
grant execute on function public.dx_store_cart_remove(uuid) to authenticated;

create or replace function public.dx_store_cart_get()
returns table(product_id uuid,slug text,title text,product_type text,price_coins integer,giftable boolean,category_title text)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  return query select p.id,p.slug,p.title,p.product_type,p.price_coins,p.giftable,c.title
  from public.dx_store_cart_items ci join public.dx_store_products p on p.id=ci.product_id
  join public.dx_store_categories c on c.id=p.category_id
  where ci.user_id=auth.uid() and p.status='active' order by ci.added_at;
end $$;
revoke all on function public.dx_store_cart_get() from public,anon,authenticated;
grant execute on function public.dx_store_cart_get() to authenticated;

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
  if found then return jsonb_build_object('order_id',v_existing.id,'total_coins',v_existing.total_coins,'status',v_existing.status,'idempotent',true); end if;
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
  insert into public.dx_game_wallets(user_id) values(v_user) on conflict(user_id) do nothing;
  insert into public.dx_game_wallets(user_id)
    select distinct p.seller_id from public.dx_store_cart_items ci join public.dx_store_products p on p.id=ci.product_id
    where ci.user_id=v_user and p.seller_id is not null and p.seller_id<>v_user on conflict(user_id) do nothing;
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
  select v_recipient,product_id,v_order from public.dx_store_order_items;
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

create or replace function public.dx_store_orders_list(p_limit integer default 20)
returns table(order_id uuid,recipient_id uuid,status text,subtotal_coins integer,discount_coins integer,total_coins integer,created_at timestamptz,item_count bigint)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select o.id,o.recipient_id,o.status,o.subtotal_coins,o.discount_coins,o.total_coins,o.created_at,count(i.id)
 from public.dx_store_orders o left join public.dx_store_order_items i on i.order_id=o.id
 where o.buyer_id=auth.uid() or o.recipient_id=auth.uid()
 group by o.id order by o.created_at desc limit greatest(1,least(coalesce(p_limit,20),50));
end $$;
revoke all on function public.dx_store_orders_list(integer) from public,anon,authenticated;
grant execute on function public.dx_store_orders_list(integer) to authenticated;

create or replace function public.dx_store_order_detail(p_order_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_order public.dx_store_orders%rowtype; v_items jsonb;
begin
 if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 select * into v_order from public.dx_store_orders where id=p_order_id and (buyer_id=auth.uid() or recipient_id=auth.uid());
 if not found then raise exception 'order unavailable' using errcode='42501'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('title',title_snapshot,'product_type',product_type,'quantity',quantity,'unit_price_coins',unit_price_coins,'discount_coins',discount_coins) order by id),'[]'::jsonb)
 into v_items from public.dx_store_order_items where order_id=v_order.id;
 return jsonb_build_object('id',v_order.id,'status',v_order.status,'subtotal_coins',v_order.subtotal_coins,'discount_coins',v_order.discount_coins,'total_coins',v_order.total_coins,'created_at',v_order.created_at,'items',v_items);
end $$;
revoke all on function public.dx_store_order_detail(uuid) from public,anon,authenticated;
grant execute on function public.dx_store_order_detail(uuid) to authenticated;

create or replace function public.dx_store_coin_ledger_get(p_limit integer default 30)
returns table(id bigint,delta_coins bigint,delta_xp bigint,balance_after_coins bigint,balance_after_xp bigint,entry_type text,source_type text,note text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select l.id,l.delta_coins,l.delta_xp,l.balance_after_coins,l.balance_after_xp,l.entry_type,l.source_type,l.note,l.created_at
 from public.dx_coin_ledger l where l.user_id=auth.uid() order by l.created_at desc,l.id desc limit greatest(1,least(coalesce(p_limit,30),100));
end $$;
revoke all on function public.dx_store_coin_ledger_get(integer) from public,anon,authenticated;
grant execute on function public.dx_store_coin_ledger_get(integer) to authenticated;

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
 if found then return v_id; end if;
 if not dx_private.dx_user_is_active(p_recipient) or dx_private.dx_are_blocked(v_user,p_recipient)
   or not exists(select 1 from public.dx_friendships f where f.user_low=least(v_user,p_recipient) and f.user_high=greatest(v_user,p_recipient) and f.status='accepted') then
   raise exception 'recipient unavailable' using errcode='42501';
 end if;
 select coalesce(sum(amount_coins),0) into v_sent from public.dx_store_coin_transfers where sender_id=v_user and created_at>date_trunc('day',now() at time zone 'utc') at time zone 'utc';
 if v_sent+p_amount>300 then raise exception 'daily gift limit' using errcode='54000'; end if;
 insert into public.dx_game_wallets(user_id) values(v_user),(p_recipient) on conflict(user_id) do nothing;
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
revoke all on function public.dx_store_coin_transfer(uuid,integer,text,uuid) from public,anon,authenticated;
grant execute on function public.dx_store_coin_transfer(uuid,integer,text,uuid) to authenticated;

create or replace function public.dx_store_seller_apply(p_store_name text,p_description text)
returns text language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid();
begin
 if v_user is null or not dx_private.dx_actor_active() or p_store_name is null or char_length(btrim(p_store_name)) not between 2 and 60 or p_description is null or char_length(p_description)>500 then
  raise exception 'invalid seller profile' using errcode='22023'; end if;
 insert into public.dx_store_seller_profiles(user_id,store_name,description,status) values(v_user,btrim(p_store_name),p_description,'pending')
 on conflict(user_id) do update set store_name=excluded.store_name,description=excluded.description,
 status=case when public.dx_store_seller_profiles.status='approved' then 'approved' else 'pending' end,applied_at=now();
 return (select status from public.dx_store_seller_profiles where user_id=v_user);
end $$;
revoke all on function public.dx_store_seller_apply(text,text) from public,anon,authenticated;
grant execute on function public.dx_store_seller_apply(text,text) to authenticated;

create or replace function public.dx_store_seller_get()
returns table(store_name text,description text,status text,applied_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select s.store_name,s.description,s.status,s.applied_at from public.dx_store_seller_profiles s where s.user_id=auth.uid();
end $$;
revoke all on function public.dx_store_seller_get() from public,anon,authenticated;
grant execute on function public.dx_store_seller_get() to authenticated;

create or replace function public.dx_store_seller_products_list()
returns table(product_id uuid,title text,description text,product_type text,price_coins integer,status text,updated_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select p.id,p.title,p.description,p.product_type,p.price_coins,p.status,p.updated_at from public.dx_store_products p where p.seller_id=auth.uid() order by p.updated_at desc;
end $$;
revoke all on function public.dx_store_seller_products_list() from public,anon,authenticated;
grant execute on function public.dx_store_seller_products_list() to authenticated;

create or replace function public.dx_store_seller_product_save(p_product_id uuid,p_category_slug text,p_title text,p_description text,p_type text,p_price integer,p_giftable boolean,p_metadata jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_seller public.dx_store_seller_profiles%rowtype; v_category uuid; v_id uuid;
begin
 if v_user is null or not dx_private.dx_actor_active() or p_category_slug is null or p_type is null or p_price is null or p_category_slug !~ '^[a-z0-9-]{2,40}$'
  or p_title is null or char_length(btrim(p_title)) not between 2 and 80 or p_description is null or char_length(p_description)>800
  or p_type not in ('profile_frame','profile_theme','sticker_pack','badge','gift') or p_price not between 1 and 100000
  or p_giftable is null or p_metadata is null or jsonb_typeof(p_metadata)<>'object' or octet_length(p_metadata::text)>4000 then
  raise exception 'invalid product' using errcode='22023'; end if;
 select * into v_seller from public.dx_store_seller_profiles where user_id=v_user and status='approved';
 if not found then raise exception 'seller not approved' using errcode='42501'; end if;
 select id into v_category from public.dx_store_categories where slug=p_category_slug and enabled;
 if not found then raise exception 'category unavailable' using errcode='22023'; end if;
 if p_product_id is null then
  v_id:=gen_random_uuid();
  insert into public.dx_store_products(id,seller_id,category_id,slug,title,description,product_type,price_coins,giftable,status,metadata)
  values(v_id,v_user,v_category,'seller-'||replace(v_id::text,'-',''),btrim(p_title),p_description,p_type,p_price,p_giftable,'pending',p_metadata);
 else
  if exists(select 1 from public.dx_store_entitlements e join public.dx_store_products p on p.id=e.product_id where p.id=p_product_id and p.product_type<>p_type) then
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

create or replace function public.dx_store_admin_sellers_list()
returns table(user_id uuid,store_name text,description text,status text,applied_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
 return query select s.user_id,s.store_name,s.description,s.status,s.applied_at from public.dx_store_seller_profiles s order by (s.status='pending') desc,s.applied_at;
end $$;
revoke all on function public.dx_store_admin_sellers_list() from public,anon,authenticated;
grant execute on function public.dx_store_admin_sellers_list() to authenticated;

create or replace function public.dx_store_admin_seller_review(p_user_id uuid,p_status text)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_updated boolean;
begin
 if auth.uid() is null or not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid()) or p_status is null or p_status not in ('approved','rejected','suspended') then raise exception 'forbidden' using errcode='42501'; end if;
 if p_status='approved' and not dx_private.dx_user_is_active(p_user_id) then raise exception 'seller account inactive' using errcode='42501'; end if;
 update public.dx_store_seller_profiles set status=p_status,reviewed_at=now(),reviewed_by=auth.uid() where user_id=p_user_id;
 v_updated:=found;
 if v_updated and p_status in ('rejected','suspended') then
   update public.dx_store_products set status='archived',updated_at=now() where seller_id=p_user_id and status in ('active','pending','draft');
 end if;
 return v_updated;
end $$;
revoke all on function public.dx_store_admin_seller_review(uuid,text) from public,anon,authenticated;
grant execute on function public.dx_store_admin_seller_review(uuid,text) to authenticated;

create or replace function public.dx_store_admin_products_list()
returns table(product_id uuid,seller_id uuid,title text,description text,product_type text,price_coins integer,status text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
 return query select p.id,p.seller_id,p.title,p.description,p.product_type,p.price_coins,p.status,p.created_at from public.dx_store_products p order by (p.status='pending') desc,p.created_at desc limit 200;
end $$;
revoke all on function public.dx_store_admin_products_list() from public,anon,authenticated;
grant execute on function public.dx_store_admin_products_list() to authenticated;

create or replace function public.dx_store_admin_product_review(p_product_id uuid,p_approve boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid()) or p_approve is null then raise exception 'forbidden' using errcode='42501'; end if;
 update public.dx_store_products set status=case when p_approve then 'active' else 'rejected' end,updated_at=now()
 where id=p_product_id and seller_id is not null and status='pending';
 return found;
end $$;
revoke all on function public.dx_store_admin_product_review(uuid,boolean) from public,anon,authenticated;
grant execute on function public.dx_store_admin_product_review(uuid,boolean) to authenticated;

create or replace function public.dx_store_admin_promotion_save(p_code text,p_discount_bps integer,p_max_discount integer,p_starts timestamptz,p_ends timestamptz,p_max_redemptions integer,p_per_user integer,p_enabled boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if auth.uid() is null or not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid())
  or p_code is null or upper(btrim(p_code)) !~ '^[A-Z0-9-]{3,24}$' or p_discount_bps is null or p_discount_bps not between 1 and 5000
  or p_max_discount is null or p_max_discount not between 1 and 100000 or p_starts is null or p_ends is null or p_ends<=p_starts
  or (p_max_redemptions is not null and p_max_redemptions not between 1 and 1000000) or p_per_user is null or p_per_user not between 1 and 20 or p_enabled is null then
  raise exception 'invalid promotion' using errcode='22023'; end if;
 insert into public.dx_store_promotions(code,discount_bps,max_discount_coins,starts_at,ends_at,max_redemptions,per_user_limit,enabled)
 values(upper(btrim(p_code)),p_discount_bps,p_max_discount,p_starts,p_ends,p_max_redemptions,p_per_user,p_enabled)
 on conflict(code) do update set discount_bps=excluded.discount_bps,max_discount_coins=excluded.max_discount_coins,
 starts_at=excluded.starts_at,ends_at=excluded.ends_at,max_redemptions=excluded.max_redemptions,per_user_limit=excluded.per_user_limit,enabled=excluded.enabled
 returning id into v_id;
 return v_id;
end $$;
revoke all on function public.dx_store_admin_promotion_save(text,integer,integer,timestamptz,timestamptz,integer,integer,boolean) from public,anon,authenticated;
grant execute on function public.dx_store_admin_promotion_save(text,integer,integer,timestamptz,timestamptz,integer,integer,boolean) to authenticated;

create or replace function public.dx_store_admin_product_save(p_product_id uuid,p_category_slug text,p_slug text,p_title text,p_description text,p_type text,p_price integer,p_giftable boolean,p_enabled boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_category uuid; v_id uuid;
begin
 if auth.uid() is null or not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid())
  or p_category_slug is null or p_slug is null or p_slug !~ '^[a-z0-9-]{3,90}$'
  or p_title is null or char_length(btrim(p_title)) not between 2 and 80 or p_description is null or char_length(p_description)>800
  or p_type is null or p_type not in ('profile_frame','profile_theme','sticker_pack','badge','gift')
  or p_price is null or p_price not between 1 and 100000 or p_giftable is null or p_enabled is null then
  raise exception 'invalid product' using errcode='22023'; end if;
 select id into v_category from public.dx_store_categories where slug=p_category_slug and enabled;
 if not found then raise exception 'category unavailable' using errcode='22023'; end if;
 if p_product_id is null then
  insert into public.dx_store_products(seller_id,category_id,slug,title,description,product_type,price_coins,giftable,status,metadata)
  values(null,v_category,p_slug,btrim(p_title),p_description,p_type,p_price,p_giftable,case when p_enabled then 'active' else 'archived' end,'{}'::jsonb)
  returning id into v_id;
 else
  if exists(select 1 from public.dx_store_entitlements e join public.dx_store_products p on p.id=e.product_id where p.id=p_product_id and p.product_type<>p_type) then
   raise exception 'product type is immutable after sale' using errcode='22023';
  end if;
  update public.dx_store_products set category_id=v_category,slug=p_slug,title=btrim(p_title),description=p_description,product_type=p_type,
   price_coins=p_price,giftable=p_giftable,status=case when p_enabled then 'active' else 'archived' end,updated_at=now()
  where id=p_product_id and seller_id is null returning id into v_id;
  if v_id is null then raise exception 'platform product unavailable' using errcode='42501'; end if;
 end if;
 return v_id;
end $$;
revoke all on function public.dx_store_admin_product_save(uuid,text,text,text,text,text,integer,boolean,boolean) from public,anon,authenticated;
grant execute on function public.dx_store_admin_product_save(uuid,text,text,text,text,text,integer,boolean,boolean) to authenticated;

create or replace function public.dx_store_admin_promotions_list()
returns table(id uuid,code text,discount_bps integer,max_discount_coins integer,starts_at timestamptz,ends_at timestamptz,enabled boolean)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
 return query select p.id,p.code,p.discount_bps,p.max_discount_coins,p.starts_at,p.ends_at,p.enabled from public.dx_store_promotions p order by p.created_at desc limit 100;
end $$;
revoke all on function public.dx_store_admin_promotions_list() from public,anon,authenticated;
grant execute on function public.dx_store_admin_promotions_list() to authenticated;


create or replace function public.dx_store_my_items()
returns table(entitlement_id uuid,product_id uuid,title text,product_type text,metadata jsonb,acquired_at timestamptz,is_equipped boolean)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select e.id,p.id,p.title,p.product_type,p.metadata,e.acquired_at,
   coalesce(pr.equipped_frame_product_id=p.id or pr.equipped_theme_product_id=p.id,false)
 from public.dx_store_entitlements e join public.dx_store_products p on p.id=e.product_id
 left join public.dx_profiles pr on pr.user_id=e.owner_id
 where e.owner_id=auth.uid() and e.status='active' order by e.acquired_at desc;
end $$;
revoke all on function public.dx_store_my_items() from public,anon,authenticated;
grant execute on function public.dx_store_my_items() to authenticated;

create or replace function public.dx_store_equip_item(p_product_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_type text; v_user uuid:=auth.uid();
begin
 if v_user is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 select p.product_type into v_type from public.dx_store_entitlements e join public.dx_store_products p on p.id=e.product_id
 where e.owner_id=v_user and e.product_id=p_product_id and e.status='active';
 if not found or v_type not in ('profile_frame','profile_theme') then raise exception 'item cannot be equipped' using errcode='22023'; end if;
 if v_type='profile_frame' then
   update public.dx_profiles set equipped_frame_product_id=p_product_id,updated_at=now() where user_id=v_user;
 else
   update public.dx_profiles set equipped_theme_product_id=p_product_id,updated_at=now() where user_id=v_user;
 end if;
 return found;
end $$;
revoke all on function public.dx_store_equip_item(uuid) from public,anon,authenticated;
grant execute on function public.dx_store_equip_item(uuid) to authenticated;

create or replace function public.dx_store_coin_transfer_history(p_limit integer default 20)
returns table(transfer_id uuid,other_user_id uuid,direction text,amount_coins integer,note text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select t.id,case when t.sender_id=auth.uid() then t.recipient_id else t.sender_id end,
   case when t.sender_id=auth.uid() then 'sent' else 'received' end,t.amount_coins,t.note,t.created_at
 from public.dx_store_coin_transfers t where t.sender_id=auth.uid() or t.recipient_id=auth.uid()
 order by t.created_at desc limit greatest(1,least(coalesce(p_limit,20),50));
end $$;
revoke all on function public.dx_store_coin_transfer_history(integer) from public,anon,authenticated;
grant execute on function public.dx_store_coin_transfer_history(integer) to authenticated;

drop function public.dx_get_member_profile(uuid);
create function public.dx_get_member_profile(p_user_id uuid)
returns table(user_id uuid,display_name text,quote text,bio text,avatar_path text,cover_path text,friend_status text,last_seen_at timestamptz,
 equipped_frame_title text,equipped_frame_metadata jsonb,equipped_theme_title text,equipped_theme_metadata jsonb)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() or not dx_private.dx_user_is_active(p_user_id)
    or dx_private.dx_are_blocked(auth.uid(),p_user_id) then raise exception 'profile unavailable' using errcode='42501'; end if;
  return query
  select p.user_id,p.display_name,p.quote,p.bio,p.avatar_path,p.cover_path,
    coalesce(f.status,'none'),case when dx_private.dx_can_view_presence(p.user_id) then pr.last_seen_at else null end,
    frame.title,frame.metadata,theme.title,theme.metadata
  from public.dx_profiles p
  left join public.dx_friendships f on f.user_low=least(auth.uid(),p.user_id) and f.user_high=greatest(auth.uid(),p.user_id)
  left join public.dx_user_presence pr on pr.user_id=p.user_id
  left join public.dx_store_products frame on frame.id=p.equipped_frame_product_id
  left join public.dx_store_products theme on theme.id=p.equipped_theme_product_id
  where p.user_id=p_user_id and p.user_id<>auth.uid();
end $$;
revoke all on function public.dx_get_member_profile(uuid) from public,anon,authenticated;
grant execute on function public.dx_get_member_profile(uuid) to authenticated;

commit;
