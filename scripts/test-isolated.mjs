// Runs only on GitHub-hosted runners after a local Supabase reset.
// This suite commits data. Never accept a database URL or credentials from the caller.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { testIsolatedAuth } from '../tests/integration/isolated-auth.mjs';
import { Client } from 'pg';
import { testGameEconomy } from '../tests/integration/game-economy.mjs';
import { testLifecycleRaces } from '../tests/integration/lifecycle.mjs';

let stage = 'disposable runner check';
try {
  if (process.env.GITHUB_ACTIONS !== 'true' || process.env.RUNNER_ENVIRONMENT !== 'github-hosted' ||
      process.argv[2] !== '--disposable') throw new Error();
  stage = 'local Supabase settings';
  const status = execFileSync('supabase', ['status', '-o', 'env'], { encoding: 'utf8', stdio: 'pipe' });
  const settings = Object.fromEntries([...status.matchAll(/^(DB_URL|API_URL|ANON_KEY)="?([^"\s]+)"?$/gm)]
    .map(([, key, value]) => [key, value]));
  const db = new URL(settings.DB_URL);
  if (settings.API_URL !== 'http://127.0.0.1:54321' || !settings.ANON_KEY ||
      db.hostname !== '127.0.0.1' || db.port !== '54322' || db.pathname !== '/postgres' ||
      db.username !== 'postgres' || !db.password) throw new Error();
  async function connect() {
    const client = new Client({
      host: '127.0.0.1', port: 54322, user: 'postgres', database: 'postgres',
      password: decodeURIComponent(db.password), ssl: false, connectionTimeoutMillis: 5000,
    });
    await client.connect();
    return client;
  }
  stage = 'empty auth.users';
  const check = await connect();
  try {
    if ((await check.query('select 1 from auth.users limit 1')).rowCount) throw new Error();
    // Only the empty, loopback-only GitHub fixture may execute the release rollback.
    const status = async () => (await check.query('select public.dx_platform_release_status() as release')).rows[0].release;
    const sql = async file => check.query(await readFile(new URL('../supabase/' + file, import.meta.url), 'utf8'));
    stage = 'verify and roll back 053 to 052';
    const original = await status();
    assert.equal(original.migration_level, 53);
    assert.equal(original.checks.account_lifecycle, true);
    await sql('rollback/202612170053_account_lifecycle.rollback.sql');
    assert.ok(!Object.hasOwn((await status()).checks, 'account_lifecycle'));
    stage = 'verify migration 052 before rollback';
    assert.equal((await status()).migration_level, 52);
    stage = 'rollback 052 to 051';
    await sql('rollback/202612170052_checkout_pricing_integrity.rollback.sql');
    const prev51 = await status();
    assert.equal(prev51.migration_level, 51);
    assert.ok(!Object.hasOwn(prev51.checks, 'checkout_pricing_integrity'));
    stage = 'rollback 051 to 050';
    await sql('rollback/202612170051_lint_and_security_hardening.rollback.sql');
    const previous = await status();
    assert.equal(previous.migration_level, 50);
    assert.ok(!Object.hasOwn(previous.checks, 'lint_security_hardening'));
    stage = 'reapply 051 and 052 and verify contracts';
    await sql('migrations/202612170051_lint_and_security_hardening.sql');
    await sql('migrations/202612170052_checkout_pricing_integrity.sql');
    assert.equal((await status()).migration_level, 52);
    await sql('migrations/202612170053_account_lifecycle.sql');
    assert.deepEqual(await status(), original);
    await sql('tests/checkout_pricing_integrity.sql');
    console.log('PASS disposable 053 rollback and reapply, preserved 052 pricing');
    console.log('PASS disposable rollback 052 -> 051 -> 050 -> 051 -> 052');
  } finally {
    await check.end();
  }
  stage = 'game and economy transactions';
  await testGameEconomy(connect);
  console.log('PASS concurrent Coin, checkout, ledger, XO, Caro and leaderboard');
  stage = 'Supabase Auth, browser and Realtime';
  await testIsolatedAuth(connect, settings.API_URL, settings.ANON_KEY);
  stage = 'concurrent erasure';
  await testLifecycleRaces(connect);
} catch (error) {
  // Omit connection, request, account and provider details from public logs.
  const code = /^[A-Z0-9_]{3,30}$/.test(error?.code) ? error.code : 'failed';
  const line = error?.stack?.match(/(?:test-isolated|game-economy|isolated-auth|lifecycle|browser-accounts)\.mjs:\d+/)?.[0] ?? '';
  console.error('Isolated test failed at', stage, code, line);
  process.exitCode = 1;
}
