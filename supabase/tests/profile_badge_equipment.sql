-- Iteration 48 SQL acceptance: badge equipment is entitlement-backed, private and reversible.
begin;
do $$
declare
 v_equip text;
 v_unequip text;
 v_items text;
 v_profile text;
 v_status jsonb;
begin
 if not exists(select 1 from pg_catalog.pg_attribute a where a.attrelid='public.dx_profiles'::regclass
   and a.attname='equipped_badge_product_id' and a.atttypid='uuid'::regtype and not a.attisdropped) then
   raise exception 'profile badge equipment column is missing';
 end if;
 select pg_catalog.lower(p.prosrc) into v_equip from pg_catalog.pg_proc p
   where p.oid='public.dx_store_equip_item(uuid)'::regprocedure;
 select pg_catalog.lower(p.prosrc) into v_items from pg_catalog.pg_proc p
   where p.oid='public.dx_store_my_items()'::regprocedure;
 select pg_catalog.lower(p.prosrc) into v_profile from pg_catalog.pg_proc p
   where p.oid='public.dx_get_member_profile(uuid)'::regprocedure;
 select pg_catalog.lower(p.prosrc) into v_unequip from pg_catalog.pg_proc p
   where p.oid='public.dx_store_unequip_item(text)'::regprocedure;
 if position('badge' in v_equip)=0 or position('dx_store_entitlements' in v_equip)=0
   or position('for share of e' in v_equip)=0 or position('for update' in v_equip)=0 then
   raise exception 'badge equip RPC is not entitlement-backed and serialized';
 end if;
 if position('p_product_type is null' in v_unequip)=0 then
   raise exception 'unequip RPC must reject a null equipment slot';
 end if;
 if position('equipped_badge_product_id' in v_items)=0 then raise exception 'inventory does not mark equipped badges'; end if;
 if position('equipped_badge_title' in v_profile)=0 or position('dx_store_entitlements' in v_profile)=0
   or position('dx_are_blocked' in v_profile)=0 then raise exception 'member profile badge visibility is not entitlement/privacy guarded'; end if;
 if not has_function_privilege('authenticated','public.dx_store_unequip_item(text)','EXECUTE')
   or has_function_privilege('anon','public.dx_store_unequip_item(text)','EXECUTE') then
   raise exception 'unequip RPC grants are invalid';
 end if;
 select public.dx_platform_release_status() into v_status;
 if v_status->>'version' is distinct from '3.0.0-alpha.60'
   or v_status->>'migration_level' is distinct from '47'
   or v_status->'checks'->>'store_badge_equipment' is distinct from 'true' then
   raise exception 'store badge equipment readiness contract failed';
 end if;
end $$;
rollback;
select 'Profile badge equipment acceptance passed' as result;
