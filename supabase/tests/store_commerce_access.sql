-- Structural access checks for migration 011. Run after 001-011 on disposable V3.
do $$
declare v_table text; v_tables text[]:=array[
 'dx_coin_ledger','dx_store_categories','dx_store_seller_profiles','dx_store_products','dx_store_cart_items',
 'dx_store_promotions','dx_store_orders','dx_store_order_items','dx_store_entitlements',
 'dx_store_promotion_redemptions','dx_store_coin_transfers'
];
begin
 foreach v_table in array v_tables loop
   if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
     where n.nspname='public' and c.relname=v_table and c.relkind='r' and c.relrowsecurity and c.relforcerowsecurity) then
     raise exception 'RLS/ FORCE RLS missing on %',v_table;
   end if;
   if has_table_privilege('anon','public.'||v_table,'SELECT') or has_table_privilege('authenticated','public.'||v_table,'INSERT')
     or has_table_privilege('authenticated','public.'||v_table,'UPDATE') or has_table_privilege('authenticated','public.'||v_table,'DELETE') then
     raise exception 'unexpected direct table privilege on %',v_table;
   end if;
 end loop;
 if not exists(select 1 from pg_trigger where tgname='dx_wallet_ledger_insert_update' and not tgisinternal) then
   raise exception 'wallet ledger trigger missing';
 end if;
 if not has_function_privilege('anon','public.dx_store_catalog_list(text)','EXECUTE') then
   raise exception 'public catalog RPC must be available to anon';
 end if;
 if has_function_privilege('anon','public.dx_store_checkout(uuid,uuid,text)','EXECUTE')
   or has_function_privilege('authenticated','public.dx_store_checkout(uuid,uuid,text)','EXECUTE') then
   raise exception 'legacy checkout RPC must remain revoked';
 end if;
 if has_function_privilege('anon','public.dx_store_checkout(uuid,uuid,text,jsonb,integer,integer)','EXECUTE')
   or not has_function_privilege('authenticated','public.dx_store_checkout(uuid,uuid,text,jsonb,integer,integer)','EXECUTE') then
   raise exception 'checkout RPC grants are invalid';
 end if;
 if has_function_privilege('anon','public.dx_store_coin_transfer(uuid,integer,text,uuid)','EXECUTE')
   or not has_function_privilege('authenticated','public.dx_store_coin_transfer(uuid,integer,text,uuid)','EXECUTE') then
   raise exception 'coin transfer RPC grants are invalid';
 end if;
 if (select count(*) from public.dx_store_products where seller_id is null and status='active')<4 then
   raise exception 'platform seed products missing';
 end if;
end $$;

select 'Store commerce structural access checks passed' as result;
