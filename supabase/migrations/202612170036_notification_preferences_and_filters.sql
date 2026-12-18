-- Iteration 50: per-user notification preferences, activity filters and admin announcements.
-- Global preferences are enforced at the database boundary; per-conversation mutes remain authoritative.
begin;

create table dx_private.dx_notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  friend_activity boolean not null default true,
  direct_messages boolean not null default true,
  group_messages boolean not null default true,
  group_invites boolean not null default true,
  coin_transfers boolean not null default true,
  store_updates boolean not null default true,
  game_results boolean not null default true,
  achievements boolean not null default true,
  system_announcements boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
revoke all on table dx_private.dx_notification_preferences from public,anon,authenticated;

create table dx_private.dx_notification_campaigns (
  campaign_key text primary key check(campaign_key ~ '^[A-Za-z0-9._:-]{8,100}$'),
  created_by uuid references auth.users(id) on delete set null,
  title text not null check(char_length(btrim(title)) between 2 and 120),
  message text not null check(char_length(btrim(message)) between 2 and 1200),
  accepted_recipients integer not null default 0 check(accepted_recipients>=0),
  created_at timestamptz not null default now(),
  last_attempt_at timestamptz not null default now()
);
revoke all on table dx_private.dx_notification_campaigns from public,anon,authenticated;

create or replace function dx_private.dx_notification_preference_gate()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  v_pref dx_private.dx_notification_preferences%rowtype;
  v_conversation_kind text;
  v_allowed boolean:=true;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('dx:notification-preferences:'||new.user_id::text,0)
  );
  select p.* into v_pref from dx_private.dx_notification_preferences p where p.user_id=new.user_id;
  if not found then return new; end if;

  case new.kind
    when 'friend_request','friend_accepted' then v_allowed:=v_pref.friend_activity;
    when 'message' then
      select c.kind into v_conversation_kind from public.dx_conversations c where c.id=new.entity_id;
      if v_conversation_kind='direct' then v_allowed:=v_pref.direct_messages;
      elsif v_conversation_kind in ('group','system') then v_allowed:=v_pref.group_messages;
      else v_allowed:=false;
      end if;
    when 'group_invite' then v_allowed:=v_pref.group_invites;
    when 'coin_received' then v_allowed:=v_pref.coin_transfers;
    when 'store_item_received' then v_allowed:=v_pref.store_updates;
    when 'game_result' then v_allowed:=v_pref.game_results;
    when 'achievement_unlocked' then v_allowed:=v_pref.achievements;
    when 'system' then v_allowed:=v_pref.system_announcements;
    else v_allowed:=true;
  end case;

  if not coalesce(v_allowed,false) then return null; end if;
  return new;
end $$;
revoke all on function dx_private.dx_notification_preference_gate() from public,anon,authenticated;
create trigger dx_notification_preference_gate
  before insert on public.dx_notifications
  for each row execute function dx_private.dx_notification_preference_gate();

-- The preference gate takes one advisory lock per recipient. Keep multi-recipient chat inserts in UUID order to avoid cross-room lock inversions.
create or replace function public.dx_send_message_idempotent(
  p_conversation_id uuid,
  p_body text,
  p_reply_to uuid,
  p_client_message_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_kind text;
  v_id uuid;
  v_peer uuid;
  v_active_members integer;
  v_existing record;
begin
  if v_actor is null
    or not dx_private.dx_actor_active()
    or p_client_message_id is null
    or p_body is null
    or char_length(btrim(p_body)) not between 1 and 4000 then
    raise exception 'invalid message' using errcode='22023';
  end if;

  -- Serialize sends with leave/archive/group-membership changes. This also
  -- prevents a SHARE-to-UPDATE lock upgrade deadlock on last_message_at.
  select c.kind into v_kind
  from public.dx_conversations c
  where c.id=p_conversation_id and c.archived_at is null
  for update;

  if v_kind is null then
    raise exception 'conversation unavailable' using errcode='42501';
  end if;

  -- Hold the sender membership stable until the message transaction commits.
  perform m.user_id
  from public.dx_conversation_members m
  where m.conversation_id=p_conversation_id
    and m.user_id=v_actor
    and m.left_at is null
  for share;

  if not found then
    raise exception 'conversation unavailable' using errcode='42501';
  end if;

  if v_kind='direct' then
    select count(*)::integer into v_active_members
    from public.dx_conversation_members m
    where m.conversation_id=p_conversation_id and m.left_at is null;

    select m.user_id into v_peer
    from public.dx_conversation_members m
    where m.conversation_id=p_conversation_id
      and m.user_id<>v_actor and m.left_at is null
    order by m.joined_at
    limit 1;

    if v_active_members<>2 or v_peer is null then
      raise exception 'conversation unavailable' using errcode='42501';
    end if;

    -- Same pair lock is taken by block/unblock. A block therefore commits
    -- either before this authorization check or after this message send.
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(
        'dx:block:'||least(v_actor,v_peer)::text||':'||greatest(v_actor,v_peer)::text,0
      )
    );

  end if;

  -- Serialize concurrent retries using the same actor-scoped client key.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_actor::text||':message:'||p_client_message_id::text,0)
  );

  select m.id,m.conversation_id,m.body,m.reply_to
    into v_existing
  from public.dx_messages m
  where m.sender_id=v_actor and m.client_message_id=p_client_message_id
  for update;

  if found then
    if v_existing.conversation_id<>p_conversation_id
      or v_existing.body<>btrim(p_body)
      or v_existing.reply_to is distinct from p_reply_to then
      raise exception 'idempotency key reused with different message content' using errcode='22023';
    end if;
    return v_existing.id;
  end if;

  -- A replay of an already committed send remains recoverable even if a block
  -- was applied afterwards; this branch never creates a new message.
  if v_kind='direct' and dx_private.dx_are_blocked(v_actor,v_peer) then
    raise exception 'messaging unavailable' using errcode='42501';
  end if;

  if p_reply_to is not null and not exists(
    select 1 from public.dx_messages r
    where r.id=p_reply_to and r.conversation_id=p_conversation_id
  ) then
    raise exception 'invalid reply target' using errcode='22023';
  end if;

  insert into public.dx_messages(
    conversation_id,sender_id,body,reply_to,client_message_id
  )
  values(
    p_conversation_id,v_actor,btrim(p_body),p_reply_to,p_client_message_id
  )
  returning id into v_id;

  update public.dx_conversations
    set last_message_at=now()
  where id=p_conversation_id;

  insert into public.dx_notifications(user_id,actor_id,kind,entity_id,payload)
  select m.user_id,v_actor,'message',p_conversation_id,jsonb_build_object('message_id',v_id)
  from public.dx_conversation_members m
  where m.conversation_id=p_conversation_id
    and m.user_id<>v_actor
    and m.left_at is null
    and m.notifications_enabled
  order by m.user_id;

  return v_id;
end;
$$;

create or replace function public.dx_notification_preferences_get()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_result jsonb;
begin
  if v_user is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  select pg_catalog.jsonb_build_object(
    'friend_activity',p.friend_activity,'direct_messages',p.direct_messages,
    'group_messages',p.group_messages,'group_invites',p.group_invites,
    'coin_transfers',p.coin_transfers,'store_updates',p.store_updates,
    'game_results',p.game_results,'achievements',p.achievements,
    'system_announcements',p.system_announcements
  ) into v_result from dx_private.dx_notification_preferences p where p.user_id=v_user;
  return coalesce(v_result,pg_catalog.jsonb_build_object(
    'friend_activity',true,'direct_messages',true,'group_messages',true,
    'group_invites',true,'coin_transfers',true,'store_updates',true,
    'game_results',true,'achievements',true,'system_announcements',true
  ));
end $$;
revoke all on function public.dx_notification_preferences_get() from public,anon,authenticated;
grant execute on function public.dx_notification_preferences_get() to authenticated;

create or replace function public.dx_notification_preferences_set(p_preferences jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_result jsonb;
begin
  if v_user is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('dx:notification-preferences:'||v_user::text,0)
  );
  if p_preferences is null or pg_catalog.jsonb_typeof(p_preferences)<>'object'
    or p_preferences='{}'::jsonb
    or exists(select 1 from pg_catalog.jsonb_object_keys(p_preferences) as keys(key)
      where key not in ('friend_activity','direct_messages','group_messages','group_invites',
        'coin_transfers','store_updates','game_results','achievements','system_announcements'))
    or exists(select 1 from pg_catalog.jsonb_each(p_preferences) e where pg_catalog.jsonb_typeof(e.value)<>'boolean') then
    raise exception 'invalid notification preferences' using errcode='22023';
  end if;

  insert into dx_private.dx_notification_preferences as current_preferences(
    user_id,friend_activity,direct_messages,group_messages,group_invites,
    coin_transfers,store_updates,game_results,achievements,system_announcements
  ) values (
    v_user,
    coalesce((p_preferences->>'friend_activity')::boolean,true),
    coalesce((p_preferences->>'direct_messages')::boolean,true),
    coalesce((p_preferences->>'group_messages')::boolean,true),
    coalesce((p_preferences->>'group_invites')::boolean,true),
    coalesce((p_preferences->>'coin_transfers')::boolean,true),
    coalesce((p_preferences->>'store_updates')::boolean,true),
    coalesce((p_preferences->>'game_results')::boolean,true),
    coalesce((p_preferences->>'achievements')::boolean,true),
    coalesce((p_preferences->>'system_announcements')::boolean,true)
  ) on conflict(user_id) do update set
    friend_activity=case when p_preferences ? 'friend_activity' then (p_preferences->>'friend_activity')::boolean else current_preferences.friend_activity end,
    direct_messages=case when p_preferences ? 'direct_messages' then (p_preferences->>'direct_messages')::boolean else current_preferences.direct_messages end,
    group_messages=case when p_preferences ? 'group_messages' then (p_preferences->>'group_messages')::boolean else current_preferences.group_messages end,
    group_invites=case when p_preferences ? 'group_invites' then (p_preferences->>'group_invites')::boolean else current_preferences.group_invites end,
    coin_transfers=case when p_preferences ? 'coin_transfers' then (p_preferences->>'coin_transfers')::boolean else current_preferences.coin_transfers end,
    store_updates=case when p_preferences ? 'store_updates' then (p_preferences->>'store_updates')::boolean else current_preferences.store_updates end,
    game_results=case when p_preferences ? 'game_results' then (p_preferences->>'game_results')::boolean else current_preferences.game_results end,
    achievements=case when p_preferences ? 'achievements' then (p_preferences->>'achievements')::boolean else current_preferences.achievements end,
    system_announcements=case when p_preferences ? 'system_announcements' then (p_preferences->>'system_announcements')::boolean else current_preferences.system_announcements end,
    updated_at=now();
  return public.dx_notification_preferences_get();
end $$;
revoke all on function public.dx_notification_preferences_set(jsonb) from public,anon,authenticated;
grant execute on function public.dx_notification_preferences_set(jsonb) to authenticated;

create or replace function public.dx_notification_center_search(
  p_category text default 'all',p_unread_only boolean default false,
  p_from date default null,p_to date default null,p_limit integer default 30,
  p_before_created_at timestamptz default null,p_before_id uuid default null
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_user uuid:=auth.uid(); v_limit integer:=greatest(1,least(coalesce(p_limit,30),50));
  v_from timestamptz; v_to timestamptz; v_result jsonb;
begin
  if v_user is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  if coalesce(p_category,'all') not in ('all','friends','messages','groups','economy','games','system')
    or (p_before_created_at is null)<>(p_before_id is null)
    or (p_from is not null and p_to is not null and p_to<p_from)
    or (p_from is not null and p_to is not null and p_to-p_from>366) then
    raise exception 'invalid notification filter' using errcode='22023';
  end if;
  if p_from is not null then v_from:=p_from::timestamp at time zone 'Asia/Ho_Chi_Minh'; end if;
  if p_to is not null then v_to:=(p_to+1)::timestamp at time zone 'Asia/Ho_Chi_Minh'; end if;

  select pg_catalog.jsonb_build_object(
    'items',coalesce((
      select pg_catalog.jsonb_agg(q.item order by q.created_at desc,q.id desc)
      from (
        select n.id,n.created_at,pg_catalog.jsonb_build_object(
          'id',n.id,
          'actor_id',case when n.actor_id is not null and dx_private.dx_user_is_active(n.actor_id)
            and not dx_private.dx_are_blocked(v_user,n.actor_id) then n.actor_id else null end,
          'actor_name',case when n.actor_id is not null and dx_private.dx_user_is_active(n.actor_id)
            and not dx_private.dx_are_blocked(v_user,n.actor_id) then p.display_name else null end,
          'kind',n.kind,'entity_id',n.entity_id,'payload',n.payload,
          'created_at',n.created_at,'read_at',n.read_at
        ) as item
        from public.dx_notifications n
        left join public.dx_profiles p on p.user_id=n.actor_id
        where n.user_id=v_user
          and (not coalesce(p_unread_only,false) or n.read_at is null)
          and (v_from is null or n.created_at>=v_from)
          and (v_to is null or n.created_at<v_to)
          and (p_before_created_at is null or (n.created_at,n.id)<(p_before_created_at,p_before_id))
          and (coalesce(p_category,'all')='all'
            or (p_category='friends' and n.kind in ('friend_request','friend_accepted'))
            or (p_category='messages' and n.kind='message')
            or (p_category='groups' and n.kind='group_invite')
            or (p_category='economy' and n.kind in ('coin_received','store_item_received'))
            or (p_category='games' and n.kind in ('game_result','achievement_unlocked'))
            or (p_category='system' and n.kind='system'))
        order by n.created_at desc,n.id desc
        limit v_limit
      ) q
    ),'[]'::jsonb),
    'unread_count',(select count(*) from public.dx_notifications n where n.user_id=v_user
      and n.read_at is null and (v_from is null or n.created_at>=v_from) and (v_to is null or n.created_at<v_to)
      and (coalesce(p_category,'all')='all'
        or (p_category='friends' and n.kind in ('friend_request','friend_accepted'))
        or (p_category='messages' and n.kind='message')
        or (p_category='groups' and n.kind='group_invite')
        or (p_category='economy' and n.kind in ('coin_received','store_item_received'))
        or (p_category='games' and n.kind in ('game_result','achievement_unlocked'))
        or (p_category='system' and n.kind='system'))),
    'has_more',(select count(*)>v_limit from (
      select 1 from public.dx_notifications n where n.user_id=v_user
        and (not coalesce(p_unread_only,false) or n.read_at is null)
        and (v_from is null or n.created_at>=v_from) and (v_to is null or n.created_at<v_to)
        and (p_before_created_at is null or (n.created_at,n.id)<(p_before_created_at,p_before_id))
        and (coalesce(p_category,'all')='all'
          or (p_category='friends' and n.kind in ('friend_request','friend_accepted'))
          or (p_category='messages' and n.kind='message')
          or (p_category='groups' and n.kind='group_invite')
          or (p_category='economy' and n.kind in ('coin_received','store_item_received'))
          or (p_category='games' and n.kind in ('game_result','achievement_unlocked'))
          or (p_category='system' and n.kind='system'))
      order by n.created_at desc,n.id desc limit v_limit+1
    ) more)
  ) into v_result;
  return v_result;
end $$;
revoke all on function public.dx_notification_center_search(text,boolean,date,date,integer,timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.dx_notification_center_search(text,boolean,date,date,integer,timestamptz,uuid) to authenticated;

create or replace function public.dx_admin_broadcast_notification(
  p_title text,p_message text,p_dedupe_key text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_actor uuid:=auth.uid(); v_user uuid; v_notification uuid; v_recipients integer:=0;
  v_existing dx_private.dx_notification_campaigns%rowtype;
begin
  if v_actor is null or not dx_private.dx_actor_active()
    or not exists(select 1 from dx_private.admin_slots a where a.user_id=v_actor) then
    raise exception 'forbidden' using errcode='42501';
  end if;
  if p_title is null or char_length(btrim(p_title)) not between 2 and 120
    or p_message is null or char_length(btrim(p_message)) not between 2 and 1200
    or p_dedupe_key is null or p_dedupe_key !~ '^[A-Za-z0-9._:-]{8,100}$' then
    raise exception 'invalid announcement' using errcode='22023';
  end if;
  insert into dx_private.dx_notification_campaigns(campaign_key,created_by,title,message)
  values(p_dedupe_key,v_actor,btrim(p_title),btrim(p_message))
  on conflict(campaign_key) do nothing;
  if not found then
    select c.* into v_existing from dx_private.dx_notification_campaigns c
    where c.campaign_key=p_dedupe_key for update;
    if v_existing.title<>btrim(p_title) or v_existing.message<>btrim(p_message) then
      raise exception 'campaign key reused with different announcement content' using errcode='22023';
    end if;
  end if;
  for v_user in select p.user_id from public.dx_profiles p
    where dx_private.dx_user_is_active(p.user_id)
    order by p.user_id
  loop
    v_notification:=dx_private.dx_notification_enqueue(
      v_user,v_actor,'system',null,
      pg_catalog.jsonb_build_object('title',btrim(p_title),'message',btrim(p_message)),
      'admin-broadcast:'||p_dedupe_key||':'||v_user::text
    );
    if v_notification is not null then v_recipients:=v_recipients+1; end if;
  end loop;
  update dx_private.dx_notification_campaigns set accepted_recipients=v_recipients,last_attempt_at=now()
  where campaign_key=p_dedupe_key;
  return pg_catalog.jsonb_build_object('accepted_recipients',v_recipients,'campaign_key',p_dedupe_key);
end $$;
revoke all on function public.dx_admin_broadcast_notification(text,text,text) from public,anon,authenticated;
grant execute on function public.dx_admin_broadcast_notification(text,text,text) to authenticated;

-- Preserve the previous release gate and extend it with preferences, filters and admin broadcast checks.
alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v49;
revoke all on function dx_private.dx_platform_release_status_v49() from public,anon,authenticated;

create or replace function public.dx_platform_release_status()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_status jsonb;
  v_pref_table_ok boolean;
  v_gate_ok boolean;
  v_rpc_ok boolean;
  v_admin_broadcast_ok boolean;
  v_search_source text;
  v_gate_source text;
  v_broadcast_source text;
  v_send_source text;
  v_ready boolean;
begin
  v_status:=dx_private.dx_platform_release_status_v49();
  v_pref_table_ok:=pg_catalog.to_regclass('dx_private.dx_notification_preferences') is not null
    and pg_catalog.to_regclass('dx_private.dx_notification_campaigns') is not null
    and not pg_catalog.has_table_privilege('authenticated','dx_private.dx_notification_preferences','SELECT')
    and not pg_catalog.has_table_privilege('authenticated','dx_private.dx_notification_preferences','INSERT')
    and not pg_catalog.has_table_privilege('authenticated','dx_private.dx_notification_preferences','UPDATE')
    and not pg_catalog.has_table_privilege('authenticated','dx_private.dx_notification_preferences','DELETE')
    and not pg_catalog.has_table_privilege('authenticated','dx_private.dx_notification_preferences','TRUNCATE')
    and not pg_catalog.has_table_privilege('authenticated','dx_private.dx_notification_campaigns','SELECT')
    and not pg_catalog.has_table_privilege('authenticated','dx_private.dx_notification_campaigns','INSERT')
    and not pg_catalog.has_table_privilege('authenticated','dx_private.dx_notification_campaigns','UPDATE')
    and not pg_catalog.has_table_privilege('authenticated','dx_private.dx_notification_campaigns','DELETE')
    and not pg_catalog.has_table_privilege('authenticated','dx_private.dx_notification_campaigns','TRUNCATE');
  select pg_catalog.lower(p.prosrc) into v_gate_source from pg_catalog.pg_proc p
    where p.oid='dx_private.dx_notification_preference_gate()'::regprocedure;
  v_gate_ok:=exists(select 1 from pg_catalog.pg_trigger t where t.tgrelid='public.dx_notifications'::regclass
      and t.tgname='dx_notification_preference_gate' and not t.tgisinternal and t.tgenabled<>'D')
    and coalesce(position('dx_notification_preferences' in v_gate_source)>0,false)
    and coalesce(position('return null' in v_gate_source)>0,false);
  v_rpc_ok:=pg_catalog.has_function_privilege('authenticated','public.dx_notification_preferences_get()','EXECUTE')
    and pg_catalog.has_function_privilege('authenticated','public.dx_notification_preferences_set(jsonb)','EXECUTE')
    and pg_catalog.has_function_privilege('authenticated','public.dx_notification_center_search(text,boolean,date,date,integer,timestamptz,uuid)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_notification_preferences_get()','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_notification_preferences_set(jsonb)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_notification_center_search(text,boolean,date,date,integer,timestamptz,uuid)','EXECUTE');
  select pg_catalog.lower(p.prosrc) into v_search_source from pg_catalog.pg_proc p
    where p.oid='public.dx_notification_center_search(text,boolean,date,date,integer,timestamptz,uuid)'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_broadcast_source from pg_catalog.pg_proc p
    where p.oid='public.dx_admin_broadcast_notification(text,text,text)'::regprocedure;
  v_admin_broadcast_ok:=pg_catalog.has_function_privilege('authenticated','public.dx_admin_broadcast_notification(text,text,text)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_admin_broadcast_notification(text,text,text)','EXECUTE')
    and coalesce(position('dx_notification_enqueue' in v_broadcast_source)>0,false);
  select pg_catalog.lower(p.prosrc) into v_send_source from pg_catalog.pg_proc p
    where p.oid='public.dx_send_message_idempotent(uuid,text,uuid,uuid)'::regprocedure;
  v_ready:=coalesce((v_status->>'ready')::boolean,false) and v_pref_table_ok and v_gate_ok
    and v_rpc_ok and v_admin_broadcast_ok
    and coalesce(position('dx_private.dx_actor_active()' in v_search_source)>0,false)
    and coalesce(position('dx_are_blocked' in v_search_source)>0,false)
    and coalesce(position('p_unread_only' in v_search_source)>0,false)
    and coalesce(position('p_from' in v_search_source)>0,false)
    and coalesce(position('p_to' in v_search_source)>0,false)
    and coalesce(position('order by m.user_id' in v_send_source)>0,false);
  v_status:=pg_catalog.jsonb_set(v_status,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.49'::text),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{migration_level}',pg_catalog.to_jsonb(36),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{ready}',pg_catalog.to_jsonb(v_ready),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{checks,notification_preferences}',pg_catalog.to_jsonb(v_pref_table_ok and v_gate_ok
    and coalesce(position('pg_advisory_xact_lock' in v_gate_source)>0,false)),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{checks,notification_filters}',pg_catalog.to_jsonb(
    coalesce(position('p_category' in v_search_source)>0,false)
    and coalesce(position('p_unread_only' in v_search_source)>0,false)
    and coalesce(position('p_from' in v_search_source)>0,false)
    and coalesce(position('p_to' in v_search_source)>0,false)),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{checks,admin_broadcast}',pg_catalog.to_jsonb(v_admin_broadcast_ok),true);
  return v_status;
end $$;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
comment on function public.dx_platform_release_status() is
  'Sanitized release readiness including per-user notification preferences, filtered activity center and authenticated admin announcements.';

commit;
