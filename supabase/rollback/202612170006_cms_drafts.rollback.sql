-- Rollback for migration 006 only. Run as postgres after taking a database backup.
begin;
create or replace function public.dx_publish_home(p_payload jsonb,p_expected_revision bigint)
returns bigint language plpgsql security definer set search_path='' as $$
begin
 if not dx_private.dx_actor_active() then raise exception 'forbidden' using errcode='42501'; end if;
 return dx_private.dx_publish_home_internal(p_payload,p_expected_revision);
end $$;
revoke all on function public.dx_publish_home(jsonb,bigint) from public,anon,authenticated;
grant execute on function public.dx_publish_home(jsonb,bigint) to authenticated;
drop function if exists public.dx_save_home_draft(jsonb,bigint);
drop function if exists public.dx_get_home_draft();
drop function if exists public.dx_delete_home_draft();
drop table if exists dx_private.cms_drafts;
commit;
