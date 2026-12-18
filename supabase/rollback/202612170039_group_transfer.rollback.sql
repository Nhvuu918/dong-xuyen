begin;
drop function public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_v52() rename to dx_platform_release_status;
alter function dx_private.dx_platform_release_status() set schema public;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
drop function public.dx_transfer_group_owner(uuid,uuid);
create or replace function public.dx_set_group_member_role(p_conversation_id uuid,p_user_id uuid,p_role text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() or p_role is null or p_role not in ('admin','member') or p_user_id=auth.uid() then
    raise exception 'invalid role change' using errcode='42501';
  end if;
  update public.dx_conversation_members m set role=p_role
  where m.conversation_id=p_conversation_id and m.user_id=p_user_id and m.left_at is null and m.role<>'owner'
    and exists(select 1 from public.dx_conversations c where c.id=p_conversation_id and c.kind='group')
    and exists(select 1 from public.dx_conversation_members actor where actor.conversation_id=p_conversation_id and actor.user_id=auth.uid() and actor.left_at is null and actor.role='owner');
  return found;
end $$;
commit;
