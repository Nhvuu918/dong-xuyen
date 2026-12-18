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
select set_config('dx.report',gen_random_uuid()::text,true),
 set_config('dx.hall',(select id::text from public.dx_conversations where system_key='main'),true);
insert into public.dx_community_reports(id,reporter_id,target_type,target_id,reason)
values(current_setting('dx.report')::uuid,current_setting('dx.test_user_b')::uuid,'user',current_setting('dx.test_user_c')::uuid,'QA case');
set local role authenticated;
do $$
declare
 a uuid:=current_setting('dx.test_user_a'); b uuid:=current_setting('dx.test_user_b');
 c uuid:=current_setting('dx.test_user_c'); r uuid:=current_setting('dx.report');
 hall uuid:=current_setting('dx.hall'); target uuid;
begin
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'session_id',current_setting('dx.test_session_a'),'role','authenticated')::text,true);
 if (select member_id from public.dx_admin_members('',null,r,false)) is distinct from c then raise exception 'wrong report subject'; end if;
 foreach target in array array[a,b] loop
  begin
   perform public.dx_admin_moderate(target,0,'lock','QA protected',null);
   raise exception 'admin affected';
  exception when insufficient_privilege then null; end;
 end loop;
 begin
  perform public.dx_admin_moderate(c,0,'lock','QA invalid',gen_random_uuid());
  raise exception 'unrelated report accepted';
 exception when invalid_parameter_value then null; end;
 perform public.dx_admin_moderate(c,0,'lock','QA lock',r);
 if not exists(select 1 from public.dx_admin_list_community_reports(200) where id=r and status='resolved' and reporter_id is null)
 then raise exception 'report resolution failed'; end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'session_id',current_setting('dx.test_session_c'),'role','authenticated')::text,true);
 if public.dx_session_active() or exists(select 1 from public.dx_profiles) then raise exception 'locked profile access'; end if;
 begin perform public.dx_list_messages(hall,null,10); raise exception 'locked chat access'; exception when insufficient_privilege then null; end;
 begin perform public.dx_store_my_items(); raise exception 'locked inventory access'; exception when insufficient_privilege then null; end;
 begin perform public.dx_game_achievements_get(); raise exception 'locked game access'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',b,'session_id',current_setting('dx.test_session_b'),'role','authenticated')::text,true);
 begin perform public.dx_admin_moderate(c,0,'unlock','QA stale',null); raise exception 'stale action accepted'; exception when serialization_failure then null; end;
 perform public.dx_admin_moderate(c,1,'unlock','QA unlock',null);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',c,'session_id',current_setting('dx.test_session_c'),'role','authenticated')::text,true);
 if public.dx_session_active() then raise exception 'old session revived'; end if;
end $$;
reset role;
-- A session exactly at the revocation cutoff is still invalid.
update auth.sessions s set created_at=c.revoked_before
from dx_private.member_controls c
where s.id=current_setting('dx.test_session_c')::uuid and c.user_id=s.user_id;
set local role authenticated;
do $$ begin
 if public.dx_session_active() is distinct from false then raise exception 'cutoff session accepted'; end if;
end $$;
reset role;
-- PGlite can return the same millisecond for unlock and the next sign-in.
select pg_sleep(0.002);
select set_config('dx.test_session_c',gen_random_uuid()::text,true);
insert into auth.sessions(id,user_id,created_at,not_after)
values(current_setting('dx.test_session_c')::uuid,current_setting('dx.test_user_c')::uuid,clock_timestamp(),now()+interval '1 hour');
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_c'),'session_id',current_setting('dx.test_session_c'),'role','authenticated')::text,true);
do $$ begin
 if public.dx_session_active() is not true then raise exception 'fresh session denied'; end if;
 begin perform public.dx_admin_members('',null,null,false); raise exception 'member accessed moderation'; exception when insufficient_privilege then null; end;
 begin perform public.dx_admin_moderate(current_setting('dx.test_user_c')::uuid,2,'revoke','QA self',null); raise exception 'member used moderation'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_a'),'session_id',current_setting('dx.test_session_a'),'role','authenticated')::text,true);
select public.dx_admin_moderate(current_setting('dx.test_user_c')::uuid,2,'revoke','QA revoke',null);
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_c'),'session_id',current_setting('dx.test_session_c'),'role','authenticated')::text,true);
do $$ begin if public.dx_session_active() then raise exception 'revoked session retained'; end if; end $$;
reset role;
do $$ begin
 if (select count(*) from dx_private.dx_admin_audit_events where target_key=current_setting('dx.test_user_c') and action like 'member.%')<>3 then raise exception 'audit mismatch'; end if;
 if not exists(select 1 from public.dx_profiles where user_id=current_setting('dx.test_user_c')::uuid) then raise exception 'lost profile'; end if;
end $$;
rollback;
