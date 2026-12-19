import { readdir, readFile, access } from 'node:fs/promises';
import path from 'node:path';
import { releaseInventory } from './release-inventory.mjs';
import { fileURLToPath } from 'node:url';

const webRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = path.join(webRoot, 'supabase', 'migrations');
const rollbackDir = path.join(webRoot, 'supabase', 'rollback');
const files = (await readdir(migrationsDir)).filter((name) => name.endsWith('.sql')).sort();
const releaseSource = await readFile(path.join(webRoot, 'lib', 'release.ts'), 'utf8');
const levelMatch = releaseSource.match(/RELEASE_MIGRATION_LEVEL\s*=\s*(\d+)/);
const expectedLevel = Number(levelMatch?.[1] ?? 0);
const expected = Array.from({ length: expectedLevel }, (_, index) => `20261217${String(index + 1).padStart(4, '0')}`);
const failures = [];
const warnings = [];
let inspectedSecurityDefiners = 0;

if (files.length !== expected.length) failures.push(`Expected ${expected.length} migrations, found ${files.length}.`);
for (let index = 0; index < expected.length; index += 1) {
  const prefix = expected[index];
  const file = files[index];
  if (!file || !file.startsWith(prefix + '_')) {
    failures.push(`Migration sequence gap at ${prefix}.`);
    continue;
  }
  const sql = await readFile(path.join(migrationsDir, file), 'utf8');
  if (!/(^|\n)\s*begin\s*;/i.test(sql) || !/commit\s*;\s*$/i.test(sql)) failures.push(`${file}: migration must be transaction-wrapped.`);
  const executableSql = sql.replace(/--[^\n]*/g, '');
  const securityDefiners = [...executableSql.matchAll(/security\s+definer/ig)];
  inspectedSecurityDefiners += securityDefiners.length;
  for (const match of securityDefiners) {
    const tail = executableSql.slice(match.index, match.index + 220);
    if (!/set\s+search_path\s*=\s*''/i.test(tail)) failures.push(`${file}: SECURITY DEFINER without an empty search_path near offset ${match.index}.`);
  }
}

// Migration 007 creates a public Storage bucket and records uploaded assets. It is
// intentionally non-reversible because dropping it could destroy user-uploaded media.
const intentionallyNonReversible = new Set(['202612170007']);
for (const file of files) {
  const prefix = file.slice(0, 12);
  if (Number(prefix.slice(-4)) < 6) continue;
  const rollback = (await readdir(rollbackDir)).find((name) => name.startsWith(prefix) && name.endsWith('.sql'));
  if (!rollback) {
    if (!intentionallyNonReversible.has(prefix)) failures.push(`Missing rollback for migration ${prefix}.`);
    else {
      const migration = await readFile(path.join(migrationsDir, file), 'utf8');
      if (!/NON-REVERSIBLE/i.test(migration)) failures.push(`${file}: intentional non-reversibility must be documented in the migration header.`);
    }
  } else {
    const sql = await readFile(path.join(rollbackDir, rollback), 'utf8');
    if (!/(^|\n)\s*begin\s*;/i.test(sql) || !/commit\s*;\s*$/i.test(sql)) failures.push(`${rollback}: rollback must be transaction-wrapped.`);
  }
}

const releaseSqlTest = path.join(webRoot, 'supabase', 'tests', 'platform_release_gate.sql');
try { await access(releaseSqlTest); } catch { failures.push('Missing Supabase release readiness SQL contract test.'); }
const candidateSqlTest = path.join(webRoot, 'supabase', 'tests', 'release_candidate.sql');
try { await access(candidateSqlTest); } catch { failures.push('Missing release candidate SQL contract test.'); }
const realtimeSqlTest = path.join(webRoot, 'supabase', 'tests', 'realtime_publication_access.sql');
try { await access(realtimeSqlTest); } catch { failures.push('Missing Realtime publication SQL contract test.'); }
const stagingWorkflowPath = path.join(webRoot, '.github', 'workflows', 'staging-acceptance.yml');
let stagingWorkflow = '';
try {
  stagingWorkflow = await readFile(stagingWorkflowPath, 'utf8');
  for (const marker of [
    'workflow_dispatch', 'dong-xuyen-staging', 'supabase link --project-ref "$SUPABASE_PROJECT_REF"',
    'supabase db push --dry-run --remote --skip-vault', 'supabase db push --remote --skip-vault --yes',
    'STAGING_DATABASE_URL', 'node scripts/run-sql-acceptance.mjs --report-readiness', 'node scripts/verify-staging-target.mjs',
    'Validate dispatch confirmation and staging identity before database access',
    'node scripts/verify-staging-dispatch.mjs', 'timeout-minutes: 35',
  ]) {
    if (!stagingWorkflow.includes(marker)) failures.push(`Staging acceptance workflow missing required guard: ${marker}.`);
  }
  const stagingJobHeader = stagingWorkflow.match(/staging-acceptance:\s*([\s\S]*?)\n\s*steps:/)?.[1] ?? '';
  if (/\$\{\{\s*secrets\./.test(stagingJobHeader)) failures.push('Staging deployment secrets must be scoped to individual steps, not the entire job.');
  if (/staging-acceptance:\s*\n\s*if:/.test(stagingWorkflow)) failures.push('Staging confirmation must fail visibly, not silently skip the acceptance job.');
  try { await access(path.join(webRoot, 'scripts', 'verify-staging-target.mjs')); }
  catch { failures.push('Missing staging SQL target identity verifier.'); }
  try { await access(path.join(webRoot, 'scripts', 'verify-staging-dispatch.mjs')); }
  catch { failures.push('Missing staging dispatch confirmation verifier.'); }
  try { await access(path.join(webRoot, 'scripts', 'run-sql-acceptance.mjs')); }
  catch { failures.push('Missing secret-safe ordered SQL acceptance runner.'); }
  if (/psql\s+\"\$STAGING_DATABASE_URL\"/.test(stagingWorkflow)) failures.push('Staging workflow must not pass the database URL in psql command arguments.');
} catch { failures.push('Missing manual staging acceptance workflow.'); }

const workflowPath = path.join(webRoot, '.github', 'workflows', 'quality.yml');
let workflow = '';
try {
  workflow = await readFile(workflowPath, 'utf8');
  for (const marker of ['supabase db reset','supabase db lint --fail-on error','npm ci','npm run acceptance','npm audit --audit-level=high']) {
    if (!workflow.includes(marker)) failures.push(`CI workflow missing required gate: ${marker}.`);
  }
  const acceptanceRunner = await readFile(path.join(webRoot, 'scripts', 'acceptance.mjs'), 'utf8');
  for (const marker of ["['run', 'typecheck']", "['run', 'build']", "['run', 'test']", "['run', 'scan:syntax']"]) {
    if (!acceptanceRunner.includes(marker)) failures.push(`Consolidated acceptance runner missing required gate: ${marker}.`);
  }
} catch { failures.push('Missing GitHub quality workflow.'); }

const supabaseConfig = await readFile(path.join(webRoot, 'supabase', 'config.toml'), 'utf8');
if (!supabaseConfig.includes('[local_smtp]') || supabaseConfig.includes('[inbucket]')) failures.push('Supabase CLI v3 requires [local_smtp]; legacy [inbucket] configuration is not allowed.');
if (!workflow.includes('version: 3.5.0')) failures.push('Supabase CLI must be pinned to the reviewed stable 3.5.0 version.');

const pkg = JSON.parse(await readFile(path.join(webRoot, 'package.json'), 'utf8'));
const versionMatch = releaseSource.match(/RELEASE_VERSION\s*=\s*'([^']+)'/);
if (!versionMatch || pkg.version !== versionMatch[1]) failures.push(`package.json and lib/release.ts release versions differ (package=${pkg.version}, release=${versionMatch?.[1] ?? 'missing'}).`);
if (expectedLevel !== expected.length) failures.push('RELEASE_MIGRATION_LEVEL does not match the ordered migration inventory.');
const latestSql = await readFile(path.join(migrationsDir, files.at(-1)), 'utf8');
if ((!latestSql.includes(`'version','${pkg.version}'`) && !latestSql.includes(`to_jsonb('${pkg.version}'::text)`)) || (!latestSql.includes(`'migration_level',${expectedLevel}`) && !latestSql.includes(`to_jsonb(${expectedLevel})`))) failures.push('Latest database release identity does not match the application release.');
const cursorContractSql = await readFile(path.join(migrationsDir, '202612170025_chat_read_cursor_hardening.sql'), 'utf8');
const rlsMatch = cursorContractSql.match(/v_rls_tables\s+text\[\]\s*:=\s*array\[(.*?)\];/s);
const rlsEntries = new Set([...(rlsMatch?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]));
for (const name of ['dx_private.cms_drafts','dx_private.media_assets']) if (!rlsEntries.has(name)) failures.push(`RLS inventory must include ${name}.`);
if (!cursorContractSql.includes("has_schema_privilege('authenticated','dx_private','USAGE')")) failures.push('Release contract must allow authenticated schema USAGE for RLS helpers.');
if (cursorContractSql.includes("not pg_catalog.has_schema_privilege('authenticated','dx_private','USAGE')")) failures.push('Release contract incorrectly denies authenticated schema USAGE required by RLS helpers.');
if (!cursorContractSql.includes("not pg_catalog.has_schema_privilege('anon','dx_private','USAGE')")) failures.push('Release contract must deny anonymous schema USAGE.');
if (!cursorContractSql.includes("has_function_privilege('authenticated','dx_private.dx_actor_active()','EXECUTE')")) failures.push('Release contract must validate authenticated RLS helper grants.');
if (!cursorContractSql.includes("'private_schema_helpers',v_private_helpers_ok")) failures.push('Release contract must report private helper access separately.');
if (!cursorContractSql.includes("'realtime_publication',v_realtime_publication_ok")) failures.push('Release contract must report Realtime publication readiness.');
if (!cursorContractSql.includes("pt.tablename in ('dx_messages','dx_notifications')")) failures.push('Release contract must verify the message and notification Realtime tables.');
if (!cursorContractSql.includes('revoke all on function public.dx_mark_conversation_read(uuid) from public, anon, authenticated')) failures.push('Legacy timestamp-only chat read RPC must be revoked.');
if (!cursorContractSql.includes('cm.last_read_message_id is null or cm.last_read_message_id<p_message')) failures.push('Read-through cursor must safely advance when a legacy message cursor is NULL.');
if (!cursorContractSql.includes('cm.last_read_message_id is null or m.id>cm.last_read_message_id')) failures.push('Unread count must conservatively handle NULL message cursors.');
if (!cursorContractSql.includes("'legacy_read_rpc_disabled',v_legacy_read_rpc_disabled")) failures.push('Release readiness must verify the legacy timestamp-only read RPC is disabled.');
const communityAcceptance = await readFile(path.join(webRoot, 'supabase', 'tests', 'community_access.sql'), 'utf8');
if (!communityAcceptance.includes('NULL cursor hid equal-timestamp unread messages') || !communityAcceptance.includes('legacy timestamp-only receipt RPC still executable') || !communityAcceptance.includes('cross-conversation read cursor was accepted')) failures.push('Community SQL acceptance must cover read cursor, RPC retirement and cross-conversation integrity regressions.');
const cursorFkMigration = await readFile(path.join(migrationsDir, '202612170026_chat_read_cursor_fk.sql'), 'utf8');
if (!cursorFkMigration.includes('foreign key (conversation_id,last_read_message_id)') || !cursorFkMigration.includes('references public.dx_messages(conversation_id,id)') || !cursorFkMigration.includes('validate constraint dx_conversation_members_read_cursor_fk')) failures.push('Latest migration must enforce and validate same-conversation read cursor references.');
if (!cursorFkMigration.includes('read_cursor_foreign_key')) failures.push('Latest readiness wrapper must report read cursor foreign-key integrity.');
const idempotencyMigration = await readFile(path.join(migrationsDir, '202612170027_chat_message_idempotency.sql'), 'utf8');
for (const marker of [
  'client_message_id uuid not null',
  'dx_messages_sender_client_message_uidx',
  'dx_send_message_idempotent',
  'revoke all on function public.dx_send_message(uuid,text,uuid)',
  'pg_advisory_xact_lock',
  'message_idempotency',
  "'3.0.0-alpha.40'::text",
  'pg_catalog.to_jsonb(27)',
]) {
  if (!idempotencyMigration.includes(marker)) failures.push(`Iteration 41 message idempotency migration missing required contract: ${marker}.`);
}
if (!idempotencyMigration.includes('idempotency key reused with different message content')) failures.push('Message idempotency must reject reuse of a key with a different payload.');
const idempotencyRollback = await readFile(path.join(rollbackDir, '202612170027_chat_message_idempotency.rollback.sql'), 'utf8');
if (!idempotencyRollback.includes('drop function if exists public.dx_send_message_idempotent') || !idempotencyRollback.includes('drop column if exists client_message_id')) failures.push('Iteration 41 rollback must remove its RPC and key column after application rollback.');
const authorizationMigration = await readFile(path.join(migrationsDir, '202612170028_chat_authorization_locking.sql'), 'utf8');
for (const marker of ['for update','for share','dx:block:','dx_send_message_idempotent','dx_platform_release_status_v40','chat_send_authorization_locking',"'3.0.0-alpha.41'::text",'pg_catalog.to_jsonb(28)']) {
  if (!authorizationMigration.toLowerCase().includes(marker.toLowerCase())) failures.push(`Iteration 42 chat authorization migration missing required contract: ${marker}.`);
}
for (const fn of ['dx_start_direct','dx_add_group_member','dx_leave_conversation','dx_remove_group_member','dx_set_conversation_notifications']) {
  const start = authorizationMigration.indexOf(`create or replace function public.${fn}`);
  const end = authorizationMigration.indexOf('$$;', start);
  const body = start >= 0 ? authorizationMigration.slice(start, end + 3) : '';
  if (!body.toLowerCase().includes('for update')) failures.push(`Iteration 42 ${fn} must lock the conversation before membership changes.`);
}
for (const fn of ['dx_block_user','dx_unblock_user']) {
  const start = authorizationMigration.indexOf(`create or replace function public.${fn}`);
  const end = authorizationMigration.indexOf('$$;', start);
  const body = start >= 0 ? authorizationMigration.slice(start, end + 3) : '';
  if (!body.includes('pg_advisory_xact_lock') || !body.includes('dx:block:')) failures.push(`Iteration 42 ${fn} must share the direct-message pair lock.`);
}
const creationLockMigration = await readFile(path.join(migrationsDir, '202612170029_chat_creation_block_locking.sql'), 'utf8');
for (const fn of ['dx_start_direct','dx_add_group_member']) {
  const start = creationLockMigration.indexOf(`create or replace function public.${fn}`);
  const end = creationLockMigration.indexOf('$$;', start);
  const body = start >= 0 ? creationLockMigration.slice(start, end + 3).toLowerCase() : '';
  if (!body.includes('pg_advisory_xact_lock') || !body.includes('dx:block:')
    || body.indexOf('dx:block:') > body.indexOf('dx_are_blocked')) {
    failures.push(`Iteration 43 ${fn} must serialize the block check before changing conversation membership.`);
  }
}
for (const marker of ['dx_platform_release_status_v42','chat_creation_block_locking',"'3.0.0-alpha.42'::text",'pg_catalog.to_jsonb(29)']) {
  if (!creationLockMigration.includes(marker)) failures.push(`Iteration 43 migration missing release/locking contract: ${marker}.`);
}
const creationLockRollback = await readFile(path.join(rollbackDir, '202612170029_chat_creation_block_locking.rollback.sql'), 'utf8');
for (const marker of ['dx_platform_release_status_v42','dx_start_direct','dx_add_group_member','commit;']) {
  if (!creationLockRollback.includes(marker)) failures.push(`Iteration 43 rollback missing restoration marker: ${marker}.`);
}
if (!communityAcceptance.includes('direct conversation creation is not serialized with block/unblock')
  || !communityAcceptance.includes('group invitation is not serialized with block/unblock')) {
  failures.push('Community SQL acceptance must cover Iteration 43 block/create race contracts.');
}
const gameJoinLockMigration = await readFile(path.join(migrationsDir, '202612170030_game_join_block_locking.sql'), 'utf8');
for (const fn of ['dx_game_join_by_code','dx_gomoku_join_by_code']) {
  const start = gameJoinLockMigration.indexOf(`create or replace function public.${fn}`);
  const end = gameJoinLockMigration.indexOf('$$;', start);
  const body = start >= 0 ? gameJoinLockMigration.slice(start, end + 3).toLowerCase() : '';
  const roomLock = body.indexOf('for update');
  const pairLock = body.indexOf("'dx:block:'");
  const blockedCheck = body.indexOf('dx_are_blocked');
  if (roomLock < 0 || pairLock <= roomLock || blockedCheck <= pairLock || !body.includes('pg_advisory_xact_lock')) {
    failures.push(`Iteration 44 ${fn} must lock the room and user pair before checking blocked state.`);
  }
}
for (const marker of ['dx_platform_release_status_v43','game_join_block_locking',"'3.0.0-alpha.43'::text",'pg_catalog.to_jsonb(30)']) {
  if (!gameJoinLockMigration.includes(marker)) failures.push(`Iteration 44 migration missing release/locking contract: ${marker}.`);
}
const gameJoinRollback = await readFile(path.join(rollbackDir, '202612170030_game_join_block_locking.rollback.sql'), 'utf8');
for (const marker of ['dx_platform_release_status_v43','dx_game_join_by_code','dx_gomoku_join_by_code','commit;']) {
  if (!gameJoinRollback.includes(marker)) failures.push(`Iteration 44 rollback missing restoration marker: ${marker}.`);
}
const gameJoinAcceptance = await readFile(path.join(webRoot, 'supabase', 'tests', 'game_block_locking.sql'), 'utf8');
if (!gameJoinAcceptance.includes('Tic-Tac-Toe join is not serialized with block/unblock')
  || !gameJoinAcceptance.includes('Gomoku join is not serialized with block/unblock')
  || !gameJoinAcceptance.includes('game_join_block_locking')) {
  failures.push('Game SQL acceptance must cover both Iteration 44 block/join race contracts.');
}
const authorizationRollback = await readFile(path.join(rollbackDir, '202612170028_chat_authorization_locking.rollback.sql'), 'utf8');
for (const marker of ['dx_platform_release_status_v40','dx_send_message_idempotent','dx_block_user','dx_unblock_user','commit;']) {
  if (!authorizationRollback.includes(marker)) failures.push(`Iteration 42 rollback missing restoration marker: ${marker}.`);
}
for (const name of ['public.cms_drafts','public.media_assets']) if (rlsEntries.has(name)) failures.push(`RLS inventory contains nonexistent relation ${name}.`);
for (const script of ['test','typecheck','build','verify:release','preflight','verify:release:strict','verify:staging-target','verify:staging-dispatch','acceptance:sql']) {
  if (!pkg.scripts?.[script]) failures.push(`Missing npm script: ${script}.`);
}
const lockPath = path.join(webRoot, 'package-lock.json');
try {
  await access(lockPath);
  const lock = JSON.parse(await readFile(lockPath, 'utf8'));
  if (lock.lockfileVersion !== 3) failures.push(`package-lock.json must use lockfileVersion 3 (found ${lock.lockfileVersion}).`);
  if (lock.packages?.['']?.version !== pkg.version) failures.push('package-lock root version does not match package.json.');
  for (const section of ['dependencies', 'devDependencies']) {
    for (const [name, version] of Object.entries(pkg[section] ?? {})) {
      const locked = lock.packages?.['']?.[section]?.[name];
      if (locked !== version) failures.push(`package-lock root ${section}.${name} does not match package.json.`);
    }
  }
} catch (error) {
  if (error?.code === 'ENOENT') {
    const message = 'package-lock.json is missing; npm ci and reproducible dependency installation are blocked.';
    if (process.argv.includes('--strict')) failures.push(message);
    else warnings.push(message);
  } else if (error instanceof SyntaxError) failures.push('package-lock.json is not valid JSON.');
  else throw error;
}


const coinEconomyMigration = await readFile(path.join(migrationsDir, '202612170031_coin_economy_integrity.sql'), 'utf8');
const coinEconomyRollback = await readFile(path.join(rollbackDir, '202612170031_coin_economy_integrity.rollback.sql'), 'utf8');
for (const marker of [
  'dx_platform_release_status_v44', 'coin_transfer_block_locking', 'coin_ledger_append_only',
  "'3.0.0-alpha.44'::text", 'pg_catalog.to_jsonb(31)', 'dx_coin_ledger_no_mutation', 'dx_coin_ledger_no_truncate',
]) {
  if (!coinEconomyMigration.includes(marker)) failures.push(`Iteration 45 migration missing economy/release contract: ${marker}.`);
}
const transferStart = coinEconomyMigration.indexOf('create or replace function public.dx_store_coin_transfer');
const transferEnd = coinEconomyMigration.indexOf('$$;', transferStart);
const transferBody = transferStart >= 0 ? coinEconomyMigration.slice(transferStart, transferEnd + 3).toLowerCase() : '';
if (!transferBody.includes("'dx:block:'") || transferBody.indexOf("'dx:block:'") > transferBody.indexOf('dx_are_blocked')) {
  failures.push('Coin transfer must acquire the shared block-pair lock before checking block state.');
}
for (const marker of ['dx_coin_ledger_reject_mutation','dx_coin_ledger_no_mutation','dx_coin_ledger_no_truncate','dx_platform_release_status_v44','commit;']) {
  if (!coinEconomyRollback.includes(marker)) failures.push(`Iteration 45 rollback missing restoration marker: ${marker}.`);
}
const coinEconomyAcceptance = await readFile(path.join(webRoot, 'supabase', 'tests', 'coin_economy_integrity.sql'), 'utf8');
for (const marker of ['Coin transfer is not serialized with block/unblock','Coin ledger row mutation guard is missing','coin_ledger_append_only']) {
  if (!coinEconomyAcceptance.includes(marker)) failures.push(`Iteration 45 SQL acceptance missing marker: ${marker}.`);
}

const gameCompletionMigration = await readFile(path.join(migrationsDir, '202612170032_game_completion_serialization.sql'), 'utf8');
const gameCompletionRollback = await readFile(path.join(rollbackDir, '202612170032_game_completion_serialization.rollback.sql'), 'utf8');
const gameCompletionAcceptance = await readFile(path.join(webRoot, 'supabase', 'tests', 'game_completion_serialization.sql'), 'utf8');
for (const marker of [
  'dx_platform_release_status_v45', 'dx:game-completion:', 'game_completion_serialization',
  "'3.0.0-alpha.45'::text", 'pg_catalog.to_jsonb(32)', 'order by u',
]) {
  if (!gameCompletionMigration.toLowerCase().includes(marker.toLowerCase())) failures.push(`Iteration 46 migration missing game completion contract: ${marker}.`);
}
for (const fn of ['dx_game_record_completion','dx_game_play_move','dx_gomoku_play_move']) {
  const start = gameCompletionMigration.toLowerCase().indexOf(`create or replace function ${fn.startsWith('dx_game_record') ? 'dx_private.' : 'public.'}${fn}`);
  const end = gameCompletionMigration.indexOf('$$;', start);
  const body = start >= 0 ? gameCompletionMigration.slice(start, end + 3).toLowerCase() : '';
  if (!body.includes('dx:game-completion:')) failures.push(`Iteration 46 ${fn} is missing the completion lock contract.`);
}
for (const marker of ['dx_platform_release_status_v45','dx_game_record_completion','dx_game_play_move','dx_gomoku_play_move','commit;']) {
  if (!gameCompletionRollback.includes(marker)) failures.push(`Iteration 46 rollback missing restoration marker: ${marker}.`);
}
for (const marker of ['game completion does not serialize stats before update','Tic-Tac-Toe participant lock/reward ordering is invalid','Gomoku participant lock/reward ordering is invalid','game_completion_serialization']) {
  if (!gameCompletionAcceptance.includes(marker)) failures.push(`Iteration 46 SQL acceptance missing marker: ${marker}.`);
}



const leaderboardMigration = await readFile(path.join(migrationsDir, '202612170033_game_leaderboard_v2.sql'), 'utf8');
const leaderboardRollback = await readFile(path.join(rollbackDir, '202612170033_game_leaderboard_v2.rollback.sql'), 'utf8');
const leaderboardAcceptance = await readFile(path.join(webRoot, 'supabase', 'tests', 'game_leaderboard.sql'), 'utf8');
for (const marker of [
  'dx_platform_release_status_v46', 'dx:game-leaderboard-v2', 'dx_private.dx_actor_active()', 'dx_private.dx_are_blocked',
  "'3.0.0-alpha.46'::text", 'pg_catalog.to_jsonb(33)', 'row_number() over',
  'greatest(1,least(coalesce(p_limit,20),50))', 'game_leaderboard_privacy',
]) {
  if (!leaderboardMigration.toLowerCase().includes(marker.toLowerCase())) failures.push(`Iteration 47 migration missing leaderboard contract: ${marker}.`);
}
for (const marker of [
  'revoke all on function public.dx_game_leaderboard_v2(text,text,integer) from public,anon,authenticated',
  'grant execute on function public.dx_game_leaderboard_v2(text,text,integer) to authenticated',
]) if (!leaderboardMigration.includes(marker)) failures.push(`Iteration 47 leaderboard grant contract missing: ${marker}.`);
for (const marker of ['dx_platform_release_status_v46','dx_game_leaderboard_v2','dx_game_user_stats_leaderboard_idx','commit;']) {
  if (!leaderboardRollback.includes(marker)) failures.push(`Iteration 47 rollback missing restoration marker: ${marker}.`);
}
for (const marker of ['leaderboard does not apply the blocked-member privacy filter','leaderboard RPC grants are not authenticated-only','game_leaderboard_privacy']) {
  if (!leaderboardAcceptance.includes(marker)) failures.push(`Iteration 47 SQL acceptance missing marker: ${marker}.`);
}
const leaderboardRunner = await readFile(path.join(webRoot, 'scripts', 'run-sql-acceptance.mjs'), 'utf8');
if (!leaderboardRunner.includes("'game_leaderboard.sql'")) failures.push('Staging SQL acceptance must include the Iteration 47 leaderboard contract.');
const leaderboardPage = await readFile(path.join(webRoot, 'app', 'games', 'page.tsx'), 'utf8');
const leaderboardComponent = await readFile(path.join(webRoot, 'components', 'game-center.tsx'), 'utf8');
if ((leaderboardPage.match(/dx_game_leaderboard_v2/g) ?? []).length !== 3) failures.push('Game Center must load overall and both per-game leaderboard datasets.');
for (const label of ['Toàn hệ thống','Cờ XO','Cờ Caro']) if (!leaderboardComponent.includes(label)) failures.push(`Game Center leaderboard tab missing: ${label}.`);


const badgeMigration = await readFile(path.join(migrationsDir, '202612170034_profile_badge_equipment.sql'), 'utf8');
const badgeRollback = await readFile(path.join(rollbackDir, '202612170034_profile_badge_equipment.rollback.sql'), 'utf8');
const badgeAcceptance = await readFile(path.join(webRoot, 'supabase', 'tests', 'profile_badge_equipment.sql'), 'utf8');
for (const marker of ['dx_platform_release_status_v47','equipped_badge_product_id','dx_store_unequip_item','equipped_badge_title',"'3.0.0-alpha.47'::text",'pg_catalog.to_jsonb(34)','store_badge_equipment']) {
  if (!badgeMigration.toLowerCase().includes(marker.toLowerCase())) failures.push(`Iteration 48 migration missing badge-equipment contract: ${marker}.`);
}
for (const marker of ['dx_platform_release_status_v47','drop column equipped_badge_product_id','commit;']) {
  if (!badgeRollback.toLowerCase().includes(marker.toLowerCase())) failures.push(`Iteration 48 rollback missing restoration marker: ${marker}.`);
}
for (const marker of ['profile badge equipment column is missing','badge equip RPC is not entitlement-backed and serialized','store badge equipment readiness contract failed']) {
  if (!badgeAcceptance.includes(marker)) failures.push(`Iteration 48 SQL acceptance missing marker: ${marker}.`);
}
const badgeRunner = await readFile(path.join(webRoot, 'scripts', 'run-sql-acceptance.mjs'), 'utf8');
if (!badgeRunner.includes("'profile_badge_equipment.sql'")) failures.push('Staging SQL acceptance must include the Iteration 48 badge equipment contract.');



const notificationMigration = await readFile(path.join(migrationsDir, '202612170035_notification_center.sql'), 'utf8');
const notificationRollback = await readFile(path.join(rollbackDir, '202612170035_notification_center.rollback.sql'), 'utf8');
const notificationAcceptance = await readFile(path.join(webRoot, 'supabase', 'tests', 'notifications_center.sql'), 'utf8');
for (const marker of [
  'dx_platform_release_status_v48', 'dx_private.dx_notification_enqueue', 'dx_notifications_user_dedupe_uidx',
  'dx_notifications_coin_transfer', 'dx_notifications_store_entitlement', 'dx_notifications_ttt_result',
  'dx_notifications_gomoku_result', 'dx_notifications_achievement_unlock', 'dx_notification_center_get',
  'dx_mark_all_notifications_read', "'3.0.0-alpha.48'::text", 'pg_catalog.to_jsonb(35)', 'notification_center',
]) {
  if (!notificationMigration.toLowerCase().includes(marker.toLowerCase())) failures.push(`Iteration 49 notification migration missing contract: ${marker}.`);
}
for (const marker of ['dx_platform_release_status_v48','dx_notification_center_get','dx_mark_all_notifications_read','Existing notification rows']) {
  if (!notificationRollback.includes(marker)) failures.push(`Iteration 49 notification rollback missing restoration marker: ${marker}.`);
}
for (const marker of ['notification dedupe key column is missing','notification enqueue must enforce actor privacy','notification center release readiness contract failed']) {
  if (!notificationAcceptance.includes(marker)) failures.push(`Iteration 49 SQL acceptance missing marker: ${marker}.`);
}
const notificationRunner = await readFile(path.join(webRoot, 'scripts', 'run-sql-acceptance.mjs'), 'utf8');
if (!notificationRunner.includes("'notifications_center.sql'")) failures.push('Staging SQL acceptance must include the Iteration 49 notification-center contract.');
const notificationPage = await readFile(path.join(webRoot, 'app', 'notifications', 'page.tsx'), 'utf8');
const notificationActions = await readFile(path.join(webRoot, 'app', 'notifications', 'actions.ts'), 'utf8');
if (!notificationPage.includes('dx_notification_center_search') || !notificationPage.includes('CommunitySync')) failures.push('Notification center must load its private RPC and reconcile Realtime updates.');
if (!notificationActions.includes('dx_mark_notification_read') || !notificationActions.includes('dx_mark_all_notifications_read')) failures.push('Notification center actions are incomplete.');


const preferenceMigration = await readFile(path.join(migrationsDir, '202612170036_notification_preferences_and_filters.sql'), 'utf8');
const preferenceRollback = await readFile(path.join(rollbackDir, '202612170036_notification_preferences_and_filters.rollback.sql'), 'utf8');
const preferenceAcceptance = await readFile(path.join(webRoot, 'supabase', 'tests', 'notification_preferences.sql'), 'utf8');
for (const marker of [
  'dx_private.dx_notification_preferences', 'dx_notification_preference_gate',
  'dx_notification_preferences_get', 'dx_notification_preferences_set',
  'dx_notification_center_search', 'dx_admin_broadcast_notification', 'pg_advisory_xact_lock', 'order by m.user_id',
  'dx_private.dx_notification_campaigns', 'campaign key reused with different announcement content',
  "'3.0.0-alpha.49'::text", 'pg_catalog.to_jsonb(36)', 'notification_preferences', 'notification_filters', 'admin_broadcast',
]) {
  if (!preferenceMigration.toLowerCase().includes(marker.toLowerCase())) failures.push(`Iteration 50 notification migration missing contract: ${marker}.`);
}
for (const marker of ['dx_platform_release_status_v49','dx_notification_center_search','dx_notification_preferences_set','dx_admin_broadcast_notification','Existing notifications']) {
  if (!preferenceRollback.includes(marker)) failures.push(`Iteration 50 rollback missing restoration marker: ${marker}.`);
}
for (const marker of ['private notification preference/campaign tables are missing','notification insert gate does not enforce all preference categories','notification search must support category/date/unread filters and actor privacy','admin broadcast must be admin-only and campaign-idempotent','notification preferences release readiness contract failed']) {
  if (!preferenceAcceptance.includes(marker)) failures.push(`Iteration 50 SQL acceptance missing marker: ${marker}.`);
}
const preferenceRunner = await readFile(path.join(webRoot, 'scripts', 'run-sql-acceptance.mjs'), 'utf8');
if (!preferenceRunner.includes("'notification_preferences.sql'")) failures.push('Staging SQL acceptance must include the Iteration 50 notification-preferences contract.');
const preferencePage = await readFile(path.join(webRoot, 'app', 'notifications', 'settings', 'page.tsx'), 'utf8');
const preferenceActions = await readFile(path.join(webRoot, 'app', 'notifications', 'actions.ts'), 'utf8');
const broadcastPage = await readFile(path.join(webRoot, 'app', 'studio', 'notifications', 'page.tsx'), 'utf8');
const broadcastActions = await readFile(path.join(webRoot, 'app', 'studio', 'notifications', 'actions.ts'), 'utf8');
if (!preferencePage.includes('dx_notification_preferences_get') || !preferenceActions.includes('dx_notification_preferences_set')) failures.push('Per-user notification preferences UI is not connected to the authenticated preference RPCs.');
if (!notificationPage.includes('dx_notification_center_search') || !notificationPage.includes('name="category"') || !notificationPage.includes('name="from"') || !notificationPage.includes('name="to"')) failures.push('Notification center category/date filters are incomplete.');
if (!broadcastPage.includes('campaign_key') || !broadcastActions.includes('dx_admin_broadcast_notification')) failures.push('Admin system-announcement UI is not connected to the idempotent broadcast RPC.');


const adminAuditMigration = await readFile(path.join(migrationsDir, '202612170037_admin_audit_and_bootstrap.sql'), 'utf8');
const adminAuditRollback = await readFile(path.join(rollbackDir, '202612170037_admin_audit_and_bootstrap.rollback.sql'), 'utf8');
const adminAuditAcceptance = await readFile(path.join(webRoot, 'supabase', 'tests', 'admin_audit_access.sql'), 'utf8');
for (const marker of [
  'dx_admin_audit_events', 'dx_admin_audit_capture', 'dx_admin_audit_immutable_rows',
  'dx_admin_audit_immutable_truncate', 'dx_admin_audit_list', 'admin_slots',
  "'3.0.0-alpha.50'::text", 'pg_catalog.to_jsonb(37)', 'admin_audit_table',
  'admin_audit_triggers', 'admin_audit_immutable', 'admin_audit_rpc',
]) {
  if (!adminAuditMigration.toLowerCase().includes(marker.toLowerCase())) failures.push(`Iteration 51 Admin audit migration missing contract: ${marker}.`);
}
for (const marker of ['dx_platform_release_status_v50','dx_admin_audit_list','dx_admin_audit_events','Admin assignment']) {
  if (!adminAuditRollback.includes(marker)) failures.push(`Iteration 51 rollback missing restoration marker: ${marker}.`);
}
for (const marker of ['Admin audit table must use ENABLE and FORCE RLS','11 active Admin audit capture triggers','Admin audit reader must be authenticated-only','Iteration 51 release identity mismatch']) {
  if (!adminAuditAcceptance.includes(marker)) failures.push(`Iteration 51 SQL acceptance missing marker: ${marker}.`);
}
const adminAuditRunner = await readFile(path.join(webRoot, 'scripts', 'run-sql-acceptance.mjs'), 'utf8');
if (!adminAuditRunner.includes("'admin_audit_access.sql'")) failures.push('Staging SQL acceptance must include the Iteration 51 Admin audit contract.');
const adminAuditPage = await readFile(path.join(webRoot, 'app', 'studio', 'audit', 'page.tsx'), 'utf8');
const studioHome = await readFile(path.join(webRoot, 'app', 'studio', 'page.tsx'), 'utf8');
if (!adminAuditPage.includes('dx_admin_audit_list') || !adminAuditPage.includes('dx_is_admin')) failures.push('Admin audit page must use the authenticated Admin-only audit RPC.');
if (!studioHome.includes('/studio/audit')) failures.push('Studio navigation must expose the Admin audit center.');
const bootstrap = await readFile(path.join(webRoot, 'supabase', 'bootstrap', 'assign_two_admins.sql'), 'utf8');
for (const marker of ['REPLACE_WITH_FIRST_ADMIN_EMAIL','REPLACE_WITH_SECOND_ADMIN_EMAIL','email_confirmed_at','banned_until','pg_advisory_xact_lock','v_slots=0','v_slots=2']) {
  if (!bootstrap.includes(marker)) failures.push(`Two-Admin bootstrap is missing guard: ${marker}.`);
}

const memberModerationMigration = await readFile(path.join(migrationsDir, '202612170038_member_moderation.sql'), 'utf8');
const memberModerationRollback = await readFile(path.join(rollbackDir, '202612170038_member_moderation.rollback.sql'), 'utf8');
const memberModerationAcceptance = await readFile(path.join(webRoot, 'supabase', 'tests', 'member_moderation.sql'), 'utf8');
for (const marker of ['dx_private.member_controls','dx_admin_members','dx_admin_moderate',"'3.0.0-alpha.51'::text",'pg_catalog.to_jsonb(38)','member_moderation']) {
  if (!memberModerationMigration.toLowerCase().includes(marker.toLowerCase())) failures.push(`Iteration 52 moderation migration missing contract: ${marker}.`);
}
for (const marker of ['dx_platform_release_status_v51','dx_admin_moderate','member_controls','commit;']) {
  if (!memberModerationRollback.includes(marker)) failures.push(`Iteration 52 moderation rollback missing restoration marker: ${marker}.`);
}
if (!memberModerationAcceptance.includes('revoked session retained') || !leaderboardRunner.includes("'member_moderation.sql'")) {
  failures.push('Iteration 52 member moderation SQL acceptance is incomplete.');
}

const groupTransferMigration = await readFile(path.join(migrationsDir, '202612170039_group_transfer.sql'), 'utf8');
const groupTransferRollback = await readFile(path.join(rollbackDir, '202612170039_group_transfer.rollback.sql'), 'utf8');
const groupTransferAcceptance = await readFile(path.join(webRoot, 'supabase', 'tests', 'group_transfer.sql'), 'utf8');
for (const marker of ['dx_transfer_group_owner','dx_set_group_member_role',"'3.0.0-alpha.52'::text",'pg_catalog.to_jsonb(39)','group_transfer']) {
  if (!groupTransferMigration.toLowerCase().includes(marker.toLowerCase())) failures.push(`Iteration 53 group transfer migration missing contract: ${marker}.`);
}
for (const marker of ['dx_platform_release_status_v52','dx_transfer_group_owner','commit;']) {
  if (!groupTransferRollback.includes(marker)) failures.push(`Iteration 53 group transfer rollback missing restoration marker: ${marker}.`);
}
if (!groupTransferAcceptance.includes('reverse transfer failed') || !leaderboardRunner.includes("'group_transfer.sql'")) {
  failures.push('Iteration 53 group transfer SQL acceptance is incomplete.');
}

const profileWallMigration = await readFile(path.join(migrationsDir, '202612170040_profile_wall.sql'), 'utf8');
const profileWallRollback = await readFile(path.join(rollbackDir, '202612170040_profile_wall.rollback.sql'), 'utf8');
const profileWallAcceptance = await readFile(path.join(webRoot, 'supabase', 'tests', 'profile_wall.sql'), 'utf8');
for (const marker of ['dx_private.wall_posts','dx_private.wall_comments','dx_private.wall_reactions','dx_wall_feed','dx_wall_thread','dx_wall_write',"'3.0.0-alpha.53'::text",'pg_catalog.to_jsonb(40)','profile_wall']) {
  if (!profileWallMigration.toLowerCase().includes(marker.toLowerCase())) failures.push(`Iteration 54 profile wall migration missing contract: ${marker}.`);
}
for (const marker of ['dx_platform_release_status_v53','dx_wall_write','wall_posts','commit;']) {
  if (!profileWallRollback.includes(marker)) failures.push(`Iteration 54 profile wall rollback missing restoration marker: ${marker}.`);
}
if (!profileWallAcceptance.includes('locked writer') || !leaderboardRunner.includes("'profile_wall.sql'")) {
  failures.push('Iteration 54 profile wall SQL acceptance is incomplete.');
}

const wallNotifMigration = await readFile(path.join(migrationsDir, '202612170041_wall_notifications_and_hardening.sql'), 'utf8');
const wallNotifRollback = await readFile(path.join(rollbackDir, '202612170041_wall_notifications_and_hardening.rollback.sql'), 'utf8');
const wallNotifAcceptance = await readFile(path.join(webRoot, 'supabase', 'tests', 'wall_notifications.sql'), 'utf8');
for (const marker of ['wall_comment','wall_reaction','wall_activity','dx:block:','dx_notification_enqueue',"'3.0.0-alpha.54'::text",'pg_catalog.to_jsonb(41)','wall_notifications']) {
  if (!wallNotifMigration.toLowerCase().includes(marker.toLowerCase())) failures.push(`Iteration 55 wall notifications migration missing contract: ${marker}.`);
}
for (const marker of ['dx_platform_release_status_v54','dx_wall_write','dx_notification_preferences_set','commit;']) {
  if (!wallNotifRollback.includes(marker)) failures.push(`Iteration 55 wall notifications rollback missing restoration marker: ${marker}.`);
}
if (!wallNotifAcceptance.includes('wall notifications release readiness contract failed') || !leaderboardRunner.includes("'wall_notifications.sql'")) {
  failures.push('Iteration 55 wall notifications SQL acceptance is incomplete.');
}

const wallMediaMigration = await readFile(path.join(migrationsDir, '202612170042_wall_media_and_deep_links.sql'), 'utf8');
const wallMediaRollback = await readFile(path.join(rollbackDir, '202612170042_wall_media_and_deep_links.rollback.sql'), 'utf8');
const wallMediaAcceptance = await readFile(path.join(webRoot, 'supabase', 'tests', 'wall_media_and_deep_links.sql'), 'utf8');
for (const marker of ['media_path','dx_wall_post','invalid media',"'3.0.0-alpha.55'::text",'pg_catalog.to_jsonb(42)','wall_media_and_deep_links']) {
  if (!wallMediaMigration.toLowerCase().includes(marker.toLowerCase())) failures.push(`Iteration 56 wall media migration missing contract: ${marker}.`);
}
for (const marker of ['dx_platform_release_status_v55','Wall media posts present. Use a forward fix.','dx_wall_post','commit;']) {
  if (!wallMediaRollback.includes(marker)) failures.push(`Iteration 56 wall media rollback missing restoration marker: ${marker}.`);
}
if (!wallMediaAcceptance.includes('wall media release readiness contract failed') || !leaderboardRunner.includes("'wall_media_and_deep_links.sql'")) {
  failures.push('Iteration 56 wall media SQL acceptance is incomplete.');
}

const wallModMigration = await readFile(path.join(migrationsDir, '202612170043_wall_moderation_and_reports.sql'), 'utf8');
const wallModRollback = await readFile(path.join(rollbackDir, '202612170043_wall_moderation_and_reports.rollback.sql'), 'utf8');
const wallModAcceptance = await readFile(path.join(webRoot, 'supabase', 'tests', 'wall_moderation.sql'), 'utf8');
for (const marker of ['dx_private.wall_reports','dx_wall_report','dx_admin_list_wall_reports','dx_admin_moderate_wall_report',"'3.0.0-alpha.56'::text",'pg_catalog.to_jsonb(43)','wall_moderation']) {
  if (!wallModMigration.toLowerCase().includes(marker.toLowerCase())) failures.push(`Iteration 57 wall moderation migration missing contract: ${marker}.`);
}
for (const marker of ['dx_platform_release_status_v56','Wall reports present. Use a forward fix.','dx_private.wall_reports','commit;']) {
  if (!wallModRollback.includes(marker)) failures.push(`Iteration 57 wall moderation rollback missing restoration marker: ${marker}.`);
}
if (!wallModAcceptance.includes('wall moderation release readiness contract failed') || !leaderboardRunner.includes("'wall_moderation.sql'")) {
  failures.push('Iteration 57 wall moderation SQL acceptance is incomplete.');
}

const socialGraphMigration = await readFile(path.join(migrationsDir, '202612170044_social_graph_controls.sql'), 'utf8');
const socialGraphRollback = await readFile(path.join(rollbackDir, '202612170044_social_graph_controls.rollback.sql'), 'utf8');
const socialGraphAcceptance = await readFile(path.join(webRoot, 'supabase', 'tests', 'social_graph_controls.sql'), 'utf8');
for (const marker of ['dx_remove_friendship','dx_get_friendship_state','dx_list_blocked_users',"'3.0.0-alpha.57'::text",'pg_catalog.to_jsonb(44)','social_graph_controls']) {
  if (!socialGraphMigration.toLowerCase().includes(marker.toLowerCase())) failures.push(`Iteration 58 social graph migration missing contract: ${marker}.`);
}
for (const marker of ['dx_platform_release_status_v57','dx_list_blocked_users','dx_remove_friendship','commit;']) {
  if (!socialGraphRollback.includes(marker)) failures.push(`Iteration 58 social graph rollback missing restoration marker: ${marker}.`);
}
if (!socialGraphAcceptance.includes('social graph controls release readiness contract failed') || !leaderboardRunner.includes("'social_graph_controls.sql'")) {
  failures.push('Iteration 58 social graph SQL acceptance is incomplete.');
}

const friendNotifMigration = await readFile(path.join(migrationsDir, '202612170045_friend_notifications_and_session_hardening.sql'), 'utf8');
const friendNotifRollback = await readFile(path.join(rollbackDir, '202612170045_friend_notifications_and_session_hardening.rollback.sql'), 'utf8');
const friendNotifAcceptance = await readFile(path.join(webRoot, 'supabase', 'tests', 'friend_notification_hardening.sql'), 'utf8');
for (const marker of ['dx_send_friend_request','dx_respond_friend_request','dx:block:','dx_notification_enqueue',"'3.0.0-alpha.58'::text",'pg_catalog.to_jsonb(45)','friend_notification_hardening']) {
  if (!friendNotifMigration.toLowerCase().includes(marker.toLowerCase())) failures.push(`Iteration 59 friend notification migration missing contract: ${marker}.`);
}
for (const marker of ['dx_platform_release_status_v58','dx_send_friend_request','dx_respond_friend_request','commit;']) {
  if (!friendNotifRollback.includes(marker)) failures.push(`Iteration 59 friend notification rollback missing restoration marker: ${marker}.`);
}
if (!friendNotifAcceptance.includes('friend notification hardening readiness contract failed') || !leaderboardRunner.includes("'friend_notification_hardening.sql'")) {
  failures.push('Iteration 59 friend notification SQL acceptance is incomplete.');
}

const sync = process.argv.includes('--sync');
const report = process.argv.includes('--readiness');
let inventory;
if (!failures.length && process.argv.includes('--strict')) {
  try {
    inventory = await releaseInventory(webRoot, {
      version: pkg.version, iteration: Number(releaseSource.match(/RELEASE_ITERATION\s*=\s*(\d+)/)?.[1]),
      level: expectedLevel, migrations: files, write: sync,
    });
    const { counts } = inventory;
    console.log(`SHA256SUMS.txt ${sync ? 'updated' : 'verified'}: ${counts.files_excluding_checksum} files, ${counts.rollbacks} rollbacks, ${counts.sql_acceptance_files} SQL suites. Credential patterns: clean.`);
  } catch (error) {
    failures.push(error.message);
  }
}

console.log(`Release source verification: ${failures.length ? 'FAIL' : 'PASS'}`);
console.log(`Migrations inspected: ${files.length}`);
console.log(`SECURITY DEFINER functions inspected: ${inspectedSecurityDefiners}`);
for (const warning of warnings) console.warn(`WARNING: ${warning}`);
for (const failure of failures) console.error(`ERROR: ${failure}`);
if (failures.length) process.exitCode = 1;

if (report) {
  if (failures.length || !inventory) {
    console.error('FAILED — Resolve the verification errors above and rerun npm run release:readiness.');
    process.exitCode = 1;
  } else {
    const { manifest } = inventory;
    const blockers = [];
    if (manifest.hosted_staging_status !== 'PASS') blockers.push('Run hosted SQL and two-account acceptance on the approved staging RC.');
    if (manifest.hosted_rollback_status !== 'PASS') blockers.push('Verify rollback and reapply on isolated staging.');
    if (!manifest.production_ready) blockers.push('Review CI, protection, staging evidence and deployment scope before promotion.');
    if (blockers.length) {
      console.log('BLOCKED — ' + blockers.join(' '));
      process.exitCode = 2;
    } else console.log('READY — Source and recorded release metadata only. Verify live PR checks before promotion.');
  }
}
