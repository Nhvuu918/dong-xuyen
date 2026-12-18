-- Iteration 15: Community Platform
-- Apply only after migrations 001-007 on a disposable, fresh V3 Supabase project.
-- Do not apply to the legacy LPTV database without a separate reconciliation plan.
begin;

-- Member profile extensions. Public profile fields are visible to active members only.
alter table public.dx_profiles
  add column if not exists bio text not null default '' check (char_length(bio) <= 500),
  add column if not exists avatar_path text,
  add column if not exists cover_path text;

-- Publicly readable profile media; uploads are proxied through the server and scoped to the verified owner's UUID folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dx-member-media','dx-member-media',true,5242880,array['image/jpeg','image/png','image/webp']::text[])
on conflict (id) do update set public=excluded.public,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

-- Member uploads are proxied through a same-origin server route that checks the raster signature.
drop policy if exists dx_member_media_delete_unreferenced_own on storage.objects;
create policy dx_member_media_delete_unreferenced_own on storage.objects
for delete to authenticated
using (
  bucket_id='dx-member-media'
  and dx_private.dx_actor_active()
  and (storage.foldername(name))[1]=auth.uid()::text
  and not exists(select 1 from public.dx_profiles p where p.user_id=auth.uid() and (p.avatar_path=name or p.cover_path=name))
);

create table dx_private.member_media_upload_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index member_media_upload_events_user_time_idx on dx_private.member_media_upload_events(user_id,created_at desc);
revoke all on dx_private.member_media_upload_events from public,anon,authenticated;

create function public.dx_reserve_member_media_upload()
returns boolean language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid();
begin
  if v_user is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text||':member-media',0));
  delete from dx_private.member_media_upload_events where created_at<now()-interval '2 days';
  if (select count(*) from dx_private.member_media_upload_events where user_id=v_user and created_at>now()-interval '1 hour')>=30 then
    raise exception 'member media upload rate limit' using errcode='54000';
  end if;
  insert into dx_private.member_media_upload_events(user_id) values(v_user);
  return true;
end $$;
revoke all on function public.dx_reserve_member_media_upload() from public,anon,authenticated;
grant execute on function public.dx_reserve_member_media_upload() to authenticated;

create table public.dx_conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check(kind in ('direct','group','system')),
  title text not null check(char_length(btrim(title)) between 1 and 100),
  description text not null default '' check(char_length(description)<=500),
  created_by uuid references auth.users(id) on delete set null,
  direct_key text unique,
  system_key text unique,
  created_at timestamptz not null default now(),
  last_message_at timestamptz,
  archived_at timestamptz,
  check ((kind='direct' and direct_key is not null and system_key is null)
      or (kind='system' and system_key is not null and direct_key is null)
      or (kind='group' and direct_key is null and system_key is null))
);

create table public.dx_conversation_members (
  conversation_id uuid not null references public.dx_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check(role in ('owner','admin','member')),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  last_read_at timestamptz,
  notifications_enabled boolean not null default true,
  primary key(conversation_id,user_id)
);
create index dx_conversation_members_user_idx on public.dx_conversation_members(user_id,joined_at desc) where left_at is null;

create table public.dx_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.dx_conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete restrict,
  body text not null check(char_length(btrim(body)) between 1 and 4000),
  reply_to uuid references public.dx_messages(id) on delete set null,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);
create index dx_messages_conversation_created_idx on public.dx_messages(conversation_id,created_at desc,id desc);
alter table public.dx_messages replica identity full;

create table public.dx_friendships (
  user_low uuid not null references auth.users(id) on delete cascade,
  user_high uuid not null references auth.users(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete cascade,
  status text not null check(status in ('pending','accepted','rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(user_low,user_high),
  check(user_low < user_high),
  check(requested_by=user_low or requested_by=user_high)
);

create table dx_private.user_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(blocker_id,blocked_id),
  check(blocker_id<>blocked_id)
);
revoke all on dx_private.user_blocks from public,anon,authenticated;

create table public.dx_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  kind text not null check(kind in ('friend_request','friend_accepted','message','group_invite','system')),
  entity_id uuid,
  payload jsonb not null default '{}'::jsonb check(octet_length(payload::text)<=2000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index dx_notifications_user_created_idx on public.dx_notifications(user_id,created_at desc) where read_at is null;

create table public.dx_user_presence (
  user_id uuid primary key references auth.users(id) on delete cascade,
  last_seen_at timestamptz not null default now()
);

create table public.dx_community_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete restrict,
  target_type text not null check(target_type in ('user','message','conversation')),
  target_id uuid not null,
  reason text not null check(char_length(btrim(reason)) between 3 and 80),
  details text not null default '' check(char_length(details)<=1000),
  status text not null default 'open' check(status in ('open','reviewing','resolved','dismissed')),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz
);
create index dx_community_reports_open_idx on public.dx_community_reports(created_at desc) where status='open';

-- RLS is mandatory. All writes go through narrowly-scoped RPCs.

create or replace function dx_private.dx_user_is_active(p_user_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from auth.users u
    where u.id=p_user_id and u.email_confirmed_at is not null
      and (u.banned_until is null or u.banned_until<=now())
  );
$$;

create or replace function dx_private.dx_are_blocked(p_a uuid,p_b uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from dx_private.user_blocks b where
    (b.blocker_id=p_a and b.blocked_id=p_b) or (b.blocker_id=p_b and b.blocked_id=p_a));
$$;

create or replace function dx_private.dx_is_conversation_member(p_conversation_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select dx_private.dx_actor_active() and exists(
    select 1 from public.dx_conversation_members m
    where m.conversation_id=p_conversation_id and m.user_id=auth.uid() and m.left_at is null
  );
$$;

create or replace function dx_private.dx_can_view_presence(p_user_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select dx_private.dx_actor_active() and (
    exists(select 1 from public.dx_friendships f where f.status='accepted'
      and ((f.user_low=auth.uid() and f.user_high=p_user_id) or (f.user_high=auth.uid() and f.user_low=p_user_id)))
    or exists(select 1 from public.dx_conversation_members a join public.dx_conversation_members b
      on a.conversation_id=b.conversation_id
      where a.user_id=auth.uid() and a.left_at is null and b.user_id=p_user_id and b.left_at is null)
  );
$$;
revoke all on function dx_private.dx_user_is_active(uuid) from public,anon,authenticated;
revoke all on function dx_private.dx_are_blocked(uuid,uuid) from public,anon,authenticated;
revoke all on function dx_private.dx_is_conversation_member(uuid) from public,anon,authenticated;
revoke all on function dx_private.dx_can_view_presence(uuid) from public,anon,authenticated;
grant execute on function dx_private.dx_is_conversation_member(uuid) to authenticated;
grant execute on function dx_private.dx_can_view_presence(uuid) to authenticated;

-- Seed the mandatory system hall before attaching the verified-member trigger.
insert into public.dx_conversations(kind,title,description,system_key)
values('system','Đông Xuyên · Đại sảnh','Không gian chung dành cho tất cả thành viên Đông Xuyên.','main')
on conflict(system_key) do nothing;

-- Backfill verified members into profiles and the mandatory system hall.
insert into public.dx_profiles(user_id,display_name,quote,bio)
select u.id,
  left(coalesce(nullif(btrim(u.raw_user_meta_data->>'display_name'),''),nullif(split_part(coalesce(u.email,''),'@',1),''),'Thành viên'),60),
  '', ''
from auth.users u
where u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())
on conflict(user_id) do nothing;
insert into public.dx_conversation_members(conversation_id,user_id,role,notifications_enabled)
select c.id,u.id,'member',false
from public.dx_conversations c cross join auth.users u
where c.system_key='main' and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now())
on conflict(conversation_id,user_id) do update set left_at=null;

create or replace function dx_private.dx_on_verified_member()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_name text;
begin
  if new.email_confirmed_at is null then return new; end if;
  if tg_op='UPDATE' then
    if old.email_confirmed_at is not null then return new; end if;
  end if;
  if new.banned_until is not null and new.banned_until>now() then return new; end if;
  v_name := left(coalesce(nullif(btrim(new.raw_user_meta_data->>'display_name'),''),nullif(split_part(coalesce(new.email,''),'@',1),''),'Thành viên'),60);
  insert into public.dx_profiles(user_id,display_name,quote,bio)
  values(new.id,v_name,'','') on conflict(user_id) do nothing;
  insert into public.dx_conversation_members(conversation_id,user_id,role,notifications_enabled)
  select c.id,new.id,'member',false from public.dx_conversations c where c.system_key='main'
  on conflict(conversation_id,user_id) do update set left_at=null;
  return new;
end $$;
revoke all on function dx_private.dx_on_verified_member() from public,anon,authenticated;
drop trigger if exists dx_verified_member_after_insert on auth.users;
drop trigger if exists dx_verified_member_after_confirm on auth.users;
create trigger dx_verified_member_after_insert
  after insert on auth.users
  for each row execute function dx_private.dx_on_verified_member();
create trigger dx_verified_member_after_confirm
  after update of email_confirmed_at on auth.users
  for each row execute function dx_private.dx_on_verified_member();

-- RLS: authenticated active members can see only conversations they belong to.
alter table public.dx_conversations enable row level security;
alter table public.dx_conversations force row level security;
alter table public.dx_conversation_members enable row level security;
alter table public.dx_conversation_members force row level security;
alter table public.dx_messages enable row level security;
alter table public.dx_messages force row level security;
alter table public.dx_friendships enable row level security;
alter table public.dx_friendships force row level security;
alter table public.dx_notifications enable row level security;
alter table public.dx_notifications force row level security;
alter table public.dx_user_presence enable row level security;
alter table public.dx_user_presence force row level security;
alter table public.dx_community_reports enable row level security;
alter table public.dx_community_reports force row level security;

revoke all on public.dx_conversations,public.dx_conversation_members,public.dx_messages,
  public.dx_friendships,public.dx_notifications,public.dx_user_presence,public.dx_community_reports
from public,anon,authenticated;
grant select on public.dx_conversations,public.dx_conversation_members,public.dx_messages,
  public.dx_friendships,public.dx_notifications,public.dx_user_presence to authenticated;

create policy dx_conversations_member_read on public.dx_conversations for select to authenticated
using(dx_private.dx_is_conversation_member(id));
create policy dx_conversation_members_peer_read on public.dx_conversation_members for select to authenticated
using(dx_private.dx_is_conversation_member(conversation_id));
create policy dx_messages_member_read on public.dx_messages for select to authenticated
using(dx_private.dx_is_conversation_member(conversation_id));
create policy dx_friendships_participant_read on public.dx_friendships for select to authenticated
using(dx_private.dx_actor_active() and (user_low=auth.uid() or user_high=auth.uid()));
create policy dx_notifications_owner_read on public.dx_notifications for select to authenticated
using(dx_private.dx_actor_active() and user_id=auth.uid());
create policy dx_presence_peer_read on public.dx_user_presence for select to authenticated
using(dx_private.dx_can_view_presence(user_id));
create policy dx_reports_admin_read on public.dx_community_reports for select to authenticated
using(dx_private.dx_actor_active() and exists(select 1 from dx_private.admin_slots a where a.user_id=auth.uid()));

-- Existing profile policy is expanded from self-only to active community members.
drop policy if exists dx_profiles_active_member_read on public.dx_profiles;
create policy dx_profiles_active_member_read on public.dx_profiles for select to authenticated
using(dx_private.dx_actor_active());

-- Secure profile update, including owner-scoped member media paths.
create or replace function public.dx_update_profile(p_name text,p_quote text,p_bio text,p_avatar_path text,p_cover_path text)
returns void language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid();
begin
  if v_user is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 60
    or p_quote is null or char_length(p_quote)>300
    or p_bio is null or char_length(p_bio)>500 then
    raise exception 'invalid profile' using errcode='22023';
  end if;
  if p_avatar_path is not null and p_avatar_path<>'' and (
    p_avatar_path !~ ('^'||v_user::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$')
    or not exists(select 1 from storage.objects o where o.bucket_id='dx-member-media' and o.name=p_avatar_path
      and o.metadata->>'mimetype' in ('image/jpeg','image/png','image/webp'))
  ) then raise exception 'invalid avatar media path' using errcode='22023'; end if;
  if p_cover_path is not null and p_cover_path<>'' and (
    p_cover_path !~ ('^'||v_user::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$')
    or not exists(select 1 from storage.objects o where o.bucket_id='dx-member-media' and o.name=p_cover_path
      and o.metadata->>'mimetype' in ('image/jpeg','image/png','image/webp'))
  ) then raise exception 'invalid cover media path' using errcode='22023'; end if;
  insert into public.dx_profiles(user_id,display_name,quote,bio,avatar_path,cover_path)
  values(v_user,btrim(p_name),p_quote,p_bio,nullif(p_avatar_path,''),nullif(p_cover_path,''))
  on conflict(user_id) do update set display_name=excluded.display_name,quote=excluded.quote,bio=excluded.bio,
    avatar_path=excluded.avatar_path,cover_path=excluded.cover_path,updated_at=now();
end $$;
revoke all on function public.dx_update_profile(text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.dx_update_profile(text,text,text,text,text) to authenticated;

-- Search exposes only public profile fields; no email or private account metadata.
create or replace function public.dx_search_members(p_query text,p_limit integer default 20)
returns table(user_id uuid,display_name text,quote text,bio text,avatar_path text,friend_status text)
language plpgsql stable security definer set search_path='' as $$
declare v_query text:=left(btrim(coalesce(p_query,'')),80);
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  if char_length(v_query)<2 then return; end if;
  return query
  select p.user_id,p.display_name,p.quote,p.bio,p.avatar_path,
    coalesce(f.status,'none')
  from public.dx_profiles p
  join auth.users u on u.id=p.user_id
  left join public.dx_friendships f on f.user_low=least(auth.uid(),p.user_id) and f.user_high=greatest(auth.uid(),p.user_id)
  where p.user_id<>auth.uid() and dx_private.dx_user_is_active(p.user_id)
    and p.display_name ilike '%'||v_query||'%'
    and not dx_private.dx_are_blocked(auth.uid(),p.user_id)
  order by p.display_name
  limit greatest(1,least(coalesce(p_limit,20),50));
end $$;

create or replace function public.dx_get_member_profile(p_user_id uuid)
returns table(user_id uuid,display_name text,quote text,bio text,avatar_path text,cover_path text,friend_status text,last_seen_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() or not dx_private.dx_user_is_active(p_user_id)
    or dx_private.dx_are_blocked(auth.uid(),p_user_id) then raise exception 'profile unavailable' using errcode='42501'; end if;
  return query
  select p.user_id,p.display_name,p.quote,p.bio,p.avatar_path,p.cover_path,
    coalesce(f.status,'none'),case when dx_private.dx_can_view_presence(p.user_id) then pr.last_seen_at else null end
  from public.dx_profiles p
  left join public.dx_friendships f on f.user_low=least(auth.uid(),p.user_id) and f.user_high=greatest(auth.uid(),p.user_id)
  left join public.dx_user_presence pr on pr.user_id=p.user_id
  where p.user_id=p_user_id and p.user_id<>auth.uid();
end $$;

create or replace function public.dx_start_direct(p_other_user uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid(); v_key text; v_id uuid;
begin
  if v_actor is null or not dx_private.dx_actor_active() or not dx_private.dx_user_is_active(p_other_user) or p_other_user=v_actor then
    raise exception 'invalid participant' using errcode='42501';
  end if;
  if dx_private.dx_are_blocked(v_actor,p_other_user) then raise exception 'messaging unavailable' using errcode='42501'; end if;
  v_key:=least(v_actor,p_other_user)::text||':'||greatest(v_actor,p_other_user)::text;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_key,0));
  insert into public.dx_conversations(kind,title,created_by,direct_key)
  values('direct','Trò chuyện',v_actor,v_key)
  on conflict(direct_key) do nothing returning id into v_id;
  if v_id is null then select id into v_id from public.dx_conversations where direct_key=v_key; end if;
  insert into public.dx_conversation_members(conversation_id,user_id,role)
  values(v_id,v_actor,'member'),(v_id,p_other_user,'member')
  on conflict(conversation_id,user_id) do update set left_at=null;
  return v_id;
end $$;

create or replace function public.dx_create_group(p_title text,p_description text,p_member_ids uuid[] default '{}'::uuid[])
returns uuid language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid(); v_id uuid; v_target uuid;
begin
  if v_actor is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 2 and 80 or p_description is null or char_length(p_description)>500 then
    raise exception 'invalid group details' using errcode='22023';
  end if;
  if coalesce(cardinality(p_member_ids),0)>49 then raise exception 'too many members' using errcode='22023'; end if;
  if exists(select 1 from unnest(coalesce(p_member_ids,'{}'::uuid[])) x where x is not null and x<>v_actor and not dx_private.dx_user_is_active(x)) then
    raise exception 'invalid group member' using errcode='22023';
  end if;
  if exists(select 1 from unnest(coalesce(p_member_ids,'{}'::uuid[])) x where x is not null and x<>v_actor and dx_private.dx_are_blocked(v_actor,x)) then
    raise exception 'blocked participant' using errcode='42501';
  end if;
  insert into public.dx_conversations(kind,title,description,created_by)
  values('group',btrim(p_title),p_description,v_actor) returning id into v_id;
  insert into public.dx_conversation_members(conversation_id,user_id,role) values(v_id,v_actor,'owner');
  for v_target in select distinct x from unnest(coalesce(p_member_ids,'{}'::uuid[])) x where x is not null and x<>v_actor loop
    insert into public.dx_conversation_members(conversation_id,user_id,role) values(v_id,v_target,'member')
    on conflict(conversation_id,user_id) do update set left_at=null;
    insert into public.dx_notifications(user_id,actor_id,kind,entity_id,payload)
    values(v_target,v_actor,'group_invite',v_id,jsonb_build_object('title',btrim(p_title)));
  end loop;
  return v_id;
end $$;

create or replace function public.dx_add_group_member(p_conversation_id uuid,p_user_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid(); v_kind text;
begin
  if v_actor is null or not dx_private.dx_actor_active() or not dx_private.dx_user_is_active(p_user_id) then raise exception 'forbidden' using errcode='42501'; end if;
  select c.kind into v_kind from public.dx_conversations c join public.dx_conversation_members m on m.conversation_id=c.id
  where c.id=p_conversation_id and m.user_id=v_actor and m.left_at is null and m.role in ('owner','admin') for update;
  if v_kind is distinct from 'group' then raise exception 'group admin required' using errcode='42501'; end if;
  if dx_private.dx_are_blocked(v_actor,p_user_id) then raise exception 'blocked participant' using errcode='42501'; end if;
  if not exists(select 1 from public.dx_conversation_members m where m.conversation_id=p_conversation_id and m.user_id=p_user_id and m.left_at is null)
    and (select count(*) from public.dx_conversation_members m where m.conversation_id=p_conversation_id and m.left_at is null)>=50 then
    raise exception 'group member limit reached' using errcode='54000';
  end if;
  insert into public.dx_conversation_members(conversation_id,user_id,role)
  values(p_conversation_id,p_user_id,'member') on conflict(conversation_id,user_id) do update set left_at=null;
  insert into public.dx_notifications(user_id,actor_id,kind,entity_id,payload)
  select p_user_id,v_actor,'group_invite',p_conversation_id,jsonb_build_object('title',c.title)
  from public.dx_conversations c where c.id=p_conversation_id;
  return true;
end $$;

create or replace function public.dx_leave_conversation(p_conversation_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid(); v_kind text; v_role text; v_next uuid;
begin
  if v_actor is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  select c.kind,m.role into v_kind,v_role from public.dx_conversations c join public.dx_conversation_members m on m.conversation_id=c.id
  where c.id=p_conversation_id and m.user_id=v_actor and m.left_at is null for update of c,m;
  if not found then return false; end if;
  if v_kind='system' then raise exception 'cannot leave the system hall' using errcode='42501'; end if;
  if v_role='owner' then
    select user_id into v_next from public.dx_conversation_members where conversation_id=p_conversation_id and user_id<>v_actor and left_at is null order by joined_at limit 1;
    if v_next is not null then update public.dx_conversation_members set role='owner' where conversation_id=p_conversation_id and user_id=v_next;
    else update public.dx_conversations set archived_at=now() where id=p_conversation_id; end if;
  end if;
  update public.dx_conversation_members set left_at=now() where conversation_id=p_conversation_id and user_id=v_actor;
  return true;
end $$;

create or replace function public.dx_list_conversations()
returns table(conversation_id uuid,kind text,title text,description text,last_message_at timestamptz,last_message_preview text,unread_count bigint,member_count bigint)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  return query
  select c.id,c.kind,
    case when c.kind='direct' then coalesce((select p.display_name from public.dx_conversation_members other join public.dx_profiles p on p.user_id=other.user_id
      where other.conversation_id=c.id and other.user_id<>auth.uid() limit 1),'Trò chuyện') else c.title end,
    c.description,c.last_message_at,
    (select case when m.deleted_at is null then left(m.body,180) else '[Tin nhắn đã được thu hồi]' end from public.dx_messages m where m.conversation_id=c.id order by m.created_at desc,m.id desc limit 1),
    (select count(*) from public.dx_messages m where m.conversation_id=c.id and m.sender_id<>auth.uid() and m.deleted_at is null
      and m.created_at>coalesce(cm.last_read_at,cm.joined_at)),
    (select count(*) from public.dx_conversation_members x where x.conversation_id=c.id and x.left_at is null)
  from public.dx_conversations c join public.dx_conversation_members cm on cm.conversation_id=c.id
  where cm.user_id=auth.uid() and cm.left_at is null and c.archived_at is null
  order by coalesce(c.last_message_at,c.created_at) desc;
end $$;

create or replace function public.dx_list_conversation_members(p_conversation_id uuid)
returns table(user_id uuid,display_name text,quote text,avatar_path text,role text,last_seen_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_is_conversation_member(p_conversation_id) then raise exception 'forbidden' using errcode='42501'; end if;
  return query select m.user_id,p.display_name,p.quote,p.avatar_path,m.role,pr.last_seen_at
  from public.dx_conversation_members m join public.dx_profiles p on p.user_id=m.user_id
  left join public.dx_user_presence pr on pr.user_id=m.user_id
  where m.conversation_id=p_conversation_id and m.left_at is null order by case m.role when 'owner' then 0 when 'admin' then 1 else 2 end,m.joined_at;
end $$;

create or replace function public.dx_list_messages(p_conversation_id uuid,p_before timestamptz default null,p_limit integer default 50)
returns table(id uuid,sender_id uuid,sender_name text,body text,reply_to uuid,created_at timestamptz,edited_at timestamptz,deleted_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_is_conversation_member(p_conversation_id) then raise exception 'forbidden' using errcode='42501'; end if;
  return query
  select q.id,q.sender_id,p.display_name,
    case when q.deleted_at is null then q.body else '[Tin nhắn đã được thu hồi]' end,
    q.reply_to,q.created_at,q.edited_at,q.deleted_at
  from (
    select m.* from public.dx_messages m where m.conversation_id=p_conversation_id
      and (p_before is null or m.created_at<p_before)
    order by m.created_at desc,m.id desc limit greatest(1,least(coalesce(p_limit,50),100))
  ) q join public.dx_profiles p on p.user_id=q.sender_id
  order by q.created_at,q.id;
end $$;

create or replace function public.dx_send_message(p_conversation_id uuid,p_body text,p_reply_to uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid(); v_kind text; v_id uuid;
begin
  if v_actor is null or not dx_private.dx_actor_active() or p_body is null or char_length(btrim(p_body)) not between 1 and 4000 then
    raise exception 'invalid message' using errcode='22023';
  end if;
  select c.kind into v_kind from public.dx_conversations c join public.dx_conversation_members m on m.conversation_id=c.id
  where c.id=p_conversation_id and m.user_id=v_actor and m.left_at is null and c.archived_at is null;
  if v_kind is null then raise exception 'conversation unavailable' using errcode='42501'; end if;
  if v_kind='direct' and (select count(*) from public.dx_conversation_members m where m.conversation_id=p_conversation_id and m.left_at is null)<>2 then
    raise exception 'conversation unavailable' using errcode='42501';
  end if;
  if v_kind='direct' and exists(select 1 from public.dx_conversation_members m where m.conversation_id=p_conversation_id and m.user_id<>v_actor and m.left_at is null and dx_private.dx_are_blocked(v_actor,m.user_id)) then
    raise exception 'messaging unavailable' using errcode='42501';
  end if;
  if p_reply_to is not null and not exists(select 1 from public.dx_messages r where r.id=p_reply_to and r.conversation_id=p_conversation_id) then
    raise exception 'invalid reply target' using errcode='22023';
  end if;
  insert into public.dx_messages(conversation_id,sender_id,body,reply_to)
  values(p_conversation_id,v_actor,btrim(p_body),p_reply_to) returning id into v_id;
  update public.dx_conversations set last_message_at=now() where id=p_conversation_id;
  insert into public.dx_notifications(user_id,actor_id,kind,entity_id,payload)
  select m.user_id,v_actor,'message',p_conversation_id,jsonb_build_object('message_id',v_id)
  from public.dx_conversation_members m where m.conversation_id=p_conversation_id and m.user_id<>v_actor and m.left_at is null and m.notifications_enabled;
  return v_id;
end $$;

create or replace function public.dx_mark_conversation_read(p_conversation_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  update public.dx_conversation_members set last_read_at=now()
  where conversation_id=p_conversation_id and user_id=auth.uid() and left_at is null;
  return found;
end $$;

create or replace function public.dx_send_friend_request(p_other_user uuid)
returns text language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid(); v_low uuid; v_high uuid; v_status text; v_requested uuid;
begin
  if v_actor is null or not dx_private.dx_actor_active() or not dx_private.dx_user_is_active(p_other_user) or p_other_user=v_actor
    or dx_private.dx_are_blocked(v_actor,p_other_user) then raise exception 'invalid recipient' using errcode='42501'; end if;
  v_low:=least(v_actor,p_other_user); v_high:=greatest(v_actor,p_other_user);
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_low::text||':'||v_high::text,0));
  select status,requested_by into v_status,v_requested from public.dx_friendships where user_low=v_low and user_high=v_high for update;
  if v_status='accepted' then return 'accepted'; end if;
  if v_status='pending' and v_requested<>v_actor then
    update public.dx_friendships set status='accepted',updated_at=now() where user_low=v_low and user_high=v_high;
    insert into public.dx_notifications(user_id,actor_id,kind,payload) values(p_other_user,v_actor,'friend_accepted','{}'::jsonb);
    return 'accepted';
  elsif v_status='pending' then return 'pending'; end if;
  insert into public.dx_friendships(user_low,user_high,requested_by,status) values(v_low,v_high,v_actor,'pending')
  on conflict(user_low,user_high) do update set requested_by=excluded.requested_by,status='pending',updated_at=now();
  insert into public.dx_notifications(user_id,actor_id,kind,payload) values(p_other_user,v_actor,'friend_request','{}'::jsonb);
  return 'pending';
end $$;

create or replace function public.dx_respond_friend_request(p_other_user uuid,p_accept boolean)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid(); v_low uuid; v_high uuid;
begin
  if v_actor is null or not dx_private.dx_actor_active() or p_other_user is null or p_accept is null then raise exception 'forbidden' using errcode='42501'; end if;
  v_low:=least(v_actor,p_other_user); v_high:=greatest(v_actor,p_other_user);
  update public.dx_friendships set status=case when p_accept then 'accepted' else 'rejected' end,updated_at=now()
  where user_low=v_low and user_high=v_high and requested_by=p_other_user and status='pending';
  if not found then return false; end if;
  if p_accept then insert into public.dx_notifications(user_id,actor_id,kind,payload) values(p_other_user,v_actor,'friend_accepted','{}'::jsonb); end if;
  return true;
end $$;

create or replace function public.dx_list_friends()
returns table(user_id uuid,display_name text,quote text,avatar_path text)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  return query select p.user_id,p.display_name,p.quote,p.avatar_path
  from public.dx_friendships f join public.dx_profiles p on p.user_id=case when f.user_low=auth.uid() then f.user_high else f.user_low end
  where f.status='accepted' and (f.user_low=auth.uid() or f.user_high=auth.uid()) order by p.display_name;
end $$;

create or replace function public.dx_block_user(p_other_user uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() or p_other_user=auth.uid() or not dx_private.dx_user_is_active(p_other_user) then
    raise exception 'invalid user' using errcode='22023';
  end if;
  insert into dx_private.user_blocks(blocker_id,blocked_id) values(auth.uid(),p_other_user) on conflict do nothing;
  delete from public.dx_friendships where user_low=least(auth.uid(),p_other_user) and user_high=greatest(auth.uid(),p_other_user);
  return true;
end $$;

create or replace function public.dx_unblock_user(p_other_user uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  delete from dx_private.user_blocks where blocker_id=auth.uid() and blocked_id=p_other_user;
  return found;
end $$;

create or replace function public.dx_report_community_item(p_target_type text,p_target_id uuid,p_reason text,p_details text default '')
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  if p_target_type is null or p_target_type not in ('user','message','conversation') or p_target_id is null or p_reason is null
    or char_length(btrim(p_reason)) not between 3 and 80 or p_details is null or char_length(p_details)>1000 then
    raise exception 'invalid report' using errcode='22023';
  end if;
  if (p_target_type='user' and not exists(select 1 from auth.users where id=p_target_id))
    or (p_target_type='message' and not exists(select 1 from public.dx_messages where id=p_target_id))
    or (p_target_type='conversation' and not exists(select 1 from public.dx_conversations where id=p_target_id)) then
    raise exception 'target not found' using errcode='22023';
  end if;
  insert into public.dx_community_reports(reporter_id,target_type,target_id,reason,details)
  values(auth.uid(),p_target_type,p_target_id,btrim(p_reason),p_details) returning id into v_id;
  return v_id;
end $$;

create or replace function public.dx_touch_presence()
returns timestamptz language plpgsql security definer set search_path='' as $$
declare v_time timestamptz:=now();
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  insert into public.dx_user_presence(user_id,last_seen_at) values(auth.uid(),v_time)
  on conflict(user_id) do update set last_seen_at=excluded.last_seen_at;
  return v_time;
end $$;

create or replace function public.dx_list_notifications(p_limit integer default 30)
returns table(id uuid,actor_id uuid,kind text,entity_id uuid,payload jsonb,created_at timestamptz,read_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  return query select n.id,n.actor_id,n.kind,n.entity_id,n.payload,n.created_at,n.read_at
  from public.dx_notifications n where n.user_id=auth.uid() order by n.created_at desc limit greatest(1,least(coalesce(p_limit,30),100));
end $$;

create or replace function public.dx_mark_notification_read(p_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  update public.dx_notifications set read_at=now() where id=p_id and user_id=auth.uid();
  return found;
end $$;

-- Restrict all RPC entry points to authenticated sessions; each function validates the actor internally.
revoke all on function public.dx_search_members(text,integer) from public,anon,authenticated;
revoke all on function public.dx_get_member_profile(uuid) from public,anon,authenticated;
revoke all on function public.dx_start_direct(uuid) from public,anon,authenticated;
revoke all on function public.dx_create_group(text,text,uuid[]) from public,anon,authenticated;
revoke all on function public.dx_add_group_member(uuid,uuid) from public,anon,authenticated;
revoke all on function public.dx_leave_conversation(uuid) from public,anon,authenticated;
revoke all on function public.dx_list_conversations() from public,anon,authenticated;
revoke all on function public.dx_list_conversation_members(uuid) from public,anon,authenticated;
revoke all on function public.dx_list_messages(uuid,timestamptz,integer) from public,anon,authenticated;
revoke all on function public.dx_send_message(uuid,text,uuid) from public,anon,authenticated;
revoke all on function public.dx_mark_conversation_read(uuid) from public,anon,authenticated;
revoke all on function public.dx_send_friend_request(uuid) from public,anon,authenticated;
revoke all on function public.dx_respond_friend_request(uuid,boolean) from public,anon,authenticated;
revoke all on function public.dx_list_friends() from public,anon,authenticated;
revoke all on function public.dx_block_user(uuid) from public,anon,authenticated;
revoke all on function public.dx_unblock_user(uuid) from public,anon,authenticated;
revoke all on function public.dx_report_community_item(text,uuid,text,text) from public,anon,authenticated;
revoke all on function public.dx_touch_presence() from public,anon,authenticated;
revoke all on function public.dx_list_notifications(integer) from public,anon,authenticated;
revoke all on function public.dx_mark_notification_read(uuid) from public,anon,authenticated;
grant execute on function public.dx_search_members(text,integer) to authenticated;
grant execute on function public.dx_get_member_profile(uuid) to authenticated;
grant execute on function public.dx_start_direct(uuid) to authenticated;
grant execute on function public.dx_create_group(text,text,uuid[]) to authenticated;
grant execute on function public.dx_add_group_member(uuid,uuid) to authenticated;
grant execute on function public.dx_leave_conversation(uuid) to authenticated;
grant execute on function public.dx_list_conversations() to authenticated;
grant execute on function public.dx_list_conversation_members(uuid) to authenticated;
grant execute on function public.dx_list_messages(uuid,timestamptz,integer) to authenticated;
grant execute on function public.dx_send_message(uuid,text,uuid) to authenticated;
grant execute on function public.dx_mark_conversation_read(uuid) to authenticated;
grant execute on function public.dx_send_friend_request(uuid) to authenticated;
grant execute on function public.dx_respond_friend_request(uuid,boolean) to authenticated;
grant execute on function public.dx_list_friends() to authenticated;
grant execute on function public.dx_block_user(uuid) to authenticated;
grant execute on function public.dx_unblock_user(uuid) to authenticated;
grant execute on function public.dx_report_community_item(text,uuid,text,text) to authenticated;
grant execute on function public.dx_touch_presence() to authenticated;
grant execute on function public.dx_list_notifications(integer) to authenticated;
grant execute on function public.dx_mark_notification_read(uuid) to authenticated;

-- Realtime events are filtered by the same SELECT RLS policies as normal reads.
do $$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime') then
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='dx_messages') then
      alter publication supabase_realtime add table public.dx_messages;
    end if;
    if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='dx_notifications') then
      alter publication supabase_realtime add table public.dx_notifications;
    end if;
  end if;
end $$;



create or replace function public.dx_list_friend_requests()
returns table(requester_id uuid,display_name text,quote text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  return query select p.user_id,p.display_name,p.quote,f.created_at
  from public.dx_friendships f join public.dx_profiles p on p.user_id=f.requested_by
  where (f.user_low=auth.uid() or f.user_high=auth.uid()) and f.status='pending' and f.requested_by<>auth.uid()
  order by f.created_at desc;
end $$;

create or replace function public.dx_edit_message(p_message_id uuid,p_body text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() or p_body is null or char_length(btrim(p_body)) not between 1 and 4000 then
    raise exception 'invalid message' using errcode='22023';
  end if;
  update public.dx_messages m set body=btrim(p_body),edited_at=now()
  where m.id=p_message_id and m.sender_id=auth.uid() and m.deleted_at is null
    and m.created_at>now()-interval '15 minutes' and dx_private.dx_is_conversation_member(m.conversation_id);
  return found;
end $$;

create or replace function public.dx_delete_message(p_message_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_admin boolean;
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  v_admin:=exists(select 1 from dx_private.admin_slots where user_id=auth.uid());
  update public.dx_messages m set deleted_at=now()
  where m.id=p_message_id and m.deleted_at is null
    and ((m.sender_id=auth.uid() and m.created_at>now()-interval '15 minutes') or v_admin)
    and dx_private.dx_is_conversation_member(m.conversation_id);
  return found;
end $$;

create or replace function public.dx_update_group_details(p_conversation_id uuid,p_title text,p_description text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() or p_title is null or char_length(btrim(p_title)) not between 2 and 80
    or p_description is null or char_length(p_description)>500 then raise exception 'invalid group details' using errcode='22023'; end if;
  update public.dx_conversations c set title=btrim(p_title),description=p_description
  where c.id=p_conversation_id and c.kind='group' and c.archived_at is null
    and exists(select 1 from public.dx_conversation_members m where m.conversation_id=c.id and m.user_id=auth.uid() and m.left_at is null and m.role in ('owner','admin'));
  return found;
end $$;

create or replace function public.dx_remove_group_member(p_conversation_id uuid,p_user_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_actor_role text;
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  select role into v_actor_role from public.dx_conversation_members where conversation_id=p_conversation_id and user_id=auth.uid() and left_at is null;
  if v_actor_role is null or v_actor_role not in ('owner','admin') or p_user_id=auth.uid() then raise exception 'group admin required' using errcode='42501'; end if;
  update public.dx_conversation_members set left_at=now()
  where conversation_id=p_conversation_id and user_id=p_user_id and left_at is null and role<>'owner';
  return found;
end $$;

create or replace function public.dx_set_group_member_role(p_conversation_id uuid,p_user_id uuid,p_role text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() or p_role is null or p_role not in ('admin','member') or p_user_id=auth.uid() then
    raise exception 'invalid role change' using errcode='42501';
  end if;
  update public.dx_conversation_members m set role=p_role
  where m.conversation_id=p_conversation_id and m.user_id=p_user_id and m.left_at is null and m.role<>'owner'
    and exists(select 1 from public.dx_conversations c where c.id=p_conversation_id and c.kind='group')
    and exists(select 1 from public.dx_conversation_members actor where actor.conversation_id=p_conversation_id and actor.user_id=auth.uid() and actor.left_at is null and actor.role='owner');
  return found;
end $$;

create or replace function public.dx_set_conversation_notifications(p_conversation_id uuid,p_enabled boolean)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  update public.dx_conversation_members set notifications_enabled=p_enabled
  where conversation_id=p_conversation_id and user_id=auth.uid() and left_at is null;
  return found;
end $$;

create or replace function public.dx_admin_list_community_reports(p_limit integer default 50)
returns table(id uuid,reporter_id uuid,target_type text,target_id uuid,reason text,details text,status text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots a where a.user_id=auth.uid()) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  return query select r.id,r.reporter_id,r.target_type,r.target_id,r.reason,r.details,r.status,r.created_at
  from public.dx_community_reports r order by case r.status when 'open' then 0 when 'reviewing' then 1 else 2 end,r.created_at desc
  limit greatest(1,least(coalesce(p_limit,50),200));
end $$;

create or replace function public.dx_admin_review_community_report(p_report_id uuid,p_status text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots a where a.user_id=auth.uid()) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_status not in ('reviewing','resolved','dismissed') then raise exception 'invalid report status' using errcode='22023'; end if;
  update public.dx_community_reports set status=p_status,reviewed_by=auth.uid(),reviewed_at=now() where id=p_report_id;
  return found;
end $$;

revoke all on function public.dx_list_friend_requests() from public,anon,authenticated;
revoke all on function public.dx_edit_message(uuid,text) from public,anon,authenticated;
revoke all on function public.dx_delete_message(uuid) from public,anon,authenticated;
revoke all on function public.dx_update_group_details(uuid,text,text) from public,anon,authenticated;
revoke all on function public.dx_remove_group_member(uuid,uuid) from public,anon,authenticated;
revoke all on function public.dx_set_group_member_role(uuid,uuid,text) from public,anon,authenticated;
revoke all on function public.dx_set_conversation_notifications(uuid,boolean) from public,anon,authenticated;
revoke all on function public.dx_admin_list_community_reports(integer) from public,anon,authenticated;
revoke all on function public.dx_admin_review_community_report(uuid,text) from public,anon,authenticated;
grant execute on function public.dx_list_friend_requests() to authenticated;
grant execute on function public.dx_edit_message(uuid,text) to authenticated;
grant execute on function public.dx_delete_message(uuid) to authenticated;
grant execute on function public.dx_update_group_details(uuid,text,text) to authenticated;
grant execute on function public.dx_remove_group_member(uuid,uuid) to authenticated;
grant execute on function public.dx_set_group_member_role(uuid,uuid,text) to authenticated;
grant execute on function public.dx_set_conversation_notifications(uuid,boolean) to authenticated;
grant execute on function public.dx_admin_list_community_reports(integer) to authenticated;
grant execute on function public.dx_admin_review_community_report(uuid,text) to authenticated;

-- Include UPDATE events for edited/recalled messages.
do $$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime')
    and exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='dx_messages') then
    alter table public.dx_messages replica identity full;
  end if;
end $$;

commit;
