-- Iteration 45: serialize Coin gifts with block/unblock and make the wallet ledger append-only.
-- Lock order: sender gift lock -> stable user-pair block lock -> wallet rows in UUID order.
begin;

create or replace function public.dx_store_coin_transfer(p_recipient uuid,p_amount integer,p_note text,p_idempotency_key uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_id uuid; v_balance bigint; v_sent bigint;
begin
 if v_user is null or not dx_private.dx_actor_active() or p_recipient is null or p_recipient=v_user or p_idempotency_key is null
   or p_amount is null or p_amount not between 1 and 100 or p_note is null or char_length(p_note)>120 then
   raise exception 'invalid transfer' using errcode='22023';
 end if;

 -- Serialize all gifts from this sender. This also protects the UTC daily cap.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text||':coin-gift',0));

 -- A committed retry returns the original result even if the relationship changed later.
 select id into v_id from public.dx_store_coin_transfers where sender_id=v_user and idempotency_key=p_idempotency_key;
 if found then
   if not exists(select 1 from public.dx_store_coin_transfers t where t.id=v_id
     and t.recipient_id=p_recipient and t.amount_coins=p_amount and t.note=btrim(p_note)) then
     raise exception 'transfer key conflict' using errcode='22023';
   end if;
   return v_id;
 end if;

 -- Linearize a new gift against the exact same block/unblock lock used by community actions.
 perform pg_catalog.pg_advisory_xact_lock(
   pg_catalog.hashtextextended(
     'dx:block:'||least(v_user,p_recipient)::text||':'||greatest(v_user,p_recipient)::text,0
   )
 );
 if not dx_private.dx_user_is_active(p_recipient) or dx_private.dx_are_blocked(v_user,p_recipient)
   or not exists(select 1 from public.dx_friendships f where f.user_low=least(v_user,p_recipient)
     and f.user_high=greatest(v_user,p_recipient) and f.status='accepted') then
   raise exception 'recipient unavailable' using errcode='42501';
 end if;

 -- The sender lock is held before reading the daily aggregate, so concurrent gifts
 -- cannot both pass the 300-Coin UTC-day limit using the same stale total.
 select coalesce(sum(amount_coins),0) into v_sent
 from public.dx_store_coin_transfers
 where sender_id=v_user
   and created_at >= date_trunc('day',now() at time zone 'utc') at time zone 'utc';
 if v_sent+p_amount>300 then raise exception 'daily gift limit' using errcode='54000'; end if;

 insert into public.dx_game_wallets(user_id)
 select u from unnest(array[v_user,p_recipient]) u order by u
 on conflict(user_id) do nothing;
 perform 1 from public.dx_game_wallets where user_id in (v_user,p_recipient) order by user_id for update;
 select coins into v_balance from public.dx_game_wallets where user_id=v_user;
 if coalesce(v_balance,0)<p_amount then raise exception 'insufficient coins' using errcode='P0001'; end if;

 insert into public.dx_store_coin_transfers(sender_id,recipient_id,amount_coins,note,idempotency_key)
 values(v_user,p_recipient,p_amount,btrim(p_note),p_idempotency_key) returning id into v_id;
 perform set_config('app.dx_wallet_entry_type','coin_gift_sent',true);
 perform set_config('app.dx_wallet_source_type','coin_transfer',true);
 perform set_config('app.dx_wallet_source_id',v_id::text,true);
 update public.dx_game_wallets set coins=coins-p_amount,updated_at=now() where user_id=v_user;
 perform set_config('app.dx_wallet_entry_type','coin_gift_received',true);
 update public.dx_game_wallets set coins=coins+p_amount,updated_at=now() where user_id=p_recipient;
 return v_id;
end $$;
revoke all on function public.dx_store_coin_transfer(uuid,integer,text,uuid) from public,anon,authenticated;
grant execute on function public.dx_store_coin_transfer(uuid,integer,text,uuid) to authenticated;

-- Wallet ledger rows are audit evidence: reject row mutation and table truncation.
create or replace function dx_private.dx_coin_ledger_reject_mutation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 raise exception 'coin ledger is append-only' using errcode='55000';
end $$;
revoke all on function dx_private.dx_coin_ledger_reject_mutation() from public,anon,authenticated;

create trigger dx_coin_ledger_no_mutation
before update or delete on public.dx_coin_ledger
for each row execute function dx_private.dx_coin_ledger_reject_mutation();

create trigger dx_coin_ledger_no_truncate
before truncate on public.dx_coin_ledger
for each statement execute function dx_private.dx_coin_ledger_reject_mutation();

-- Preserve Iteration 44 readiness and add fail-closed economy integrity checks.
alter function public.dx_platform_release_status() set schema dx_private;
alter function dx_private.dx_platform_release_status() rename to dx_platform_release_status_v44;
revoke all on function dx_private.dx_platform_release_status_v44() from public,anon,authenticated;

create or replace function public.dx_platform_release_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_status jsonb;
  v_transfer_source text;
  v_pair_lock_ok boolean;
  v_ledger_row_guard_ok boolean;
  v_ledger_truncate_guard_ok boolean;
  v_ledger_append_only_ok boolean;
  v_economy_ok boolean;
  v_ready boolean;
begin
  v_status := dx_private.dx_platform_release_status_v44();

  select pg_catalog.lower(p.prosrc) into v_transfer_source
  from pg_catalog.pg_proc p
  where p.oid='public.dx_store_coin_transfer(uuid,integer,text,uuid)'::regprocedure;

  v_pair_lock_ok :=
    coalesce(position('pg_advisory_xact_lock' in v_transfer_source)>0,false)
    and coalesce(position('dx:block:' in v_transfer_source)>0,false)
    and coalesce(position('dx:block:' in v_transfer_source)<position('dx_are_blocked' in v_transfer_source),false);

  select exists(
    select 1 from pg_catalog.pg_trigger t
    where t.tgrelid='public.dx_coin_ledger'::regclass
      and t.tgname='dx_coin_ledger_no_mutation'
      and not t.tgisinternal and t.tgenabled<>'D'
  ) into v_ledger_row_guard_ok;
  select exists(
    select 1 from pg_catalog.pg_trigger t
    where t.tgrelid='public.dx_coin_ledger'::regclass
      and t.tgname='dx_coin_ledger_no_truncate'
      and not t.tgisinternal and t.tgenabled<>'D'
  ) into v_ledger_truncate_guard_ok;
  v_ledger_append_only_ok := v_ledger_row_guard_ok and v_ledger_truncate_guard_ok;
  v_economy_ok := v_pair_lock_ok and v_ledger_append_only_ok;
  v_ready := coalesce((v_status->>'ready')::boolean,false) and v_economy_ok;

  v_status := pg_catalog.jsonb_set(v_status,'{version}',pg_catalog.to_jsonb('3.0.0-alpha.44'::text),true);
  v_status := pg_catalog.jsonb_set(v_status,'{migration_level}',pg_catalog.to_jsonb(31),true);
  v_status := pg_catalog.jsonb_set(v_status,'{ready}',pg_catalog.to_jsonb(v_ready),true);
  v_status := pg_catalog.jsonb_set(v_status,'{checks,coin_transfer_block_locking}',pg_catalog.to_jsonb(v_pair_lock_ok),true);
  v_status := pg_catalog.jsonb_set(v_status,'{checks,coin_ledger_append_only}',pg_catalog.to_jsonb(v_ledger_append_only_ok),true);
  return v_status;
end;
$$;

revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;
comment on function public.dx_platform_release_status() is
  'Returns sanitized release readiness, including serialized Coin gifts and append-only wallet audit ledger integrity.';

commit;
