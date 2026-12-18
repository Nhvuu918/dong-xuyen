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
(current_setting('dx.test_session_c')::uuid,current_setting('dx.test_user_c')::uuid,now()-interval '1 hour');
insert into dx_private.admin_slots(slot,user_id) values
(1,current_setting('dx.test_user_a')::uuid),(2,current_setting('dx.test_user_b')::uuid)
on conflict(slot) do update set user_id=excluded.user_id;

insert into public.dx_store_seller_profiles(user_id,store_name)
values (current_setting('dx.test_user_c')::uuid,'QA Store');

set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_a'),'session_id',current_setting('dx.test_session_a'),'role','authenticated')::text,true);
do $$ begin
 if public.dx_session_active() is distinct from true then raise exception 'valid session denied'; end if;
 if (select count(*) from public.dx_profiles) <> current_setting('dx.test_profile_count_before')::integer+3 then raise exception 'active-member profile visibility incorrect'; end if;
 if not exists(select 1 from public.dx_store_admin_sellers_list() s
   where s.user_id=current_setting('dx.test_user_c')::uuid and s.store_name='QA Store' and s.status='pending')
 then raise exception 'Admin 1 cannot list pending seller'; end if;
 perform public.dx_save_profile('Updated A','quote');
 begin update public.dx_profiles set display_name='bad'; raise exception 'direct update allowed'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_a'),'session_id',current_setting('dx.test_session_b'),'role','authenticated')::text,true);
do $$ begin
 if public.dx_session_active() is distinct from false then raise exception 'foreign session accepted'; end if;
 if exists(select 1 from public.dx_profiles) then raise exception 'foreign session reads profile'; end if;
 begin
   perform 1 from public.dx_store_admin_sellers_list();
   raise exception 'invalid session listed sellers';
 exception when insufficient_privilege then null; end;
 begin perform public.dx_save_profile('bad',''); raise exception 'foreign session writes'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_c'),'session_id',current_setting('dx.test_session_c'),'role','authenticated')::text,true);
do $$ begin if public.dx_session_active() is distinct from false then raise exception 'expired session accepted'; end if; end $$;
reset role;
update auth.sessions set not_after=now()+interval '1 hour' where id=current_setting('dx.test_session_c')::uuid;
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_c'),'session_id',current_setting('dx.test_session_c'),'role','authenticated')::text,true);
do $$ begin
 if public.dx_session_active() is distinct from true then raise exception 'member session denied'; end if;
 begin
   perform 1 from public.dx_store_admin_sellers_list();
   raise exception 'member listed sellers';
 exception when insufficient_privilege then null; end;
 begin perform public.dx_publish_home('{}',null); raise exception 'member published'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update auth.users set banned_until=now()+interval '1 hour' where id=current_setting('dx.test_user_c')::uuid;
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_c'),'session_id',current_setting('dx.test_session_c'),'role','authenticated')::text,true);
do $$ begin if public.dx_session_active() is distinct from false then raise exception 'banned user accepted'; end if; end $$;
reset role;
-- Both administrators can publish; stale revision must fail.
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_a'),'session_id',current_setting('dx.test_session_a'),'role','authenticated')::text,true);
select set_config('dx.test_payload','{"name":"Test","han":"东川","slogan":"Test","quote":"Test","logo":"/pear-blossom.svg","eyebrow":"Test","discover":"Test","sectionHeading":"Test","footer":"Test","sections":[]}',true);
select set_config('dx.test_revision',public.dx_publish_home(current_setting('dx.test_payload')::jsonb,(select revision from public.site_public_content where id='home'))::text,true);
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_b'),'session_id',current_setting('dx.test_session_b'),'role','authenticated')::text,true);
do $$ begin
 if not exists(select 1 from public.dx_store_admin_sellers_list() s
   where s.user_id=current_setting('dx.test_user_c')::uuid and s.store_name='QA Store' and s.status='pending')
 then raise exception 'Admin 2 cannot list pending seller'; end if;
 perform public.dx_publish_home(current_setting('dx.test_payload')::jsonb,current_setting('dx.test_revision')::bigint);
 begin perform public.dx_publish_home(current_setting('dx.test_payload')::jsonb,current_setting('dx.test_revision')::bigint); raise exception 'stale revision accepted'; exception when serialization_failure then null; end;
end $$;
reset role;
delete from auth.sessions where id=current_setting('dx.test_session_a')::uuid;
set local role authenticated;
select set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('dx.test_user_a'),'session_id',current_setting('dx.test_session_a'),'role','authenticated')::text,true);
do $$ begin
 if public.dx_session_active() is distinct from false then raise exception 'deleted session accepted'; end if;
 begin
   perform 1 from public.dx_store_admin_sellers_list();
   raise exception 'revoked Admin session listed sellers';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role anon;
do $$ begin
 perform count(*) from public.site_public_content;
 begin
   perform 1 from public.dx_store_admin_sellers_list();
   raise exception 'anon listed sellers';
 exception when insufficient_privilege then null; end;
 begin perform public.dx_session_active(); raise exception 'anon session RPC allowed'; exception when insufficient_privilege then null; end;
end $$;
rollback;
