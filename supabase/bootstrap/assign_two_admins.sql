-- ONE-TIME OPERATOR ACTION. Run as postgres in the Supabase SQL Editor only
-- after both intended Admin accounts have registered and confirmed their email.
-- Replace BOTH placeholder email values. Never place passwords or service-role keys here.
begin;
do $$
declare
  v_admin_one_email text := lower(btrim('REPLACE_WITH_FIRST_ADMIN_EMAIL'));
  v_admin_two_email text := lower(btrim('REPLACE_WITH_SECOND_ADMIN_EMAIL'));
  v_admin_one uuid;
  v_admin_two uuid;
  v_slots integer;
begin
  if v_admin_one_email like 'replace_with_%' or v_admin_two_email like 'replace_with_%'
    or v_admin_one_email !~ '^\S+@\S+\.\S+$' or v_admin_two_email !~ '^\S+@\S+\.\S+$'
    or v_admin_one_email=v_admin_two_email then
    raise exception 'Replace the two distinct Admin email placeholders before running this script.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('dx:admin-bootstrap:v1',0));

  select u.id into v_admin_one from auth.users u
  where pg_catalog.lower(u.email)=v_admin_one_email
    and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until<=now());
  select u.id into v_admin_two from auth.users u
  where pg_catalog.lower(u.email)=v_admin_two_email
    and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until<=now());

  if v_admin_one is null or v_admin_two is null or v_admin_one=v_admin_two then
    raise exception 'Both distinct accounts must exist, be email-confirmed and not banned.';
  end if;

  select pg_catalog.count(*)::integer into v_slots from dx_private.admin_slots;
  if v_slots=0 then
    insert into dx_private.admin_slots(slot,user_id) values (1,v_admin_one),(2,v_admin_two);
  elsif v_slots=2
    and exists(select 1 from dx_private.admin_slots where slot=1 and user_id=v_admin_one)
    and exists(select 1 from dx_private.admin_slots where slot=2 and user_id=v_admin_two) then
    raise notice 'The exact two Admin seats are already provisioned; no change made.';
  else
    raise exception 'Admin seats are already populated differently. Stop and perform a reviewed operator migration; this bootstrap never overwrites existing seats.';
  end if;
end;
$$;
commit;

-- Verify without exposing email addresses:
select jsonb_build_object(
  'admin_slots',count(*)=2,
  'slot_1_assigned',bool_or(slot=1),
  'slot_2_assigned',bool_or(slot=2)
) as verification
from dx_private.admin_slots;
