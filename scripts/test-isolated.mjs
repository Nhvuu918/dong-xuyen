// Runs only on GitHub-hosted runners after a local Supabase reset.
// This suite commits data. Never accept a database URL or credentials from the caller.
import { execFileSync } from 'node:child_process';
import { testIsolatedAuth } from '../tests/integration/isolated-auth.mjs';
import { Client } from 'pg';
import { testGameEconomy } from '../tests/integration/game-economy.mjs';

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
  } finally {
    await check.end();
  }
  stage = 'game and economy transactions';
  await testGameEconomy(connect);
  console.log('PASS concurrent Coin, checkout, ledger, XO, Caro and leaderboard');
  stage = 'Supabase Auth, browser and Realtime';
  await testIsolatedAuth(connect, settings.API_URL, settings.ANON_KEY);
} catch (error) {
  // Omit connection, request, account and provider details from public logs.
  const code = /^[A-Z0-9_]{3,30}$/.test(error?.code) ? error.code : 'failed';
  const line = error?.stack?.match(/(?:test-isolated|game-economy|isolated-auth|browser-accounts)\.mjs:\d+/)?.[0] ?? '';
  console.error('Isolated test failed at', stage, code, line);
  process.exitCode = 1;
}
