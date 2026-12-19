-- Disposable staging only, postgres role. Dynamic fixtures avoid collisions with real members.
-- All users, sessions, Admin-seat swaps and wall moderation reports are rolled back.
\set ON_ERROR_STOP on
begin;
select set_config('dx.test_user_a',gen_random_uuid()::text,true),
       set_config('dx.test_user_b',gen_random_uuid()::text,true),
       set_config('dx.test_user_c',gen_random_uuid()::text,true),
       set_config('dx.test_session_a',gen_random_uuid()::text,true),
       set_config('dx.test_session_b',gen_random_uuid()::text,true),
       set_config('dx.test_session_c',gen_random_uuid()::text,true);
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
(current_setting('dx.test_user_a')::uuid,'dx-test-'||replace(current_setting('dx.test_user_a'),'-','')||'@example.invalid',now(),jsonb_build_object('display_name','QA Admin A')),
(current_setting('dx.test_user_b')::uuid,'dx-test-'||replace(current_setting('dx.test_user_b'),'-','')||'@example.invalid',now(),jsonb_build_object('display_name','QA Member B')),
(current_setting('dx.test_user_c')::uuid,'dx-test-'||replace(current_setting('dx.test_user_c'),'-','')||'@example.invalid',now(),jsonb_build_object('display_name','QA Reporter C'));
insert into auth.sessions(id,user_id,not_after) values
(current_setting('dx.test_session_a')::uuid,current_setting('dx.test_user_a')::uuid,now()+interval '1 hour'),
(current_setting('dx.test_session_b')::uuid,current_setting('dx.test_user_b')::uuid,now()+interval '1 hour'),
(current_setting('dx.test_session_c')::uuid,current_setting('dx.test_user_c')::uuid,now()+interval '1 hour');
insert into dx_private.admin_slots(slot,user_id) values(1,current_setting('dx.test_user_a')::uuid)
 on conflict(slot) do update set user_id=excluded.user_id;

set local role authenticated;
do $$
declare
  a uuid:=current_setting('dx.test_user_a');
  b uuid:=current_setting('dx.test_user_b');
  c uuid:=current_setting('dx.test_user_c');
  ja text:=jsonb_build_object('sub',a,'session_id',current_setting('dx.test_session_a'),'role','authenticated')::text;
  jb text:=jsonb_build_object('sub',b,'session_id',current_setting('dx.test_session_b'),'role','authenticated')::text;
  jc text:=jsonb_build_object('sub',c,'session_id',current_setting('dx.test_session_c'),'role','authenticated')::text;
  v_private_post bigint;
  v_public_post bigint;
  v_comment bigint;
  v_post_report uuid;
  v_post_report_dup uuid;
  v_comment_report uuid;
  v_status jsonb;
begin
  perform set_config('request.jwt.claims',jb,true);
  v_private_post:=public.dx_wall_write('publish',null,null,'Private text','self',null,null)::bigint;
  v_public_post:=public.dx_wall_write('publish',null,null,'Abusive public post','members',null,null)::bigint;

  -- Cannot report own post.
  begin
    perform public.dx_wall_report('post',v_public_post,null,'Spam','self');
    raise exception 'self report accepted';
  exception when invalid_parameter_value then null; end;

  perform set_config('request.jwt.claims',jc,true);
  v_comment:=public.dx_wall_write('comment',v_public_post,null,'Bad comment',null,null)::bigint;

  -- Cannot report invisible private post.
  begin
    perform public.dx_wall_report('post',v_private_post,null,'Spam','hidden');
    raise exception 'private post report accepted';
  exception when insufficient_privilege then null; end;

  -- Open report dedupe for same reporter & target.
  v_post_report:=public.dx_wall_report('post',v_public_post,null,'Spam','details');
  v_post_report_dup:=public.dx_wall_report('post',v_public_post,null,'Spam','again');
  if v_post_report is distinct from v_post_report_dup then
    raise exception 'open wall report deduplication failed';
  end if;

  -- Member cannot list or moderate wall reports.
  begin
    perform public.dx_admin_list_wall_reports(20);
    raise exception 'member listed wall reports';
  exception when insufficient_privilege then null; end;
  begin
    perform public.dx_admin_moderate_wall_report(v_post_report,'hide_content');
    raise exception 'member moderated wall report';
  exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claims',jb,true);
  v_comment_report:=public.dx_wall_report('comment',v_public_post,v_comment,'Quấy rối','bad reply');

  -- Admin inspects and hides reported content, closing report and recording audit.
  perform set_config('request.jwt.claims',ja,true);
  if not exists(select 1 from public.dx_admin_list_wall_reports(50) where id=v_post_report and subject_user_id=b and not content_hidden) then
    raise exception 'wall report missing in Admin queue';
  end if;
  if public.dx_admin_moderate_wall_report(v_comment_report,'hide_content') is not true then
    raise exception 'comment moderation failed';
  end if;
  if exists(select 1 from public.dx_wall_thread(v_public_post,null) where comment_id=v_comment::text) then
    raise exception 'hidden comment still visible';
  end if;
  if public.dx_admin_moderate_wall_report(v_post_report,'hide_content') is not true then
    raise exception 'post moderation failed';
  end if;
  if exists(select 1 from public.dx_wall_post(v_public_post)) then
    raise exception 'hidden post still visible';
  end if;
  if not exists(select 1 from public.dx_admin_audit_list(null,20) where target_table='wall_reports' and action='wall.post.hide' and target_key=v_post_report::text) then
    raise exception 'wall moderation audit missing';
  end if;

  select public.dx_platform_release_status() into v_status;
  if v_status->>'version' is distinct from '3.0.0-alpha.63'
    or v_status->>'migration_level' is distinct from '50'
    or v_status->'checks'->>'wall_moderation' is distinct from 'true' then
    raise exception 'wall moderation release readiness contract failed';
  end if;
end $$;
rollback;
select 'Wall moderation acceptance passed' as result;
