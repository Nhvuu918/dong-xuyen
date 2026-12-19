-- Iteration 45 SQL acceptance: Coin gifts serialize with block/unblock and the ledger is append-only.
begin;
do $$
declare
  v_transfer text;
  v_status jsonb;
  v_pair integer;
  v_block_check integer;
begin
  select pg_catalog.lower(p.prosrc) into v_transfer
  from pg_catalog.pg_proc p
  where p.oid='public.dx_store_coin_transfer(uuid,integer,text,uuid)'::regprocedure;
  v_pair:=position('dx:block:' in v_transfer);
  v_block_check:=position('dx_are_blocked' in v_transfer);
  if v_pair=0 or v_block_check=0 or v_pair>=v_block_check
    or position('pg_advisory_xact_lock' in substring(v_transfer from v_pair-180 for 420))=0 then
    raise exception 'Coin transfer is not serialized with block/unblock';
  end if;
  if position('transfer key conflict' in v_transfer)=0
    or position('coin-gift' in v_transfer)=0
    or position('daily gift limit' in v_transfer)=0 then
    raise exception 'Coin transfer idempotency or daily cap contract is missing';
  end if;
  if not exists(select 1 from pg_catalog.pg_trigger where tgrelid='public.dx_coin_ledger'::regclass
    and tgname='dx_coin_ledger_no_mutation' and not tgisinternal and tgenabled<>'D') then
    raise exception 'Coin ledger row mutation guard is missing';
  end if;
  if not exists(select 1 from pg_catalog.pg_trigger where tgrelid='public.dx_coin_ledger'::regclass
    and tgname='dx_coin_ledger_no_truncate' and not tgisinternal and tgenabled<>'D') then
    raise exception 'Coin ledger truncate guard is missing';
  end if;
  if has_function_privilege('anon','public.dx_store_coin_transfer(uuid,integer,text,uuid)','EXECUTE')
    or not has_function_privilege('authenticated','public.dx_store_coin_transfer(uuid,integer,text,uuid)','EXECUTE') then
    raise exception 'Coin transfer RPC grants are invalid';
  end if;
  select public.dx_platform_release_status() into v_status;
  if v_status->>'version' is distinct from '3.0.0-alpha.63'
    or v_status->>'migration_level' is distinct from '50'
    or v_status->'checks'->>'coin_transfer_block_locking' is distinct from 'true'
    or v_status->'checks'->>'coin_ledger_append_only' is distinct from 'true'
    or v_status->'checks'->>'game_completion_serialization' is distinct from 'true' then
    raise exception 'Coin economy readiness contract is incomplete';
  end if;
end $$;
rollback;
select 'Coin economy integrity acceptance passed' as result;
