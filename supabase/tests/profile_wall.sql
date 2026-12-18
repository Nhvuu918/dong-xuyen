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
insert into public.dx_friendships(user_low,user_high,requested_by,status)
select least(a,b),greatest(a,b),a,'accepted' from (select current_setting('dx.test_user_a')::uuid a,current_setting('dx.test_user_b')::uuid b) x;
insert into dx_private.admin_slots(slot,user_id) values(1,current_setting('dx.test_user_a')::uuid)
 on conflict(slot) do update set user_id=excluded.user_id;
set local role authenticated;
do $$
declare a uuid:=current_setting('dx.test_user_a'); b uuid:=current_setting('dx.test_user_b');
 c uuid:=current_setting('dx.test_user_c'); post bigint; hidden bigint; reply bigint; first_id bigint;
 ja text:=jsonb_build_object('sub',a,'session_id',current_setting('dx.test_session_a'),'role','authenticated')::text;
 jb text:=jsonb_build_object('sub',b,'session_id',current_setting('dx.test_session_b'),'role','authenticated')::text;
 jc text:=jsonb_build_object('sub',c,'session_id',current_setting('dx.test_session_c'),'role','authenticated')::text;
begin
 perform set_config('request.jwt.claims',ja,true);
 hidden:=public.dx_wall_write('publish',null,null,'secret','self',null);
 post:=public.dx_wall_write('publish',null,null,'hello','friends',null);
 if (select count(*) from public.dx_wall_feed(a,null))<>2 then raise exception 'owner access'; end if;
 begin perform public.dx_wall_write('publish',null,null,E' \n','members',null); raise exception 'empty post'; exception when invalid_parameter_value then null; end;
 perform set_config('request.jwt.claims',jb,true);
 if (select count(*) from public.dx_wall_feed(a,null))<>1 then raise exception 'friend visibility'; end if;
 begin perform public.dx_wall_write('edit',post,null,'fake','members',1); raise exception 'foreign edit'; exception when insufficient_privilege then null; end;
 reply:=public.dx_wall_write('comment',post,null,'nice',null,null);
 perform public.dx_wall_write('react',post,null,null,'heart',null);
 perform public.dx_wall_write('react',post,null,null,'flower',null);
 if not exists(select 1 from public.dx_wall_feed(a,null) where mine='flower' and reactions='{"flower":1}' and comments=1) then raise exception 'reaction replacement'; end if;
 perform public.dx_wall_write('react',post,null,null,'clear',null);
 if exists(select 1 from public.dx_wall_feed(a,null) where mine is not null or reactions<>'{}') then raise exception 'reaction not cleared'; end if;
 perform public.dx_wall_write('react',post,null,null,'flower',null);
 perform set_config('request.jwt.claims',jc,true);
 if exists(select 1 from public.dx_wall_feed(a,null)) or exists(select 1 from public.dx_wall_thread(post,null)) then raise exception 'private leak'; end if;
 begin perform public.dx_wall_write('comment',post,null,'fake',null,null); raise exception 'forbidden comment'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims',ja,true);
 perform public.dx_wall_write('edit',post,null,'hello','members',1);
 begin perform public.dx_wall_write('delete',post,null,null,null,1); raise exception 'stale delete'; exception when serialization_failure then null; end;
 perform set_config('request.jwt.claims',jc,true);
 begin perform public.dx_wall_write('remove_comment',post,reply,null,null,null); raise exception 'foreign removal'; exception when insufficient_privilege then null; end;
 if (select count(*) from public.dx_wall_thread(post,null))<>1 then raise exception 'public thread'; end if;
 perform public.dx_block_user(b);
 if exists(select 1 from public.dx_wall_thread(post,null)) or exists(select 1 from public.dx_wall_feed(a,null) where comments>0 or reactions<>'{}') then raise exception 'blocked interactions'; end if;
 perform public.dx_block_user(a);
 if exists(select 1 from public.dx_wall_feed(a,null)) then raise exception 'blocked wall'; end if;
 begin perform public.dx_wall_write('react',post,null,null,'heart',null); raise exception 'blocked reaction'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims',ja,true);
 perform public.dx_wall_write('remove_comment',post,reply,null,null,null);
 if exists(select 1 from public.dx_wall_thread(post,null)) then raise exception 'removed comment'; end if;
 perform public.dx_wall_write('delete',post,null,null,null,2);
 if exists(select 1 from public.dx_wall_feed(a,null) where post_id=post::text) then raise exception 'deleted post'; end if;
 for i in 1..12 loop
  first_id:=public.dx_wall_write('publish',null,null,'post '||i,'self',null);
 end loop;
 if (select count(*) from public.dx_wall_feed(a,null))<>11 or exists(select 1 from public.dx_wall_feed(a,first_id) where post_id::bigint>=first_id) then raise exception 'cursor'; end if;
 perform set_config('request.jwt.claims',jb,true);
 perform public.dx_wall_write('publish',null,null,'visible','members',null);
 perform set_config('request.jwt.claims',ja,true);
 if not exists(select 1 from public.dx_wall_feed(b,null)) then raise exception 'missing active wall'; end if;
 perform public.dx_admin_moderate(b,0,'lock','QA suspension',null);
 if exists(select 1 from public.dx_wall_feed(b,null)) then raise exception 'locked wall exposed'; end if;
 perform set_config('request.jwt.claims',jb,true);
 begin perform public.dx_wall_feed(a,null); raise exception 'locked reader'; exception when insufficient_privilege then null; end;
 begin perform public.dx_wall_write('publish',null,null,'locked','self',null); raise exception 'locked writer'; exception when insufficient_privilege then null; end;
end $$;
rollback;
