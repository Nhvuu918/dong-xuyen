-- Remove the read-cursor integrity constraint and restore the alpha.38 readiness implementation.
begin;

drop function public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_v38() set schema public;
alter function public.dx_platform_release_status_v38() rename to dx_platform_release_status;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;

alter table public.dx_conversation_members
  drop constraint dx_conversation_members_read_cursor_fk;
drop index public.dx_messages_conversation_id_id_uidx;

commit;
