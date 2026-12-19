-- Disposable DB only. Exercise the SELECT policies used for Postgres Changes.
-- This does not establish delivery or disconnect behavior on a live socket.
\set ON_ERROR_STOP on
begin;

do $$
declare
  rel regclass;
  fn regprocedure;
begin
  foreach rel in array array['public.dx_messages'::regclass, 'public.dx_notifications'::regclass] loop
    if not exists (
      select from pg_catalog.pg_class c
      join pg_catalog.pg_publication_tables p on p.tablename=c.relname
      where c.oid=rel and c.relrowsecurity and c.relforcerowsecurity
        and p.schemaname='public' and p.pubname='supabase_realtime'
    ) or not has_table_privilege('authenticated',rel,'SELECT')
      or has_table_privilege('authenticated',rel,'INSERT,UPDATE,DELETE,TRUNCATE')
      or has_table_privilege('anon',rel,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    then raise exception 'unexpected Realtime access on %',rel; end if;
  end loop;

  foreach rel in array array['dx_private.admin_slots'::regclass, 'dx_private.member_controls'::regclass,
                              'dx_private.dx_notification_preferences'::regclass] loop
    if has_table_privilege('authenticated',rel,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
      or has_table_privilege('anon',rel,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    then raise exception 'direct client grant on %',rel; end if;
  end loop;

  foreach fn in array array[
    'dx_private.dx_actor_active()'::regprocedure,
    'dx_private.dx_is_conversation_member(uuid)'::regprocedure,
    'public.dx_session_active()'::regprocedure,
    'public.dx_is_admin()'::regprocedure,
    'public.dx_admin_moderate(uuid,integer,text,text,uuid)'::regprocedure,
    'public.dx_list_messages(uuid,timestamptz,integer)'::regprocedure,
    'public.dx_notification_center_search(text,boolean,date,date,integer,timestamptz,uuid)'::regprocedure,
    'public.dx_mark_notification_read(uuid)'::regprocedure
  ] loop
    if not exists (select from pg_catalog.pg_proc p where p.oid=fn and p.prosecdef
                    and p.proconfig @> array['search_path=""'])
      or not has_function_privilege('authenticated',fn,'EXECUTE')
      or has_function_privilege('anon',fn,'EXECUTE')
    then raise exception 'invalid definer or grants on %',fn; end if;
  end loop;
end $$;

do $$
declare
  admin_a uuid:=gen_random_uuid(); admin_b uuid:=gen_random_uuid();
  member_id uuid:=gen_random_uuid(); peer_id uuid:=gen_random_uuid();
  actor uuid; sid uuid; claims jsonb:='{}';
  dm uuid; other_dm uuid; msg uuid; other_msg uuid; notice uuid; other_notice uuid;
  phase text; revision integer:=0; peer_cursor uuid;
begin
  foreach actor in array array[admin_a,admin_b,member_id,peer_id] loop
    sid:=gen_random_uuid();
    insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data)
      values(actor,'qa-'||actor||'@example.invalid',now(),'{}');
    insert into auth.sessions(id,user_id,created_at,not_after)
      values(sid,actor,now()-interval '1 minute',now()+interval '1 hour');
    claims:=claims || jsonb_build_object(actor,jsonb_build_object('sub',actor,'session_id',sid,'role','authenticated'));
  end loop;
  insert into dx_private.admin_slots(slot,user_id) values(1,admin_a),(2,admin_b)
    on conflict(slot) do update set user_id=excluded.user_id;

  -- Generate two disjoint DMs and their actual notifications through the application RPCs.
  set local role authenticated;
  perform set_config('request.jwt.claims',claims->>peer_id::text,true);
  dm:=public.dx_start_direct(member_id);
  msg:=public.dx_send_message_idempotent(dm,'Private QA message',null,gen_random_uuid());
  perform set_config('request.jwt.claims',claims->>admin_a::text,true);
  other_dm:=public.dx_start_direct(admin_b);
  other_msg:=public.dx_send_message_idempotent(other_dm,'Other QA message',null,gen_random_uuid());
  reset role;
  select id into strict notice from public.dx_notifications
    where user_id=member_id and kind='message' and payload->>'message_id'=msg::text;
  select id into strict other_notice from public.dx_notifications
    where user_id=admin_b and kind='message' and payload->>'message_id'=other_msg::text;

  set local role authenticated;
  foreach actor in array array[admin_a,admin_b] loop
    perform set_config('request.jwt.claims',claims->>actor::text,true);
    if public.dx_is_admin() is not true
      or not exists(select from public.dx_messages where id=other_msg)
      or exists(select from public.dx_messages where id=msg)
      or exists(select from public.dx_notifications where id=notice)
      or exists(select from public.dx_notifications where id=other_notice) <> (actor=admin_b)
      or public.dx_mark_notification_read(notice) is not false
    then raise exception 'Admin role or private row isolation failed'; end if;
    begin
      perform public.dx_read_through(dm,msg);
      raise exception 'inactive session acknowledged DM after %',phase;
    exception when insufficient_privilege then null; end;
    begin
      perform public.dx_list_messages(dm);
      raise exception 'Admin accessed unrelated DM';
    exception when insufficient_privilege then null; end;
  end loop;

  perform set_config('request.jwt.claims',claims->>member_id::text,true);
  if public.dx_is_admin() is not false or public.dx_session_active() is not true
    or not exists(select from public.dx_messages where id=msg)
    or exists(select from public.dx_messages where id=other_msg)
    or not exists(select from public.dx_notifications where id=notice and read_at is null)
    or exists(select from public.dx_notifications where id=other_notice)
    or public.dx_mark_notification_read(other_notice) is not false
    or not exists(select from public.dx_list_messages(dm) where id=msg)
    or public.dx_notification_center_search('messages')->'items'->0->>'id' is distinct from notice::text
  then raise exception 'member DM or notification isolation failed'; end if;
  reset role;

  select last_read_message_id into strict peer_cursor from public.dx_conversation_members
    where user_id=peer_id and conversation_id=dm;
  set local role authenticated;
  perform public.dx_read_through(dm,msg);
  begin
    perform public.dx_read_through(other_dm,other_msg);
    raise exception 'outsider set receipt';
  exception when insufficient_privilege then null; end;
  reset role;
  if not exists(select from public.dx_conversation_members where user_id=member_id
      and conversation_id=dm and last_read_message_id=msg)
    or exists(select from public.dx_conversation_members where user_id=peer_id
      and conversation_id=dm and last_read_message_id is distinct from peer_cursor)
  then raise exception 'read receipt did not isolate the caller'; end if;

  -- Keep the same memberships and rows throughout, changing only session eligibility.
  foreach phase in array array['unverified','expired','lock','unlock','revoke'] loop
    if phase='unverified' then
      update auth.users set email_confirmed_at=null where id=member_id;
    elsif phase='expired' then
      update auth.users set email_confirmed_at=now() where id=member_id;
      update auth.sessions set not_after=now()-interval '1 second' where user_id=member_id;
    else
      if phase='lock' then
        update auth.sessions set not_after=now()+interval '1 hour' where user_id=member_id;
      elsif phase='revoke' then
        -- A fresh login must recover access after unlock, unlike the original claims.
        perform pg_sleep(0.002);
        sid:=gen_random_uuid();
        insert into auth.sessions(id,user_id,created_at,not_after)
          values(sid,member_id,clock_timestamp(),now()+interval '1 hour');
        claims:=jsonb_set(claims,array[member_id::text,'session_id'],to_jsonb(sid));
      end if;
      set local role authenticated;
      perform set_config('request.jwt.claims',claims->>member_id::text,true);
      if phase<>'unlock' and (public.dx_session_active() is not true
        or not exists(select from public.dx_messages where id=msg)
        or not exists(select from public.dx_notifications where id=notice and read_at is null))
      then raise exception 'positive access check failed before %',phase; end if;
      actor:=case when phase='lock' then admin_a else admin_b end;
      perform set_config('request.jwt.claims',claims->>actor::text,true);
      if public.dx_admin_moderate(member_id,revision,phase,'QA Realtime',null) is distinct from revision+1
      then raise exception 'unexpected revision after %',phase; end if;
      revision:=revision+1;
      reset role;
    end if;

    set local role authenticated;
    perform set_config('request.jwt.claims',claims->>member_id::text,true);
    if public.dx_session_active() is not false
      or exists(select from public.dx_messages)
      or exists(select from public.dx_notifications)
    then raise exception 'inactive session retained Realtime row access after %',phase; end if;
    begin
      perform public.dx_read_through(dm,msg);
      raise exception 'inactive session acknowledged DM after %',phase;
    exception when insufficient_privilege then null; end;
    begin
      perform public.dx_list_messages(dm);
      raise exception 'inactive session read DM after %',phase;
    exception when insufficient_privilege then null; end;
    begin
      perform public.dx_notification_center_search();
      raise exception 'inactive session read notification center after %',phase;
    exception when insufficient_privilege then null; end;
    begin
      perform public.dx_mark_notification_read(notice);
      raise exception 'inactive session marked notification after %',phase;
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;

  -- A retained Studio seat is never a substitute for an active session.
  foreach actor in array array[admin_a,admin_b] loop
    perform set_config('request.jwt.claims',claims->>actor::text,true);
    set local role authenticated;
    if not exists(select from public.dx_admin_members(member_id::text,null,null,false))
      then raise exception 'active Admin denied'; end if;
    reset role;
    if actor=admin_a then
      update auth.sessions set not_after=now()-interval '1 second' where user_id=actor;
    else
      insert into dx_private.member_controls(user_id,revoked_before) values(actor,clock_timestamp());
    end if;
    set local role authenticated;
    if public.dx_is_admin() is not false then raise exception 'inactive seat authorized'; end if;
    begin
      perform public.dx_admin_members(null,null,null,false);
      raise exception 'inactive seat listed members';
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;
end $$;
rollback;
