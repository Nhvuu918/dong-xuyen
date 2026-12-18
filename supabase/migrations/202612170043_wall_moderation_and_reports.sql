-- Iteration 57: member wall reporting and Admin wall content moderation with audit trail.
begin;

create table dx_private.wall_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('post','comment')),
  post_id bigint not null references dx_private.wall_posts(id) on delete cascade,
  comment_id bigint references dx_private.wall_comments(id) on delete cascade,
  subject_user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 2 and 80),
  details text not null default '' check (char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open','reviewing','resolved','dismissed')),
  action_taken text check (action_taken in ('none','hide_content')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  constraint wall_reports_target_shape check (
    (target_type='post' and comment_id is null) or (target_type='comment' and comment_id is not null)
  )
);

create unique index wall_reports_open_dedupe_uidx
  on dx_private.wall_reports(reporter_id,target_type,post_id,coalesce(comment_id,0))
  where status in ('open','reviewing');
create index wall_reports_queue_idx
  on dx_private.wall_reports(created_at desc,id desc);

alter table dx_private.wall_reports enable row level security;
alter table dx_private.wall_reports force row level security;
revoke all on table dx_private.wall_reports from public,anon,authenticated;

create function public.dx_wall_report(
  p_target_type text,p_post bigint,p_comment bigint,p_reason text,p_details text default ''
) returns uuid
language plpgsql security definer set search_path='' as $$
declare
  v_actor uuid:=auth.uid();
  v_post dx_private.wall_posts%rowtype;
  v_comment dx_private.wall_comments%rowtype;
  v_subject uuid;
  v_reason text:=btrim(coalesce(p_reason,''));
  v_details text:=btrim(coalesce(p_details,''));
  v_id uuid;
begin
  if v_actor is null or not dx_private.dx_actor_active() then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_target_type is null or p_target_type not in ('post','comment')
    or p_post is null
    or (p_target_type='post' and p_comment is not null)
    or (p_target_type='comment' and p_comment is null)
    or char_length(v_reason) not between 2 and 80
    or char_length(v_details)>1000 then
    raise exception 'invalid report' using errcode='22023';
  end if;

  select * into v_post from dx_private.wall_posts where id=p_post and not deleted;
  if not found or not dx_private.wall_visible(v_post.author,v_post.audience) then
    raise exception 'unavailable' using errcode='42501';
  end if;

  if p_target_type='post' then
    v_subject:=v_post.author;
  else
    select * into v_comment from dx_private.wall_comments where id=p_comment and post_id=p_post and not deleted;
    if not found or not dx_private.wall_visible(v_comment.author,'members')
      or dx_private.dx_are_blocked(v_post.author,v_comment.author) then
      raise exception 'unavailable' using errcode='42501';
    end if;
    v_subject:=v_comment.author;
  end if;

  if v_subject=v_actor then
    raise exception 'cannot report self' using errcode='22023';
  end if;

  insert into dx_private.wall_reports(reporter_id,target_type,post_id,comment_id,subject_user_id,reason,details)
  values(v_actor,p_target_type,p_post,p_comment,v_subject,v_reason,v_details)
  on conflict(reporter_id,target_type,post_id,coalesce(comment_id,0)) where status in ('open','reviewing') do nothing
  returning id into v_id;

  if v_id is null then
    select r.id into v_id from dx_private.wall_reports r
    where r.reporter_id=v_actor and r.target_type=p_target_type and r.post_id=p_post
      and coalesce(r.comment_id,0)=coalesce(p_comment,0) and r.status in ('open','reviewing');
  end if;
  return v_id;
end $$;
revoke all on function public.dx_wall_report(text,bigint,bigint,text,text) from public,anon,authenticated;
grant execute on function public.dx_wall_report(text,bigint,bigint,text,text) to authenticated;

create function public.dx_admin_list_wall_reports(p_limit integer default 50)
returns table(
  id uuid,target_type text,post_id text,comment_id text,subject_user_id uuid,subject_name text,
  reason text,details text,excerpt text,has_media boolean,content_hidden boolean,
  status text,action_taken text,created_at timestamptz,reviewed_at timestamptz
)
language plpgsql stable security definer set search_path='' as $$
declare v_limit integer:=greatest(1,least(coalesce(p_limit,50),100));
begin
  if public.dx_is_admin() is not true then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return query
  select
    r.id,r.target_type,r.post_id::text,r.comment_id::text,r.subject_user_id,
    coalesce(u.display_name,'Thành viên'),r.reason,r.details,
    case
      when r.target_type='post' then case when p.deleted then '[Nội dung đã ẩn]' else left(p.body,200) end
      else case when c.deleted or p.deleted then '[Nội dung đã ẩn]' else left(coalesce(c.body,''),200) end
    end,
    (r.target_type='post' and not p.deleted and p.media_path is not null),
    case when r.target_type='post' then coalesce(p.deleted,true) else coalesce(c.deleted,true) or coalesce(p.deleted,true) end,
    r.status,r.action_taken,r.created_at,r.reviewed_at
  from dx_private.wall_reports r
  join dx_private.wall_posts p on p.id=r.post_id
  left join dx_private.wall_comments c on r.target_type='comment' and c.id=r.comment_id
  left join public.dx_profiles u on u.user_id=r.subject_user_id
  order by case r.status when 'open' then 0 when 'reviewing' then 1 else 2 end,r.created_at desc,r.id desc
  limit v_limit;
end $$;
revoke all on function public.dx_admin_list_wall_reports(integer) from public,anon,authenticated;
grant execute on function public.dx_admin_list_wall_reports(integer) to authenticated;

create function public.dx_admin_moderate_wall_report(p_report uuid,p_decision text)
returns boolean
language plpgsql security definer set search_path='' as $$
declare
  v_actor uuid:=auth.uid();
  v_slot smallint;
  v_report dx_private.wall_reports%rowtype;
  v_next_status text;
  v_action_taken text;
begin
  if public.dx_is_admin() is not true then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_report is null or p_decision is null or p_decision not in ('reviewing','dismissed','hide_content') then
    raise exception 'invalid wall moderation decision' using errcode='22023';
  end if;
  lock table dx_private.admin_slots in share mode;
  select slot into v_slot from dx_private.admin_slots where user_id=v_actor;
  if v_slot is null then
    raise exception 'forbidden' using errcode='42501';
  end if;

  select * into v_report from dx_private.wall_reports where id=p_report for update;
  if not found then return false; end if;

  if p_decision='hide_content' then
    if v_report.target_type='post' then
      update dx_private.wall_posts set deleted=true where id=v_report.post_id;
    else
      update dx_private.wall_comments set deleted=true where id=v_report.comment_id and post_id=v_report.post_id;
    end if;
    v_next_status:='resolved';
    v_action_taken:='hide_content';
  else
    v_next_status:=p_decision;
    v_action_taken:='none';
  end if;

  update dx_private.wall_reports
  set status=v_next_status,action_taken=v_action_taken,reviewed_by=v_actor,reviewed_at=clock_timestamp()
  where id=p_report;

  insert into dx_private.dx_admin_audit_events(actor_user_id,actor_slot,action,target_table,target_key,transaction_id)
  values(
    v_actor,v_slot,
    case when p_decision='hide_content' then 'wall.'||v_report.target_type||'.hide' else 'wall.report.'||p_decision end,
    'wall_reports',p_report::text,txid_current()
  );
  return true;
end $$;
revoke all on function public.dx_admin_moderate_wall_report(uuid,text) from public,anon,authenticated;
grant execute on function public.dx_admin_moderate_wall_report(uuid,text) to authenticated;

alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v56;
revoke all on function dx_private.dx_platform_release_status_v56() from public,anon,authenticated;
create function public.dx_platform_release_status() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  s jsonb:=dx_private.dx_platform_release_status_v56();
  ok boolean;
begin
  select relrowsecurity and relforcerowsecurity
    and not pg_catalog.has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE')
    and not pg_catalog.has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE')
  into ok from pg_catalog.pg_class where oid='dx_private.wall_reports'::regclass;
  ok:=coalesce(ok,false)
    and pg_catalog.has_function_privilege('authenticated','public.dx_wall_report(text,bigint,bigint,text,text)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_wall_report(text,bigint,bigint,text,text)','EXECUTE')
    and pg_catalog.has_function_privilege('authenticated','public.dx_admin_list_wall_reports(integer)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_admin_list_wall_reports(integer)','EXECUTE')
    and pg_catalog.has_function_privilege('authenticated','public.dx_admin_moderate_wall_report(uuid,text)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_admin_moderate_wall_report(uuid,text)','EXECUTE');
  s:=pg_catalog.jsonb_set(s,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.56'::text),true);
  s:=pg_catalog.jsonb_set(s,'{migration_level}',pg_catalog.to_jsonb(43),true);
  s:=pg_catalog.jsonb_set(s,'{checks,wall_moderation}',pg_catalog.to_jsonb(ok),true);
  return pg_catalog.jsonb_set(s,'{ready}',pg_catalog.to_jsonb(ok and coalesce((s->>'ready')::boolean,false)),true);
end $$;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
commit;
