-- Synthetic principals only. All changes, including the two test seats, roll back.
begin;
do $$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); victim uuid:=gen_random_uuid(); peer uuid:=gen_random_uuid();
 actor uuid; sid uuid; claim jsonb:='{}'; fresh jsonb; rid uuid:=gen_random_uuid(); dm uuid; grp uuid;
 gone uuid; kept uuid; transfer uuid; balances jsonb; action_id uuid; old_version uuid; info jsonb; gift uuid; product uuid; q jsonb;
begin
 info:=public.dx_platform_release_status();
 if info->>'version' is distinct from '3.0.0-alpha.63' or info->>'migration_level' is distinct from '53'
    or info->'checks'->>'account_lifecycle' is distinct from 'true'
    or has_function_privilege('anon','public.dx_admin_delete_member(uuid,uuid,text)','execute')
    or has_function_privilege('authenticated','dx_private.erase_login(uuid)','execute')
    or has_table_privilege('authenticated','public.dx_inbox_versions','update,delete,insert') then
   raise exception 'lifecycle permissions'; end if;
 foreach actor in array array[a,b,victim,peer] loop
   sid:=gen_random_uuid();
   insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values(actor,actor||'@example.invalid',now(),'{}');
   insert into auth.sessions(id,user_id,created_at) values(sid,actor,now()-interval '1 minute');
   claim:=claim||jsonb_build_object(actor,jsonb_build_object('sub',actor,'session_id',sid,'role','authenticated'));
 end loop;
 insert into dx_private.admin_slots(slot,user_id) values(1,a),(2,b) on conflict(slot) do update set user_id=excluded.user_id;
 update public.dx_profiles set display_name='EraseMe53',quote='secret',avatar_path=victim||'/'||rid||'.jpg' where user_id=victim;
 insert into public.dx_friendships(user_low,user_high,requested_by,status)
 values(least(victim,peer),greatest(victim,peer),victim,'accepted'),(least(victim,b),greatest(victim,b),victim,'pending');
 insert into public.dx_game_wallets(user_id,coins) values(victim,200),(peer,200) on conflict(user_id) do update set coins=200;
 set local role authenticated;
 perform set_config('request.jwt.claims',claim->>victim::text,true);
 begin perform public.dx_admin_begin_deletion(peer,0,rid,'XÓA '||right(peer::text,8));raise exception 'member allowed';exception when insufficient_privilege then null;end;
 begin perform public.dx_admin_lifecycle_overview();raise exception 'dashboard exposed';exception when insufficient_privilege then null;end;
 dm:=public.dx_start_direct(peer);
 grp:=public.dx_create_group('Nhóm 053','',array[peer]);
 gone:=public.dx_send_message_idempotent(grp,'EraseMe53 original',null,gen_random_uuid());
 perform public.dx_send_message_idempotent(dm,'EraseMe53 DM',null,gen_random_uuid());
 transfer:=public.dx_store_coin_transfer(peer,5,'EraseMe53 gift',gen_random_uuid());
 perform set_config('request.jwt.claims',claim->>peer::text,true);
 select product_id into strict product from public.dx_store_catalog_list() where slug='first-light-badge';
 perform public.dx_store_cart_add(product);
 q:=public.dx_store_checkout_quote(victim,null);
 gift:=(public.dx_store_checkout(gen_random_uuid(),victim,null,q->'items',(q->>'subtotal_coins')::int,(q->>'total_coins')::int)->>'order_id')::uuid;
 kept:=public.dx_send_message_idempotent(grp,'keep this reply',gone,gen_random_uuid());
 reset role;
 select jsonb_agg(to_jsonb(l) order by l.id) into balances from public.dx_coin_ledger l where user_id in (victim,peer);
 set local role authenticated;
 foreach actor in array array[a,b] loop
   perform set_config('request.jwt.claims',claim->>actor::text,true);
   if not public.dx_is_admin() or not exists(select from public.dx_admin_members('EraseMe53',null,null,false) where member_id=victim)
     then raise exception 'unequal admin'; end if;
   foreach action_id in array array[a,b] loop
     begin perform public.dx_admin_begin_deletion(action_id,0,rid,'XÓA '||right(action_id::text,8));raise exception 'admin target';exception when insufficient_privilege then null;end;
     begin perform public.dx_admin_delete_member(action_id,rid,'invalid');raise exception 'admin delete';exception when insufficient_privilege then null;end;
   end loop;
 end loop;
 perform public.dx_admin_moderate(victim,0,'lock','private reason',null);
 perform set_config('request.jwt.claims',claim->>peer::text,true);
 select version into strict old_version from public.dx_inbox_versions where user_id=peer;
 if exists(select from public.dx_inbox_versions where user_id<>peer)
   or not exists(select from public.dx_chat_inbox() where conversation_id=dm and peer_locked and other_user_id=victim)
   or not exists(select from public.dx_chat_inbox() where conversation_id=grp and victim=any(locked_member_ids))
   or exists(select from public.dx_chat_inbox() r where to_jsonb(r)::text like '%private reason%') then
   raise exception 'unsafe locked peer state'; end if;
 begin perform public.dx_send_message_idempotent(dm,'refuse',null,gen_random_uuid());raise exception 'locked peer accepted';exception when insufficient_privilege or invalid_parameter_value then null;end;
 perform set_config('request.jwt.claims',claim->>a::text,true);
 perform public.dx_admin_moderate(victim,1,'unlock','QA unlock',null);
 perform set_config('request.jwt.claims',claim->>peer::text,true);
 if not exists(select from public.dx_chat_inbox() where conversation_id=dm and not peer_locked)
    or not exists(select from public.dx_inbox_versions where version<>old_version) then raise exception 'unlock missing'; end if;
 perform set_config('request.jwt.claims',claim->>victim::text,true);
 if public.dx_session_active() then raise exception 'old session restored'; end if;
 perform set_config('request.jwt.claims',claim->>a::text,true);
 begin perform public.dx_admin_begin_deletion(victim,2,rid,'');raise exception 'empty confirmation';exception when invalid_parameter_value then null;end;
 perform public.dx_admin_begin_deletion(victim,2,rid,'XÓA '||right(victim::text,8));
 begin perform public.dx_admin_delete_member(victim,rid,'QA test');raise exception 'missing reauthentication';exception when insufficient_privilege then null;end;
 reset role;
 sid:=gen_random_uuid();
 insert into auth.sessions(id,user_id,created_at) values(sid,a,clock_timestamp());
 fresh:=jsonb_build_object('sub',a,'role','authenticated','session_id',sid,'amr',
   jsonb_build_array(jsonb_build_object('method','password','timestamp',floor(extract(epoch from clock_timestamp())))));
 set local role authenticated;
 perform set_config('request.jwt.claims',fresh::text,true);
 if not public.dx_admin_delete_member(victim,rid,'QA test') or not public.dx_admin_delete_member(victim,rid,'QA test') then
   raise exception 'retry'; end if;
 begin perform public.dx_admin_moderate(victim,3,'unlock','bad unlock',null);raise exception 'resurrected';exception when insufficient_privilege then null;end;
 if exists(select from public.dx_admin_members('',null,null,false) where member_id=victim) then raise exception 'deleted on dashboard';end if;
 perform set_config('request.jwt.claims',claim->>peer::text,true);
 info:=public.dx_notification_center_search();
 if exists(select from public.dx_profiles where user_id=victim)
   or exists(select from public.dx_search_members('EraseMe53') where user_id=victim)
   or exists(select from public.dx_list_friends() f where f.user_id=victim)
   or exists(select from public.dx_conversation_members where user_id=victim)
   or exists(select from public.dx_conversations where id=dm)
   or exists(select from public.dx_chat_inbox() where conversation_id=dm)
   or exists(select from public.dx_list_conversation_members(grp) where user_id=victim)
   or exists(select from public.dx_messages where sender_id=victim)
   or exists(select from public.dx_chat_history(grp,null,'',false) where sender_id=victim)
   or exists(select from public.dx_game_leaderboard_v2() where user_id=victim)
   or exists(select from public.dx_notifications where actor_id=victim)
   or info::text like '%EraseMe53%' or info::text like '%'||victim::text||'%'
   then raise exception 'deleted member leaked';end if;
 if not exists(select from public.dx_store_orders_list() where order_id=gift and recipient_id is null and total_coins=60)
    or public.dx_store_order_detail(gift)::text like '%'||victim::text||'%' then raise exception 'invalid gift receipt'; end if;
 if not exists(select from public.dx_list_messages(grp,null,80) where id=kept and body='keep this reply' and reply_to is null)
    or not exists(select from public.dx_list_conversation_members(grp) where user_id=peer and role='owner')
    or not exists(select from public.dx_store_coin_transfer_history() where transfer_id=transfer
        and amount_coins=5 and other_user_id is null and other_display_name is null and note='') then raise exception 'peer data lost';end if;
 begin perform public.dx_start_direct(victim);raise exception 'deleted DM';exception when insufficient_privilege or invalid_parameter_value then null;end;
 perform set_config('request.jwt.claims',claim->>b::text,true);
 if exists(select from public.dx_list_friend_requests() where requester_id=victim) then raise exception 'request retained';end if;
 perform set_config('request.jwt.claims',claim->>victim::text,true);
 if public.dx_session_active() or exists(select from public.dx_messages) then raise exception 'deleted session alive';end if;
 reset role;
 if not exists(select from public.dx_store_entitlements where owner_id=victim and product_id=product and order_id=gift)
    or exists(select from auth.sessions where user_id=victim)
    or not exists(select from auth.users where id=victim and email is null and deleted_at is not null and encrypted_password is null)
    or (select count(*) from dx_private.dx_admin_audit_events where action='member.delete' and target_key=victim::text)<>1
    or (select jsonb_agg(to_jsonb(l) order by l.id) from public.dx_coin_ledger l where user_id in (victim,peer)) is distinct from balances
    or (select count(*) from dx_private.admin_slots where user_id in(a,b))<>2 then raise exception 'auth, ledger or audit'; end if;
end $$;
rollback;
