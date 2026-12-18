-- Run as postgres in a disposable V3 staging project after all 36 migrations.
-- Dynamic users and Admin-seat swaps avoid collisions; all fixtures are rolled back.
\set ON_ERROR_STOP on
begin;
select set_config('dx.test_user_a',gen_random_uuid()::text,true),
       set_config('dx.test_user_b',gen_random_uuid()::text,true),
       set_config('dx.test_user_c',gen_random_uuid()::text,true),
       set_config('dx.test_session_a',gen_random_uuid()::text,true),
       set_config('dx.test_session_b',gen_random_uuid()::text,true),
       set_config('dx.test_session_c',gen_random_uuid()::text,true),
       set_config('dx.test_profile_count_before',(select count(*)::text from public.dx_profiles),true);
do $$
begin
  if not exists(select 1 from public.dx_conversations where system_key='main' and kind='system') then
    raise exception 'mandatory system hall is missing';
  end if;
  if not exists(select 1 from storage.buckets where id='dx-member-media' and public=true and file_size_limit=5242880) then
    raise exception 'member media bucket configuration missing';
  end if;
  if has_table_privilege('authenticated','public.dx_messages','insert') or has_table_privilege('authenticated','public.dx_conversation_members','insert') then
    raise exception 'direct community writes must be denied';
  end if;
  if not has_function_privilege('authenticated','public.dx_set_group_member_role(uuid,uuid,text)','execute') then raise exception 'group-role RPC grant missing'; end if;
  if has_function_privilege('authenticated','public.dx_send_message(uuid,text,uuid)','execute') then raise exception 'legacy non-idempotent send-message RPC must be disabled'; end if;
  if not has_function_privilege('authenticated','public.dx_send_message_idempotent(uuid,text,uuid,uuid)','execute') then raise exception 'idempotent send-message RPC grant missing'; end if;
  if has_function_privilege('anon','public.dx_send_message_idempotent(uuid,text,uuid,uuid)','execute') then raise exception 'anonymous idempotent send-message RPC must be denied'; end if;
  if not has_function_privilege('authenticated','public.dx_reserve_member_media_upload()','execute') then raise exception 'member-media upload quota RPC grant missing'; end if;
  if has_function_privilege('anon','public.dx_reserve_member_media_upload()','execute') then raise exception 'anonymous member-media quota RPC must be denied'; end if;
  if has_function_privilege('anon','public.dx_send_message(uuid,text,uuid)','execute') then raise exception 'anonymous send-message RPC must be denied'; end if;
  if position('for update' in lower(pg_get_functiondef('public.dx_send_message_idempotent(uuid,text,uuid,uuid)'::regprocedure)))=0
    or position('for share' in lower(pg_get_functiondef('public.dx_send_message_idempotent(uuid,text,uuid,uuid)'::regprocedure)))=0 then
    raise exception 'chat send must lock conversation and sender membership before authorization';
  end if;
  if position('dx:block:' in lower(pg_get_functiondef('public.dx_send_message_idempotent(uuid,text,uuid,uuid)'::regprocedure)))=0
    or position('dx:block:' in lower(pg_get_functiondef('public.dx_block_user(uuid)'::regprocedure)))=0
    or position('dx:block:' in lower(pg_get_functiondef('public.dx_unblock_user(uuid)'::regprocedure)))=0 then
    raise exception 'direct-message send, block and unblock must share the pair lock';
  end if;
  if position('for update' in lower(pg_get_functiondef('public.dx_start_direct(uuid)'::regprocedure)))=0
    or position('for update' in lower(pg_get_functiondef('public.dx_add_group_member(uuid,uuid)'::regprocedure)))=0
    or position('for update' in lower(pg_get_functiondef('public.dx_leave_conversation(uuid)'::regprocedure)))=0
    or position('for update' in lower(pg_get_functiondef('public.dx_remove_group_member(uuid,uuid)'::regprocedure)))=0
    or position('for update' in lower(pg_get_functiondef('public.dx_set_conversation_notifications(uuid,boolean)'::regprocedure)))=0 then
    raise exception 'all conversation membership and notification mutations must lock the conversation first';
  end if;
end $$;
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
(current_setting('dx.test_user_a')::uuid,'community-'||replace(current_setting('dx.test_user_a'),'-','')||'@example.invalid',now(),jsonb_build_object('display_name','Community QA A')),
(current_setting('dx.test_user_b')::uuid,'community-'||replace(current_setting('dx.test_user_b'),'-','')||'@example.invalid',now(),jsonb_build_object('display_name','Community QA B')),
(current_setting('dx.test_user_c')::uuid,'community-'||replace(current_setting('dx.test_user_c'),'-','')||'@example.invalid',now(),jsonb_build_object('display_name','Community QA C'));
insert into auth.sessions(id,user_id,not_after) values
(current_setting('dx.test_session_a')::uuid,current_setting('dx.test_user_a')::uuid,now()+interval '1 hour'),
(current_setting('dx.test_session_b')::uuid,current_setting('dx.test_user_b')::uuid,now()+interval '1 hour'),
(current_setting('dx.test_session_c')::uuid,current_setting('dx.test_user_c')::uuid,now()+interval '1 hour');
insert into dx_private.admin_slots(slot,user_id) values
(1,current_setting('dx.test_user_a')::uuid),(2,current_setting('dx.test_user_b')::uuid)
on conflict(slot) do update set user_id=excluded.user_id;

set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_a'),'session_id',current_setting('dx.test_session_a'),'role','authenticated')::text,true);
do $$ begin
  if not exists(select 1 from public.dx_list_conversations() where kind='system') then raise exception 'verified member not auto-added to main hall'; end if;
  if (select count(*) from public.dx_profiles)<>current_setting('dx.test_profile_count_before')::integer+3 then raise exception 'active member profile visibility incorrect'; end if;
  begin perform public.dx_leave_conversation((select id from public.dx_conversations where system_key='main')); raise exception 'member left the mandatory system hall';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('dx.test_group',public.dx_create_group('QA Community','Group test',array[current_setting('dx.test_user_b')::uuid])::text,true);
select set_config('dx.test_archived_group',public.dx_create_group('QA Archived','Archive race test','{}'::uuid[])::text,true);
select public.dx_leave_conversation(current_setting('dx.test_archived_group')::uuid);
do $$ begin
  begin
    perform public.dx_send_message_idempotent(current_setting('dx.test_archived_group')::uuid,'Không được gửi vào nhóm đã lưu trữ',null,gen_random_uuid());
    raise exception 'message was accepted in an archived conversation';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('dx.test_left_group',public.dx_create_group('QA Left','Leave race test',array[current_setting('dx.test_user_b')::uuid])::text,true);
select public.dx_leave_conversation(current_setting('dx.test_left_group')::uuid);
do $$ begin
  begin
    perform public.dx_send_message_idempotent(current_setting('dx.test_left_group')::uuid,'Không được gửi sau khi rời nhóm',null,gen_random_uuid());
    raise exception 'message was accepted after the sender left the group';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('dx.test_removed_group',public.dx_create_group('QA Removed','Removal race test',array[current_setting('dx.test_user_b')::uuid])::text,true);
select public.dx_remove_group_member(current_setting('dx.test_removed_group')::uuid,current_setting('dx.test_user_b')::uuid);
select public.dx_set_group_member_role(current_setting('dx.test_group')::uuid,current_setting('dx.test_user_b')::uuid,'admin');
select public.dx_add_group_member(current_setting('dx.test_group')::uuid,current_setting('dx.test_user_c')::uuid);
select set_config('dx.test_direct',public.dx_start_direct(current_setting('dx.test_user_b')::uuid)::text,true);
select set_config('dx.test_direct_client_message',gen_random_uuid()::text,true);
select set_config('dx.test_message',public.dx_send_message_idempotent(
  current_setting('dx.test_direct')::uuid,'Tin nhắn kiểm thử',null,current_setting('dx.test_direct_client_message')::uuid
)::text,true);
select public.dx_block_user(current_setting('dx.test_user_b')::uuid);
select set_config('dx.test_direct_retry',public.dx_send_message_idempotent(
  current_setting('dx.test_direct')::uuid,'Tin nhắn kiểm thử',null,current_setting('dx.test_direct_client_message')::uuid
)::text,true);
do $$ begin
  if current_setting('dx.test_direct_retry')<>current_setting('dx.test_message') then
    raise exception 'blocked direct-message retry did not return the original committed message';
  end if;
end $$;
do $$ begin
  begin
    perform public.dx_send_message_idempotent(current_setting('dx.test_direct')::uuid,'Không được gửi khi bị chặn',null,gen_random_uuid());
    raise exception 'direct message was accepted while the peer was blocked';
  exception when insufficient_privilege then null; end;
end $$;
select public.dx_unblock_user(current_setting('dx.test_user_b')::uuid);
-- A retried submission must return the original message and emit only one notification.
select set_config('dx.test_client_message',gen_random_uuid()::text,true);
reset role;
select set_config('dx.test_group_notifications_before',(
  select count(*)::text from public.dx_notifications
  where user_id=current_setting('dx.test_user_b')::uuid
    and entity_id=current_setting('dx.test_group')::uuid and kind='message'
),true);
set local role authenticated;
select set_config('dx.test_idempotent_message',public.dx_send_message_idempotent(
  current_setting('dx.test_group')::uuid,'Gửi thử có khóa idempotency',null,
  current_setting('dx.test_client_message')::uuid
)::text,true);
select set_config('dx.test_idempotent_retry',public.dx_send_message_idempotent(
  current_setting('dx.test_group')::uuid,'Gửi thử có khóa idempotency',null,
  current_setting('dx.test_client_message')::uuid
)::text,true);
do $$ begin
  if current_setting('dx.test_idempotent_message')<>current_setting('dx.test_idempotent_retry')
    then raise exception 'message retry created a different message'; end if;
  if (select count(*) from public.dx_messages
      where sender_id=current_setting('dx.test_user_a')::uuid
        and client_message_id=current_setting('dx.test_client_message')::uuid)<>1
    then raise exception 'message retry duplicated the stored message'; end if;
end $$;
reset role;
do $$ begin
  if (select count(*) from public.dx_notifications
      where user_id=current_setting('dx.test_user_b')::uuid
        and entity_id=current_setting('dx.test_group')::uuid and kind='message')
      <>current_setting('dx.test_group_notifications_before')::integer+1
    then raise exception 'message retry duplicated notifications'; end if;
end $$;
set local role authenticated;
do $$ begin
  begin
    perform public.dx_send_message_idempotent(
      current_setting('dx.test_group')::uuid,'Nội dung khác',null,
      current_setting('dx.test_client_message')::uuid
    );
    raise exception 'idempotency key reuse with different content was accepted';
  exception when invalid_parameter_value then null; end;
end $$;
select public.dx_send_friend_request(current_setting('dx.test_user_b')::uuid);
do $$ begin
  if (select count(*) from public.dx_list_messages(current_setting('dx.test_direct')::uuid,null,20))<>1 then raise exception 'direct message read failed'; end if;
  if not exists(select 1 from public.dx_list_conversations() where conversation_id=current_setting('dx.test_group')::uuid) then raise exception 'created group missing'; end if;
  if (select count(*) from public.dx_list_conversation_members(current_setting('dx.test_group')::uuid))<>3 then raise exception 'group membership or role update failed'; end if;
end $$;

select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_b'),'session_id',current_setting('dx.test_session_b'),'role','authenticated')::text,true);
select public.dx_respond_friend_request(current_setting('dx.test_user_a')::uuid,true);
do $$ begin
  if not exists(select 1 from public.dx_list_conversations() where kind='system') then raise exception 'second verified member not auto-added to main hall'; end if;
  if not exists(select 1 from public.dx_list_messages(current_setting('dx.test_direct')::uuid,null,20)) then raise exception 'direct participant cannot read conversation'; end if;
  begin
    perform public.dx_send_message_idempotent(current_setting('dx.test_removed_group')::uuid,'Không được gửi sau khi bị xóa khỏi nhóm',null,gen_random_uuid());
    raise exception 'message was accepted after the sender was removed';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_c'),'session_id',current_setting('dx.test_session_c'),'role','authenticated')::text,true);
do $$ begin
  if exists(select 1 from public.dx_messages where conversation_id=current_setting('dx.test_direct')::uuid) then raise exception 'non-member can read direct messages'; end if;
  begin perform public.dx_list_messages(current_setting('dx.test_direct')::uuid,null,20); raise exception 'non-member RPC access allowed';
  exception when insufficient_privilege then null; end;
end $$;

do $$ begin
  begin perform public.dx_admin_list_community_reports(20); raise exception 'member could list reports';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_a'),'session_id',current_setting('dx.test_session_a'),'role','authenticated')::text,true);
select set_config('dx.test_report',public.dx_report_community_item('conversation',current_setting('dx.test_direct')::uuid,'QA report','')::text,true);
do $$ declare mid uuid:=current_setting('dx.test_message')::uuid; begin
  if not exists(select 1 from public.dx_admin_list_community_reports(200)
    where id=current_setting('dx.test_report')::uuid and reporter_id is null)
    then raise exception 'report missing or identity disclosed'; end if;
  if has_table_privilege('authenticated','public.dx_community_reports','select') then raise exception 'direct report access'; end if;
  if public.dx_edit_message(mid,'Đã sửa') is distinct from true then raise exception 'edit failed'; end if;
  if public.dx_delete_message(mid) is distinct from true then raise exception 'recall failed'; end if;
  if public.dx_delete_message(mid) is distinct from false or public.dx_edit_message(mid,'X') is distinct from false
    then raise exception 'recalled message changed'; end if;
end $$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_b'),'session_id',current_setting('dx.test_session_b'),'role','authenticated')::text,true);
do $$ begin
  if exists(select from public.dx_messages where id=current_setting('dx.test_message')::uuid)
    then raise exception 'participant could read recalled row'; end if;
  if not exists(select from public.dx_list_messages(current_setting('dx.test_direct')::uuid,null,20)
    where id=current_setting('dx.test_message')::uuid and deleted_at is not null and body='[Tin nhắn đã được thu hồi]')
    then raise exception 'missing tombstone'; end if;
  if public.dx_admin_review_community_report(current_setting('dx.test_report')::uuid,'resolved') is distinct from true
    then raise exception 'Admin 02 moderation RPC failed'; end if;
end $$;
reset role;
-- Same timestamp on all rows forces the UUID tie breaker to be exercised.
insert into public.dx_messages(conversation_id,sender_id,body,created_at)
select current_setting('dx.test_direct')::uuid,current_setting('dx.test_user_a')::uuid,
  'DXQA '||i||case when i=7 then ' 100%_literal' else '' end,now()+interval '1 second'
from generate_series(1,95) i;
set local role authenticated;
do $$
declare
  room uuid:=current_setting('dx.test_direct')::uuid;
  old_id uuid:=current_setting('dx.test_message')::uuid;
  anchor uuid; ids uuid[]; seen uuid[]:='{}'; page_no int;
begin
  if has_function_privilege('anon','public.dx_chat_history(uuid,uuid,text,boolean)','execute') then
    raise exception 'anonymous access'; end if;
  for page_no in 1..4 loop
    select array_agg(t.id order by t.created_at desc,t.id desc) into ids from
      (select * from public.dx_chat_history(room,anchor,'dxqa',false) limit 30) t;
    if cardinality(ids) is distinct from (case when page_no=4 then 5 else 30 end)
       or ids && seen then raise exception 'bad page %',page_no; end if;
    seen:=seen||ids;
    anchor:=ids[cardinality(ids)];
  end loop;
  if cardinality(seen)<>95 or exists(select from public.dx_chat_history(room,anchor,'dxqa',false))
    then raise exception 'missing or repeated messages'; end if;
  if (select count(*) from public.dx_chat_history(room,null,'%_',false))<>1
    then raise exception 'literal wildcard search'; end if;
  if exists(select from public.dx_chat_history(room,null,'Đã sửa',false))
    then raise exception 'recalled message searchable'; end if;
  if not exists(select from public.dx_chat_history(room,old_id,'',true)
    where id=old_id and deleted_at is not null and body='[Tin nhắn đã được thu hồi]')
    then raise exception 'recalled target missing'; end if;
  begin perform public.dx_chat_history(current_setting('dx.test_group')::uuid,anchor,'',false);
    raise exception 'foreign cursor'; exception when invalid_parameter_value then null; end;
  begin perform public.dx_chat_history(room,null,repeat('x',121),false);
    raise exception 'unbounded search'; exception when invalid_parameter_value then null; end;
end $$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_c'),'session_id',current_setting('dx.test_session_c'),'role','authenticated')::text,true);
do $$ begin
  begin perform public.dx_chat_history(current_setting('dx.test_direct')::uuid,null,'',false);
    raise exception 'outsider read history'; exception when insufficient_privilege then null; end;
end $$;
reset role;
-- The fixture has 95 simultaneous incoming messages and one recalled message.
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_b'),'session_id',current_setting('dx.test_session_b'),'role','authenticated')::text,true);
do $$
declare room uuid:=current_setting('dx.test_direct')::uuid; ids uuid[];
begin
  if has_function_privilege('anon','public.dx_read_through(uuid,uuid)','execute') then raise exception 'anonymous receipt'; end if;
  if has_function_privilege('authenticated','public.dx_mark_conversation_read(uuid)','execute')
    or has_function_privilege('anon','public.dx_mark_conversation_read(uuid)','execute') then raise exception 'legacy timestamp-only receipt RPC still executable'; end if;
  select array_agg(m.id order by m.created_at,m.id) into ids from public.dx_messages m where m.conversation_id=room;
  if cardinality(ids)<>95 then raise exception 'unexpected message count'; end if;
  perform public.dx_read_through(room,ids[40]);
  if (select unread_count from public.dx_list_conversations() where conversation_id=room) is distinct from 55 then raise exception 'receipt swallowed later messages'; end if;
  perform public.dx_read_through(room,ids[20]);
  perform public.dx_read_through(room,ids[40]);
  if (select unread_count from public.dx_list_conversations() where conversation_id=room) is distinct from 55 then raise exception 'receipt rewound'; end if;
  begin perform public.dx_read_through(current_setting('dx.test_group')::uuid,ids[95]);
    raise exception 'foreign message accepted'; exception when invalid_parameter_value then null; end;
  perform public.dx_read_through(room,ids[95]);
  if (select unread_count from public.dx_list_conversations() where conversation_id=room) is distinct from 0 then raise exception 'unread count not cleared'; end if;
end $$;
reset role;
-- Simulate a legacy timestamp cursor as the database owner, then verify the member-facing RPC.
update public.dx_conversation_members cm
set last_read_at=(select m.created_at from public.dx_messages m
  where m.conversation_id=cm.conversation_id order by m.created_at desc,m.id desc limit 1),
  last_read_message_id=null
where cm.conversation_id=current_setting('dx.test_direct')::uuid
  and cm.user_id=current_setting('dx.test_user_b')::uuid;
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_b'),'session_id',current_setting('dx.test_session_b'),'role','authenticated')::text,true);
do $$
declare room uuid:=current_setting('dx.test_direct')::uuid; latest_message uuid;
begin
  select m.id into latest_message from public.dx_messages m where m.conversation_id=room
    order by m.created_at desc,m.id desc limit 1;
  if (select unread_count from public.dx_list_conversations() where conversation_id=room) is distinct from 95
    then raise exception 'NULL cursor hid equal-timestamp unread messages'; end if;
  perform public.dx_read_through(room,latest_message);
  if (select unread_count from public.dx_list_conversations() where conversation_id=room) is distinct from 0
    then raise exception 'NULL cursor could not advance'; end if;
end $$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_c'),'session_id',current_setting('dx.test_session_c'),'role','authenticated')::text,true);
do $$ begin
  begin perform public.dx_read_through(current_setting('dx.test_direct')::uuid,current_setting('dx.test_message')::uuid);
    raise exception 'outsider receipt'; exception when insufficient_privilege then null; end;
end $$;
reset role;

-- A read cursor is bound to its own conversation; a message from another room must fail.
reset role;
do $$
begin
  begin
    update public.dx_conversation_members cm
    set last_read_message_id=(
      select m.id from public.dx_messages m
      where m.conversation_id=current_setting('dx.test_direct')::uuid
      order by m.created_at,m.id limit 1
    )
    where cm.conversation_id=current_setting('dx.test_group')::uuid
      and cm.user_id=current_setting('dx.test_user_b')::uuid;
    raise exception 'cross-conversation read cursor was accepted';
  exception when foreign_key_violation then null;
  end;
end $$;


-- Block/unblock must serialize with direct conversation creation and group invitations.
do $$
declare v_start text; v_group text;
begin
  select pg_catalog.lower(p.prosrc) into v_start from pg_catalog.pg_proc p
  where p.oid='public.dx_start_direct(uuid)'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_group from pg_catalog.pg_proc p
  where p.oid='public.dx_add_group_member(uuid,uuid)'::regprocedure;
  if position('dx:block:' in v_start)=0
    or position('dx:block:' in v_start)>=position('dx_are_blocked' in v_start) then
    raise exception 'direct conversation creation is not serialized with block/unblock';
  end if;
  if position('dx:block:' in v_group)=0
    or position('dx:block:' in v_group)>=position('dx_are_blocked' in v_group) then
    raise exception 'group invitation is not serialized with block/unblock';
  end if;
end $$;

rollback;
