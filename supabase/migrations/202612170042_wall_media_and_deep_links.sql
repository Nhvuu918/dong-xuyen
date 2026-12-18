-- Iteration 56: wall post media attachments (owned member media) and single-post deep-link lookup.
begin;

alter table dx_private.wall_posts
  add column media_path text;

do $$
declare v_con text;
begin
  for v_con in
    select c.conname
    from pg_catalog.pg_constraint c
    where c.conrelid='dx_private.wall_posts'::regclass
      and c.contype='c'
      and pg_catalog.pg_get_constraintdef(c.oid) ilike '%char_length(body)%'
  loop
    execute format('alter table dx_private.wall_posts drop constraint %I', v_con);
  end loop;
end $$;

alter table dx_private.wall_posts
  add constraint wall_posts_media_path_check check (
    media_path is null or media_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$'
  );
alter table dx_private.wall_posts
  add constraint wall_posts_content_check check (
    (char_length(body) between 1 and 3000) or (media_path is not null and char_length(body) <= 3000)
  );

drop function public.dx_wall_feed(uuid,bigint);
create function public.dx_wall_feed(p_owner uuid,p_before bigint)
returns table(post_id text,body text,media_path text,audience text,revision integer,created_at timestamptz,reactions jsonb,mine text,comments bigint)
language plpgsql stable security definer set search_path='' as $$
begin
 if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select p.id::text,p.body,p.media_path,p.audience,p.revision,p.created_at,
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

create function public.dx_wall_post(p_post bigint)
returns table(post_id text,body text,media_path text,audience text,revision integer,created_at timestamptz,reactions jsonb,mine text,comments bigint)
language plpgsql stable security definer set search_path='' as $$
begin
 if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select p.id::text,p.body,p.media_path,p.audience,p.revision,p.created_at,
  (select coalesce(jsonb_object_agg(t.kind,t.n),'{}'::jsonb) from
    (select r.kind,count(*) n from dx_private.wall_reactions r where r.post_id=p.id
     and dx_private.wall_visible(r.actor,'members') and not dx_private.dx_are_blocked(p.author,r.actor) group by r.kind) t),
  (select r.kind from dx_private.wall_reactions r where r.post_id=p.id and r.actor=auth.uid()),
  (select count(*) from dx_private.wall_comments c where c.post_id=p.id and not c.deleted
    and dx_private.wall_visible(c.author,'members') and not dx_private.dx_are_blocked(p.author,c.author))
 from dx_private.wall_posts p where p.id=p_post and not p.deleted
 and dx_private.wall_visible(p.author,p.audience);
end $$;
revoke all on function public.dx_wall_post(bigint) from public,anon,authenticated;
grant execute on function public.dx_wall_post(bigint) to authenticated;

drop function public.dx_wall_write(text,bigint,bigint,text,text,integer);
create function public.dx_wall_write(p_action text,p_post bigint,p_comment bigint,p_body text,p_value text,p_revision integer,p_media text default null)
returns text language plpgsql security definer set search_path='' as $$
declare
  actor_id uuid:=auth.uid();
  item dx_private.wall_posts%rowtype;
  result_id bigint;
  v_media text:=nullif(btrim(coalesce(p_media,'')),'');
  v_body text:=coalesce(p_body,'');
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
 if v_media is not null then
   if p_action not in ('publish','edit') then
     raise exception 'invalid media' using errcode='22023';
   end if;
   if v_media !~ ('^'||actor_id::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$') then
     raise exception 'invalid media' using errcode='42501';
   end if;
 end if;
 if p_action in ('publish','edit') then
   if (v_body !~ '[^[:space:]]' and v_media is null) or char_length(v_body)>3000 then
     raise exception 'invalid body' using errcode='22023';
   end if;
   if v_body !~ '[^[:space:]]' then v_body:=''; end if;
 elsif p_action='comment' then
   if p_body is null or p_body !~ '[^[:space:]]' or char_length(p_body)>800 then
     raise exception 'invalid body' using errcode='22023';
   end if;
 end if;

 if p_action='publish' then
  insert into dx_private.wall_posts(author,body,audience,media_path) values(actor_id,v_body,p_value,v_media) returning id into result_id;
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
   update dx_private.wall_posts set body=v_body,audience=p_value,media_path=v_media,revision=revision+1 where id=p_post;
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
revoke all on function public.dx_wall_write(text,bigint,bigint,text,text,integer,text) from public,anon,authenticated;
grant execute on function public.dx_wall_write(text,bigint,bigint,text,text,integer,text) to authenticated;

alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v55;
revoke all on function dx_private.dx_platform_release_status_v55() from public,anon,authenticated;
create function public.dx_platform_release_status() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  s jsonb:=dx_private.dx_platform_release_status_v55();
  v_col_ok boolean;
  v_feed_src text;
  v_write_src text;
  ok boolean;
begin
  select exists(select 1 from pg_catalog.pg_attribute a
    where a.attrelid='dx_private.wall_posts'::regclass and a.attname='media_path'
      and a.atttypid='text'::regtype and not a.attisdropped) into v_col_ok;
  select pg_catalog.lower(p.prosrc) into v_feed_src from pg_catalog.pg_proc p
    where p.oid='public.dx_wall_feed(uuid,bigint)'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_write_src from pg_catalog.pg_proc p
    where p.oid='public.dx_wall_write(text,bigint,bigint,text,text,integer,text)'::regprocedure;
  ok:=coalesce(v_col_ok,false)
    and coalesce(position('p.media_path' in v_feed_src)>0,false)
    and coalesce(position('invalid media' in v_write_src)>0,false)
    and coalesce(position('dx:block:' in v_write_src)>0,false)
    and coalesce(position('dx_notification_enqueue' in v_write_src)>0,false)
    and pg_catalog.has_function_privilege('authenticated','public.dx_wall_post(bigint)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_wall_post(bigint)','EXECUTE')
    and pg_catalog.has_function_privilege('authenticated','public.dx_wall_write(text,bigint,bigint,text,text,integer,text)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_wall_write(text,bigint,bigint,text,text,integer,text)','EXECUTE');
  s:=pg_catalog.jsonb_set(s,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.55'::text),true);
  s:=pg_catalog.jsonb_set(s,'{migration_level}',pg_catalog.to_jsonb(42),true);
  s:=pg_catalog.jsonb_set(s,'{checks,wall_media_and_deep_links}',pg_catalog.to_jsonb(ok),true);
  return pg_catalog.jsonb_set(s,'{ready}',pg_catalog.to_jsonb(ok and coalesce((s->>'ready')::boolean,false)),true);
end $$;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
commit;
