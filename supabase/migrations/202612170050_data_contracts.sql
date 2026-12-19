-- Append read-only fields. Keep old parameter names, defaults, row order and limits.
begin;
drop function public.dx_search_members(text,integer);
create or replace function public.dx_search_members(p_query text,p_limit integer default 20)
returns table(user_id uuid,display_name text,quote text,bio text,avatar_path text,friend_status text,relationship_status text)
language plpgsql stable security definer set search_path='' as $$
declare v_query text:=left(btrim(coalesce(p_query,'')),80);
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  if char_length(v_query)<2 then return; end if;
  return query
  select p.user_id,p.display_name,p.quote,p.bio,p.avatar_path,
    coalesce(f.status,'none'),
    case when f.status='pending' and f.requested_by=auth.uid() then 'pending_outgoing'
         when f.status='pending' then 'pending_incoming'
         when f.status='accepted' then 'accepted' else 'none' end
  from public.dx_profiles p
  join auth.users u on u.id=p.user_id
  left join public.dx_friendships f on f.user_low=least(auth.uid(),p.user_id) and f.user_high=greatest(auth.uid(),p.user_id)
  where p.user_id<>auth.uid() and dx_private.dx_user_is_active(p.user_id)
    and p.display_name ilike '%'||v_query||'%'
    and not dx_private.dx_are_blocked(auth.uid(),p.user_id)
  order by p.display_name
  limit greatest(1,least(coalesce(p_limit,20),50));
end $$;
revoke all on function public.dx_search_members(text,integer) from public,anon,authenticated;
grant execute on function public.dx_search_members(text,integer) to authenticated;

drop function public.dx_list_friend_requests();
create or replace function public.dx_list_friend_requests()
returns table(requester_id uuid,display_name text,quote text,created_at timestamptz,avatar_path text)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  return query select p.user_id,p.display_name,p.quote,f.created_at,p.avatar_path
  from public.dx_friendships f join public.dx_profiles p on p.user_id=f.requested_by
  where (f.user_low=auth.uid() or f.user_high=auth.uid()) and f.status='pending' and f.requested_by<>auth.uid()
    and dx_private.dx_user_is_active(p.user_id)
    and not dx_private.dx_are_blocked(auth.uid(),p.user_id)
  order by f.created_at desc;
end $$;
revoke all on function public.dx_list_friend_requests() from public,anon,authenticated;
grant execute on function public.dx_list_friend_requests() to authenticated;

drop function public.dx_list_blocked_users();
create function public.dx_list_blocked_users()
returns table(user_id uuid,display_name text,blocked_at timestamptz,avatar_path text)
language plpgsql stable security definer set search_path='' as $$
declare v_actor uuid:=auth.uid();
begin
  if v_actor is null or not dx_private.dx_actor_active() then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return query
  select p.user_id,p.display_name,b.created_at,
    case when not exists(select 1 from dx_private.user_blocks rev
      where rev.blocker_id=p.user_id and rev.blocked_id=v_actor) then p.avatar_path end
  from dx_private.user_blocks b
  join public.dx_profiles p on p.user_id=b.blocked_id
  where b.blocker_id=v_actor
    and dx_private.dx_user_is_active(b.blocked_id)
  order by b.created_at desc,p.display_name;
end $$;
revoke all on function public.dx_list_blocked_users() from public,anon,authenticated;
grant execute on function public.dx_list_blocked_users() to authenticated;

drop function public.dx_list_conversations();
create or replace function public.dx_list_conversations()
returns table(conversation_id uuid,kind text,title text,description text,last_message_at timestamptz,last_message_preview text,unread_count bigint,member_count bigint,other_user_id uuid,avatar_path text)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  return query
  select c.id,c.kind,
    case when c.kind='direct' then coalesce(peer.display_name,'Trò chuyện') else c.title end,
    c.description,c.last_message_at,
    (select case when m.deleted_at is null then left(m.body,180) else '[Tin nhắn đã được thu hồi]' end from public.dx_messages m where m.conversation_id=c.id order by m.created_at desc,m.id desc limit 1),
    (select count(*) from public.dx_messages m where m.conversation_id=c.id and m.sender_id<>auth.uid() and m.deleted_at is null
      and (m.created_at>greatest(cm.joined_at,cm.last_read_at)
        or (cm.last_read_at>=cm.joined_at and m.created_at=cm.last_read_at and
          (cm.last_read_message_id is null or m.id>cm.last_read_message_id)))),
    (select count(*) from public.dx_conversation_members x where x.conversation_id=c.id and x.left_at is null),
    peer.user_id,peer.avatar_path
  from public.dx_conversations c join public.dx_conversation_members cm on cm.conversation_id=c.id
  left join lateral (
    select p.user_id,p.display_name,p.avatar_path
    from public.dx_conversation_members other join public.dx_profiles p on p.user_id=other.user_id
    where c.kind='direct' and other.conversation_id=c.id and other.user_id<>auth.uid()
      and other.left_at is null and dx_private.dx_user_is_active(p.user_id)
      and not dx_private.dx_are_blocked(auth.uid(),p.user_id)
    limit 1
  ) peer on true
  where cm.user_id=auth.uid() and cm.left_at is null and c.archived_at is null
  order by coalesce(c.last_message_at,c.created_at) desc;
end $$;
revoke all on function public.dx_list_conversations() from public,anon,authenticated;
grant execute on function public.dx_list_conversations() to authenticated;

drop function public.dx_wall_thread(bigint,bigint);
create function public.dx_wall_thread(p_post bigint,p_before bigint)
returns table(comment_id text,author_id uuid,display_name text,body text,created_at timestamptz,avatar_path text)
language plpgsql stable security definer set search_path='' as $$
begin
 if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select c.id::text,c.author,u.display_name,c.body,c.created_at,u.avatar_path
 from dx_private.wall_comments c join dx_private.wall_posts p on p.id=c.post_id
 join public.dx_profiles u on u.user_id=c.author
 where p.id=p_post and not c.deleted and not p.deleted and (p_before is null or c.id<p_before)
 and dx_private.wall_visible(p.author,p.audience) and dx_private.wall_visible(c.author,'members')
 and not dx_private.dx_are_blocked(p.author,c.author)
 order by c.id desc limit 21;
end $$;
revoke all on function public.dx_wall_thread(bigint,bigint) from public,anon,authenticated;
grant execute on function public.dx_wall_thread(bigint,bigint) to authenticated;

drop function public.dx_store_seller_products_list();
create or replace function public.dx_store_seller_products_list()
returns table(product_id uuid,title text,description text,product_type text,price_coins integer,status text,updated_at timestamptz,giftable boolean,category_slug text,metadata jsonb)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select p.id,p.title,p.description,p.product_type,p.price_coins,p.status,p.updated_at,
   p.giftable,c.slug,p.metadata
 from public.dx_store_products p join public.dx_store_categories c on c.id=p.category_id
 where p.seller_id=auth.uid() order by p.updated_at desc;
end $$;
revoke all on function public.dx_store_seller_products_list() from public,anon,authenticated;
grant execute on function public.dx_store_seller_products_list() to authenticated;

drop function public.dx_store_coin_transfer_history(integer);
create or replace function public.dx_store_coin_transfer_history(p_limit integer default 20)
returns table(transfer_id uuid,other_user_id uuid,direction text,amount_coins integer,note text,created_at timestamptz,other_display_name text)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select t.id,case when t.sender_id=auth.uid() then t.recipient_id else t.sender_id end,
   case when t.sender_id=auth.uid() then 'sent' else 'received' end,t.amount_coins,t.note,t.created_at,p.display_name
 from public.dx_store_coin_transfers t
 left join public.dx_profiles p on p.user_id=case when t.sender_id=auth.uid() then t.recipient_id else t.sender_id end
   and dx_private.dx_user_is_active(p.user_id) and not dx_private.dx_are_blocked(auth.uid(),p.user_id)
 where t.sender_id=auth.uid() or t.recipient_id=auth.uid()
 order by t.created_at desc limit greatest(1,least(coalesce(p_limit,20),50));
end $$;
revoke all on function public.dx_store_coin_transfer_history(integer) from public,anon,authenticated;
grant execute on function public.dx_store_coin_transfer_history(integer) to authenticated;

drop function public.dx_store_catalog_list(text);
create or replace function public.dx_store_catalog_list(p_category text default null)
returns table(product_id uuid,slug text,title text,description text,product_type text,price_coins integer,giftable boolean,category_slug text,category_title text,seller_name text,metadata jsonb,seller_id uuid)
language plpgsql stable security definer set search_path='' as $$
begin
  if p_category is not null and p_category !~ '^[a-z0-9-]{2,40}$' then raise exception 'invalid category' using errcode='22023'; end if;
  return query select p.id,p.slug,p.title,p.description,p.product_type,p.price_coins,p.giftable,c.slug,c.title,
    coalesce(s.store_name,'Đông Xuyên'),p.metadata,
    case when p.seller_id=auth.uid() and dx_private.dx_actor_active() then p.seller_id end
  from public.dx_store_products p join public.dx_store_categories c on c.id=p.category_id
  left join public.dx_store_seller_profiles s on s.user_id=p.seller_id
  where p.status='active' and c.enabled
    and (p.seller_id is null or (dx_private.dx_user_is_active(p.seller_id) and exists(select 1 from public.dx_store_seller_profiles sp where sp.user_id=p.seller_id and sp.status='approved')))
    and (p_category is null or c.slug=p_category)
  order by c.sort_order,p.created_at desc;
end $$;
revoke all on function public.dx_store_catalog_list(text) from public,anon,authenticated;
grant execute on function public.dx_store_catalog_list(text) to anon,authenticated;

create or replace function public.dx_store_order_detail(p_order_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_order public.dx_store_orders%rowtype; v_items jsonb;
begin
 if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 select * into v_order from public.dx_store_orders where id=p_order_id and (buyer_id=auth.uid() or recipient_id=auth.uid());
 if not found then raise exception 'order unavailable' using errcode='42501'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('title',title_snapshot,'product_type',product_type,'quantity',quantity,'unit_price_coins',unit_price_coins,'discount_coins',discount_coins) order by id),'[]'::jsonb)
 into v_items from public.dx_store_order_items where order_id=v_order.id;
 return jsonb_build_object('id',v_order.id,'status',v_order.status,'subtotal_coins',v_order.subtotal_coins,'discount_coins',v_order.discount_coins,'total_coins',v_order.total_coins,'created_at',v_order.created_at,'items',v_items,
   'recipient_id',case when auth.uid()=v_order.recipient_id or
     (dx_private.dx_user_is_active(v_order.recipient_id) and not dx_private.dx_are_blocked(auth.uid(),v_order.recipient_id))
     then v_order.recipient_id end,
   'recipient_display_name',(select p.display_name from public.dx_profiles p
      where p.user_id=v_order.recipient_id and dx_private.dx_user_is_active(p.user_id)
        and not dx_private.dx_are_blocked(auth.uid(),p.user_id)));
end $$;
revoke all on function public.dx_store_order_detail(uuid) from public,anon,authenticated;
grant execute on function public.dx_store_order_detail(uuid) to authenticated;

drop function public.dx_game_history(integer);
create or replace function public.dx_game_history(p_limit integer default 20)
returns table(room_id uuid,game_key text,mode text,status text,winner text,created_at timestamptz,finished_at timestamptz,outcome text)
language plpgsql stable security definer set search_path='' as $$
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  return query select r.id,r.game_key,r.mode,r.status,r.winner,r.created_at,r.finished_at,
    case when r.status<>'finished' or r.winner is null then null
         when r.winner='draw' then 'draw'
         when (r.winner='X' and r.player_x=auth.uid()) or (r.winner='O' and r.player_o=auth.uid()) then 'win'
         else 'loss' end
  from public.dx_game_rooms r where r.player_x=auth.uid() or r.player_o=auth.uid()
  order by r.created_at desc limit greatest(1,least(coalesce(p_limit,20),50));
end $$;
revoke all on function public.dx_game_history(integer) from public,anon,authenticated;
grant execute on function public.dx_game_history(integer) to authenticated;

drop function public.dx_gomoku_history(integer);
create or replace function public.dx_gomoku_history(p_limit integer default 10)
returns table(id uuid,status text,winner text,created_at timestamptz,finished_at timestamptz,outcome text)
language plpgsql stable security definer set search_path='' as $$
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  return query select r.id,r.status,r.winner,r.created_at,r.finished_at,
    case when r.status<>'finished' or r.winner is null then null
         when r.winner='draw' then 'draw'
         when (r.winner='X' and r.player_x=auth.uid()) or (r.winner='O' and r.player_o=auth.uid()) then 'win'
         else 'loss' end from public.dx_gomoku_rooms r
    where r.player_x=auth.uid() or r.player_o=auth.uid() order by r.created_at desc limit greatest(1,least(coalesce(p_limit,10),30));
end $$;
revoke all on function public.dx_gomoku_history(integer) from public,anon,authenticated;
grant execute on function public.dx_gomoku_history(integer) to authenticated;

create function public.dx_map_countries_list()
returns table(country_code text,country_name text)
language sql stable security definer set search_path='' as $$
 select distinct p.country_code,p.country_name from public.dx_map_places p
 where p.status='published' order by p.country_name,p.country_code
$$;
revoke all on function public.dx_map_countries_list() from public,anon,authenticated;
grant execute on function public.dx_map_countries_list() to anon,authenticated;

alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v62b;
revoke all on function dx_private.dx_platform_release_status_v62b() from public,anon,authenticated;
create function public.dx_platform_release_status() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 s jsonb:=dx_private.dx_platform_release_status_v62b();
 ok boolean;
begin
 select not exists (
   select from (values
    ('public.dx_search_members(text,integer)',false),
    ('public.dx_list_friend_requests()',false),
    ('public.dx_list_blocked_users()',false),
    ('public.dx_list_conversations()',false),
    ('public.dx_wall_thread(bigint,bigint)',false),
    ('public.dx_store_seller_products_list()',false),
    ('public.dx_store_coin_transfer_history(integer)',false),
    ('public.dx_store_catalog_list(text)',true),
    ('public.dx_store_order_detail(uuid)',false),
    ('public.dx_game_history(integer)',false),
    ('public.dx_gomoku_history(integer)',false),
    ('public.dx_map_countries_list()',true)
   ) as expected(signature,guest)
   left join pg_catalog.pg_proc p on p.oid=pg_catalog.to_regprocedure(expected.signature)
   where p.oid is null or not p.prosecdef or p.provolatile<>'s'
     or (p.proconfig @> array['search_path=""']) is not true
     or pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE') is not true
     or pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE') is distinct from expected.guest
 ) into ok;
 s:=pg_catalog.jsonb_set(s,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.63'::text));
 s:=pg_catalog.jsonb_set(s,'{migration_level}',pg_catalog.to_jsonb(50));
 s:=pg_catalog.jsonb_set(s,'{checks,data_contract_access}',pg_catalog.to_jsonb(ok));
 return pg_catalog.jsonb_set(s,'{ready}',pg_catalog.to_jsonb(ok and coalesce((s->>'ready')::boolean,false)));
end $$;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
notify pgrst, 'reload schema';
commit;
