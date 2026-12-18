begin;
lock table dx_private.member_controls in access exclusive mode;
do $$ begin
 if exists(select 1 from dx_private.member_controls) then
  raise exception 'Rollback refused: preserve locks and session revocations';
 end if;
end $$;
drop function public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_v51() rename to dx_platform_release_status;
alter function dx_private.dx_platform_release_status() set schema public;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
drop function public.dx_admin_moderate(uuid,integer,text,text,uuid);
drop function public.dx_admin_members(text,uuid,uuid,boolean);
drop function dx_private.report_member(uuid);
create or replace function dx_private.dx_actor_active() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u join auth.sessions s on s.user_id=u.id where u.id=auth.uid() and s.id::text=auth.jwt()->>'session_id' and (s.not_after is null or s.not_after>now()) and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now()));
$$;
create or replace function dx_private.dx_user_is_active(p_user_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from auth.users u
    where u.id=p_user_id and u.email_confirmed_at is not null
      and (u.banned_until is null or u.banned_until<=now())
  );
$$;
create or replace function public.dx_get_member_profile(p_user_id uuid)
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
drop table dx_private.member_controls;
commit;
