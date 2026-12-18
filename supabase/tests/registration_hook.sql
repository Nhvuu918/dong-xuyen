-- Exercise the provider contract without creating an account or sending email.
begin;
do $$
begin
  if has_function_privilege('anon','public.dx_before_user_created(jsonb)','EXECUTE')
    or has_function_privilege('authenticated','public.dx_before_user_created(jsonb)','EXECUTE')
    or has_function_privilege('service_role','public.dx_before_user_created(jsonb)','EXECUTE')
    or (select prosecdef from pg_catalog.pg_proc
        where oid='public.dx_before_user_created(jsonb)'::regprocedure) then
    raise exception 'registration hook must run only as the Auth invoker';
  end if;
end $$;
set local role supabase_auth_admin;
do $$
declare
  address text;
begin
  if public.dx_before_user_created('{"user":{"email":"a.b+dx@GMAIL.COM"}}') is distinct from '{}'::jsonb then
    raise exception 'Gmail address rejected';
  end if;
  foreach address in array array[null,'','@gmail.com','a@other.org','a@@gmail.com','a@gmail.com.example',
    'a@sub.gmail.com','x y@gmail.com',E'x\n@gmail.com',repeat('a',245)||'@gmail.com'] loop
    if (public.dx_before_user_created(jsonb_build_object('user',jsonb_build_object('email',address)))
        #>> '{error,http_code}') is distinct from '403' then
      raise exception 'invalid registration permitted';
    end if;
  end loop;
  if (public.dx_before_user_created('{}') #>> '{error,http_code}') is distinct from '403' then
    raise exception 'missing user permitted';
  end if;
end $$;
rollback;
