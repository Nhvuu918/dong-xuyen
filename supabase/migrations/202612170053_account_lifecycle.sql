-- 053 · Account lifecycle. A deleted principal is an irreversible anonymous FK
-- anchor. No change to the price checks, immutable ledger or Admin assignments.
begin;
alter table dx_private.member_controls add column deleted_at timestamptz,
  add constraint deleted_stays_locked check(deleted_at is null or locked);

create table dx_private.deletion_requests(
  request_id uuid primary key,
  subject_id uuid not null references auth.users(id),
  actor_id uuid not null references auth.users(id),
  origin_session uuid not null,
  revision integer not null,
  requested_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  check(subject_id<>actor_id)
);
alter table dx_private.deletion_requests enable row level security;
alter table dx_private.deletion_requests force row level security;
revoke all on dx_private.deletion_requests from public,anon,authenticated;
create unique index dx_deleted_once on dx_private.deletion_requests(subject_id) where completed_at is not null;

-- Invalidation only. No identities of other members, status or private reasons.
create table public.dx_inbox_versions(user_id uuid primary key references auth.users(id) on delete cascade,
  version uuid not null default gen_random_uuid());
alter table public.dx_inbox_versions enable row level security;
alter table public.dx_inbox_versions force row level security;
revoke all on public.dx_inbox_versions from public,anon,authenticated;
grant select on public.dx_inbox_versions to authenticated;
create policy own_version on public.dx_inbox_versions for select to authenticated
  using(user_id=auth.uid() and dx_private.dx_actor_active());
alter publication supabase_realtime add table public.dx_inbox_versions;

create function dx_private.signal_lifecycle() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.deleted_at is not null then raise exception 'permanent deletion' using errcode='42501'; end if;
  if new.locked is distinct from old.locked or new.deleted_at is distinct from old.deleted_at then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('dx:life:'||new.user_id::text,0));
    insert into public.dx_inbox_versions(user_id)
      select distinct peer.user_id from public.dx_conversation_members mine
      join public.dx_conversation_members peer on peer.conversation_id=mine.conversation_id
      where mine.user_id=new.user_id and peer.user_id<>new.user_id and peer.left_at is null
      order by peer.user_id
      on conflict(user_id) do update set version=gen_random_uuid();
  end if;
  return new;
end $$;
revoke all on function dx_private.signal_lifecycle() from public,anon,authenticated;
create trigger dx_signal_lifecycle before update on dx_private.member_controls
  for each row execute function dx_private.signal_lifecycle();

-- An overlapping writer either commits before erasure or fails atomically.
-- Never wait on a deletion while holding unrelated wallet / conversation locks.
create function dx_private.guard_subject(p_id uuid, p_active boolean default false)
returns void language plpgsql security definer set search_path='' as $$
begin
  if p_id is null then return; end if;
  if not pg_catalog.pg_try_advisory_xact_lock_shared(pg_catalog.hashtextextended('dx:life:'||p_id::text,0)) then
    raise exception 'member state changed' using errcode='40001';
  end if;
  if exists(select from dx_private.member_controls c where c.user_id=p_id
    and (c.deleted_at is not null or (p_active and c.locked))) then
    raise exception 'member unavailable' using errcode='42501';
  end if;
end $$;
revoke all on function dx_private.guard_subject(uuid,boolean) from public,anon,authenticated;

create function dx_private.guard_member_write() returns trigger language plpgsql security definer set search_path='' as $$
declare r jsonb:=to_jsonb(new); k text; other_id uuid;
begin
  foreach k in array tg_argv loop
    perform dx_private.guard_subject((r->>k)::uuid,tg_table_name='dx_messages');
  end loop;
  if tg_table_name='dx_messages' then
    for other_id in select cm.user_id from public.dx_conversations c join public.dx_conversation_members cm
      on c.id=cm.conversation_id and cm.left_at is null
      where c.id=(r->>'conversation_id')::uuid and c.kind='direct'
    loop perform dx_private.guard_subject(other_id,true); end loop;
    if r->>'reply_to' is not null then
      select m.sender_id into other_id from public.dx_messages m where m.id=(r->>'reply_to')::uuid;
      perform dx_private.guard_subject(other_id);
    end if;
  end if;
  return new;
end $$;
revoke all on function dx_private.guard_member_write() from public,anon,authenticated;

create trigger dx_lifecycle_write before insert or update on public.dx_profiles for each row execute function dx_private.guard_member_write('user_id');
create trigger dx_lifecycle_write before insert on public.dx_messages for each row execute function dx_private.guard_member_write('sender_id');
create trigger dx_lifecycle_write before insert on public.dx_store_orders for each row execute function dx_private.guard_member_write('buyer_id','recipient_id');
create trigger dx_lifecycle_write before insert on public.dx_store_order_items for each row execute function dx_private.guard_member_write('seller_id');
create trigger dx_lifecycle_write before insert on public.dx_store_cart_items for each row execute function dx_private.guard_member_write('user_id');
create trigger dx_lifecycle_write before insert on public.dx_store_coin_transfers for each row execute function dx_private.guard_member_write('sender_id','recipient_id');
create trigger dx_lifecycle_write before insert on public.dx_store_entitlements for each row execute function dx_private.guard_member_write('owner_id');
create trigger dx_lifecycle_write before insert or update on public.dx_game_wallets for each row execute function dx_private.guard_member_write('user_id');
create trigger dx_lifecycle_write before insert on public.dx_conversation_members for each row execute function dx_private.guard_member_write('user_id');
create trigger dx_lifecycle_write before insert or update on public.dx_friendships for each row execute function dx_private.guard_member_write('user_low','user_high');
create trigger dx_lifecycle_write before insert on public.dx_notifications for each row execute function dx_private.guard_member_write('user_id','actor_id');
create trigger dx_lifecycle_write before insert or update on public.dx_user_presence for each row execute function dx_private.guard_member_write('user_id');
create trigger dx_lifecycle_write before insert on dx_private.user_blocks for each row execute function dx_private.guard_member_write('blocked_id','blocker_id');
create trigger dx_lifecycle_write before insert on dx_private.wall_posts for each row execute function dx_private.guard_member_write('author');
create trigger dx_lifecycle_write before insert on dx_private.wall_comments for each row execute function dx_private.guard_member_write('author');
create trigger dx_lifecycle_write before insert on dx_private.wall_reactions for each row execute function dx_private.guard_member_write('actor');
create trigger dx_lifecycle_write before insert on public.dx_map_event_rsvps for each row execute function dx_private.guard_member_write('user_id');
create trigger dx_lifecycle_write before insert on public.dx_store_seller_profiles for each row execute function dx_private.guard_member_write('user_id');
create trigger dx_lifecycle_write before insert on public.dx_store_products for each row execute function dx_private.guard_member_write('seller_id');
create trigger dx_lifecycle_write before insert on dx_private.dx_notification_preferences for each row execute function dx_private.guard_member_write('user_id');
create trigger dx_lifecycle_write before insert on dx_private.member_media_upload_events for each row execute function dx_private.guard_member_write('user_id');

create function dx_private.visible_principal(p_player uuid) returns uuid
language sql stable security definer set search_path='' as $$
 select p_player where not exists(select from dx_private.member_controls where user_id=p_player and deleted_at is not null);
$$;
revoke all on function dx_private.visible_principal(uuid) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.dx_game_room_get(p_room_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 set search_path=''
AS $function$
declare v_room public.dx_game_rooms%rowtype;
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  select * into v_room from public.dx_game_rooms r where r.id=p_room_id and (r.player_x=auth.uid() or r.player_o=auth.uid());
  if not found then raise exception 'room unavailable' using errcode='42501'; end if;
  return jsonb_build_object(
    'id',v_room.id,'room_code',v_room.room_code,'game_key',v_room.game_key,'mode',v_room.mode,
    'visibility',v_room.visibility,'status',v_room.status,'player_x',dx_private.visible_principal(v_room.player_x),'player_o',dx_private.visible_principal(v_room.player_o),
    'board',v_room.board,'current_turn',v_room.current_turn,'winner',v_room.winner,'version',v_room.version,
    'moves',(select coalesce(jsonb_agg(jsonb_build_object('move_no',m.move_no,'mark',m.mark,'cell',m.cell,'player_id',dx_private.visible_principal(m.player_id),'created_at',m.created_at) order by m.move_no),'[]'::jsonb) from public.dx_game_moves m where m.room_id=v_room.id)
  );
end $function$;

CREATE OR REPLACE FUNCTION public.dx_gomoku_room_get(p_room_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 set search_path=''
AS $function$
declare v_room public.dx_gomoku_rooms%rowtype;
begin
  if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  select * into v_room from public.dx_gomoku_rooms r where r.id=p_room_id and (r.player_x=auth.uid() or r.player_o=auth.uid());
  if not found then raise exception 'room unavailable' using errcode='42501'; end if;
  return jsonb_build_object('id',v_room.id,'room_code',v_room.room_code,'visibility',v_room.visibility,'status',v_room.status,
    'player_x',dx_private.visible_principal(v_room.player_x),'player_o',dx_private.visible_principal(v_room.player_o),'board',v_room.board,'current_turn',v_room.current_turn,
    'winner',v_room.winner,'version',v_room.version,'created_at',v_room.created_at,
    'moves',(select coalesce(jsonb_agg(jsonb_build_object('move_no',m.move_no,'mark',m.mark,'cell',m.cell,'player_id',dx_private.visible_principal(m.player_id),'created_at',m.created_at) order by m.move_no),'[]'::jsonb) from public.dx_gomoku_moves m where m.room_id=v_room.id));
end $function$;

CREATE OR REPLACE FUNCTION public.dx_list_messages(p_conversation_id uuid, p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_limit integer DEFAULT 50)
 RETURNS TABLE(id uuid, sender_id uuid, sender_name text, body text, reply_to uuid, created_at timestamp with time zone, edited_at timestamp with time zone, deleted_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 set search_path=''
AS $function$
begin
  if auth.uid() is null or not dx_private.dx_is_conversation_member(p_conversation_id) then raise exception 'forbidden' using errcode='42501'; end if;
  return query
  select q.id,q.sender_id,p.display_name,
    case when q.deleted_at is null then q.body else '[Tin nhắn đã được thu hồi]' end,
    q.reply_to,q.created_at,q.edited_at,q.deleted_at
  from (
    select m.* from public.dx_messages m where m.conversation_id=p_conversation_id
      and exists(select from public.dx_profiles visible where visible.user_id=m.sender_id)
      and (p_before is null or m.created_at<p_before)
    order by m.created_at desc,m.id desc limit greatest(1,least(coalesce(p_limit,50),100))
  ) q join public.dx_profiles p on p.user_id=q.sender_id
  order by q.created_at,q.id;
end $function$;

CREATE OR REPLACE FUNCTION public.dx_store_coin_transfer_history(p_limit integer DEFAULT 20)
 RETURNS TABLE(transfer_id uuid, other_user_id uuid, direction text, amount_coins integer, note text, created_at timestamp with time zone, other_display_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 set search_path=''
AS $function$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select t.id,p.user_id,
   case when t.sender_id=auth.uid() then 'sent' else 'received' end,t.amount_coins,t.note,t.created_at,p.display_name
 from public.dx_store_coin_transfers t
 left join public.dx_profiles p on p.user_id=case when t.sender_id=auth.uid() then t.recipient_id else t.sender_id end
   and dx_private.dx_user_is_active(p.user_id) and not dx_private.dx_are_blocked(auth.uid(),p.user_id)
 where t.sender_id=auth.uid() or t.recipient_id=auth.uid()
 order by t.created_at desc limit greatest(1,least(coalesce(p_limit,20),50));
end $function$;

CREATE OR REPLACE FUNCTION public.dx_store_orders_list(p_limit integer DEFAULT 20)
 RETURNS TABLE(order_id uuid, recipient_id uuid, status text, subtotal_coins integer, discount_coins integer, total_coins integer, created_at timestamp with time zone, item_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 set search_path=''
AS $function$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select o.id,dx_private.visible_principal(o.recipient_id),o.status,o.subtotal_coins,o.discount_coins,o.total_coins,o.created_at,count(i.id)
 from public.dx_store_orders o left join public.dx_store_order_items i on i.order_id=o.id
 where o.buyer_id=auth.uid() or o.recipient_id=auth.uid()
 group by o.id order by o.created_at desc limit greatest(1,least(coalesce(p_limit,20),50));
end $function$;

-- Inactive peers are hidden in the legacy RPC. Restore only a locked,
-- unblocked peer in an existing DM. Never expose a moderation reason.
create function public.dx_chat_inbox()
returns table(conversation_id uuid,kind text,title text,description text,last_message_at timestamptz,
  last_message_preview text,unread_count bigint,member_count bigint,other_user_id uuid,avatar_path text,
  peer_locked boolean,locked_member_ids uuid[],lifecycle_version uuid)
language sql stable security definer set search_path='' as $$
  select r.conversation_id,r.kind,coalesce(peer.display_name,r.title),r.description,r.last_message_at,
    r.last_message_preview,r.unread_count,r.member_count,coalesce(r.other_user_id,peer.user_id),r.avatar_path,
    peer.user_id is not null,
    case when r.kind='system' then '{}'::uuid[] else array(
      select cm.user_id from public.dx_conversation_members cm join dx_private.member_controls mc on cm.user_id=mc.user_id
      where cm.conversation_id=r.conversation_id and cm.left_at is null and mc.locked and mc.deleted_at is null
        and not dx_private.dx_are_blocked(auth.uid(),cm.user_id)
    ) end,(select v.version from public.dx_inbox_versions v where v.user_id=auth.uid())
  from public.dx_list_conversations() r
  left join lateral (
    select p.user_id,p.display_name from public.dx_conversation_members cm
    join public.dx_profiles p on p.user_id=cm.user_id
    join dx_private.member_controls mc on mc.user_id=cm.user_id
    where r.kind='direct' and r.other_user_id is null and cm.conversation_id=r.conversation_id
      and cm.user_id<>auth.uid() and cm.left_at is null and mc.locked and mc.deleted_at is null
      and not dx_private.dx_are_blocked(auth.uid(),cm.user_id)
    limit 1
  ) peer on true
  where r.kind<>'direct' or r.other_user_id is not null or peer.user_id is not null
  order by r.last_message_at desc nulls last,r.conversation_id;
$$;
revoke all on function public.dx_chat_inbox() from public,anon,authenticated;
grant execute on function public.dx_chat_inbox() to authenticated;

create function public.dx_admin_lifecycle_overview() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if public.dx_is_admin() is not true then raise exception 'forbidden' using errcode='42501'; end if;
  return jsonb_build_object(
    'total',(select count(*) from public.dx_profiles),
    'locked',(select count(*) from dx_private.member_controls where locked and deleted_at is null),
    'open_reports',(select count(*) from public.dx_community_reports where status in ('open','reviewing'))+
                   (select count(*) from dx_private.wall_reports where status in ('open','reviewing')),
    'sellers',(select count(*) from public.dx_store_seller_profiles where status='pending'),
    'products',(select count(*) from public.dx_store_products where status='pending'),
    'media',(select count(*) from storage.objects o join dx_private.member_controls c
      on split_part(o.name,'/',1)=c.user_id::text where o.bucket_id='dx-member-media' and c.deleted_at is not null)
  );
end $$;
revoke all on function public.dx_admin_lifecycle_overview() from public,anon,authenticated;
grant execute on function public.dx_admin_lifecycle_overview() to authenticated;

-- Storage bytes are removed via the Storage API. A failed call remains
-- discoverable on the dashboard, including an upload that finished late.
create function public.dx_admin_erased_media(p_bucket text,p_path text) returns boolean
language sql stable security definer set search_path='' as $$
 select p_bucket='dx-member-media' and public.dx_is_admin() and exists(
   select from dx_private.member_controls c
   where c.deleted_at is not null and c.user_id::text=split_part(p_path,'/',1) and strpos(p_path,'/')>1
 );
$$;
revoke all on function public.dx_admin_erased_media(text,text) from public,anon,authenticated;
grant execute on function public.dx_admin_erased_media(text,text) to authenticated;
create policy erased_media_read on storage.objects for select to authenticated using(public.dx_admin_erased_media(bucket_id,name));
create policy erased_media_remove on storage.objects for delete to authenticated using(public.dx_admin_erased_media(bucket_id,name));

create function public.dx_admin_pending_media(p_member uuid default null) returns table(object_path text)
language plpgsql stable security definer set search_path='' as $$
begin
  if public.dx_is_admin() is not true then raise exception 'forbidden' using errcode='42501'; end if;
  return query select o.name::text from storage.objects o join dx_private.member_controls c on split_part(o.name,'/',1)=c.user_id::text
    where o.bucket_id='dx-member-media' and c.deleted_at is not null and (p_member is null or c.user_id=p_member)
    order by o.name limit 100;
end $$;
revoke all on function public.dx_admin_pending_media(uuid) from public,anon,authenticated;
grant execute on function public.dx_admin_pending_media(uuid) to authenticated;


-- A server action starts this challenge with the current cookie. Finishing
-- requires a different, newer password-authenticated session of the SAME admin.
create function public.dx_admin_begin_deletion(p_member uuid,p_revision integer,p_request uuid,p_confirmation text)
returns text language plpgsql security definer set search_path='' as $$
declare prev dx_private.deletion_requests%rowtype;
begin
  if public.dx_is_admin() is not true or p_member is null or p_member=auth.uid()
     or exists(select from dx_private.admin_slots where user_id=p_member) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_request is null or p_confirmation is distinct from ('XÓA '||right(p_member::text,8)) then
    raise exception 'confirmation required' using errcode='22023';
  end if;
  delete from dx_private.deletion_requests where completed_at is null and requested_at<clock_timestamp()-interval '3 minutes';
  select * into prev from dx_private.deletion_requests where request_id=p_request;
  if found then
    if prev.actor_id<>auth.uid() or prev.subject_id<>p_member or prev.revision is distinct from p_revision then
      raise exception 'request mismatch' using errcode='42501';
    end if;
    if prev.completed_at is not null then return 'done'; end if;
    if prev.origin_session::text is distinct from auth.jwt()->>'session_id' then
      raise exception 'session mismatch' using errcode='42501';
    end if;
    return 'pending';
  end if;
  if not exists(select from public.dx_profiles p left join dx_private.member_controls c on c.user_id=p.user_id
    where p.user_id=p_member and c.deleted_at is null and coalesce(c.revision,0)=p_revision) then
    raise exception 'stale member' using errcode='40001';
  end if;
  insert into dx_private.deletion_requests(request_id,subject_id,actor_id,origin_session,revision)
  values(p_request,p_member,auth.uid(),(auth.jwt()->>'session_id')::uuid,p_revision);
  return 'pending';
end $$;
revoke all on function public.dx_admin_begin_deletion(uuid,integer,uuid,text) from public,anon,authenticated;
grant execute on function public.dx_admin_begin_deletion(uuid,integer,uuid,text) to authenticated;

-- The UUID must survive RESTRICT FKs (orders, reward records, messages, ledger).
-- Destroy login material, revoke credentials and de-identify the Auth anchor.
create function dx_private.erase_login(p_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare col text;
begin
  perform 1 from auth.users where id=p_id for update;
  if not found then raise exception 'missing principal' using errcode='40001'; end if;
  -- Fail closed on a missing Auth dependency. Keep the user_id indexes usable.
  delete from auth.refresh_tokens where user_id=p_id::text;
  delete from auth.one_time_tokens where user_id=p_id;
  delete from auth.mfa_factors where user_id=p_id;
  delete from auth.identities where user_id=p_id;
  delete from auth.sessions where user_id=p_id;
  update auth.users set email=null,phone=null,email_confirmed_at=null,encrypted_password=null,
    banned_until='9999-12-31 00:00:00+00',raw_app_meta_data='{}',raw_user_meta_data='{}',
    deleted_at=clock_timestamp(),updated_at=clock_timestamp() where id=p_id;
  for col in select a.attname from pg_catalog.pg_attribute a where a.attrelid='auth.users'::regclass
    and a.attname in ('email_change','email_change_token_new','email_change_token_current','phone_change',
      'phone_change_token','confirmation_token','recovery_token','reauthentication_token')
  loop
    execute format('update auth.users set %I=$1 where id=$2',col) using '',p_id;
  end loop;
end $$;
revoke all on function dx_private.erase_login(uuid) from public,anon,authenticated;

create function public.dx_admin_delete_member(p_member uuid,p_request uuid,p_reason text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  ticket dx_private.deletion_requests%rowtype;
  slot_no smallint;
  group_id uuid;
  successor uuid;
  stamp timestamptz;
begin
  if public.dx_is_admin() is not true or p_member is null or auth.uid()=p_member then
    raise exception 'forbidden' using errcode='42501';
  end if;
  lock table dx_private.admin_slots in share mode;
  select slot into slot_no from dx_private.admin_slots where user_id=auth.uid();
  if slot_no is null or exists(select from dx_private.admin_slots where user_id=p_member) then
    raise exception 'protected' using errcode='42501';
  end if;
  select * into ticket from dx_private.deletion_requests
    where request_id=p_request and subject_id=p_member and actor_id=auth.uid() for update;
  if not found then raise exception 'challenge required' using errcode='42501'; end if;
  if ticket.completed_at is not null then return true; end if;
  if char_length(btrim(coalesce(p_reason,''))) not between 3 and 300 then
    raise exception 'invalid reason' using errcode='22023';
  end if;
  if ticket.requested_at<clock_timestamp()-interval '3 minutes'
    or not exists(select from auth.sessions s where s.user_id=ticket.actor_id and s.id=ticket.origin_session
      and (s.not_after is null or s.not_after>clock_timestamp())
      and not exists(select from dx_private.member_controls mc where mc.user_id=s.user_id and mc.revoked_before>=s.created_at))
    or not exists(select from auth.sessions s where s.id::text=auth.jwt()->>'session_id'
      and s.user_id=ticket.actor_id and s.id<>ticket.origin_session and s.created_at>=ticket.requested_at)
    or not exists(select from jsonb_array_elements(auth.jwt()->'amr') a where a->>'method'='password'
      and (a->>'timestamp')::bigint>=floor(extract(epoch from ticket.requested_at))) then
    raise exception 'password reauthentication required' using errcode='42501';
  end if;

  insert into dx_private.member_controls(user_id) values(p_member) on conflict do nothing;
  perform 1 from dx_private.member_controls where user_id=p_member and revision=ticket.revision and deleted_at is null for update;
  if not found then raise exception 'stale member' using errcode='40001'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('dx:life:'||p_member::text,0));
  stamp:=clock_timestamp();
  update dx_private.member_controls set deleted_at=stamp,locked=true,revoked_before=stamp,
    revision=revision+1,reason=btrim(p_reason) where user_id=p_member;
  perform dx_private.erase_login(p_member);

  -- Order room locks consistently with chat RPCs. Preserve other members'
  -- content and choose the longest-serving eligible manager before a member.
  perform 1 from public.dx_conversations c where exists(
    select from public.dx_conversation_members cm where cm.conversation_id=c.id and cm.user_id=p_member)
    order by c.id for update;
  for group_id in select c.id from public.dx_conversations c join public.dx_conversation_members m on m.conversation_id=c.id
    where m.user_id=p_member and m.role='owner' and m.left_at is null and c.kind='group'
  loop
    select cm.user_id into successor from public.dx_conversation_members cm where cm.conversation_id=group_id
      and cm.user_id<>p_member and cm.left_at is null
      order by dx_private.dx_user_is_active(cm.user_id) desc,(cm.role='admin') desc,cm.joined_at,cm.user_id limit 1 for update;
    if successor is null then
      update public.dx_conversations set archived_at=stamp where id=group_id;
    else
      delete from public.dx_conversation_members where conversation_id=group_id and user_id=p_member;
      update public.dx_conversation_members set role='owner' where conversation_id=group_id and user_id=successor;
    end if;
  end loop;
  update public.dx_conversations c set archived_at=stamp,created_by=null,title='Trò chuyện',description=''
    where c.kind='direct' and exists(select from public.dx_conversation_members cm where cm.conversation_id=c.id and cm.user_id=p_member);
  update public.dx_conversation_members m set left_at=stamp where left_at is null and exists(
    select from public.dx_conversations c join public.dx_conversation_members gone on gone.conversation_id=c.id
    where c.kind='direct' and gone.user_id=p_member and c.id=m.conversation_id);
  update public.dx_conversations set created_by=null where created_by=p_member;
  delete from public.dx_conversation_members where user_id=p_member;
  update public.dx_messages reply set reply_to=null from public.dx_messages gone
    where reply.reply_to=gone.id and gone.sender_id=p_member and reply.sender_id<>p_member;
  update public.dx_messages set body='[Đã xóa]',deleted_at=coalesce(deleted_at,stamp),reply_to=null
    where sender_id=p_member;
  delete from public.dx_friendships where user_low=p_member or user_high=p_member;
  delete from dx_private.user_blocks where blocker_id=p_member or blocked_id=p_member;
  delete from public.dx_notifications where user_id=p_member or actor_id=p_member or entity_id=p_member
    or payload->>'owner_id'=p_member::text or payload->>'sender_id'=p_member::text;
  delete from public.dx_user_presence where user_id=p_member;
  -- Leave the inaccessible version row in place. Realtime DELETE lacks RLS filtering.
  delete from dx_private.dx_notification_preferences where user_id=p_member;
  delete from public.dx_map_event_rsvps where user_id=p_member;
  delete from dx_private.wall_reactions where actor=p_member;
  update dx_private.wall_posts set deleted=true,body='[Đã xóa]',media_path=null where author=p_member;
  update dx_private.wall_comments set deleted=true,body='[Đã xóa]' where author=p_member;
  delete from dx_private.member_media_upload_events where user_id=p_member;
  update public.dx_community_reports set details='' where reporter_id=p_member;
  update dx_private.wall_reports set details='' where reporter_id=p_member;
  update public.dx_game_rooms set status='abandoned',version=version+1,updated_at=stamp
    where status in ('waiting','active') and p_member in (player_x,player_o);
  update public.dx_gomoku_rooms set status='abandoned',version=version+1,updated_at=stamp
    where status in ('waiting','active') and p_member in (player_x,player_o);
  delete from public.dx_store_cart_items where user_id=p_member;
  update public.dx_store_seller_profiles set store_name='Đã đóng',description='',status='suspended' where user_id=p_member;
  update public.dx_store_products set status='archived' where seller_id=p_member and status<>'archived';
  update public.dx_store_coin_transfers set note='' where sender_id=p_member;
  delete from public.dx_profiles where user_id=p_member;
  update dx_private.deletion_requests set completed_at=stamp where request_id=p_request;
  insert into dx_private.dx_admin_audit_events(actor_user_id,actor_slot,action,target_table,target_key,transaction_id)
    values(auth.uid(),slot_no,'member.delete','member_controls',p_member::text,txid_current());
  return true;
end $$;
revoke all on function public.dx_admin_delete_member(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.dx_admin_delete_member(uuid,uuid,text) to authenticated;


alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_before_053;
revoke all on function dx_private.dx_platform_release_status_before_053() from public,anon,authenticated;
create function public.dx_platform_release_status() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s jsonb:=dx_private.dx_platform_release_status_before_053(); ok boolean;
begin
  select not exists(
    select from (values ('public.dx_admin_delete_member(uuid,uuid,text)'),('public.dx_admin_begin_deletion(uuid,integer,uuid,text)'),
      ('public.dx_chat_inbox()'),('public.dx_admin_lifecycle_overview()'),('public.dx_admin_pending_media(uuid)')) f(sig)
    left join pg_catalog.pg_proc p on p.oid=to_regprocedure(f.sig)
    where p.oid is null or not p.prosecdef or not (p.proconfig @> array['search_path=""'])
      or has_function_privilege('anon',p.oid,'execute') or not has_function_privilege('authenticated',p.oid,'execute'))
    and not has_table_privilege('authenticated','dx_private.deletion_requests','select,insert,update,delete')
    and not has_function_privilege('authenticated','dx_private.erase_login(uuid)','execute')
    and exists(select from pg_catalog.pg_publication_tables where pubname='supabase_realtime' and tablename='dx_inbox_versions')
    into ok;
  s:=jsonb_set(s,'{version}',to_jsonb('3.0.0-alpha.63'::text));
  s:=jsonb_set(s,'{migration_level}',to_jsonb(53));
  s:=jsonb_set(s,'{checks,account_lifecycle}',to_jsonb(ok));
  return jsonb_set(s,'{ready}',to_jsonb(ok and coalesce((s->>'ready')::boolean,false)));
end $$;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
notify pgrst,'reload schema';
commit;
