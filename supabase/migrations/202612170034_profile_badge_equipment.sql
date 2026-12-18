-- Iteration 48: complete owned badge equipment across inventory, account and member profiles.
-- Fresh V3 database only; apply after migration 033.
begin;

alter table public.dx_profiles
  add column equipped_badge_product_id uuid references public.dx_store_products(id) on delete set null;

create or replace function public.dx_store_my_items()
returns table(entitlement_id uuid,product_id uuid,title text,product_type text,metadata jsonb,acquired_at timestamptz,is_equipped boolean)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select e.id,p.id,p.title,p.product_type,p.metadata,e.acquired_at,
   coalesce(pr.equipped_frame_product_id=p.id or pr.equipped_theme_product_id=p.id or pr.equipped_badge_product_id=p.id,false)
 from public.dx_store_entitlements e join public.dx_store_products p on p.id=e.product_id
 left join public.dx_profiles pr on pr.user_id=e.owner_id
 where e.owner_id=auth.uid() and e.status='active' order by e.acquired_at desc;
end $$;
revoke all on function public.dx_store_my_items() from public,anon,authenticated;
grant execute on function public.dx_store_my_items() to authenticated;

create or replace function public.dx_store_equip_item(p_product_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_type text; v_user uuid:=auth.uid();
begin
 if v_user is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 select p.product_type into v_type
 from public.dx_store_entitlements e join public.dx_store_products p on p.id=e.product_id
 where e.owner_id=v_user and e.product_id=p_product_id and e.status='active'
 for share of e;
 if not found or v_type not in ('profile_frame','profile_theme','badge') then
   raise exception 'item cannot be equipped' using errcode='22023';
 end if;
 perform 1 from public.dx_profiles where user_id=v_user for update;
 if not found then raise exception 'profile unavailable' using errcode='55000'; end if;
 if v_type='profile_frame' then
   update public.dx_profiles set equipped_frame_product_id=p_product_id,updated_at=now() where user_id=v_user;
 elsif v_type='profile_theme' then
   update public.dx_profiles set equipped_theme_product_id=p_product_id,updated_at=now() where user_id=v_user;
 else
   update public.dx_profiles set equipped_badge_product_id=p_product_id,updated_at=now() where user_id=v_user;
 end if;
 return true;
end $$;
revoke all on function public.dx_store_equip_item(uuid) from public,anon,authenticated;
grant execute on function public.dx_store_equip_item(uuid) to authenticated;

create or replace function public.dx_store_unequip_item(p_product_type text)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid();
begin
 if v_user is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 if p_product_type is null or p_product_type not in ('profile_frame','profile_theme','badge') then
   raise exception 'invalid equipment slot' using errcode='22023';
 end if;
 perform 1 from public.dx_profiles where user_id=v_user for update;
 if not found then raise exception 'profile unavailable' using errcode='55000'; end if;
 update public.dx_profiles set
   equipped_frame_product_id=case when p_product_type='profile_frame' then null else equipped_frame_product_id end,
   equipped_theme_product_id=case when p_product_type='profile_theme' then null else equipped_theme_product_id end,
   equipped_badge_product_id=case when p_product_type='badge' then null else equipped_badge_product_id end,
   updated_at=now()
 where user_id=v_user;
 return found;
end $$;
revoke all on function public.dx_store_unequip_item(text) from public,anon,authenticated;
grant execute on function public.dx_store_unequip_item(text) to authenticated;

-- Public member profiles expose only the currently equipped, still-owned badge.
drop function public.dx_get_member_profile(uuid);
create function public.dx_get_member_profile(p_user_id uuid)
returns table(user_id uuid,display_name text,quote text,bio text,avatar_path text,cover_path text,friend_status text,last_seen_at timestamptz,
 equipped_frame_title text,equipped_frame_metadata jsonb,equipped_theme_title text,equipped_theme_metadata jsonb,
 equipped_badge_title text,equipped_badge_metadata jsonb)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() or not dx_private.dx_user_is_active(p_user_id)
    or dx_private.dx_are_blocked(auth.uid(),p_user_id) then raise exception 'profile unavailable' using errcode='42501'; end if;
  return query
  select p.user_id,p.display_name,p.quote,p.bio,p.avatar_path,p.cover_path,
    coalesce(f.status,'none'),case when dx_private.dx_can_view_presence(p.user_id) then pr.last_seen_at else null end,
    frame.title,frame.metadata,theme.title,theme.metadata,
    case when badge_entitlement.id is not null then badge.title else null end,
    case when badge_entitlement.id is not null then badge.metadata else null end
  from public.dx_profiles p
  left join public.dx_friendships f on f.user_low=least(auth.uid(),p.user_id) and f.user_high=greatest(auth.uid(),p.user_id)
  left join public.dx_user_presence pr on pr.user_id=p.user_id
  left join public.dx_store_products frame on frame.id=p.equipped_frame_product_id
  left join public.dx_store_products theme on theme.id=p.equipped_theme_product_id
  left join public.dx_store_products badge on badge.id=p.equipped_badge_product_id and badge.product_type='badge'
  left join public.dx_store_entitlements badge_entitlement on badge_entitlement.owner_id=p.user_id
    and badge_entitlement.product_id=badge.id and badge_entitlement.status='active'
  where p.user_id=p_user_id and p.user_id<>auth.uid();
end $$;
revoke all on function public.dx_get_member_profile(uuid) from public,anon,authenticated;
grant execute on function public.dx_get_member_profile(uuid) to authenticated;

-- Extend release readiness without weakening any inherited gate.
alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v47;
revoke all on function dx_private.dx_platform_release_status_v47() from public,anon,authenticated;

create or replace function public.dx_platform_release_status()
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 v_status jsonb;
 v_column_ok boolean;
 v_equip_source text;
 v_items_source text;
 v_profile_source text;
 v_unequip_grants_ok boolean;
 v_badge_equipment_ok boolean;
 v_ready boolean;
begin
 v_status:=dx_private.dx_platform_release_status_v47();
 select exists(select 1 from pg_catalog.pg_attribute a
   where a.attrelid='public.dx_profiles'::regclass and a.attname='equipped_badge_product_id'
     and a.atttypid='uuid'::regtype and not a.attisdropped) into v_column_ok;
 select pg_catalog.lower(p.prosrc) into v_equip_source from pg_catalog.pg_proc p
   where p.oid='public.dx_store_equip_item(uuid)'::regprocedure;
 select pg_catalog.lower(p.prosrc) into v_items_source from pg_catalog.pg_proc p
   where p.oid='public.dx_store_my_items()'::regprocedure;
 select pg_catalog.lower(p.prosrc) into v_profile_source from pg_catalog.pg_proc p
   where p.oid='public.dx_get_member_profile(uuid)'::regprocedure;
 v_unequip_grants_ok:=pg_catalog.has_function_privilege('authenticated','public.dx_store_unequip_item(text)','EXECUTE')
   and not pg_catalog.has_function_privilege('anon','public.dx_store_unequip_item(text)','EXECUTE')
   and not exists(select 1 from pg_catalog.pg_proc p,lateral pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
     where p.oid='public.dx_store_unequip_item(text)'::regprocedure and a.grantee=0 and a.privilege_type='EXECUTE');
 v_badge_equipment_ok:=v_column_ok
   and coalesce(position('badge' in v_equip_source)>0,false)
   and coalesce(position('for share of e' in v_equip_source)>0,false)
   and coalesce(position('equipped_badge_product_id' in v_items_source)>0,false)
   and coalesce(position('equipped_badge_title' in v_profile_source)>0,false)
   and coalesce(position('dx_store_entitlements' in v_profile_source)>0,false)
   and v_unequip_grants_ok;
 v_ready:=coalesce((v_status->>'ready')::boolean,false) and v_badge_equipment_ok;
 v_status:=pg_catalog.jsonb_set(v_status,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.47'::text),true);
 v_status:=pg_catalog.jsonb_set(v_status,'{migration_level}',pg_catalog.to_jsonb(34),true);
 v_status:=pg_catalog.jsonb_set(v_status,'{ready}',pg_catalog.to_jsonb(v_ready),true);
 v_status:=pg_catalog.jsonb_set(v_status,'{checks,store_badge_equipment}',pg_catalog.to_jsonb(v_badge_equipment_ok),true);
 return v_status;
end $$;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
comment on function public.dx_platform_release_status() is
 'Sanitized release readiness including owned badge equipment, inventory synchronization and member-profile privacy.';

commit;
