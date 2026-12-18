begin;
create function public.dx_is_admin() returns boolean language sql stable security definer set search_path='' as $$
 select dx_private.dx_actor_active() and exists(select 1 from dx_private.admin_slots where user_id=auth.uid());
$$;
revoke all on function public.dx_is_admin() from public,anon,authenticated;
grant execute on function public.dx_is_admin() to authenticated;
commit;
