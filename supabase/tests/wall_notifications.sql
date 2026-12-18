-- Disposable staging only, postgres role. Dynamic fixtures avoid collisions with real members.
-- All users, sessions, Admin-seat swaps and notification changes are rolled back.
\set ON_ERROR_STOP on
begin;
select set_config('dx.test_user_a',gen_random_uuid()::text,true),
       set_config('dx.test_user_b',gen_random_uuid()::text,true),
       set_config('dx.test_user_c',gen_random_uuid()::text,true),
       set_config('dx.test_session_a',gen_random_uuid()::text,true),
       set_config('dx.test_session_b',gen_random_uuid()::text,true),
       set_config('dx.test_session_c',gen_random_uuid()::text,true);
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
(current_setting('dx.test_user_a')::uuid,'dx-test-'||replace(current_setting('dx.test_user_a'),'-','')||'@example.invalid',now(),jsonb_build_object('display_name','QA Wall Owner A')),
(current_setting('dx.test_user_b')::uuid,'dx-test-'||replace(current_setting('dx.test_user_b'),'-','')||'@example.invalid',now(),jsonb_build_object('display_name','QA Wall Reader B')),
(current_setting('dx.test_user_c')::uuid,'dx-test-'||replace(current_setting('dx.test_user_c'),'-','')||'@example.invalid',now(),jsonb_build_object('display_name','QA Wall Reader C'));
insert into auth.sessions(id,user_id,not_after) values
(current_setting('dx.test_session_a')::uuid,current_setting('dx.test_user_a')::uuid,now()+interval '1 hour'),
(current_setting('dx.test_session_b')::uuid,current_setting('dx.test_user_b')::uuid,now()+interval '1 hour'),
(current_setting('dx.test_session_c')::uuid,current_setting('dx.test_user_c')::uuid,now()+interval '1 hour');

set local role authenticated;
do $$
declare
  a uuid:=current_setting('dx.test_user_a');
  b uuid:=current_setting('dx.test_user_b');
  c uuid:=current_setting('dx.test_user_c');
  ja text:=jsonb_build_object('sub',a,'session_id',current_setting('dx.test_session_a'),'role','authenticated')::text;
  jb text:=jsonb_build_object('sub',b,'session_id',current_setting('dx.test_session_b'),'role','authenticated')::text;
  jc text:=jsonb_build_object('sub',c,'session_id',current_setting('dx.test_session_c'),'role','authenticated')::text;
  v_post bigint;
  v_res jsonb;
  v_status jsonb;
begin
  perform set_config('request.jwt.claims',ja,true);
  v_post:=public.dx_wall_write('publish',null,null,'Wall notification test','members',null)::bigint;
  perform public.dx_wall_write('comment',v_post,null,'Self comment',null,null);
  perform public.dx_wall_write('react',v_post,null,null,'heart',null);
  v_res:=public.dx_notification_center_search('wall',false,null,null,20,null,null);
  if jsonb_array_length(v_res->'items')<>0 then raise exception 'self wall activity must not notify'; end if;

  perform set_config('request.jwt.claims',jb,true);
  perform public.dx_wall_write('comment',v_post,null,'Nice post',null,null);
  perform public.dx_wall_write('react',v_post,null,null,'heart',null);
  perform public.dx_wall_write('react',v_post,null,null,'flower',null);
  perform public.dx_wall_write('react',v_post,null,null,'clear',null);
  perform public.dx_wall_write('react',v_post,null,null,'clap',null);

  perform set_config('request.jwt.claims',ja,true);
  v_res:=public.dx_notification_center_search('wall',false,null,null,20,null,null);
  if jsonb_array_length(v_res->'items')<>2 then raise exception 'expected deduplicated wall comment and reaction notifications'; end if;
  if jsonb_array_length(public.dx_notification_center_search('friends',false,null,null,20,null,null)->'items')<>0 then
    raise exception 'wall filter leaked into friends category';
  end if;

  if coalesce((public.dx_notification_preferences_set('{"wall_activity":false}'::jsonb)->>'wall_activity')::boolean,true) then
    raise exception 'wall_activity preference did not disable';
  end if;

  perform set_config('request.jwt.claims',jc,true);
  perform public.dx_wall_write('comment',v_post,null,'Muted comment',null,null);
  perform public.dx_wall_write('react',v_post,null,null,'heart',null);

  perform set_config('request.jwt.claims',ja,true);
  v_res:=public.dx_notification_center_search('wall',false,null,null,20,null,null);
  if jsonb_array_length(v_res->'items')<>2 then raise exception 'wall_activity preference failed to suppress notifications'; end if;
  if not coalesce((public.dx_notification_preferences_set('{"wall_activity":true}'::jsonb)->>'wall_activity')::boolean,false) then
    raise exception 'wall_activity preference did not re-enable';
  end if;

  perform public.dx_block_user(b);
  v_res:=public.dx_notification_center_search('wall',false,null,null,20,null,null);
  if exists(select 1 from jsonb_array_elements(v_res->'items') item where item->>'actor_id' is not null or item->>'actor_name' is not null) then
    raise exception 'blocked actor identity leaked in wall notifications';
  end if;

  perform set_config('request.jwt.claims',jb,true);
  begin
    perform public.dx_wall_write('comment',v_post,null,'Blocked comment',null,null);
    raise exception 'blocked commenter accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.dx_wall_write('react',v_post,null,null,'heart',null);
    raise exception 'blocked reactor accepted';
  exception when insufficient_privilege then null; end;

  begin
    perform public.dx_wall_write('react',v_post,null,null,'invalid_kind',null);
    raise exception 'invalid reaction accepted';
  exception when invalid_parameter_value then null; end;

  select public.dx_platform_release_status() into v_status;
  if v_status->>'version' is distinct from '3.0.0-alpha.59'
    or v_status->>'migration_level' is distinct from '46'
    or v_status->'checks'->>'wall_notifications' is distinct from 'true'
    or v_status->'checks'->>'profile_wall' is distinct from 'true' then
    raise exception 'wall notifications release readiness contract failed';
  end if;
end $$;
rollback;
select 'Wall notifications acceptance passed' as result;
