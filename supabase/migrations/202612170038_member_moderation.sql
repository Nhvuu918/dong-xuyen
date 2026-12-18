begin;
create table dx_private.member_controls (
 user_id uuid primary key references auth.users(id) on delete cascade,
 locked boolean not null default false,
 revision integer not null default 0,
 revoked_before timestamptz not null default '-infinity',
 reason text not null default ''
);
alter table dx_private.member_controls enable row level security;
alter table dx_private.member_controls force row level security;
revoke all on table dx_private.member_controls from public,anon,authenticated;

create or replace function dx_private.dx_user_is_active(p_user_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u where u.id=p_user_id and u.email_confirmed_at is not null
   and (u.banned_until is null or u.banned_until<=now())
   and not exists(select 1 from dx_private.member_controls c where c.user_id=u.id and c.locked));
$$;
create or replace function dx_private.dx_actor_active()
returns boolean language sql stable security definer set search_path='' as $$
 select dx_private.dx_user_is_active(auth.uid()) and exists(
  select 1 from auth.sessions s left join dx_private.member_controls c on c.user_id=s.user_id
  where s.user_id=auth.uid() and s.id::text=auth.jwt()->>'session_id'
   and (s.not_after is null or s.not_after>now())
   and (c.user_id is null or s.created_at>c.revoked_before));
$$;

-- Expose the badge title alias checked by the inherited readiness gate.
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
    case when badge_entitlement.id is not null then badge.title else null end as equipped_badge_title,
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

-- A conversation by itself identifies no individual offender.
create function dx_private.report_member(p_report uuid)
returns uuid language sql stable security definer set search_path='' as $$
 select case r.target_type when 'user' then r.target_id when 'message' then m.sender_id end
 from public.dx_community_reports r left join public.dx_messages m on r.target_type='message' and m.id=r.target_id
 where r.id=p_report and r.status in ('open','reviewing');
$$;
revoke all on function dx_private.report_member(uuid) from public,anon,authenticated;

create function public.dx_admin_members(p_query text,p_after uuid,p_report uuid,p_locked boolean)
returns table(member_id uuid,display_name text,protected boolean,locked boolean,revision integer,reason text)
language plpgsql stable security definer set search_path='' as $$
begin
 if public.dx_is_admin() is not true then raise exception 'forbidden' using errcode='42501'; end if;
 return query select p.user_id,p.display_name,a.slot is not null,coalesce(c.locked,false),coalesce(c.revision,0),c.reason
 from public.dx_profiles p left join dx_private.member_controls c on c.user_id=p.user_id
 left join dx_private.admin_slots a on a.user_id=p.user_id
 where (p_after is null or p.user_id>p_after)
 and (p_report is null or p.user_id=dx_private.report_member(p_report))
 and (not coalesce(p_locked,false) or c.locked)
 and (strpos(lower(p.display_name),lower(left(coalesce(p_query,''),60)))>0 or p.user_id::text=p_query)
 order by p.user_id limit 26;
end $$;
revoke all on function public.dx_admin_members(text,uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.dx_admin_members(text,uuid,uuid,boolean) to authenticated;

create function public.dx_admin_moderate(p_member uuid,p_revision integer,p_action text,p_reason text,p_report uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare v_slot smallint; v_row dx_private.member_controls%rowtype;
begin
 if public.dx_is_admin() is not true then raise exception 'forbidden' using errcode='42501'; end if;
 if p_member is null or p_action is null or p_action not in ('lock','unlock','revoke')
    or char_length(btrim(coalesce(p_reason,''))) not between 3 and 300
    or (p_report is not null and p_action<>'lock') then raise exception 'invalid moderation' using errcode='22023'; end if;
 lock table dx_private.admin_slots in share mode;
 select slot into v_slot from dx_private.admin_slots where user_id=auth.uid();
 if v_slot is null or exists(select 1 from dx_private.admin_slots where user_id=p_member)
 then raise exception 'protected' using errcode='42501'; end if;
 insert into dx_private.member_controls(user_id) values(p_member) on conflict do nothing;
 select * into strict v_row from dx_private.member_controls where user_id=p_member for update;
 if v_row.revision is distinct from p_revision or v_row.locked<>(p_action='unlock')
 then raise exception 'stale moderation' using errcode='40001'; end if;
 if p_report is not null then
  perform 1 from public.dx_community_reports where id=p_report for update;
  if dx_private.report_member(p_report) is distinct from p_member then raise exception 'report mismatch' using errcode='22023'; end if;
  update public.dx_community_reports set status='resolved',reviewed_by=auth.uid(),reviewed_at=clock_timestamp() where id=p_report;
 end if;
 update dx_private.member_controls set locked=p_action='lock',revision=revision+1,
   reason=btrim(p_reason),revoked_before=clock_timestamp() where user_id=p_member;
 insert into dx_private.dx_admin_audit_events(actor_user_id,actor_slot,action,target_table,target_key,transaction_id)
 values(auth.uid(),v_slot,'member.'||p_action,'member_controls',p_member::text,txid_current());
 return v_row.revision+1;
end $$;
revoke all on function public.dx_admin_moderate(uuid,integer,text,text,uuid) from public,anon,authenticated;
grant execute on function public.dx_admin_moderate(uuid,integer,text,text,uuid) to authenticated;

alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v51;
revoke all on function dx_private.dx_platform_release_status_v51() from public,anon,authenticated;
create function public.dx_platform_release_status() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s jsonb:=dx_private.dx_platform_release_status_v51(); ok boolean;
begin
 select relrowsecurity and relforcerowsecurity
 and not has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE')
 and not has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE')
 and has_function_privilege('authenticated','public.dx_admin_moderate(uuid,integer,text,text,uuid)','EXECUTE')
 and not has_function_privilege('anon','public.dx_admin_moderate(uuid,integer,text,text,uuid)','EXECUTE')
 and not has_function_privilege('anon','public.dx_admin_members(text,uuid,uuid,boolean)','EXECUTE')
 into ok from pg_catalog.pg_class where oid='dx_private.member_controls'::regclass;
 s:=jsonb_set(s,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.51'::text));
 s:=jsonb_set(s,'{migration_level}',pg_catalog.to_jsonb(38));
 s:=jsonb_set(s,'{checks,member_moderation}',to_jsonb(ok));
 return jsonb_set(s,'{ready}',to_jsonb(ok and coalesce((s->>'ready')::boolean,false)));
end $$;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
commit;
