import { access, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const strict = process.argv.includes('--strict');
const runtime = process.argv.includes('--runtime');
const failures = [];
const warnings = [];
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const releaseSource = await readFile(path.join(root, 'lib', 'release.ts'), 'utf8');
const releaseMatch = releaseSource.match(/RELEASE_VERSION\s*=\s*'([^']+)'/);
const releaseVersion = releaseMatch?.[1];
const migrationMatch = releaseSource.match(/RELEASE_MIGRATION_LEVEL\s*=\s*(\d+)/);
const migrationLevel = Number(migrationMatch?.[1] ?? 0);

if (Number(process.versions.node.split('.')[0]) < 22) failures.push('Node.js 22 or newer is required.');
if (!releaseVersion || releaseVersion !== pkg.version) failures.push('package.json and lib/release.ts release versions differ.');
for (const section of ['dependencies', 'devDependencies']) {
  for (const [name, spec] of Object.entries(pkg[section] ?? {})) {
    if (typeof spec !== 'string' || /^[\^~]/.test(spec)) failures.push(`${section}.${name} must use an exact version while the lockfile is pending.`);
  }
}

const migrationsDir = path.join(root, 'supabase', 'migrations');
const migrations = (await readdir(migrationsDir)).filter((name) => name.endsWith('.sql')).sort();
if (migrations.length !== migrationLevel) failures.push(`Expected ${migrationLevel} ordered migrations; found ${migrations.length}.`);
for (let i = 0; i < migrations.length; i += 1) {
  const expected = `20261217${String(i + 1).padStart(4, '0')}`;
  if (!migrations[i].startsWith(expected)) failures.push(`Migration sequence gap at ${expected}.`);
}

const health = await readFile(path.join(root, 'app', 'api', 'health', 'route.ts'), 'utf8');
const ready = await readFile(path.join(root, 'app', 'api', 'ready', 'route.ts'), 'utf8');
const latestMigration = await readFile(path.join(migrationsDir, migrations.at(-1)), 'utf8');
if (!health.includes('RELEASE_VERSION')) failures.push('Health endpoint must use the centralized release version.');
if (!ready.includes('RELEASE_MIGRATION_LEVEL') || !ready.includes('release_contract')) failures.push('Readiness endpoint must enforce the exact database release contract.');
if (!latestMigration.includes(`'version','${releaseVersion}'`) && !latestMigration.includes(`to_jsonb('${releaseVersion}'::text)`)) failures.push('Latest database release contract does not match the application version.');
if (!latestMigration.includes(`'migration_level',${migrations.length}`) && !latestMigration.includes(`to_jsonb(${migrations.length})`)) failures.push('Latest database release contract has an incorrect migration level.');
const cursorContract = await readFile(path.join(migrationsDir, '202612170025_chat_read_cursor_hardening.sql'), 'utf8');
const rlsMatch = cursorContract.match(/v_rls_tables\s+text\[\]\s*:=\s*array\[(.*?)\];/s);
const rlsEntries = new Set([...(rlsMatch?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]));
for (const name of ['dx_private.cms_drafts','dx_private.media_assets']) if (!rlsEntries.has(name)) failures.push(`RLS inventory must include ${name}.`);
for (const name of ['public.cms_drafts','public.media_assets']) if (rlsEntries.has(name)) failures.push(`RLS inventory contains nonexistent relation ${name}.`);
const cursorFkMigration = await readFile(path.join(migrationsDir, '202612170026_chat_read_cursor_fk.sql'), 'utf8');
if (!cursorFkMigration.includes('foreign key (conversation_id,last_read_message_id)')
  || !cursorFkMigration.includes('references public.dx_messages(conversation_id,id)')
  || !cursorFkMigration.includes('read_cursor_foreign_key')) {
  failures.push('Read cursor integrity migration or readiness check is incomplete.');
}
const idempotencyMigration = await readFile(path.join(migrationsDir, '202612170027_chat_message_idempotency.sql'), 'utf8');
if (!idempotencyMigration.includes('dx_send_message_idempotent')
  || !idempotencyMigration.includes('revoke all on function public.dx_send_message(uuid,text,uuid)')
  || !idempotencyMigration.includes('dx_messages_sender_client_message_uidx')
  || !idempotencyMigration.includes('message_idempotency')
  || !idempotencyMigration.includes("'3.0.0-alpha.40'::text")) {
  failures.push('Chat message idempotency migration or release readiness gate is incomplete.');
}
const creationLockMigration = await readFile(path.join(migrationsDir, '202612170029_chat_creation_block_locking.sql'), 'utf8');
if (!creationLockMigration.includes('dx_platform_release_status_v42')
  || !creationLockMigration.includes('chat_creation_block_locking')
  || !creationLockMigration.includes("'3.0.0-alpha.42'::text")
  || !creationLockMigration.includes('pg_catalog.to_jsonb(29)')) {
  failures.push('Chat creation/block race migration or release readiness gate is incomplete.');
}
for (const fn of ['dx_start_direct','dx_add_group_member']) {
  const start = creationLockMigration.indexOf(`create or replace function public.${fn}`);
  const end = creationLockMigration.indexOf('$$;', start);
  const body = start >= 0 ? creationLockMigration.slice(start, end + 3).toLowerCase() : '';
  if (!body.includes('dx:block:') || body.indexOf('dx:block:') > body.indexOf('dx_are_blocked')) {
    failures.push(`${fn} must acquire the pair block lock before checking blocked state.`);
  }
}
const gameJoinLockMigration = await readFile(path.join(migrationsDir, '202612170030_game_join_block_locking.sql'), 'utf8');
if (!gameJoinLockMigration.includes('dx_platform_release_status_v43')
  || !gameJoinLockMigration.includes('game_join_block_locking')
  || !gameJoinLockMigration.includes("'3.0.0-alpha.43'::text")
  || !gameJoinLockMigration.includes('pg_catalog.to_jsonb(30)')) {
  failures.push('Game room join/block race migration or release readiness gate is incomplete.');
}
for (const fn of ['dx_game_join_by_code','dx_gomoku_join_by_code']) {
  const start = gameJoinLockMigration.indexOf(`create or replace function public.${fn}`);
  const end = gameJoinLockMigration.indexOf('$$;', start);
  const body = start >= 0 ? gameJoinLockMigration.slice(start, end + 3).toLowerCase() : '';
  const roomLock = body.indexOf('for update');
  const pairLock = body.indexOf("'dx:block:'");
  const blockedCheck = body.indexOf('dx_are_blocked');
  if (roomLock < 0 || pairLock <= roomLock || blockedCheck <= pairLock) failures.push(`${fn} must acquire the block-pair lock before checking blocked state.`);
}
const authorizationMigration = await readFile(path.join(migrationsDir, '202612170028_chat_authorization_locking.sql'), 'utf8');
if (!authorizationMigration.includes('for update') || !authorizationMigration.includes('for share')
  || !authorizationMigration.includes('dx:block:') || !authorizationMigration.includes('chat_send_authorization_locking')
  || !authorizationMigration.includes("'3.0.0-alpha.41'::text")) {
  failures.push('Chat send authorization locking migration or readiness gate is incomplete.');
}
for (const fn of ['dx_start_direct','dx_add_group_member','dx_leave_conversation','dx_remove_group_member','dx_set_conversation_notifications']) {
  const start = authorizationMigration.indexOf(`create or replace function public.${fn}`);
  const end = authorizationMigration.indexOf('$$;', start);
  if (start < 0 || end < 0 || !authorizationMigration.slice(start, end + 3).toLowerCase().includes('for update')) {
    failures.push(`Conversation mutation ${fn} must lock the conversation before changing membership state.`);
  }
}

const lockPath = path.join(root, 'package-lock.json');
try { await access(lockPath); }
catch {
  const message = 'No package-lock.json: npm ci is not reproducible until a reviewed lockfile is committed.';
  if (strict) failures.push(message);
  else warnings.push(message);
}

const workflow = await readFile(path.join(root, '.github', 'workflows', 'quality.yml'), 'utf8');
for (const marker of ['npm ci', 'npm run acceptance', 'npm audit --audit-level=high', 'supabase db reset', 'supabase db lint --fail-on error']) {
  if (!workflow.includes(marker)) failures.push(`CI workflow is missing ${marker}.`);
}
const acceptanceRunner = await readFile(path.join(root, 'scripts', 'acceptance.mjs'), 'utf8');
for (const marker of ["['run', 'typecheck']", "['run', 'build']", "['run', 'test']", "['run', 'scan:syntax']"]) {
  if (!acceptanceRunner.includes(marker)) failures.push(`Consolidated acceptance runner is missing ${marker}.`);
}
const nvmrc = (await readFile(path.join(root, '.nvmrc'), 'utf8')).trim();
if (!/^22\.\d+\.\d+$/.test(nvmrc)) failures.push('.nvmrc must pin an exact supported Node 22 release.');
if (!workflow.includes("node-version-file: '.nvmrc'")) failures.push('CI must use the repository-pinned Node version.');
if (!workflow.includes('production-promotion-gate')) failures.push('Manual production promotion gate is missing.');
const stagingWorkflow = await readFile(path.join(root, '.github', 'workflows', 'staging-acceptance.yml'), 'utf8');
if (!stagingWorkflow.includes('node scripts/verify-staging-target.mjs')) failures.push('Staging workflow must validate the SQL URL against the confirmed project ref.');
if (pkg.scripts?.['verify:staging-target'] !== 'node scripts/verify-staging-target.mjs') failures.push('Missing npm script verify:staging-target.');
if (pkg.scripts?.['acceptance:sql'] !== 'node scripts/run-sql-acceptance.mjs --report-readiness') failures.push('Missing npm script acceptance:sql.');
try { await access(path.join(root, 'scripts', 'run-sql-acceptance.mjs')); }
catch { failures.push('Missing secret-safe ordered SQL acceptance runner.'); }
try { await access(path.join(root, 'scripts', 'verify-staging-target.mjs')); }
catch { failures.push('Staging SQL target verifier is missing.'); }

if (runtime) {
  const { readSupabasePublicConfig, readStorageServerConfig } = await import('../lib/runtime-config.ts');
  const { parseAppOrigin } = await import('../lib/app-origin.ts');
  const production = process.env.NODE_ENV === 'production';
  if (!readSupabasePublicConfig(process.env, production)) failures.push('Supabase public runtime configuration is invalid or incomplete.');
  if (!readStorageServerConfig(process.env, production)) failures.push('Server-only Storage configuration is invalid or incomplete.');
  if (!parseAppOrigin(process.env.APP_ORIGIN)) failures.push('APP_ORIGIN is invalid or incomplete.');
}

console.log(`Deployment preflight: ${failures.length ? 'FAIL' : 'PASS'}`);
console.log(`Release: ${releaseVersion ?? 'unknown'}; migrations: ${migrations.length}; strict: ${strict}; runtime: ${runtime}`);
for (const warning of warnings) console.warn(`WARNING: ${warning}`);
for (const failure of failures) console.error(`ERROR: ${failure}`);
if (failures.length) process.exitCode = 1;
