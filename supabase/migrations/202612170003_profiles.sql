-- Fresh V3 only. Run in disposable Supabase before deployment.
begin;
create table public.dx_profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null check(char_length(btrim(display_name)) between 1 and 60),
 quote text not null default '' check(char_length(quote)<=300),
 updated_at timestamptz not null default now()
);
alter table public.dx_profiles enable row level security;
alter table public.dx_profiles force row level security;
revoke all on public.dx_profiles from public,anon,authenticated;
grant select on public.dx_profiles to authenticated;
create function dx_private.dx_actor_active() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u join auth.sessions s on s.user_id=u.id where u.id=auth.uid() and s.id::text=auth.jwt()->>'session_id' and (s.not_after is null or s.not_after>now()) and u.email_confirmed_at is not null and (u.banned_until is null or u.banned_until<=now()));
$$;
revoke all on function dx_private.dx_actor_active() from public,anon,authenticated;
grant execute on function dx_private.dx_actor_active() to authenticated;
create policy own_profile on public.dx_profiles for select to authenticated using(user_id=auth.uid() and dx_private.dx_actor_active());
create function public.dx_save_profile(p_name text,p_quote text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 if p_name is null or char_length(btrim(p_name)) not between 1 and 60 or p_quote is null or char_length(p_quote)>300 then raise exception 'invalid profile' using errcode='22023'; end if;
 insert into public.dx_profiles(user_id,display_name,quote) values(auth.uid(),btrim(p_name),p_quote)
 on conflict(user_id) do update set display_name=excluded.display_name,quote=excluded.quote,updated_at=now();
end $$;
revoke all on function public.dx_save_profile(text,text) from public,anon,authenticated;
grant execute on function public.dx_save_profile(text,text) to authenticated;
-- Restrictive guard applies even if a future permissive policy is added.
create policy active_profile_guard on public.dx_profiles as restrictive for select to authenticated using(dx_private.dx_actor_active());

alter function public.dx_publish_home(jsonb,bigint) rename to dx_publish_home_internal;
alter function public.dx_publish_home_internal(jsonb,bigint) set schema dx_private;
revoke all on function dx_private.dx_publish_home_internal(jsonb,bigint) from public,anon,authenticated;
create function public.dx_publish_home(p_payload jsonb,p_expected_revision bigint) returns bigint language plpgsql security definer set search_path='' as $$
begin
 if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return dx_private.dx_publish_home_internal(p_payload,p_expected_revision);
end $$;
revoke all on function public.dx_publish_home(jsonb,bigint) from public,anon,authenticated;
grant execute on function public.dx_publish_home(jsonb,bigint) to authenticated;
commit;
