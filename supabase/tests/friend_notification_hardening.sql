-- Disposable staging only, postgres role. Dynamic fixtures avoid collisions with real members.
-- All users, sessions and friend notification fixtures are rolled back.
\set ON_ERROR_STOP on
begin;
select set_config('dx.test_user_a',gen_random_uuid()::text,true),
       set_config('dx.test_user_b',gen_random_uuid()::text,true),
       set_config('dx.test_session_a',gen_random_uuid()::text,true),
       set_config('dx.test_session_b',gen_random_uuid()::text,true);
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
(current_setting('dx.test_user_a')::uuid,'dx-test-'||replace(current_setting('dx.test_user_a'),'-','')||'@example.invalid',now(),jsonb_build_object('display_name','QA Friend A')),
(current_setting('dx.test_user_b')::uuid,'dx-test-'||replace(current_setting('dx.test_user_b'),'-','')||'@example.invalid',now(),jsonb_build_object('display_name','QA Friend B'));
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
  v_status jsonb;
begin
  -- Cancel & resend within the same minute deduplicates friend_request notification for recipient.
  perform set_config('request.jwt.claims',ja,true);
  perform public.dx_send_friend_request(b);
  perform public.dx_remove_friendship(b);
  perform public.dx_send_friend_request(b);

  perform set_config('request.jwt.claims',jb,true);
  if jsonb_array_length(public.dx_notification_center_search('friends',false,null,null,20,null,null)->'items')<>1 then
    raise exception 'friend_request notification was not deduplicated';
  end if;

  -- Blocked user cannot accept pending request.
  perform set_config('request.jwt.claims',ja,true);
  perform public.dx_block_user(b);
  perform set_config('request.jwt.claims',jb,true);
  if public.dx_respond_friend_request(a,true) is not false then
    raise exception 'blocked user accepted friend request';
  end if;
  perform set_config('request.jwt.claims',ja,true);
  perform public.dx_unblock_user(b);

  -- Disabled friend_activity preference suppresses friend_request & friend_accepted notifications.
  perform set_config('request.jwt.claims',jb,true);
  perform public.dx_notification_preferences_set('{"friend_activity":false}'::jsonb);
  perform set_config('request.jwt.claims',ja,true);
  perform public.dx_send_friend_request(b);
  perform set_config('request.jwt.claims',jb,true);
  if jsonb_array_length(public.dx_notification_center_search('friends',false,null,null,20,null,null)->'items')<>1 then
    raise exception 'friend_activity preference failed to suppress new friend_request';
  end if;

  select public.dx_platform_release_status() into v_status;
  if v_status->>'version' is distinct from '3.0.0-alpha.63'
    or v_status->>'migration_level' is distinct from '53'
    or v_status->'checks'->>'friend_notification_hardening' is distinct from 'true' then
    raise exception 'friend notification hardening readiness contract failed';
  end if;
end $$;
rollback;
select 'Friend notification hardening acceptance passed' as result;
