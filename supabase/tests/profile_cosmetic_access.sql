-- The equipped product IDs are pointers, not proof of ownership.
begin;
do $$
declare
 viewer uuid:=gen_random_uuid(); subject uuid:=gen_random_uuid(); sid uuid:=gen_random_uuid();
 purchase uuid:=gen_random_uuid(); other_purchase uuid:=gen_random_uuid();
 frame_id uuid; theme_id uuid; badge_id uuid; phase text; profile record;
begin
 insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
   select id,id::text||'@example.invalid',now(),'{}' from unnest(array[viewer,subject]) u(id);
 insert into auth.sessions(id,user_id,not_after) values(sid,viewer,now()+interval '1 hour');
 select id into strict frame_id from public.dx_store_products where slug='pear-blossom-frame';
 select id into strict theme_id from public.dx_store_products where slug='jade-river-theme';
 select id into strict badge_id from public.dx_store_products where slug='first-light-badge';
 insert into public.dx_store_orders(id,buyer_id,recipient_id,subtotal_coins,total_coins,idempotency_key)
 values(purchase,subject,subject,360,360,gen_random_uuid()),(other_purchase,viewer,viewer,300,300,gen_random_uuid());
 insert into public.dx_store_entitlements(owner_id,product_id,order_id)
 values(subject,badge_id,purchase),(viewer,frame_id,other_purchase),(viewer,theme_id,other_purchase);
 update public.dx_profiles set equipped_frame_product_id=frame_id,equipped_theme_product_id=theme_id,
    equipped_badge_product_id=badge_id where user_id=subject;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',viewer,'session_id',sid,'role','authenticated')::text,true);
 foreach phase in array array['other owner','active','revoked','future','wrong type','missing'] loop
   case phase
   when 'other owner' then null;
   when 'active' then
     insert into public.dx_store_entitlements(owner_id,product_id,order_id)
     values(subject,frame_id,purchase),(subject,theme_id,purchase);
   when 'revoked' then
     update public.dx_store_entitlements set status='revoked' where owner_id=subject and product_id in (frame_id,theme_id);
   when 'future' then
     update public.dx_store_entitlements set status='active',acquired_at=now()+interval '1 day'
       where owner_id=subject and product_id in (frame_id,theme_id);
   when 'wrong type' then
     update public.dx_store_entitlements set acquired_at=now() where owner_id=subject;
     update public.dx_profiles set equipped_frame_product_id=theme_id,equipped_theme_product_id=frame_id where user_id=subject;
   when 'missing' then
     update public.dx_profiles set equipped_frame_product_id=null,equipped_theme_product_id=null where user_id=subject;
   end case;
   set local role authenticated;
   select * into strict profile from public.dx_get_member_profile(subject);
   reset role;
   if profile.equipped_badge_title is distinct from (select title from public.dx_store_products where id=badge_id)
     or profile.equipped_badge_metadata is distinct from (select metadata from public.dx_store_products where id=badge_id)
   then raise exception 'valid badge changed during %',phase; end if;
   if phase='active' then
     if profile.equipped_frame_title is null or profile.equipped_frame_metadata is null
       or profile.equipped_theme_title is null or profile.equipped_theme_metadata is null
     then raise exception 'owned equipment hidden'; end if;
   elsif profile.equipped_frame_title is not null or profile.equipped_frame_metadata is not null
     or profile.equipped_theme_title is not null or profile.equipped_theme_metadata is not null
   then raise exception 'invalid equipment visible during %',phase; end if;
 end loop;
end $$;
rollback;
