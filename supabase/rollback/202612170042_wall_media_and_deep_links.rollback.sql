-- Roll back Iteration 56 only before wall media attachments or empty-body photo posts exist.
begin;
lock table dx_private.wall_posts in access exclusive mode;
do $$ begin
  if exists(select 1 from dx_private.wall_posts where media_path is not null or char_length(body)=0) then
    raise exception 'Wall media posts present. Use a forward fix.';
  end if;
end $$;

drop function if exists public.dx_wall_post(bigint);

drop function public.dx_wall_feed(uuid,bigint);
create function public.dx_wall_feed(p_owner uuid,p_before bigint)
returns table(post_id text,body text,audience text,revision integer,created_at timestamptz,reactions jsonb,mine text,comments bigint)
language plpgsql stable security definer set search_path='' as $$
begin
 if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select p.id::text,p.body,p.audience,p.revision,p.created_at,
  (select coalesce(jsonb_object_agg(t.kind,t.n),'{}'::jsonb) from
    (select r.kind,count(*) n from dx_private.wall_reactions r where r.post_id=p.id
     and dx_private.wall_visible(r.actor,'members') and not dx_private.dx_are_blocked(p.author,r.actor) group by r.kind) t),
  (select r.kind from dx_private.wall_reactions r where r.post_id=p.id and r.actor=auth.uid()),
  (select count(*) from dx_private.wall_comments c where c.post_id=p.id and not c.deleted
    and dx_private.wall_visible(c.author,'members') and not dx_private.dx_are_blocked(p.author,c.author))
 from dx_private.wall_posts p where p.author=p_owner and not p.deleted
 and (p_before is null or p.id<p_before) and dx_private.wall_visible(p.author,p.audience)
 order by p.id desc limit 11;
end $$;
revoke all on function public.dx_wall_feed(uuid,bigint) from public,anon,authenticated;
grant execute on function public.dx_wall_feed(uuid,bigint) to authenticated;

drop function public.dx_wall_write(text,bigint,bigint,text,text,integer,text);
create function public.dx_wall_write(p_action text,p_post bigint,p_comment bigint,p_body text,p_value text,p_revision integer)
returns text language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid(); item dx_private.wall_posts%rowtype; result_id bigint;
begin
 if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 if p_action is null or p_action not in ('publish','edit','delete','comment','remove_comment','react') then
   raise exception 'invalid action' using errcode='22023';
 end if;
 if p_action in ('publish','edit') and (p_value is null or p_value not in ('members','friends','self')) then
   raise exception 'invalid audience' using errcode='22023';
 end if;
 if p_action='react' and (p_value is null or p_value not in ('heart','flower','clap','clear')) then
   raise exception 'invalid reaction' using errcode='22023';
 end if;
 if p_action in ('publish','edit','comment') and (p_body is null or p_body !~ '[^[:space:]]'
   or char_length(p_body)>case when p_action='comment' then 800 else 3000 end)
 then raise exception 'invalid body' using errcode='22023'; end if;
 if p_action='publish' then
  insert into dx_private.wall_posts(author,body,audience) values(actor_id,p_body,p_value) returning id into result_id;
  return result_id::text;
 end if;
 select * into item from dx_private.wall_posts where id=p_post and not deleted for update;
 if not found then raise exception 'unavailable' using errcode='42501'; end if;
 if actor_id<>item.author then
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'dx:block:'||least(actor_id,item.author)::text||':'||greatest(actor_id,item.author)::text,0));
 end if;
 if not dx_private.wall_visible(item.author,item.audience) then raise exception 'unavailable' using errcode='42501'; end if;
 if p_action in ('edit','delete') then
  if actor_id<>item.author then raise exception 'forbidden' using errcode='42501'; end if;
  if item.revision is distinct from p_revision then raise exception 'stale post' using errcode='40001'; end if;
  if p_action='edit' then
   update dx_private.wall_posts set body=p_body,audience=p_value,revision=revision+1 where id=p_post;
  else
   update dx_private.wall_posts set deleted=true where id=p_post;
  end if;
 elsif p_action='comment' then
  insert into dx_private.wall_comments(post_id,author,body) values(p_post,actor_id,p_body) returning id into result_id;
  if actor_id<>item.author then
   perform dx_private.dx_notification_enqueue(
     item.author,actor_id,'wall_comment',null,
     pg_catalog.jsonb_build_object('post_id',p_post::text,'comment_id',result_id::text,'owner_id',item.author::text),
     'wall-comment:'||result_id::text
   );
  end if;
  return result_id::text;
 elsif p_action='remove_comment' then
  update dx_private.wall_comments set deleted=true where id=p_comment and post_id=p_post and not deleted
   and (actor_id=author or actor_id=item.author);
  if not found then raise exception 'forbidden' using errcode='42501'; end if;
 elsif p_action='react' then
  if p_value='clear' then
   delete from dx_private.wall_reactions where post_id=p_post and actor=actor_id;
  else
   insert into dx_private.wall_reactions(post_id,actor,kind) values(p_post,actor_id,p_value)
    on conflict(post_id,actor) do update set kind=excluded.kind;
   if actor_id<>item.author then
    perform dx_private.dx_notification_enqueue(
      item.author,actor_id,'wall_reaction',null,
      pg_catalog.jsonb_build_object('post_id',p_post::text,'reaction',p_value,'owner_id',item.author::text),
      'wall-reaction:'||p_post::text||':'||actor_id::text
    );
   end if;
  end if;
 end if;
 return p_post::text;
end $$;
revoke all on function public.dx_wall_write(text,bigint,bigint,text,text,integer) from public,anon,authenticated;
grant execute on function public.dx_wall_write(text,bigint,bigint,text,text,integer) to authenticated;

alter table dx_private.wall_posts
  drop constraint if exists wall_posts_content_check,
  drop constraint if exists wall_posts_media_path_check,
  drop column if exists media_path;
alter table dx_private.wall_posts
  add check(char_length(body) between 1 and 3000);

drop function if exists public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_v55() rename to dx_platform_release_status;
alter function dx_private.dx_platform_release_status() set schema public;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
commit;
