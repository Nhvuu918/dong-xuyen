import { access } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { validateStagingDatabaseUrl } from './verify-staging-target.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Explicit order: foundational access contracts first, then module and release gates. */
export const SQL_ACCEPTANCE_FILES = Object.freeze([
  'actor_matrix.sql',
  'registration_hook.sql',
  'session_realtime_access.sql',
  'cms_drafts_access.sql',
  'community_access.sql',
  'game_center_access.sql',
  'gomoku_achievements_access.sql',
  'game_block_locking.sql',
  'media_library_access.sql',
  'store_commerce_access.sql',
  'profile_badge_equipment.sql',
  'profile_cosmetic_access.sql',
  'data_contracts.sql',
  'lint_and_security_hardening.sql',
  'checkout_pricing_integrity.sql',
  'notifications_center.sql',
  'notification_preferences.sql',
  'admin_audit_access.sql',
  'coin_economy_integrity.sql',
  'game_completion_serialization.sql',
  'game_leaderboard.sql',
  'member_moderation.sql',
  'account_lifecycle.sql',
  'group_transfer.sql',
  'profile_wall.sql',
  'wall_notifications.sql',
  'wall_media_and_deep_links.sql',
  'wall_moderation.sql',
  'social_graph_controls.sql',
  'friend_notification_hardening.sql',
  'quality_gate.sql',
  'platform_release_gate.sql',
  'realtime_publication_access.sql',
  'release_candidate.sql',
]);

const READINESS_SQL = "select jsonb_build_object('version', s->>'version', 'migration_level', s->>'migration_level', 'ready', s->'ready', 'checks', s->'checks') from (select public.dx_platform_release_status() s) q";

/**
 * Convert a previously validated Supabase URL into libpq environment values.
 * The URL/password never appears in psql argv or diagnostic output.
 */
export function buildPsqlEnvironment(databaseUrl, expectedProjectRef, baseEnv = process.env) {
  const verified = validateStagingDatabaseUrl(databaseUrl, expectedProjectRef);
  const parsed = new URL(databaseUrl);
  let username;
  let password;
  try {
    username = decodeURIComponent(parsed.username);
    password = decodeURIComponent(parsed.password);
  } catch {
    throw new Error('STAGING_DATABASE_URL contains malformed encoded credentials.');
  }
  const env = { ...baseEnv };

  // Do not allow inherited libpq variables to redirect or weaken this connection.
  for (const key of Object.keys(env)) {
    if (key === 'STAGING_DATABASE_URL' || key === 'STAGING_PROJECT_REF'
      || /^PG(?:HOST|HOSTADDR|PORT|USER|PASSWORD|PASSFILE|SERVICE|SERVICEFILE|DATABASE|OPTIONS|SSLMODE|SSLROOTCERT|SSLCERT|SSLKEY|GSSENCMODE|CHANNELBINDING|TARGETSESSIONATTRS|LOADBALANCEHOSTS|APPNAME|CONNECT_TIMEOUT)$/i.test(key)) {
      delete env[key];
    }
  }

  Object.assign(env, {
    PGHOST: verified.host,
    PGPORT: verified.port,
    PGUSER: username,
    PGPASSWORD: password,
    PGDATABASE: verified.database,
    PGSSLMODE: parsed.searchParams.get('sslmode'),
    PGCONNECT_TIMEOUT: '15',
    PGAPPNAME: 'dong-xuyen-staging-acceptance',
  });
  return env;
}

export function buildPsqlArgs(file) {
  return ['--no-psqlrc', '--no-password', '--set=ON_ERROR_STOP=1', '--file', file];
}

function runPsql(args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn('psql', args, { cwd: root, env, stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve({ code: code ?? 1, signal }));
  });
}

async function main() {
  let env;
  try {
    env = buildPsqlEnvironment(process.env.STAGING_DATABASE_URL, process.env.STAGING_PROJECT_REF);
  } catch (error) {
    console.error(`SQL acceptance refused: ${error.message}`);
    process.exitCode = 1;
    return;
  }

  for (const file of SQL_ACCEPTANCE_FILES) {
    const fullPath = path.join(root, 'supabase', 'tests', file);
    try { await access(fullPath); }
    catch {
      console.error(`SQL acceptance suite is incomplete: missing ${file}.`);
      process.exitCode = 1;
      return;
    }
    console.log(`Running SQL acceptance: ${file}`);
    let result;
    try { result = await runPsql(buildPsqlArgs(fullPath), env); }
    catch (error) {
      console.error(`Unable to start psql for ${file}: ${error.message}`);
      process.exitCode = 1;
      return;
    }
    if (result.code !== 0) {
      console.error(`SQL acceptance stopped at ${file} (exit=${result.code}${result.signal ? `, signal=${result.signal}` : ''}).`);
      process.exitCode = result.code;
      return;
    }
  }

  if (process.argv.includes('--report-readiness')) {
    console.log('Reading sanitized platform readiness status.');
    const result = await runPsql(['--no-psqlrc', '--no-password', '--set=ON_ERROR_STOP=1', '--tuples-only', '--no-align', '--command', READINESS_SQL], env);
    if (result.code !== 0) {
      console.error(`Readiness query failed (exit=${result.code}${result.signal ? `, signal=${result.signal}` : ''}).`);
      process.exitCode = result.code;
      return;
    }
  }
  console.log(`SQL acceptance: PASS (${SQL_ACCEPTANCE_FILES.length} files; connection secrets kept out of process arguments).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
