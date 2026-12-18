import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const migration = readFileSync(new URL('../supabase/migrations/202612170011_commerce_virtual_economy.sql', import.meta.url), 'utf8');
const rollback = readFileSync(new URL('../supabase/rollback/202612170011_commerce_virtual_economy.rollback.sql', import.meta.url), 'utf8');
const actions = readFileSync(new URL('../app/store/actions.ts', import.meta.url), 'utf8');
const storePage = readFileSync(new URL('../app/store/page.tsx', import.meta.url), 'utf8');
const walletPage = readFileSync(new URL('../app/store/wallet/page.tsx', import.meta.url), 'utf8');
const sellerPage = readFileSync(new URL('../app/store/seller/page.tsx', import.meta.url), 'utf8');
const adminPage = readFileSync(new URL('../app/studio/store/page.tsx', import.meta.url), 'utf8');

test('commerce tables are forced-RLS and direct client writes are revoked', () => {
  for (const table of ['dx_coin_ledger','dx_store_categories','dx_store_seller_profiles','dx_store_products','dx_store_cart_items','dx_store_promotions','dx_store_orders','dx_store_order_items','dx_store_entitlements','dx_store_promotion_redemptions','dx_store_coin_transfers']) {
    assert.match(migration, new RegExp(`alter table public\\.%I enable row level security`));
    assert.match(migration, new RegExp(`alter table public\\.%I force row level security`));
    assert.match(migration, new RegExp(`'${table}'`));
  }
  assert.match(migration, /revoke all on public\.%I from public,anon,authenticated/);
});

test('wallet changes are captured in an append-only ledger including legacy game rewards', () => {
  assert.match(migration, /create table public\.dx_coin_ledger/);
  assert.match(migration, /create or replace function dx_private\.dx_log_wallet_delta/);
  assert.match(migration, /after insert or update of coins,xp on public\.dx_game_wallets/);
  assert.match(migration, /opening_balance/);
  assert.match(migration, /seller_sale/);
});

test('checkout is idempotent, locks inventory and wallet rows, and debits Coin atomically', () => {
  assert.match(migration, /unique\(buyer_id,idempotency_key\)/);
  assert.match(migration, /pg_advisory_xact_lock/);
  assert.match(migration, /order by p\.id for update of p/);
  assert.match(migration, /order by w\.user_id for update/);
  assert.match(migration, /insufficient coins/);
  assert.match(migration, /insert into public\.dx_store_entitlements/);
  assert.match(migration, /dx_store_equip_item/);
  assert.match(migration, /equipped_theme_product_id/);
  assert.match(migration, /equipped_frame_product_id/);
  assert.match(migration, /delete from public\.dx_store_cart_items/);
});

test('coin gifts require active friendship, block checks and bounded limits', () => {
  assert.match(migration, /dx_private\.dx_are_blocked\(v_user,p_recipient\)/);
  assert.match(migration, /f\.status='accepted'/);
  assert.match(migration, /p_amount not between 1 and 100/);
  assert.match(migration, /v_sent\+p_amount>300/);
  assert.match(migration, /unique\(sender_id,idempotency_key\)/);
});

test('seller products require approved seller and admin review', () => {
  assert.match(migration, /status='approved'/);
  assert.match(migration, /status='pending'/);
  assert.match(migration, /dx_store_admin_product_review/);
  assert.match(migration, /dx_store_admin_product_save/);
  assert.match(migration, /dx_store_admin_seller_review/);
  assert.match(migration, /floor\(\(price_coins-line_discount\)\*0\.90\)/);
  assert.match(migration, /product type is immutable after sale/);
  assert.match(migration, /seller account inactive/);
  assert.match(migration, /v_updated:=found/);
});

test('promotion redemptions enforce active window and per-user limits', () => {
  assert.match(migration, /v_promo\.starts_at/);
  assert.match(migration, /v_promo\.ends_at/);
  assert.match(migration, /v_promo\.per_user_limit/);
  assert.match(migration, /max_redemptions/);
  assert.match(migration, /discount_bps/);
});

test('store actions use authenticated server RPCs and validate IDs and amounts', () => {
  assert.match(actions, /dx_session_active/);
  assert.match(actions, /dx_store_checkout/);
  assert.match(actions, /dx_store_coin_transfer/);
  assert.match(actions, /parseVietnamLocal/);
  assert.match(actions, /isCommunityUuid\(idempotencyKey\)/);
  assert.match(actions, /amount > 100/);
});

test('store UI exposes catalog, wallet ledger, seller application and admin review', () => {
  assert.match(storePage, /dx_store_catalog_list/);
  assert.match(storePage, /dx_store_cart_get/);
  assert.match(walletPage, /dx_store_coin_ledger_get/);
  assert.match(actions, /dx_store_seller_apply/);
  assert.match(adminPage, /dx_store_admin_sellers_list/);
  assert.match(adminPage, /dx_store_admin_products_list/);
  assert.match(actions, /dx_store_admin_product_save/);
});

test('commerce rollback removes migration-owned objects', () => {
  assert.match(rollback, /drop trigger if exists dx_wallet_ledger_insert_update/);
  assert.match(rollback, /drop table if exists public\.dx_store_orders/);
  assert.match(rollback, /drop table if exists public\.dx_coin_ledger/);
});
