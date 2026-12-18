-- Iteration 49: transactional, deduplicated activity notifications and a private notification center.
-- Notification rows are created by trusted database events; clients can only read and mark their own rows.
begin;

alter table public.dx_notifications
  drop constraint if exists dx_notifications_kind_check;
alter table public.dx_notifications
  add constraint dx_notifications_kind_check
  check (kind in (
    'friend_request','friend_accepted','message','group_invite','system',
    'coin_received','store_item_received','game_result','achievement_unlocked'
  ));

alter table public.dx_notifications
  add column dedupe_key text;
alter table public.dx_notifications
  add constraint dx_notifications_dedupe_key_check
  check (dedupe_key is null or char_length(dedupe_key) between 1 and 160);
create unique index dx_notifications_user_dedupe_uidx
  on public.dx_notifications(user_id,dedupe_key)
  where dedupe_key is not null;
create index dx_notifications_user_unread_created_idx
  on public.dx_notifications(user_id,created_at desc,id desc)
  where read_at is null;

-- All notification-producing database events use one privacy and deduplication boundary.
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

create or replace function dx_private.dx_notify_coin_transfer()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform dx_private.dx_notification_enqueue(
    new.recipient_id,new.sender_id,'coin_received',new.id,
    pg_catalog.jsonb_build_object('amount_coins',new.amount_coins,'note',new.note),
    'coin-transfer:'||new.id::text
  );
  return new;
end $$;
revoke all on function dx_private.dx_notify_coin_transfer() from public,anon,authenticated;
create trigger dx_notifications_coin_transfer
  after insert on public.dx_store_coin_transfers
  for each row execute function dx_private.dx_notify_coin_transfer();

create or replace function dx_private.dx_notify_store_entitlement()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_buyer uuid; v_title text; v_type text;
begin
  select o.buyer_id,p.title,p.product_type into v_buyer,v_title,v_type
  from public.dx_store_orders o
  join public.dx_store_products p on p.id=new.product_id
  where o.id=new.order_id;
  if not found then return new; end if;
  perform dx_private.dx_notification_enqueue(
    new.owner_id,case when v_buyer=new.owner_id then null else v_buyer end,
    'store_item_received',new.order_id,
    pg_catalog.jsonb_build_object(
      'entitlement_id',new.id,'product_id',new.product_id,'title',v_title,
      'product_type',v_type,'gifted',v_buyer is distinct from new.owner_id
    ),
    'store-entitlement:'||new.id::text
  );
  return new;
end $$;
revoke all on function dx_private.dx_notify_store_entitlement() from public,anon,authenticated;
create trigger dx_notifications_store_entitlement
  after insert on public.dx_store_entitlements
  for each row execute function dx_private.dx_notify_store_entitlement();

-- Shared trigger body for Tic-Tac-Toe and Gomoku result notifications.
create or replace function dx_private.dx_notify_game_result()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  v_new jsonb:=pg_catalog.to_jsonb(new);
  v_old jsonb:=pg_catalog.to_jsonb(old);
  v_room uuid;
  v_game_key text;
  v_mode text;
  v_player_x uuid;
  v_player_o uuid;
  v_winner text;
  v_user uuid;
  v_actor uuid;
  v_result text;
begin
  if v_new->>'status'<>'finished' or v_old->>'status'='finished' then return new; end if;
  v_room:=(v_new->>'id')::uuid;
  v_game_key:=coalesce(v_new->>'game_key','gomoku');
  v_mode:=coalesce(v_new->>'mode','multiplayer');
  v_player_x:=(v_new->>'player_x')::uuid;
  v_player_o:=nullif(v_new->>'player_o','')::uuid;
  v_winner:=v_new->>'winner';
  if v_player_x is null or v_winner not in ('X','O','draw') then return new; end if;

  for v_user in select u from unnest(array[v_player_x,v_player_o]) as participants(u)
    where u is not null order by u
  loop
    v_actor:=case when v_mode='multiplayer' then case when v_user=v_player_x then v_player_o else v_player_x end else null end;
    v_result:=case when v_winner='draw' then 'draw'
      when (v_winner='X' and v_user=v_player_x) or (v_winner='O' and v_user=v_player_o) then 'win'
      else 'loss' end;
    perform dx_private.dx_notification_enqueue(
      v_user,v_actor,'game_result',v_room,
      pg_catalog.jsonb_build_object('game_key',v_game_key,'mode',v_mode,'result',v_result,'winner',v_winner),
      'game-result:'||v_game_key||':'||v_room::text||':'||v_user::text
    );
  end loop;
  return new;
end $$;
revoke all on function dx_private.dx_notify_game_result() from public,anon,authenticated;
create trigger dx_notifications_ttt_result
  after update of status on public.dx_game_rooms
  for each row when (old.status is distinct from new.status and new.status='finished')
  execute function dx_private.dx_notify_game_result();
create trigger dx_notifications_gomoku_result
  after update of status on public.dx_gomoku_rooms
  for each row when (old.status is distinct from new.status and new.status='finished')
  execute function dx_private.dx_notify_game_result();

create or replace function dx_private.dx_notify_achievement_unlock()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_achievement record;
begin
  select a.title,a.description,a.reward_xp,a.reward_coins into v_achievement
  from public.dx_game_achievements a where a.achievement_key=new.achievement_key and a.enabled;
  if not found then return new; end if;
  perform dx_private.dx_notification_enqueue(
    new.user_id,null,'achievement_unlocked',null,
    pg_catalog.jsonb_build_object(
      'achievement_key',new.achievement_key,'title',v_achievement.title,
      'description',v_achievement.description,'reward_xp',v_achievement.reward_xp,
      'reward_coins',v_achievement.reward_coins
    ),
    'achievement:'||new.user_id::text||':'||new.achievement_key
  );
  return new;
end $$;
revoke all on function dx_private.dx_notify_achievement_unlock() from public,anon,authenticated;
create trigger dx_notifications_achievement_unlock
  after insert on public.dx_game_user_achievements
  for each row execute function dx_private.dx_notify_achievement_unlock();

create or replace function public.dx_notification_center_get(
  p_limit integer default 30,p_before_created_at timestamptz default null,p_before_id uuid default null
) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_limit integer:=greatest(1,least(coalesce(p_limit,30),50)); v_result jsonb;
begin
  if v_user is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  if (p_before_created_at is null)<>(p_before_id is null) then raise exception 'invalid notification cursor' using errcode='22023'; end if;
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
          and (p_before_created_at is null or (n.created_at,n.id)<(p_before_created_at,p_before_id))
        order by n.created_at desc,n.id desc
        limit v_limit
      ) q
    ),'[]'::jsonb),
    'unread_count',(select count(*) from public.dx_notifications n where n.user_id=v_user and n.read_at is null),
    'has_more',(select count(*)>v_limit from (
      select 1 from public.dx_notifications n where n.user_id=v_user
        and (p_before_created_at is null or (n.created_at,n.id)<(p_before_created_at,p_before_id))
      order by n.created_at desc,n.id desc limit v_limit+1
    ) more)
  ) into v_result;
  return v_result;
end $$;
revoke all on function public.dx_notification_center_get(integer,timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.dx_notification_center_get(integer,timestamptz,uuid) to authenticated;

create or replace function public.dx_mark_all_notifications_read()
returns integer language plpgsql security definer set search_path='' as $$
declare v_count integer;
begin
  if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
  update public.dx_notifications set read_at=now()
  where user_id=auth.uid() and read_at is null;
  get diagnostics v_count=row_count;
  return v_count;
end $$;
revoke all on function public.dx_mark_all_notifications_read() from public,anon,authenticated;
grant execute on function public.dx_mark_all_notifications_read() to authenticated;

-- Extend the inherited release gate without weakening any previous check.
alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v48;
revoke all on function dx_private.dx_platform_release_status_v48() from public,anon,authenticated;

create or replace function public.dx_platform_release_status()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  v_status jsonb;
  v_dedupe_ok boolean;
  v_kind_check_ok boolean;
  v_triggers_ok boolean;
  v_rpc_grants_ok boolean;
  v_helper_private_ok boolean;
  v_enqueue_source text;
  v_center_source text;
  v_notifications_ok boolean;
  v_ready boolean;
begin
  v_status:=dx_private.dx_platform_release_status_v48();
  select exists(select 1 from pg_catalog.pg_indexes i
    where i.schemaname='public' and i.indexname='dx_notifications_user_dedupe_uidx'
      and i.indexdef ilike '%unique%' and i.indexdef ilike '%dedupe_key%') into v_dedupe_ok;
  select exists(select 1 from pg_catalog.pg_constraint c
    where c.conrelid='public.dx_notifications'::regclass and c.conname='dx_notifications_kind_check'
      and c.convalidated and pg_catalog.pg_get_constraintdef(c.oid) ilike '%achievement_unlocked%'
      and pg_catalog.pg_get_constraintdef(c.oid) ilike '%coin_received%') into v_kind_check_ok;
  select count(*)=5 and bool_and(t.tgenabled<>'D') into v_triggers_ok
  from pg_catalog.pg_trigger t
  where t.tgrelid in ('public.dx_store_coin_transfers'::regclass,'public.dx_store_entitlements'::regclass,
    'public.dx_game_rooms'::regclass,'public.dx_gomoku_rooms'::regclass,'public.dx_game_user_achievements'::regclass)
    and t.tgname in ('dx_notifications_coin_transfer','dx_notifications_store_entitlement',
      'dx_notifications_ttt_result','dx_notifications_gomoku_result','dx_notifications_achievement_unlock')
    and not t.tgisinternal;
  v_rpc_grants_ok:=pg_catalog.has_function_privilege('authenticated','public.dx_notification_center_get(integer,timestamptz,uuid)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_notification_center_get(integer,timestamptz,uuid)','EXECUTE')
    and pg_catalog.has_function_privilege('authenticated','public.dx_mark_all_notifications_read()','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_mark_all_notifications_read()','EXECUTE');
  v_helper_private_ok:=not pg_catalog.has_function_privilege('authenticated','dx_private.dx_notification_enqueue(uuid,uuid,text,uuid,jsonb,text)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','dx_private.dx_notification_enqueue(uuid,uuid,text,uuid,jsonb,text)','EXECUTE')
    and not pg_catalog.has_table_privilege('authenticated','public.dx_notifications','INSERT')
    and not pg_catalog.has_table_privilege('authenticated','public.dx_notifications','UPDATE')
    and not pg_catalog.has_table_privilege('authenticated','public.dx_notifications','DELETE');
  select pg_catalog.lower(p.prosrc) into v_enqueue_source from pg_catalog.pg_proc p
    where p.oid='dx_private.dx_notification_enqueue(uuid,uuid,text,uuid,jsonb,text)'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_center_source from pg_catalog.pg_proc p
    where p.oid='public.dx_notification_center_get(integer,timestamptz,uuid)'::regprocedure;
  v_notifications_ok:=coalesce(v_dedupe_ok,false) and coalesce(v_kind_check_ok,false)
    and coalesce(v_triggers_ok,false) and coalesce(v_rpc_grants_ok,false) and coalesce(v_helper_private_ok,false)
    and coalesce(position('dx_are_blocked' in v_enqueue_source)>0,false)
    and coalesce(position('dx_private.dx_actor_active()' in v_center_source)>0,false)
    and coalesce(position('unread_count' in v_center_source)>0,false);
  v_ready:=coalesce((v_status->>'ready')::boolean,false) and v_notifications_ok;
  v_status:=pg_catalog.jsonb_set(v_status,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.48'::text),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{migration_level}',pg_catalog.to_jsonb(35),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{ready}',pg_catalog.to_jsonb(v_ready),true);
  v_status:=pg_catalog.jsonb_set(v_status,'{checks,notification_center}',pg_catalog.to_jsonb(v_notifications_ok),true);
  return v_status;
end $$;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
comment on function public.dx_platform_release_status() is
  'Sanitized release readiness including deduplicated event notifications, transactional event triggers and private notification-center RPCs.';

commit;
