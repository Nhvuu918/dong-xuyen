-- DESTRUCTIVE rollback for disposable V3 test databases only.
begin;
drop function if exists public.dx_get_member_profile(uuid);
drop function if exists public.dx_store_equip_item(uuid);
drop function if exists public.dx_store_my_items();
alter table public.dx_profiles drop column if exists equipped_frame_product_id;
alter table public.dx_profiles drop column if exists equipped_theme_product_id;
create function public.dx_get_member_profile(p_user_id uuid)
returns table(user_id uuid,display_name text,quote text,bio text,avatar_path text,cover_path text,friend_status text,last_seen_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() or not dx_private.dx_user_is_active(p_user_id)
    or dx_private.dx_are_blocked(auth.uid(),p_user_id) then raise exception 'profile unavailable' using errcode='42501'; end if;
  return query select p.user_id,p.display_name,p.quote,p.bio,p.avatar_path,p.cover_path,
    coalesce(f.status,'none'),case when dx_private.dx_can_view_presence(p.user_id) then pr.last_seen_at else null end
  from public.dx_profiles p
  left join public.dx_friendships f on f.user_low=least(auth.uid(),p.user_id) and f.user_high=greatest(auth.uid(),p.user_id)
  left join public.dx_user_presence pr on pr.user_id=p.user_id
  where p.user_id=p_user_id and p.user_id<>auth.uid();
end $$;
revoke all on function public.dx_get_member_profile(uuid) from public,anon,authenticated;
grant execute on function public.dx_get_member_profile(uuid) to authenticated;
drop function if exists public.dx_store_coin_transfer_history(integer);
drop function if exists public.dx_store_admin_promotions_list();
drop function if exists public.dx_store_admin_product_save(uuid,text,text,text,text,text,integer,boolean,boolean);
drop function if exists public.dx_store_admin_promotion_save(text,integer,integer,timestamptz,timestamptz,integer,integer,boolean);
drop function if exists public.dx_store_admin_product_review(uuid,boolean);
drop function if exists public.dx_store_admin_products_list();
drop function if exists public.dx_store_admin_seller_review(uuid,text);
drop function if exists public.dx_store_admin_sellers_list();
drop function if exists public.dx_store_seller_product_save(uuid,text,text,text,text,integer,boolean,jsonb);
drop function if exists public.dx_store_seller_products_list();
drop function if exists public.dx_store_seller_get();
drop function if exists public.dx_store_seller_apply(text,text);
drop function if exists public.dx_store_coin_transfer(uuid,integer,text,uuid);
drop function if exists public.dx_store_coin_ledger_get(integer);
drop function if exists public.dx_store_order_detail(uuid);
drop function if exists public.dx_store_orders_list(integer);
drop function if exists public.dx_store_checkout(uuid,uuid,text);
drop function if exists public.dx_store_cart_get();
drop function if exists public.dx_store_cart_remove(uuid);
drop function if exists public.dx_store_cart_add(uuid);
drop function if exists public.dx_store_catalog_list(text);
drop trigger if exists dx_wallet_ledger_insert_update on public.dx_game_wallets;
drop function if exists dx_private.dx_log_wallet_delta();
drop table if exists public.dx_store_coin_transfers;
drop table if exists public.dx_store_promotion_redemptions;
drop table if exists public.dx_store_entitlements;
drop table if exists public.dx_store_order_items;
drop table if exists public.dx_store_orders;
drop table if exists public.dx_store_promotions;
drop table if exists public.dx_store_cart_items;
drop table if exists public.dx_store_products;
drop table if exists public.dx_store_seller_profiles;
drop table if exists public.dx_store_categories;
drop table if exists public.dx_coin_ledger;
commit;
