-- Disposable staging only, postgres role. Dynamic fixtures avoid collisions with real members.
-- All users, sessions and social graph fixtures are rolled back.
\set ON_ERROR_STOP on
begin;
select set_config('dx.test_user_a',gen_random_uuid()::text,true),
       set_config('dx.test_user_b',gen_random_uuid()::text,true),
       set_config('dx.test_session_a',gen_random_uuid()::text,true),
       set_config('dx.test_session_b',gen_random_uuid()::text,true);
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
(current_setting('dx.test_user_a')::uuid,'dx-test-'||replace(current_setting('dx.test_user_a'),'-','')||'@example.invalid',now(),jsonb_build_object('display_name','QA Social A')),
(current_setting('dx.test_user_b')::uuid,'dx-test-'||replace(current_setting('dx.test_user_b'),'-','')||'@example.invalid',now(),jsonb_build_object('display_name','QA Social B'));
insert into auth.sessions(id,user_id,not_after) values
(current_setting('dx.test_session_a')::uuid,current_setting('dx.test_user_a')::uuid,now()+interval '1 hour'),
(current_setting('dx.test_session_b')::uuid,current_setting('dx.test_user_b')::uuid,now()+interval '1 hour');

set local role authenticated;
do $$
declare
  a uuid:=current_setting('dx.test_user_a');
  b uuid:=current_setting('dx.test_user_b');
  ja text:=jsonb_build_object('sub',a,'session_id',current_setting('dx.test_session_a'),'role','authenticated')::text;
  jb text:=jsonb_build_object('sub',b,'session_id',current_setting('dx.test_session_b'),'role','authenticated')::text;
  v_friend_post bigint;
  v_status jsonb;
begin
  perform set_config('request.jwt.claims',ja,true);
  if public.dx_get_friendship_state(b)<>'none' then raise exception 'expected initial none state'; end if;

  -- Outgoing vs incoming friendship state + cancelling outgoing request.
  perform public.dx_send_friend_request(b);
  if public.dx_get_friendship_state(b)<>'outgoing' then raise exception 'expected outgoing state'; end if;

  perform set_config('request.jwt.claims',jb,true);
  if public.dx_get_friendship_state(a)<>'incoming' then raise exception 'expected incoming state'; end if;
  -- Recipient cannot silently delete incoming request via dx_remove_friendship (must reject via dx_respond_friend_request).
  if public.dx_remove_friendship(a) is not false then raise exception 'recipient cancelled sender request'; end if;

  perform set_config('request.jwt.claims',ja,true);
  if public.dx_remove_friendship(b) is not true then raise exception 'sender failed to cancel outgoing request'; end if;
  if public.dx_get_friendship_state(b)<>'none' then raise exception 'expected none after cancel'; end if;

  -- Accept, post friends-only wall entry, then unfriend and verify friends-only post hides immediately.
  perform public.dx_send_friend_request(b);
  perform set_config('request.jwt.claims',jb,true);
  perform public.dx_respond_friend_request(a,true);
  if public.dx_get_friendship_state(a)<>'accepted' then raise exception 'expected accepted state'; end if;

  perform set_config('request.jwt.claims',ja,true);
  v_friend_post:=public.dx_wall_write('publish',null,null,'Friends only note','friends',null,null)::bigint;

  perform set_config('request.jwt.claims',jb,true);
  if not exists(select 1 from public.dx_wall_feed(a,null) where post_id=v_friend_post::text) then
    raise exception 'friend could not read friends-only post';
  end if;
  if public.dx_remove_friendship(a) is not true then raise exception 'unfriend failed'; end if;
  if exists(select 1 from public.dx_wall_feed(a,null) where post_id=v_friend_post::text) then
    raise exception 'former friend still read friends-only post';
  end if;

  -- Block list visibility and unblock flow.
  perform set_config('request.jwt.claims',ja,true);
  perform public.dx_block_user(b);
  if public.dx_get_friendship_state(b)<>'blocked' then raise exception 'expected blocked state'; end if;
  if not exists(select 1 from public.dx_list_blocked_users() where user_id=b) then
    raise exception 'blocked user missing from list';
  end if;
  perform set_config('request.jwt.claims',jb,true);
  if exists(select 1 from public.dx_list_blocked_users() where user_id=a) then
    raise exception 'blocked list leaked blocker';
  end if;

  perform set_config('request.jwt.claims',ja,true);
  if public.dx_unblock_user(b) is not true then raise exception 'unblock failed'; end if;
  if exists(select 1 from public.dx_list_blocked_users() where user_id=b) then
    raise exception 'unblocked user remained in blocked list';
  end if;
  if public.dx_get_friendship_state(b)<>'none' then raise exception 'expected none after unblock'; end if;

  select public.dx_platform_release_status() into v_status;
  if v_status->>'version' is distinct from '3.0.0-alpha.61'
    or v_status->>'migration_level' is distinct from '48'
    or v_status->'checks'->>'social_graph_controls' is distinct from 'true' then
    raise exception 'social graph controls release readiness contract failed';
  end if;
end $$;
rollback;
select 'Social graph controls acceptance passed' as result;
