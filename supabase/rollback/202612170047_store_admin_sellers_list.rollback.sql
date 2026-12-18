-- Revert to 046, including the original ambiguous seller-list query.
begin;
drop function public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_v60() rename to dx_platform_release_status;
alter function dx_private.dx_platform_release_status() set schema public;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;

create or replace function public.dx_store_admin_sellers_list()
returns table(user_id uuid,store_name text,description text,status text,applied_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not dx_private.dx_actor_active() or not exists(select 1 from dx_private.admin_slots where user_id=auth.uid()) then raise exception 'forbidden' using errcode='42501'; end if;
 return query select s.user_id,s.store_name,s.description,s.status,s.applied_at from public.dx_store_seller_profiles s order by (s.status='pending') desc,s.applied_at;
end $$;
revoke all on function public.dx_store_admin_sellers_list() from public,anon,authenticated;
grant execute on function public.dx_store_admin_sellers_list() to authenticated;
commit;
