begin;
create or replace function dx_private.dx_platform_release_status_v54() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s jsonb:=dx_private.dx_platform_release_status_v53(); ok boolean;
begin
 select count(*)=3 and bool_and(relrowsecurity and relforcerowsecurity
 and not has_table_privilege('authenticated',oid,'SELECT,INSERT,UPDATE,DELETE')
 and not has_table_privilege('anon',oid,'SELECT,INSERT,UPDATE,DELETE')) into ok
 from pg_catalog.pg_class where relnamespace='dx_private'::regnamespace and relname in ('wall_posts','wall_comments','wall_reactions');
 ok:=ok and (select bool_and(has_function_privilege('authenticated',fn,'execute')
   and not has_function_privilege('anon',fn,'execute')) from unnest(array['public.dx_wall_feed(uuid,bigint)',
   'public.dx_wall_thread(bigint,bigint)','public.dx_wall_write(text,bigint,bigint,text,text,integer,text)']) fn);
 s:=jsonb_set(s,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.53'::text));
 s:=jsonb_set(s,'{migration_level}',pg_catalog.to_jsonb(40));
 s:=jsonb_set(s,'{checks,profile_wall}',to_jsonb(ok));
 return jsonb_set(s,'{ready}',to_jsonb(ok and coalesce((s->>'ready')::boolean,false)));
end $$;
revoke all on function dx_private.dx_platform_release_status_v54() from public,anon,authenticated;
create or replace function dx_private.dx_platform_release_status_v55() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  s jsonb:=dx_private.dx_platform_release_status_v54();
  v_kind_ok boolean;
  v_col_ok boolean;
  v_enqueue_src text;
  v_gate_src text;
  v_search_src text;
  v_write_src text;
  ok boolean;
begin
  select exists(select 1 from pg_catalog.pg_constraint c
    where c.conrelid='public.dx_notifications'::regclass and c.conname='dx_notifications_kind_check'
      and c.convalidated and pg_catalog.pg_get_constraintdef(c.oid) ilike '%wall_comment%'
      and pg_catalog.pg_get_constraintdef(c.oid) ilike '%wall_reaction%') into v_kind_ok;
  select exists(select 1 from pg_catalog.pg_attribute a
    where a.attrelid='dx_private.dx_notification_preferences'::regclass and a.attname='wall_activity'
      and a.atttypid='boolean'::regtype and not a.attisdropped) into v_col_ok;
  select pg_catalog.lower(p.prosrc) into v_enqueue_src from pg_catalog.pg_proc p
    where p.oid='dx_private.dx_notification_enqueue(uuid,uuid,text,uuid,jsonb,text)'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_gate_src from pg_catalog.pg_proc p
    where p.oid='dx_private.dx_notification_preference_gate()'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_search_src from pg_catalog.pg_proc p
    where p.oid='public.dx_notification_center_search(text,boolean,date,date,integer,timestamptz,uuid)'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_write_src from pg_catalog.pg_proc p
    where p.oid='public.dx_wall_write(text,bigint,bigint,text,text,integer,text)'::regprocedure;
  ok:=coalesce(v_kind_ok,false) and coalesce(v_col_ok,false)
    and coalesce(position('wall_comment' in v_enqueue_src)>0,false)
    and coalesce(position('wall_reaction' in v_enqueue_src)>0,false)
    and coalesce(position('wall_activity' in v_gate_src)>0,false)
    and coalesce(position('''wall''' in v_search_src)>0,false)
    and coalesce(position('dx:block:' in v_write_src)>0,false)
    and coalesce(position('dx_notification_enqueue' in v_write_src)>0,false)
    and pg_catalog.has_function_privilege('authenticated','public.dx_wall_write(text,bigint,bigint,text,text,integer,text)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_wall_write(text,bigint,bigint,text,text,integer,text)','EXECUTE');
  s:=pg_catalog.jsonb_set(s,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.54'::text),true);
  s:=pg_catalog.jsonb_set(s,'{migration_level}',pg_catalog.to_jsonb(41),true);
  s:=pg_catalog.jsonb_set(s,'{checks,wall_notifications}',pg_catalog.to_jsonb(ok),true);
  return pg_catalog.jsonb_set(s,'{ready}',pg_catalog.to_jsonb(ok and coalesce((s->>'ready')::boolean,false)),true);
end $$;
revoke all on function dx_private.dx_platform_release_status_v55() from public,anon,authenticated;
create or replace function public.dx_platform_release_status() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  s jsonb:=dx_private.dx_platform_release_status_v58();
  v_send_src text;
  v_resp_src text;
  ok boolean;
begin
  select pg_catalog.lower(p.prosrc) into v_send_src from pg_catalog.pg_proc p
    where p.oid='public.dx_send_friend_request(uuid)'::regprocedure;
  select pg_catalog.lower(p.prosrc) into v_resp_src from pg_catalog.pg_proc p
    where p.oid='public.dx_respond_friend_request(uuid,boolean)'::regprocedure;
  ok:=coalesce(position('dx:block:' in v_send_src)>0,false)
    and coalesce(position('dx_notification_enqueue' in v_send_src)>0,false)
    and coalesce(position('dx:block:' in v_resp_src)>0,false)
    and coalesce(position('dx_notification_enqueue' in v_resp_src)>0,false)
    and pg_catalog.has_function_privilege('authenticated','public.dx_send_friend_request(uuid)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_send_friend_request(uuid)','EXECUTE')
    and pg_catalog.has_function_privilege('authenticated','public.dx_respond_friend_request(uuid,boolean)','EXECUTE')
    and not pg_catalog.has_function_privilege('anon','public.dx_respond_friend_request(uuid,boolean)','EXECUTE');
  s:=pg_catalog.jsonb_set(s,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.59'::text),true);
  s:=pg_catalog.jsonb_set(s,'{migration_level}',pg_catalog.to_jsonb(46),true);
  s:=pg_catalog.jsonb_set(s,'{checks,friend_notification_hardening}',pg_catalog.to_jsonb(ok),true);
  return pg_catalog.jsonb_set(s,'{ready}',pg_catalog.to_jsonb(ok and coalesce((s->>'ready')::boolean,false)),true);
end $$;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
commit;
