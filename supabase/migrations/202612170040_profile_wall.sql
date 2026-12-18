begin;
create table dx_private.wall_posts(
 id bigint generated always as identity primary key,
 author uuid not null references auth.users(id) on delete cascade,
 body text not null check(char_length(body) between 1 and 3000),
 audience text not null check(audience in ('members','friends','self')),
 revision integer not null default 1,
 created_at timestamptz not null default clock_timestamp(),
 deleted boolean not null default false
);
create index wall_by_author on dx_private.wall_posts(author,id desc) where not deleted;
create table dx_private.wall_comments(
 id bigint generated always as identity primary key,
 post_id bigint not null references dx_private.wall_posts on delete cascade,
 author uuid not null references auth.users(id) on delete cascade,
 body text not null check(char_length(body) between 1 and 800),
 created_at timestamptz not null default clock_timestamp(),
 deleted boolean not null default false
);
create index wall_by_post on dx_private.wall_comments(post_id,id desc) where not deleted;
create table dx_private.wall_reactions(
 post_id bigint references dx_private.wall_posts on delete cascade,
 actor uuid references auth.users(id) on delete cascade,
 kind text not null check(kind in ('heart','flower','clap')),
 primary key(post_id,actor)
);
alter table dx_private.wall_posts enable row level security;
alter table dx_private.wall_posts force row level security;
alter table dx_private.wall_comments enable row level security;
alter table dx_private.wall_comments force row level security;
alter table dx_private.wall_reactions enable row level security;
alter table dx_private.wall_reactions force row level security;
revoke all on dx_private.wall_posts,dx_private.wall_comments,dx_private.wall_reactions from public,anon,authenticated;
revoke all on sequence dx_private.wall_posts_id_seq,dx_private.wall_comments_id_seq from public,anon,authenticated;

create function dx_private.wall_visible(owner_id uuid,scope text)
returns boolean language sql stable security definer set search_path='' as $$
 select dx_private.dx_user_is_active(owner_id) and not dx_private.dx_are_blocked(auth.uid(),owner_id)
 and (owner_id=auth.uid() or scope='members' or (scope='friends' and exists(
 select 1 from public.dx_friendships where user_low=least(auth.uid(),owner_id)
 and user_high=greatest(auth.uid(),owner_id) and status='accepted')));
$$;
revoke all on function dx_private.wall_visible(uuid,text) from public,anon,authenticated;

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

create function public.dx_wall_thread(p_post bigint,p_before bigint)
returns table(comment_id text,author_id uuid,display_name text,body text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select c.id::text,c.author,u.display_name,c.body,c.created_at
 from dx_private.wall_comments c join dx_private.wall_posts p on p.id=c.post_id
 join public.dx_profiles u on u.user_id=c.author
 where p.id=p_post and not c.deleted and not p.deleted and (p_before is null or c.id<p_before)
 and dx_private.wall_visible(p.author,p.audience) and dx_private.wall_visible(c.author,'members')
 and not dx_private.dx_are_blocked(p.author,c.author)
 order by c.id desc limit 21;
end $$;

create function public.dx_wall_write(p_action text,p_post bigint,p_comment bigint,p_body text,p_value text,p_revision integer)
returns text language plpgsql security definer set search_path='' as $$
declare actor_id uuid:=auth.uid(); item dx_private.wall_posts%rowtype; result_id bigint;
begin
 if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 if p_action in ('publish','edit','comment') and (p_body is null or p_body !~ '[^[:space:]]'
   or char_length(p_body)>case when p_action='comment' then 800 else 3000 end)
 then raise exception 'invalid body' using errcode='22023'; end if;
 if p_action='publish' then
  insert into dx_private.wall_posts(author,body,audience) values(actor_id,p_body,p_value) returning id into result_id;
  return result_id::text;
 end if;
 select * into item from dx_private.wall_posts where id=p_post and not deleted for update;
 if not found or not dx_private.wall_visible(item.author,item.audience) then raise exception 'unavailable' using errcode='42501'; end if;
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
  end if;
 else raise exception 'invalid action' using errcode='22023'; end if;
 return p_post::text;
end $$;
revoke all on function public.dx_wall_feed(uuid,bigint), public.dx_wall_thread(bigint,bigint), public.dx_wall_write(text,bigint,bigint,text,text,integer) from public,anon,authenticated;
grant execute on function public.dx_wall_feed(uuid,bigint), public.dx_wall_thread(bigint,bigint), public.dx_wall_write(text,bigint,bigint,text,text,integer) to authenticated;

alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v53;
revoke all on function dx_private.dx_platform_release_status_v53() from public,anon,authenticated;
create function public.dx_platform_release_status() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s jsonb:=dx_private.dx_platform_release_status_v53(); ok boolean;
begin
 select count(*)=3 and bool_and(relrowsecurity and relforcerowsecurity
 and not has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE')
 and not has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE')) into ok
 from pg_catalog.pg_class where relnamespace='dx_private'::regnamespace and relname in ('wall_posts','wall_comments','wall_reactions');
 ok:=ok and (select bool_and(has_function_privilege('authenticated',fn,'execute')
   and not has_function_privilege('anon',fn,'execute')) from unnest(array['public.dx_wall_feed(uuid,bigint)',
   'public.dx_wall_thread(bigint,bigint)','public.dx_wall_write(text,bigint,bigint,text,text,integer)']) fn);
 s:=jsonb_set(s,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.53'::text));
 s:=jsonb_set(s,'{migration_level}',pg_catalog.to_jsonb(40));
 s:=jsonb_set(s,'{checks,profile_wall}',to_jsonb(ok));
 return jsonb_set(s,'{ready}',to_jsonb(ok and coalesce((s->>'ready')::boolean,false)));
end $$;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
commit;
