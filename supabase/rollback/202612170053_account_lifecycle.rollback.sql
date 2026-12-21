-- Schema reversal is safe only before the first committed deletion.
begin;
lock table dx_private.deletion_requests in access exclusive mode;
do $$ begin
  if exists(select from dx_private.deletion_requests where completed_at is not null) then
    raise exception 'account data cannot be restored by rollback' using errcode='55000';
  end if;
end $$;
drop function public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_before_053() rename to dx_platform_release_status;
alter function dx_private.dx_platform_release_status() set schema public;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
drop function public.dx_admin_delete_member(uuid,uuid,text);
drop function public.dx_admin_begin_deletion(uuid,integer,uuid,text);
drop function dx_private.erase_login(uuid);
drop function public.dx_admin_lifecycle_overview();
drop function public.dx_chat_inbox();
drop function public.dx_admin_pending_media(uuid);
drop policy erased_media_read on storage.objects;
drop policy erased_media_remove on storage.objects;
drop function public.dx_admin_erased_media(text,text);
CREATE OR REPLACE FUNCTION public.dx_game_room_get(p_room_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 set search_path=''
AS $function$
declare v_room public.dx_game_rooms%rowtype;
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  select * into v_room from public.dx_game_rooms r where r.id=p_room_id and (r.player_x=auth.uid() or r.player_o=auth.uid());
  if not found then raise exception 'room unavailable' using errcode='42501'; end if;
  return jsonb_build_object(
    'id',v_room.id,'room_code',v_room.room_code,'game_key',v_room.game_key,'mode',v_room.mode,
    'visibility',v_room.visibility,'status',v_room.status,'player_x',v_room.player_x,'player_o',v_room.player_o,
    'board',v_room.board,'current_turn',v_room.current_turn,'winner',v_room.winner,'version',v_room.version,
    'moves',(select coalesce(jsonb_agg(jsonb_build_object('move_no',m.move_no,'mark',m.mark,'cell',m.cell,'player_id',m.player_id,'created_at',m.created_at) order by m.move_no),'[]'::jsonb) from public.dx_game_moves m where m.room_id=v_room.id)
  );
end $function$;

CREATE OR REPLACE FUNCTION public.dx_gomoku_room_get(p_room_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 set search_path=''
AS $function$
declare v_room public.dx_gomoku_rooms%rowtype;
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  select * into v_room from public.dx_gomoku_rooms r where r.id=p_room_id and (r.player_x=auth.uid() or r.player_o=auth.uid());
  if not found then raise exception 'room unavailable' using errcode='42501'; end if;
  return jsonb_build_object('id',v_room.id,'room_code',v_room.room_code,'visibility',v_room.visibility,'status',v_room.status,
    'player_x',v_room.player_x,'player_o',v_room.player_o,'board',v_room.board,'current_turn',v_room.current_turn,
    'winner',v_room.winner,'version',v_room.version,'created_at',v_room.created_at,
    'moves',(select coalesce(jsonb_agg(jsonb_build_object('move_no',m.move_no,'mark',m.mark,'cell',m.cell,'player_id',m.player_id,'created_at',m.created_at) order by m.move_no),'[]'::jsonb) from public.dx_gomoku_moves m where m.room_id=v_room.id));
end $function$;

CREATE OR REPLACE FUNCTION public.dx_list_messages(p_conversation_id uuid, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, sender_id uuid, sender_name text, body text, reply_to uuid, created_at timestamp with time zone, edited_at timestamp with time zone, deleted_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 set search_path=''
AS $function$
begin
  if auth.uid() is null or not dx_private.dx_is_conversation_member(p_conversation_id) then raise exception 'forbidden' using errcode='42501'; end if;
  return query
  select q.id,q.sender_id,p.display_name,
    case when q.deleted_at is null then q.body else '[Tin nhắn đã được thu hồi]' end,
    q.reply_to,q.created_at,q.edited_at,q.deleted_at
  from (
    select m.* from public.dx_messages m where m.conversation_id=p_conversation_id
      and (p_before is null or m.created_at<p_before)
    order by m.created_at desc,m.id desc limit greatest(1,least(coalesce(p_limit,50),100))
  ) q join public.dx_profiles p on p.user_id=q.sender_id
  order by q.created_at,q.id;
end $function$;

CREATE OR REPLACE FUNCTION public.dx_store_coin_transfer_history(p_limit integer DEFAULT 20)
 RETURNS TABLE(transfer_id uuid, other_user_id uuid, direction text, amount_coins integer, note text, created_at timestamp with time zone, other_display_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 set search_path=''
AS $function$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select t.id,case when t.sender_id=auth.uid() then t.recipient_id else t.sender_id end,
   case when t.sender_id=auth.uid() then 'sent' else 'received' end,t.amount_coins,t.note,t.created_at,p.display_name
 from public.dx_store_coin_transfers t
 left join public.dx_profiles p on p.user_id=case when t.sender_id=auth.uid() then t.recipient_id else t.sender_id end
   and dx_private.dx_user_is_active(p.user_id) and not dx_private.dx_are_blocked(auth.uid(),p.user_id)
 where t.sender_id=auth.uid() or t.recipient_id=auth.uid()
 order by t.created_at desc limit greatest(1,least(coalesce(p_limit,20),50));
end $function$;

CREATE OR REPLACE FUNCTION public.dx_store_orders_list(p_limit integer DEFAULT 20)
 RETURNS TABLE(order_id uuid, recipient_id uuid, status text, subtotal_coins integer, discount_coins integer, total_coins integer, created_at timestamp with time zone, item_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 set search_path=''
AS $function$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select o.id,o.recipient_id,o.status,o.subtotal_coins,o.discount_coins,o.total_coins,o.created_at,count(i.id)
 from public.dx_store_orders o left join public.dx_store_order_items i on i.order_id=o.id
 where o.buyer_id=auth.uid() or o.recipient_id=auth.uid()
 group by o.id order by o.created_at desc limit greatest(1,least(coalesce(p_limit,20),50));
end $function$;
drop function dx_private.visible_principal(uuid);
drop trigger dx_lifecycle_write on public.dx_profiles;
drop trigger dx_lifecycle_write on public.dx_messages;
drop trigger dx_lifecycle_write on public.dx_store_orders;
drop trigger dx_lifecycle_write on public.dx_store_order_items;
drop trigger dx_lifecycle_write on public.dx_store_cart_items;
drop trigger dx_lifecycle_write on public.dx_store_coin_transfers;
drop trigger dx_lifecycle_write on public.dx_store_entitlements;
drop trigger dx_lifecycle_write on public.dx_game_wallets;
drop trigger dx_lifecycle_write on public.dx_conversation_members;
drop trigger dx_lifecycle_write on public.dx_friendships;
drop trigger dx_lifecycle_write on public.dx_notifications;
drop trigger dx_lifecycle_write on public.dx_user_presence;
drop trigger dx_lifecycle_write on dx_private.user_blocks;
drop trigger dx_lifecycle_write on dx_private.wall_posts;
drop trigger dx_lifecycle_write on dx_private.wall_comments;
drop trigger dx_lifecycle_write on dx_private.wall_reactions;
drop trigger dx_lifecycle_write on public.dx_map_event_rsvps;
drop trigger dx_lifecycle_write on public.dx_store_seller_profiles;
drop trigger dx_lifecycle_write on public.dx_store_products;
drop trigger dx_lifecycle_write on dx_private.dx_notification_preferences;
drop trigger dx_lifecycle_write on dx_private.member_media_upload_events;
drop function dx_private.guard_member_write();
drop function dx_private.guard_subject(uuid,boolean);
drop trigger dx_signal_lifecycle on dx_private.member_controls;
drop function dx_private.signal_lifecycle();
drop table public.dx_inbox_versions;
drop table dx_private.deletion_requests;
alter table dx_private.member_controls drop column deleted_at;
notify pgrst,'reload schema';
commit;
