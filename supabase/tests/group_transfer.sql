-- Disposable staging only, postgres role. Dynamic fixtures avoid collisions with real members.
-- All users, sessions, Admin-seat swaps and content changes are rolled back.
\set ON_ERROR_STOP on
begin;
select set_config('dx.test_user_a',gen_random_uuid()::text,true),
       set_config('dx.test_user_b',gen_random_uuid()::text,true),
       set_config('dx.test_user_c',gen_random_uuid()::text,true),
       set_config('dx.test_session_a',gen_random_uuid()::text,true),
       set_config('dx.test_session_b',gen_random_uuid()::text,true),
       set_config('dx.test_session_c',gen_random_uuid()::text,true),
       set_config('dx.test_profile_count_before',(select count(*)::text from public.dx_profiles),true);
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
(current_setting('dx.test_user_a')::uuid,'dx-test-'||replace(current_setting('dx.test_user_a'),'-','')||'@example.invalid',now(),jsonb_build_object('display_name','QA Admin A')),
(current_setting('dx.test_user_b')::uuid,'dx-test-'||replace(current_setting('dx.test_user_b'),'-','')||'@example.invalid',now(),jsonb_build_object('display_name','QA Admin B')),
(current_setting('dx.test_user_c')::uuid,'dx-test-'||replace(current_setting('dx.test_user_c'),'-','')||'@example.invalid',now(),jsonb_build_object('display_name','QA Member C'));
insert into auth.sessions(id,user_id,not_after) values
(current_setting('dx.test_session_a')::uuid,current_setting('dx.test_user_a')::uuid,now()+interval '1 hour'),
(current_setting('dx.test_session_b')::uuid,current_setting('dx.test_user_b')::uuid,now()+interval '1 hour'),
(current_setting('dx.test_session_c')::uuid,current_setting('dx.test_user_c')::uuid,now()+interval '1 hour');
insert into dx_private.admin_slots(slot,user_id) values
(1,current_setting('dx.test_user_a')::uuid),(2,current_setting('dx.test_user_b')::uuid)
on conflict(slot) do update set user_id=excluded.user_id;
set local role authenticated;
do $$
declare a uuid:=current_setting('dx.test_user_a'); b uuid:=current_setting('dx.test_user_b');
 c uuid:=current_setting('dx.test_user_c'); room uuid;
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'session_id',current_setting('dx.test_session_a'),'role','authenticated')::text,true);
 room:=public.dx_create_group('QA transfer','Ownership',array[b]);
 if public.dx_transfer_group_owner(room,c) then raise exception 'non-member promoted'; end if;
 if public.dx_transfer_group_owner((select id from public.dx_conversations where system_key='main'),b) then raise exception 'system group changed'; end if;
 begin perform public.dx_transfer_group_owner(room,a); raise exception 'self transfer'; exception when insufficient_privilege then null; end;
 perform public.dx_add_group_member(room,c);
 perform public.dx_admin_moderate(c,0,'lock','QA locked successor',null);
 if public.dx_transfer_group_owner(room,c) then raise exception 'locked successor'; end if;
 perform public.dx_block_user(b);
 if public.dx_transfer_group_owner(room,b) then raise exception 'blocked successor'; end if;
 perform public.dx_unblock_user(b);
 if public.dx_transfer_group_owner(room,b) is not true then raise exception 'transfer failed'; end if;
 if (select count(*) from public.dx_list_conversation_members(room) where role='owner')<>1
 or not exists(select 1 from public.dx_list_conversation_members(room) where user_id=b and role='owner')
 or not exists(select 1 from public.dx_list_conversation_members(room) where user_id=a and role='admin')
 then raise exception 'invalid roles'; end if;
 begin perform public.dx_transfer_group_owner(room,b); raise exception 'former owner still authorized'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'session_id',current_setting('dx.test_session_b'),'role','authenticated')::text,true);
 if public.dx_transfer_group_owner(room,a) is not true then raise exception 'reverse transfer failed'; end if;
end $$;
rollback;
