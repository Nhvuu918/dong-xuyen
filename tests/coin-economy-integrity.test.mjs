import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Coin gifts share the block/unblock pair lock before authorizing a new transfer', async () => {
  const migration = await read('../supabase/migrations/202612170031_coin_economy_integrity.sql');
  const start = migration.indexOf('create or replace function public.dx_store_coin_transfer');
  const end = migration.indexOf('$$;', start);
  const body = migration.slice(start, end + 3).toLowerCase();
  assert.ok(body.indexOf("'dx:block:'") > body.indexOf("':coin-gift'"));
  assert.ok(body.indexOf("'dx:block:'") < body.indexOf('dx_are_blocked'));
  assert.ok(body.indexOf('dx_are_blocked') < body.indexOf('daily gift limit'));
  assert.match(body, /transfer key conflict/);
  assert.match(body, /order by user_id for update/);
});

test('Coin ledger rejects UPDATE, DELETE and TRUNCATE while preserving historical rows', async () => {
  const migration = await read('../supabase/migrations/202612170031_coin_economy_integrity.sql');
  const rollback = await read('../supabase/rollback/202612170031_coin_economy_integrity.rollback.sql');
  assert.match(migration, /before update or delete on public\.dx_coin_ledger/i);
  assert.match(migration, /before truncate on public\.dx_coin_ledger/i);
  assert.match(migration, /coin ledger is append-only/);
  assert.match(rollback, /existing ledger rows are preserved/i);
  assert.doesNotMatch(rollback, /delete from public\.dx_coin_ledger|truncate public\.dx_coin_ledger/i);
});

test('Iteration 45 migration retains its historical release identity and economy safeguards', async () => {
  const migration = await read('../supabase/migrations/202612170031_coin_economy_integrity.sql');
  const release = await read('../lib/release.ts');
  const pkg = JSON.parse(await read('../package.json'));
  assert.match(migration, /'3.0.0-alpha.44'::text/);
  assert.match(migration, /pg_catalog.to_jsonb\(31\)/);
  assert.match(release, /RELEASE_VERSION = '3\.0\.0-alpha\.63'/);
  assert.match(release, /RELEASE_ITERATION = 62/);
  assert.match(release, /RELEASE_MIGRATION_LEVEL = 52/);
  assert.equal(pkg.version, '3.0.0-alpha.63');
  assert.match(migration, /coin_transfer_block_locking/);
  assert.match(migration, /coin_ledger_append_only/);
  assert.match(migration, /v_ready := .*v_economy_ok/s);
});

test('wallet transfer form persists the idempotency key across reloads and rotates it after success or payload changes', async () => {
  const form = await read('../components/coin-transfer-form.tsx');
  const page = await read('../app/store/wallet/page.tsx');
  assert.match(form, /sessionStorage\.getItem\(STORAGE_KEY\)/);
  assert.match(form, /sessionStorage\.setItem\(STORAGE_KEY/);
  assert.match(form, /result === 'sent'/);
  assert.match(form, /pending\.fingerprint === fingerprint/);
  assert.match(form, /action=\{submitTransfer\}/);
  assert.match(form, /data\.set\('idempotency_key', nextKey\)/);
  assert.match(form, /await sendStoreCoins\(data\)/);
  assert.match(page, /CoinTransferForm/);
  assert.doesNotMatch(page, /randomUUID\(\)/);
});

test('SQL acceptance includes Coin economy checks in the ordered staging suite', async () => {
  const runner = await read('../scripts/run-sql-acceptance.mjs');
  const sql = await read('../supabase/tests/coin_economy_integrity.sql');
  assert.match(runner, /'coin_economy_integrity\.sql'/);
  assert.match(sql, /dx_store_coin_transfer/);
  assert.match(sql, /dx_coin_ledger_no_mutation/);
  assert.match(sql, /dx_coin_ledger_no_truncate/);
  assert.match(sql, /3\.0\.0-alpha\.63/);
  assert.match(sql, /migration_level/);
});
