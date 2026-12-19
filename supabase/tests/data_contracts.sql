-- 050: data and visibility under real caller roles, no persistent fixtures.
begin;
do $$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); outsider uuid:=gen_random_uuid();
 actor uuid; claims jsonb:='{}'; sid uuid;
 product uuid:=gen_random_uuid(); purchase uuid:=gen_random_uuid(); transfer uuid:=gen_random_uuid();
 dm uuid; post_id_test bigint; xo uuid:=gen_random_uuid(); caro uuid:=gen_random_uuid();
 avatar text:=a::text||'/'||gen_random_uuid()::text||'.webp';
 tag text:=substr(replace(a::text,'-',''),1,12);
 detail jsonb; outcome_test text; category text;
begin
 foreach actor in array array[a,b,outsider] loop
   sid:=gen_random_uuid();
   insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
     values(actor,actor::text||'@example.invalid',now(),'{}');
   insert into auth.sessions(id,user_id,not_after) values(sid,actor,now()+interval '1 hour');
   claims:=claims||jsonb_build_object(actor,jsonb_build_object('role','authenticated','sub',actor,'session_id',sid));
 end loop;
 update public.dx_profiles set display_name=tag||'A',avatar_path=avatar where user_id=a;
 update public.dx_profiles set display_name=tag||'B' where user_id=b;
 insert into public.dx_store_seller_profiles(user_id,store_name,status) values(a,tag,'approved');
 insert into public.dx_store_products(id,seller_id,category_id,slug,title,product_type,price_coins,giftable,status,metadata)
 select product,a,c.id,tag,tag,'gift',2,false,'active','{"icon":"gift"}'
 from public.dx_store_categories c where c.enabled order by c.id limit 1;
 select c.slug into strict category from public.dx_store_categories c join public.dx_store_products p
   on p.category_id=c.id where p.id=product;
 insert into public.dx_store_orders(id,buyer_id,recipient_id,subtotal_coins,total_coins,idempotency_key)
 values(purchase,b,a,2,2,gen_random_uuid());
 insert into public.dx_store_coin_transfers(id,sender_id,recipient_id,amount_coins,idempotency_key)
 values(transfer,b,a,2,gen_random_uuid());
 insert into public.dx_game_rooms(id,room_code,game_key,mode,status,created_by,player_x,player_o,winner,finished_at)
 values(xo,upper(tag),'tic-tac-toe','multiplayer','finished',a,a,b,'X',now());
 insert into public.dx_gomoku_rooms(id,room_code,status,created_by,player_x,player_o,winner,finished_at)
 values(caro,upper(tag),'finished',b,b,a,'draw',now());
 insert into dx_private.wall_posts(author,body,audience) values(a,tag,'members') returning id into post_id_test;
 insert into dx_private.wall_comments(author,post_id,body) values(a,post_id_test,tag);
 insert into public.dx_map_places(slug,title,category,country_code,country_name,location_label,latitude,longitude,status)
 values(tag,tag,'culture','VN',tag,tag,10,10,'published'),(tag||'d',tag,'nature','VN',tag||'draft',tag,10,10,'draft');

 set local role anon;
 if not exists(select from public.dx_store_catalog_list() where product_id=product and seller_id is null)
   or not exists(select from public.dx_map_countries_list() where country_name=tag)
   or exists(select from public.dx_map_countries_list() where country_name=tag||'draft')
 then raise exception 'public catalog or country visibility'; end if;
 begin
   perform public.dx_store_coin_transfer_history();
   raise exception 'anonymous history';
 exception when insufficient_privilege then null; end;
 reset role;

 set local role authenticated;
 perform set_config('request.jwt.claims',claims->>a::text,true);
 if not exists(select from public.dx_store_seller_products_list() where product_id=product and giftable=false
     and category_slug=category and metadata='{"icon":"gift"}'::jsonb)
   or not exists(select from public.dx_store_catalog_list() where product_id=product and seller_id=a)
   or not exists(select from public.dx_search_members(tag) where user_id=b and relationship_status='none')
   or not exists(select from public.dx_store_coin_transfer_history() where transfer_id=transfer
     and direction='received' and other_display_name=tag||'B')
 then raise exception 'owner catalog, relationship or inbound transfer'; end if;
 dm:=public.dx_start_direct(b);
 perform public.dx_send_friend_request(b);
 if not exists(select from public.dx_search_members(tag) where user_id=b and friend_status='pending'
    and relationship_status='pending_outgoing') then raise exception 'outgoing request'; end if;
 perform set_config('request.jwt.claims',claims->>b::text,true);
 if not exists(select from public.dx_search_members(tag) where user_id=a and relationship_status='pending_incoming')
    or not exists(select from public.dx_list_friend_requests() where requester_id=a and avatar_path=avatar)
    or not exists(select from public.dx_list_conversations() where conversation_id=dm and other_user_id=a and avatar_path=avatar)
    or exists(select from public.dx_list_conversations() where kind<>'direct' and (other_user_id is not null or avatar_path is not null))
    or not exists(select from public.dx_wall_thread(post_id_test,null) where author_id=a and avatar_path=avatar)
    or not exists(select from public.dx_store_coin_transfer_history() where transfer_id=transfer and other_display_name=tag||'A')
    or exists(select from public.dx_store_seller_products_list() where product_id=product)
    or exists(select from public.dx_store_catalog_list() where product_id=product and seller_id is not null)
 then raise exception 'peer visibility or direction'; end if;
 detail:=public.dx_store_order_detail(purchase);
 if detail->>'recipient_id' is distinct from a::text or detail->>'recipient_display_name' is distinct from tag||'A'
   or not (detail ? 'items') then raise exception 'order recipient or legacy key'; end if;
 perform public.dx_respond_friend_request(a,true);
 if not exists(select from public.dx_search_members(tag) where user_id=a and relationship_status='accepted')
 then raise exception 'accepted relationship'; end if;
 foreach actor in array array[a,b] loop
    perform set_config('request.jwt.claims',claims->>actor::text,true);
    outcome_test:=case when actor=a then 'win' else 'loss' end;
    if not exists(select from public.dx_game_history() where room_id=xo and outcome=outcome_test)
      or not exists(select from public.dx_gomoku_history() where id=caro and outcome='draw')
    then raise exception 'caller-relative result'; end if;
 end loop;
 perform set_config('request.jwt.claims',claims->>outsider::text,true);
 if exists(select from public.dx_game_history()) or exists(select from public.dx_gomoku_history())
   or exists(select from public.dx_store_coin_transfer_history())
   or exists(select from public.dx_list_conversations() where conversation_id=dm)
 then raise exception 'unrelated actor saw private history'; end if;
 begin
   perform public.dx_store_order_detail(purchase);
   raise exception 'unrelated actor saw order';
 exception when insufficient_privilege then null; end;

 perform set_config('request.jwt.claims',claims->>b::text,true);
 perform public.dx_block_user(a);
 if exists(select from public.dx_search_members(tag) where user_id=a)
   or exists(select from public.dx_wall_thread(post_id_test,null))
   or exists(select from public.dx_list_conversations() where conversation_id=dm and (avatar_path is not null or other_user_id is not null))
   or exists(select from public.dx_store_coin_transfer_history() where other_display_name is not null)
   or not exists(select from public.dx_list_blocked_users() where user_id=a and avatar_path=avatar)
   or public.dx_store_order_detail(purchase)->>'recipient_id' is not null
   or public.dx_store_order_detail(purchase)->>'recipient_display_name' is not null
 then raise exception 'block privacy'; end if;
 reset role;
 insert into dx_private.user_blocks(blocker_id,blocked_id) values(a,b) on conflict do nothing;
 set local role authenticated;
 if exists(select from public.dx_list_blocked_users() where avatar_path is not null)
 then raise exception 'reverse block disclosed avatar'; end if;
 reset role;
 update auth.sessions set not_after=now()-interval '1 second' where user_id=b;
 set local role authenticated;
 begin
   perform public.dx_search_members(tag);
   raise exception 'expired actor searched profiles';
 exception when insufficient_privilege then null; end;
 reset role;
end $$;
rollback;
