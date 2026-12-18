-- Roll back Iteration 45 after deploying application release 3.0.0-alpha.43 first.
-- Restores the Iteration 44 Coin transfer and readiness contract; existing ledger rows are preserved.
begin;

drop trigger if exists dx_coin_ledger_no_truncate on public.dx_coin_ledger;
drop trigger if exists dx_coin_ledger_no_mutation on public.dx_coin_ledger;
drop function if exists dx_private.dx_coin_ledger_reject_mutation();

create or replace function public.dx_store_coin_transfer(p_recipient uuid,p_amount integer,p_note text,p_idempotency_key uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_user uuid:=auth.uid(); v_id uuid; v_balance bigint; v_sent bigint;
begin
 if v_user is null or not dx_private.dx_actor_active() or p_recipient is null or p_recipient=v_user or p_idempotency_key is null
   or p_amount is null or p_amount not between 1 and 100 or p_note is null or char_length(p_note)>120 then
   raise exception 'invalid transfer' using errcode='22023';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_user::text||':coin-gift',0));
 select id into v_id from public.dx_store_coin_transfers where sender_id=v_user and idempotency_key=p_idempotency_key;
 if found then
   if not exists(select 1 from public.dx_store_coin_transfers t where t.id=v_id
     and t.recipient_id=p_recipient and t.amount_coins=p_amount and t.note=btrim(p_note)) then
     raise exception 'transfer key conflict' using errcode='22023';
   end if;
   return v_id;
 end if;
 if not dx_private.dx_user_is_active(p_recipient) or dx_private.dx_are_blocked(v_user,p_recipient)
   or not exists(select 1 from public.dx_friendships f where f.user_low=least(v_user,p_recipient) and f.user_high=greatest(v_user,p_recipient) and f.status='accepted') then
   raise exception 'recipient unavailable' using errcode='42501';
 end if;
 select coalesce(sum(amount_coins),0) into v_sent from public.dx_store_coin_transfers where sender_id=v_user and created_at>=date_trunc('day',now() at time zone 'utc') at time zone 'utc';
 if v_sent+p_amount>300 then raise exception 'daily gift limit' using errcode='54000'; end if;
 insert into public.dx_game_wallets(user_id) select u from unnest(array[v_user,p_recipient]) u order by u on conflict(user_id) do nothing;
 perform 1 from public.dx_game_wallets where user_id in (v_user,p_recipient) order by user_id for update;
 select coins into v_balance from public.dx_game_wallets where user_id=v_user;
 if v_balance<p_amount then raise exception 'insufficient coins' using errcode='P0001'; end if;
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

-- Restore the exact Iteration 44 public readiness wrapper retained in dx_private.
drop function public.dx_platform_release_status();
alter function dx_private.dx_platform_release_status_v44() rename to dx_platform_release_status;
alter function dx_private.dx_platform_release_status() set schema public;
revoke all on function public.dx_platform_release_status() from public,anon,authenticated;
grant execute on function public.dx_platform_release_status() to anon,authenticated;

commit;
