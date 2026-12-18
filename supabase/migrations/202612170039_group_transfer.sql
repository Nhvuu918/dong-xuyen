begin;
create function public.dx_transfer_group_owner(p_conversation_id uuid,p_successor uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=auth.uid();
begin
 if not dx_private.dx_actor_active() or p_successor is null or p_successor=v_actor
 then raise exception 'forbidden' using errcode='42501'; end if;
 -- Match leave and removal lock order. Recheck both seats after acquiring the room.
 perform 1 from public.dx_conversations where id=p_conversation_id and kind='group' and archived_at is null for update;
 if not found then return false; end if;
 perform 1 from public.dx_conversation_members where conversation_id=p_conversation_id
   and user_id=v_actor and left_at is null and role='owner' for update;
 if not found then raise exception 'owner required' using errcode='42501'; end if;
 perform 1 from public.dx_conversation_members where conversation_id=p_conversation_id
   and user_id=p_successor and left_at is null and role in ('member','admin') for update;
 if not found then return false; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
  'dx:block:'||least(v_actor,p_successor)::text||':'||greatest(v_actor,p_successor)::text,0));
 if not dx_private.dx_user_is_active(p_successor) or dx_private.dx_are_blocked(v_actor,p_successor)
 then return false; end if;
 update public.dx_conversation_members set role='admin' where conversation_id=p_conversation_id and user_id=v_actor;
 update public.dx_conversation_members set role='owner' where conversation_id=p_conversation_id and user_id=p_successor;
 return true;
end $$;
revoke all on function public.dx_transfer_group_owner(uuid,uuid) from public,anon,authenticated;
grant execute on function public.dx_transfer_group_owner(uuid,uuid) to authenticated;

create or replace function public.dx_set_group_member_role(p_conversation_id uuid,p_user_id uuid,p_role text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or not dx_private.dx_actor_active() or p_role is null or p_role not in ('admin','member') or p_user_id=auth.uid() then
    raise exception 'invalid role change' using errcode='42501';
  end if;
  perform 1 from public.dx_conversations where id=p_conversation_id and kind='group' and archived_at is null for update;
  if not found then return false; end if;
  update public.dx_conversation_members m set role=p_role
  where m.conversation_id=p_conversation_id and m.user_id=p_user_id and m.left_at is null and m.role<>'owner'
    and exists(select 1 from public.dx_conversations c where c.id=p_conversation_id and c.kind='group')
    and exists(select 1 from public.dx_conversation_members actor where actor.conversation_id=p_conversation_id and actor.user_id=auth.uid() and actor.left_at is null and actor.role='owner');
  return found;
end $$;
alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v52;
revoke all on function dx_private.dx_platform_release_status_v52() from public,anon,authenticated;
create function public.dx_platform_release_status() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s jsonb:=dx_private.dx_platform_release_status_v52(); ok boolean;
begin
 ok:=has_function_privilege('authenticated','public.dx_transfer_group_owner(uuid,uuid)','EXECUTE')
  and not has_function_privilege('anon','public.dx_transfer_group_owner(uuid,uuid)','EXECUTE')
  and (select strpos(lower(prosrc),'for update')>0 from pg_catalog.pg_proc where oid='public.dx_set_group_member_role(uuid,uuid,text)'::regprocedure);
 s:=jsonb_set(s,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.52'::text));
 s:=jsonb_set(s,'{migration_level}',pg_catalog.to_jsonb(39));
 s:=jsonb_set(s,'{checks,group_transfer}',to_jsonb(ok));
 return jsonb_set(s,'{ready}',to_jsonb(ok and coalesce((s->>'ready')::boolean,false)));
end $$;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
commit;
