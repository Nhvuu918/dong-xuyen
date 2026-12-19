-- Disposable staging only, postgres role. Dynamic fixtures avoid collisions with real members.
-- All users, sessions and wall media fixtures are rolled back.
\set ON_ERROR_STOP on
begin;
select set_config('dx.test_user_a',gen_random_uuid()::text,true),
       set_config('dx.test_user_b',gen_random_uuid()::text,true),
       set_config('dx.test_session_a',gen_random_uuid()::text,true),
       set_config('dx.test_session_b',gen_random_uuid()::text,true);
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
(current_setting('dx.test_user_a')::uuid,'dx-test-'||replace(current_setting('dx.test_user_a'),'-','')||'@example.invalid',now(),jsonb_build_object('display_name','QA Media Owner A')),
(current_setting('dx.test_user_b')::uuid,'dx-test-'||replace(current_setting('dx.test_user_b'),'-','')||'@example.invalid',now(),jsonb_build_object('display_name','QA Media Reader B'));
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
  media_a text:=a::text||'/'||gen_random_uuid()::text||'.webp';
  media_b text:=b::text||'/'||gen_random_uuid()::text||'.png';
  v_photo_post bigint;
  v_older_post bigint;
  v_status jsonb;
begin
  perform set_config('request.jwt.claims',ja,true);

  -- Reject unowned or traversal media paths.
  begin
    perform public.dx_wall_write('publish',null,null,'bad','members',null,media_b);
    raise exception 'foreign media path accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.dx_wall_write('publish',null,null,'bad','members',null,a::text||'/../x.png');
    raise exception 'traversal media path accepted';
  exception when insufficient_privilege then null; end;

  -- Photo-only post is allowed when owned media is attached, and appears in dx_wall_post.
  v_photo_post:=public.dx_wall_write('publish',null,null,'','self',null,media_a)::bigint;
  if not exists(select 1 from public.dx_wall_post(v_photo_post) where post_id=v_photo_post::text and media_path=media_a and body='') then
    raise exception 'photo-only post missing in dx_wall_post';
  end if;

  -- Private post is never exposed via dx_wall_post to another member.
  perform set_config('request.jwt.claims',jb,true);
  if exists(select 1 from public.dx_wall_post(v_photo_post)) then
    raise exception 'private photo post leaked via dx_wall_post';
  end if;

  -- Edit visibility to members and verify dx_wall_post + clearing media requires body.
  perform set_config('request.jwt.claims',ja,true);
  begin
    perform public.dx_wall_write('edit',v_photo_post,null,'','members',1,null);
    raise exception 'empty edit without media accepted';
  exception when invalid_parameter_value then null; end;
  perform public.dx_wall_write('edit',v_photo_post,null,'Caption added','members',1,null);
  if not exists(select 1 from public.dx_wall_feed(a,null) where post_id=v_photo_post::text and media_path is null and body='Caption added' and revision=2) then
    raise exception 'clearing media on edit failed';
  end if;

  -- Create 11 newer posts so v_photo_post drops off page 1, then verify dx_wall_post still fetches it for deep links.
  for i in 1..11 loop
    v_older_post:=public.dx_wall_write('publish',null,null,'Newer post '||i,'members',null,null)::bigint;
  end loop;
  perform set_config('request.jwt.claims',jb,true);
  if exists(select 1 from public.dx_wall_feed(a,null) where post_id=v_photo_post::text) then
    raise exception 'expected old post to fall off page 1';
  end if;
  if not exists(select 1 from public.dx_wall_post(v_photo_post) where post_id=v_photo_post::text) then
    raise exception 'deep-link lookup failed for post past page 1';
  end if;

  -- Block hides deep-linked post immediately.
  perform set_config('request.jwt.claims',ja,true);
  perform public.dx_block_user(b);
  perform set_config('request.jwt.claims',jb,true);
  if exists(select 1 from public.dx_wall_post(v_photo_post)) then
    raise exception 'blocked reader still saw deep-linked post';
  end if;

  select public.dx_platform_release_status() into v_status;
  if v_status->>'version' is distinct from '3.0.0-alpha.63'
    or v_status->>'migration_level' is distinct from '50'
    or v_status->'checks'->>'wall_media_and_deep_links' is distinct from 'true' then
    raise exception 'wall media release readiness contract failed';
  end if;
end $$;
rollback;
select 'Wall media and deep links acceptance passed' as result;
