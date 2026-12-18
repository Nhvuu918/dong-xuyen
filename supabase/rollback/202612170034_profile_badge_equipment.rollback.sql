-- Roll back Iteration 48 only after deploying application release 3.0.0-alpha.46.
begin;

drop function if exists public.dx_store_unequip_item(text);

create or replace function public.dx_store_my_items()
returns table(entitlement_id uuid,product_id uuid,title text,product_type text,metadata jsonb,acquired_at timestamptz,is_equipped boolean)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return query select e.id,p.id,p.title,p.product_type,p.metadata,e.acquired_at,
   coalesce(pr.equipped_frame_product_id=p.id or pr.equipped_theme_product_id=p.id,false)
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
 select p.product_type into v_type from public.dx_store_entitlements e join public.dx_store_products p on p.id=e.product_id
 where e.owner_id=v_user and e.product_id=p_product_id and e.status='active';
 if not found or v_type not in ('profile_frame','profile_theme') then raise exception 'item cannot be equipped' using errcode='22023'; end if;
 if v_type='profile_frame' then
   update public.dx_profiles set equipped_frame_product_id=p_product_id,updated_at=now() where user_id=v_user;
 else
   update public.dx_profiles set equipped_theme_product_id=p_product_id,updated_at=now() where user_id=v_user;
 end if;
 return found;
end $$;
revoke all on function public.dx_store_equip_item(uuid) from public,anon,authenticated;
grant execute on function public.dx_store_equip_item(uuid) to authenticated;

drop function public.dx_get_member_profile(uuid);
create function public.dx_get_member_profile(p_user_id uuid)
returns table(user_id uuid,display_name text,quote text,bio text,avatar_path text,cover_path text,friend_status text,last_seen_at timestamptz,
 equipped_frame_title text,equipped_frame_metadata jsonb,equipped_theme_title text,equipped_theme_metadata jsonb)
language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() or not dx_private.dx_user_is_active(p_user_id)
    or dx_private.dx_are_blocked(auth.uid(),p_user_id) then raise exception 'profile unavailable' using errcode='42501'; end if;
  return query
  select p.user_id,p.display_name,p.quote,p.bio,p.avatar_path,p.cover_path,
    coalesce(f.status,'none'),case when dx_private.dx_can_view_presence(p.user_id) then pr.last_seen_at else null end,
    frame.title,frame.metadata,theme.title,theme.metadata
  from public.dx_profiles p
  left join public.dx_friendships f on f.user_low=least(auth.uid(),p.user_id) and f.user_high=greatest(auth.uid(),p.user_id)
  left join public.dx_user_presence pr on pr.user_id=p.user_id
  left join public.dx_store_products frame on frame.id=p.equipped_frame_product_id
  left join public.dx_store_products theme on theme.id=p.equipped_theme_product_id
  where p.user_id=p_user_id and p.user_id<>auth.uid();
end $$;
revoke all on function public.dx_get_member_profile(uuid) from public,anon,authenticated;
grant execute on function public.dx_get_member_profile(uuid) to authenticated;

drop function if exists public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_v47() rename to dx_platform_release_status;
alter function dx_private.dx_platform_release_status() set schema public;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;

alter table public.dx_profiles drop column equipped_badge_product_id;

commit;
