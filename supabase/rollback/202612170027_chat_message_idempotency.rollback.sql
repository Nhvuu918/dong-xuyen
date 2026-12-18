-- Roll back Iteration 41 after deploying the alpha.39 application first.
-- This removes the retry key metadata and restores the alpha.39 readiness contract.
begin;

drop function if exists public.dx_send_message_idempotent(uuid,text,uuid,uuid);
grant execute on function public.dx_send_message(uuid,text,uuid) to authenticated;
drop function if exists public.dx_platform_release_status();

alter function dx_private.dx_platform_release_status_v39()
  rename to dx_platform_release_status;
alter function dx_private.dx_platform_release_status()
  set schema public;
grant execute on function public.dx_platform_release_status() to anon,authenticated;

drop index if exists public.dx_messages_sender_client_message_uidx;
alter table public.dx_messages drop column if exists client_message_id;

commit;
