-- Roll back Iteration 55 only after deploying application release 3.0.0-alpha.53.
-- Existing notification rows and preference records are preserved; wall_comment/wall_reaction rows remain historical data.
begin;

create or replace function public.dx_wall_write(p_action text,p_post bigint,p_comment bigint,p_body text,p_value text,p_revision integer)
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
revoke all on function public.dx_wall_write(text,bigint,bigint,text,text,integer) from public,anon,authenticated;
grant execute on function public.dx_wall_write(text,bigint,bigint,text,text,integer) to authenticated;

create or replace function dx_private.dx_notification_enqueue(
  p_user_id uuid,p_actor_id uuid,p_kind text,p_entity_id uuid,p_payload jsonb,p_dedupe_key text
) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
  if p_user_id is null or p_kind is null or p_kind not in (
    'friend_request','friend_accepted','message','group_invite','system',
    'coin_received','store_item_received','game_result','achievement_unlocked'
  ) or p_dedupe_key is null or char_length(p_dedupe_key) not between 1 and 160
    or coalesce(pg_catalog.octet_length(coalesce(p_payload,'{}'::jsonb)::text),0)>2000 then
    raise exception 'invalid notification event' using errcode='22023';
  end if;
  if not dx_private.dx_user_is_active(p_user_id) then return null; end if;
  if p_actor_id is not null and p_actor_id<>p_user_id then
    if not dx_private.dx_user_is_active(p_actor_id)
      or dx_private.dx_are_blocked(p_user_id,p_actor_id) then
      return null;
    end if;
  end if;
  insert into public.dx_notifications(user_id,actor_id,kind,entity_id,payload,dedupe_key)
  values(p_user_id,p_actor_id,p_kind,p_entity_id,coalesce(p_payload,'{}'::jsonb),p_dedupe_key)
  on conflict(user_id,dedupe_key) where dedupe_key is not null do nothing
  returning id into v_id;
  if v_id is null then
    select n.id into v_id from public.dx_notifications n
    where n.user_id=p_user_id and n.dedupe_key=p_dedupe_key;
  end if;
  return v_id;
end $$;
revoke all on function dx_private.dx_notification_enqueue(uuid,uuid,text,uuid,jsonb,text) from public,anon,authenticated;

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
declare v_user uuid:=auth.uid();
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

alter table dx_private.dx_notification_preferences
  drop column if exists wall_activity;

drop function if exists public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_v54() rename to dx_platform_release_status;
alter function dx_private.dx_platform_release_status() set schema public;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;

commit;
